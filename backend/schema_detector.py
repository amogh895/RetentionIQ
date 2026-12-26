"""Schema detection: column types, dataset granularity, multi-file joins, and industry inference."""

from __future__ import annotations

import re
from typing import Any, Dict, List, Optional, Tuple

import pandas as pd

from backend.data_quality import clean_numeric_series, parse_date_series
from backend.feature_registry import CONCEPT_ALIASES, INDUSTRY_EVIDENCE_TOKENS


def _looks_like_date(col_name: str, series: pd.Series) -> bool:
    if pd.api.types.is_datetime64_any_dtype(series):
        return True
    low = str(col_name).strip().lower()
    if series.dtype != object:
        return False
    sample = series.dropna().astype(str).head(25)
    if sample.empty:
        return False
    iso_hits = sample.str.match(r"^\d{4}[-/]\d{1,2}[-/]\d{1,2}").sum()
    alt_hits = sample.str.match(r"^\d{1,2}[-/]\d{1,2}[-/]\d{2,4}").sum()
    if iso_hits + alt_hits >= max(3, int(len(sample) * 0.6)):
        return True
    if any(k in low for k in ["_date", "signup_date", "created_at", "order_date", "txn_date", "join_date"]):
        parsed = parse_date_series(sample)
        return parsed.notna().mean() >= 0.6
    return False


def _looks_like_monetary(col_name: str, series: pd.Series) -> bool:
    low = str(col_name).lower()
    if any(
        k in low
        for k in [
            "spend", "charge", "price", "revenue", "mrr", "arr", "aov",
            "order_value", "fee", "balance", "bal", "amount", "gmv", "ltv",
            "sales", "inr", "usd", "eur", "gbp", "tuition",
        ]
    ):
        return True
    if series.dtype == object:
        sample = series.dropna().astype(str).head(20).str.cat(sep=" ")
        if any(sym in sample for sym in ["₹", "€", "£", "¥", "$"]):
            return True
    return False


def infer_column_types(df: pd.DataFrame) -> Dict[str, str]:
    """Classify each column into identifier, monetary, numeric, date, boolean, categorical, or text."""
    col_types: Dict[str, str] = {}
    n = max(len(df), 1)
    id_aliases = set(CONCEPT_ALIASES["customer_id"] + CONCEPT_ALIASES["order_id"])

    for col in df.columns:
        low = str(col).strip().lower()
        s = df[col]
        nunique = int(s.nunique(dropna=True))

        if nunique == 0:
            col_types[col] = "text"
            continue

        if low in id_aliases or low.endswith("_id") or low == "id" or low.endswith("_code") or low.endswith("_ref"):
            if nunique >= min(5, max(1, n)):
                col_types[col] = "identifier"
                continue

        if _looks_like_date(col, s):
            col_types[col] = "date"
            continue

        if _looks_like_monetary(low, s):
            parsed = clean_numeric_series(s)
            if parsed.notna().sum() >= max(1, int(len(s) * 0.5)):
                col_types[col] = "monetary"
                continue

        if pd.api.types.is_bool_dtype(s) or (
            nunique == 2
            and set(s.dropna().astype(str).str.strip().str.lower().unique()).issubset(
                {"0", "1", "yes", "no", "true", "false"}
            )
        ):
            col_types[col] = "boolean"
            continue

        if pd.api.types.is_numeric_dtype(s):
            col_types[col] = "numeric"
            continue

        # Check if object column is actually numeric
        parsed = pd.to_numeric(s.dropna().head(30), errors="coerce")
        if not parsed.empty and parsed.notna().mean() > 0.85:
            col_types[col] = "numeric"
            continue

        if nunique <= min(30, max(12, int(n * 0.25))):
            col_types[col] = "categorical"
        else:
            col_types[col] = "text"

    return col_types


def detect_dataset_granularity(
    df: pd.DataFrame,
    col_types: Dict[str, str],
    cust_id_col: Optional[str] = None,
    order_id_col: Optional[str] = None,
) -> Dict[str, Any]:
    """Detect whether a file is customer-level or transaction/order-level."""
    n = len(df)
    if n == 0:
        return {"granularity": "empty", "unique_customers": 0, "avg_rows_per_customer": 0.0, "reason": "No rows present."}

    if cust_id_col and cust_id_col in df.columns:
        unique_cust = int(df[cust_id_col].nunique(dropna=True))
        ratio = n / max(1, unique_cust)
        has_txn_col = bool(order_id_col and order_id_col in df.columns)
        has_txn_date = any(
            col_types.get(c) == "date" and any(k in str(c).lower() for k in ["order", "txn", "transaction", "purchase", "invoice"])
            for c in df.columns
        )
        if ratio >= 1.25 and (unique_cust < n):
            return {
                "granularity": "transaction_level",
                "unique_customers": unique_cust,
                "avg_rows_per_customer": round(ratio, 2),
                "reason": (
                    f"Detected {n:,} rows across {unique_cust:,} unique '{cust_id_col}' values "
                    f"({ratio:.2f} rows/customer)"
                    + (f" with transaction key '{order_id_col}'." if has_txn_col else ".")
                ),
            }
        return {
            "granularity": "customer_level",
            "unique_customers": unique_cust,
            "avg_rows_per_customer": round(ratio, 2),
            "reason": f"One primary record per '{cust_id_col}' ({unique_cust:,} unique customers).",
        }

    return {
        "granularity": "customer_level",
        "unique_customers": n,
        "avg_rows_per_customer": 1.0,
        "reason": "No repeating customer identifier detected; treating each row as an entity record.",
    }


def detect_file_relationships(
    named_dfs: Dict[str, pd.DataFrame],
) -> List[Dict[str, Any]]:
    """Detect valid shared join keys across multiple uploaded files."""
    names = list(named_dfs.keys())
    relationships: List[Dict[str, Any]] = []
    if len(names) < 2:
        return relationships

    for i in range(len(names)):
        for j in range(i + 1, len(names)):
            left_name, right_name = names[i], names[j]
            left_df, right_df = named_dfs[left_name], named_dfs[right_name]
            left_lower = {str(c).strip().lower(): c for c in left_df.columns}
            right_lower = {str(c).strip().lower(): c for c in right_df.columns}

            common_keys = set(left_lower.keys()) & set(right_lower.keys())
            for lk in sorted(common_keys):
                if not any(tok in lk for tok in ["id", "code", "ref", "customer", "client", "user", "buyer", "account", "student", "member"]):
                    continue
                lc, rc = left_lower[lk], right_lower[lk]
                lvals = set(left_df[lc].dropna().astype(str).unique())
                rvals = set(right_df[rc].dropna().astype(str).unique())
                if not lvals or not rvals:
                    continue
                overlap = len(lvals & rvals)
                overlap_pct = round(overlap / max(1, min(len(lvals), len(rvals))) * 100.0, 1)
                if overlap > 0:
                    relationships.append(
                        {
                            "left_file": left_name,
                            "left_key": lc,
                            "right_file": right_name,
                            "right_key": rc,
                            "matched_values": overlap,
                            "overlap_pct": overlap_pct,
                        }
                    )

    relationships.sort(key=lambda r: (r["overlap_pct"], r["matched_values"]), reverse=True)
    return relationships


def infer_industry_from_columns(
    df: pd.DataFrame,
    col_types: Dict[str, str],
) -> Tuple[str, float, List[str]]:
    """Infer industry from column names and categorical values without forcing a wrong guess."""
    joined_cols = " ".join(re.sub(r"[^a-z0-9]+", "_", str(c).lower()) for c in df.columns)
    scores: Dict[str, int] = {k: 0 for k in INDUSTRY_EVIDENCE_TOKENS}
    evidence: Dict[str, List[str]] = {k: [] for k in INDUSTRY_EVIDENCE_TOKENS}

    for ind, tokens in INDUSTRY_EVIDENCE_TOKENS.items():
        for tok in tokens:
            if tok in joined_cols:
                scores[ind] += 2
                evidence[ind].append(tok)

    for col, ctype in col_types.items():
        if ctype == "categorical":
            vals = " ".join(df[col].dropna().astype(str).head(25).str.lower().unique())
            if "fiber optic" in vals or "dsl" in vals:
                scores["Telecom"] += 3
                evidence["Telecom"].append(f"{col}:fiber/dsl")

    best_ind = max(scores, key=scores.get)  # type: ignore[arg-type]
    best_score = scores[best_ind]
    if best_score < 2:
        return "Unknown", 0.25, []
    total_hits = sum(scores.values())
    confidence = round(min(0.98, 0.45 + 0.5 * (best_score / max(total_hits, 1))), 2)
    return best_ind, confidence, evidence[best_ind][:6]
