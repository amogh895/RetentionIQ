"""Safe transaction aggregation, multi-file joining, and canonical feature normalization."""

from __future__ import annotations

from typing import Any, Dict, List, Optional, Tuple

import numpy as np
import pandas as pd

from backend.data_quality import clean_numeric_series, parse_date_series
from backend.schema_detector import detect_dataset_granularity, infer_column_types
from backend.semantic_mapper import build_semantic_mapping


def aggregate_transactions_to_customers(
    df: pd.DataFrame,
    cust_id_col: str,
    amount_col: Optional[str] = None,
    date_col: Optional[str] = None,
    category_col: Optional[str] = None,
    payment_col: Optional[str] = None,
    order_id_col: Optional[str] = None,
) -> Tuple[pd.DataFrame, Dict[str, Any]]:
    """Aggregate transaction/order-level records into one customer-level row without duplicate counting."""
    work = df.copy()
    work = work[work[cust_id_col].notna()].copy()
    work[cust_id_col] = work[cust_id_col].astype(str).str.strip()

    if order_id_col and order_id_col in work.columns:
        work = work.drop_duplicates(subset=[cust_id_col, order_id_col])
    else:
        work = work.drop_duplicates()

    out = pd.DataFrame({cust_id_col: sorted(work[cust_id_col].unique())})

    # Order / transaction frequency
    if order_id_col and order_id_col in work.columns:
        freq = work.groupby(cust_id_col)[order_id_col].nunique().rename("total_orders")
    else:
        freq = work.groupby(cust_id_col).size().rename("total_orders")
    out = out.merge(freq, on=cust_id_col, how="left")

    # Spend metrics
    if amount_col and amount_col in work.columns:
        work["_clean_amt"] = clean_numeric_series(work[amount_col]).fillna(0.0)
        amt_agg = work.groupby(cust_id_col)["_clean_amt"].agg(
            total_spend="sum",
            average_order_value="mean",
        )
        amt_agg["total_spend"] = amt_agg["total_spend"].round(2)
        amt_agg["average_order_value"] = amt_agg["average_order_value"].round(2)
        out = out.merge(amt_agg, on=cust_id_col, how="left")

    # Recency & tenure from transaction dates
    if date_col and date_col in work.columns:
        work["_clean_dt"] = parse_date_series(work[date_col])
        valid_dts = work["_clean_dt"].dropna()
        ref_dt = valid_dts.max() if not valid_dts.empty else pd.Timestamp.now()
        dt_agg = work.groupby(cust_id_col)["_clean_dt"].agg(
            first_purchase_date="min",
            last_purchase_date="max",
        )
        dt_agg["days_since_last_purchase"] = (
            (ref_dt - dt_agg["last_purchase_date"]).dt.days.fillna(0).clip(lower=0).astype(int)
        )
        dt_agg["tenure_months"] = (
            ((ref_dt - dt_agg["first_purchase_date"]).dt.days / 30.0).round().fillna(1).clip(lower=1).astype(int)
        )
        dt_agg["first_purchase_date"] = dt_agg["first_purchase_date"].dt.strftime("%Y-%m-%d").fillna("")
        dt_agg["last_purchase_date"] = dt_agg["last_purchase_date"].dt.strftime("%Y-%m-%d").fillna("")
        out = out.merge(dt_agg, on=cust_id_col, how="left")

    # Mode preferences
    if category_col and category_col in work.columns:
        mode_cat = (
            work.groupby(cust_id_col)[category_col]
            .agg(lambda s: str(s.dropna().mode().iloc[0]) if not s.dropna().mode().empty else "Unknown")
            .rename("preferred_category")
        )
        out = out.merge(mode_cat, on=cust_id_col, how="left")

    if payment_col and payment_col in work.columns:
        mode_pay = (
            work.groupby(cust_id_col)[payment_col]
            .agg(lambda s: str(s.dropna().mode().iloc[0]) if not s.dropna().mode().empty else "Unknown")
            .rename("payment_method")
        )
        out = out.merge(mode_pay, on=cust_id_col, how="left")

    summary = {
        "source_rows": int(len(df)),
        "deduplicated_rows": int(len(work)),
        "aggregated_customers": int(len(out)),
        "derived_columns": [c for c in out.columns if c != cust_id_col],
    }
    return out, summary


def merge_related_datasets(
    named_dfs: Dict[str, pd.DataFrame],
    join_key: Optional[str] = None,
) -> Tuple[pd.DataFrame, Dict[str, Any]]:
    """Combine multiple related CSVs into a single customer-level table without many-to-many blowup."""
    if not named_dfs:
        raise ValueError("No datasets provided to merge.")
    if len(named_dfs) == 1:
        name, df = next(iter(named_dfs.items()))
        col_types = infer_column_types(df)
        mapping, _, _ = build_semantic_mapping(df, col_types)
        cid = mapping.get("customer_id", {}).get("source_column")
        oid = mapping.get("order_id", {}).get("source_column")
        gran = detect_dataset_granularity(df, col_types, cid, oid)
        if gran["granularity"] == "transaction_level" and cid:
            agg_df, agg_info = aggregate_transactions_to_customers(
                df,
                cust_id_col=cid,
                amount_col=mapping.get("monetary_total", mapping.get("monetary_recurring", {})).get("source_column"),
                date_col=mapping.get("transaction_date", {}).get("source_column"),
                category_col=mapping.get("category_preference", {}).get("source_column"),
                payment_col=mapping.get("payment_method", {}).get("source_column"),
                order_id_col=oid,
            )
            return agg_df, {"mode": "transaction_aggregated", "source_files": [name], "aggregation": agg_info}
        return df.drop_duplicates().reset_index(drop=True), {"mode": "single_customer_table", "source_files": [name]}

    # Classify each file as customer-level or transaction-level
    prepared: List[Tuple[str, pd.DataFrame, str, str]] = []
    for name, raw in named_dfs.items():
        ct = infer_column_types(raw)
        mp, _, _ = build_semantic_mapping(raw, ct)
        cid = join_key if (join_key and join_key in raw.columns) else mp.get("customer_id", {}).get("source_column")
        if not cid:
            raise ValueError(f"File '{name}' is missing a customer identifier column for joining.")
        oid = mp.get("order_id", {}).get("source_column")
        gran = detect_dataset_granularity(raw, ct, cid, oid)
        if gran["granularity"] == "transaction_level":
            df_norm, _ = aggregate_transactions_to_customers(
                raw,
                cust_id_col=cid,
                amount_col=mp.get("monetary_total", mp.get("monetary_recurring", {})).get("source_column"),
                date_col=mp.get("transaction_date", {}).get("source_column"),
                category_col=mp.get("category_preference", {}).get("source_column"),
                payment_col=mp.get("payment_method", {}).get("source_column"),
                order_id_col=oid,
            )
            prepared.append((name, df_norm, cid, "transaction_aggregated"))
        else:
            df_dedup = raw.drop_duplicates(subset=[cid]).copy()
            df_dedup[cid] = df_dedup[cid].astype(str).str.strip()
            prepared.append((name, df_dedup, cid, "customer_level"))

    # Anchor on the first customer-level file if available, else the first file
    prepared.sort(key=lambda item: 0 if item[3] == "customer_level" else 1)
    base_name, merged, base_key, _ = prepared[0]
    for name, df_other, other_key, _ in prepared[1:]:
        df_other_renamed = df_other.rename(columns={other_key: base_key}) if other_key != base_key else df_other
        overlap_cols = [c for c in df_other_renamed.columns if c != base_key and c in merged.columns]
        if overlap_cols:
            df_other_renamed = df_other_renamed.rename(columns={c: f"{c}_txn" for c in overlap_cols})
        merged = merged.merge(df_other_renamed, on=base_key, how="left")

    return merged.reset_index(drop=True), {
        "mode": "multi_file_merged",
        "anchor_file": base_name,
        "join_key": base_key,
        "source_files": [p[0] for p in prepared],
        "merged_rows": int(len(merged)),
    }


def compute_rfm_scores(df: pd.DataFrame) -> pd.DataFrame:
    """Derive simple quartile-based RFM scores when recency, frequency, and monetary exist."""
    work = df.copy()
    has_r = "days_since_last_purchase" in work.columns
    has_f = "total_orders" in work.columns
    has_m = any(c in work.columns for c in ["total_spend", "TotalCharges", "total_spend_inr"])
    if not (has_r and has_f and has_m):
        return work

    m_col = next(c for c in ["total_spend", "TotalCharges", "total_spend_inr"] if c in work.columns)
    r_s = pd.to_numeric(work["days_since_last_purchase"], errors="coerce").fillna(0)
    f_s = pd.to_numeric(work["total_orders"], errors="coerce").fillna(0)
    m_s = clean_numeric_series(work[m_col]).fillna(0)

    r_rank = (1.0 - r_s.rank(pct=True)) * 4.0 + 1.0
    f_rank = f_s.rank(pct=True) * 4.0 + 1.0
    m_rank = m_s.rank(pct=True) * 4.0 + 1.0
    work["rfm_score"] = np.round((r_rank + f_rank + m_rank) / 3.0, 2)
    return work
