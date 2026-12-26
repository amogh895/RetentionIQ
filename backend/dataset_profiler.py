"""Centralized dataset profiling, semantic column mapping, industry inference, and capability gating."""

from __future__ import annotations

import hashlib
import re
from typing import Any, Dict, List, Optional, Tuple

import numpy as np
import pandas as pd

SUPPORTED_INDUSTRIES = ["Telecom", "E-commerce", "SaaS", "Banking", "EdTech", "Unknown"]

CURRENCY_CATALOG: Dict[str, str] = {
    "USD": "$",
    "INR": "₹",
    "EUR": "€",
    "GBP": "£",
    "JPY": "¥",
    "AUD": "A$",
    "CAD": "C$",
    "SGD": "S$",
    "AED": "AED ",
}

SYMBOL_TO_CODE: List[Tuple[str, str]] = [
    ("₹", "INR"),
    ("€", "EUR"),
    ("£", "GBP"),
    ("¥", "JPY"),
    ("A$", "AUD"),
    ("C$", "CAD"),
    ("S$", "SGD"),
    ("INR", "INR"),
    ("EUR", "EUR"),
    ("GBP", "GBP"),
    ("AED", "AED"),
    ("JPY", "JPY"),
    ("AUD", "AUD"),
    ("CAD", "CAD"),
    ("SGD", "SGD"),
    ("$", "USD"),
    ("USD", "USD"),
]

# Semantic business concepts and weighted aliases (exact/alias/token matching)
CONCEPT_ALIASES: Dict[str, List[str]] = {
    "customer_id": [
        "customerid", "customer_id", "buyer_id", "user_id", "account_id",
        "client_id", "student_id", "learner_id", "member_id", "subscriber_id",
    ],
    "customer_name": [
        "customer_name", "full_name", "name", "client_name", "student_name", "user_name",
    ],
    "target_churn": [
        "churn", "churned", "is_churn", "churn_label", "exited", "closed_account",
        "attrition", "cancelled", "canceled", "dropped_out", "is_retained",
    ],
    "monetary_recurring": [
        "monthlycharges", "monthly_charges", "mrr", "monthly_fee", "avg_monthly_spend",
        "average_order_value_inr", "average_order_value", "avg_order_value", "aov",
        "monthly_fees", "subscription_revenue", "tuition_fee", "monthly_tuition",
    ],
    "monetary_total": [
        "totalcharges", "total_charges", "total_spend_inr", "total_spend", "lifetime_spend",
        "arr_to_date", "total_fees_paid", "account_balance", "balance", "course_revenue",
        "total_revenue", "ltv",
    ],
    "tenure_months": [
        "tenure", "tenure_months", "months_since_signup", "months_active", "subscription_months",
        "subscription_age", "account_months", "months_enrolled", "enrollment_duration",
        "customer_since", "signup_date",
    ],
    "recency_days": [
        "days_since_last_purchase", "days_since_last_login", "days_since_last_activity",
        "recency_days", "inactive_days",
    ],
    "frequency_orders": [
        "total_orders", "order_count", "transactions_count", "transaction_frequency",
        "website_visits_last_30d", "active_sessions", "learning_sessions",
    ],
    "tier_or_contract": [
        "contract", "membership_type", "membership_plan", "plan_term", "billing_cycle",
        "subscription_plan", "product_commitment", "account_type", "course_plan", "tier",
    ],
    "payment_method": [
        "paymentmethod", "payment_method", "payment_type", "payment_channel", "autopay_method",
    ],
    "engagement_rate": [
        "email_engagement_rate", "engagement_rate", "course_engagement", "product_usage",
        "completion_rate", "course_completion",
    ],
    "support_tickets": [
        "support_tickets_last_90d", "support_tickets", "tickets", "complaints",
    ],
    "category_preference": [
        "preferred_category", "product_category", "internetservice", "internet_service",
        "course_category", "primary_product",
    ],
}

INDUSTRY_EVIDENCE_TOKENS: Dict[str, List[str]] = {
    "Telecom": [
        "internetservice", "onlinesecurity", "onlinebackup", "techsupport",
        "streamingtv", "streamingmovies", "phoneservice", "multiplelines", "fiber", "dsl",
    ],
    "E-commerce": [
        "total_orders", "average_order_value", "aov", "cart_abandonment",
        "product_return", "cod_order", "upi_order", "preferred_category",
        "days_since_last_purchase", "website_visits", "membership_type",
    ],
    "SaaS": [
        "mrr", "arr", "seats", "sso_enabled", "active_sessions", "api_calls",
        "workspace", "subscription_plan", "billing_cycle",
    ],
    "Banking": [
        "account_balance", "credit_score", "num_of_products", "has_cr_card",
        "fraud_shield", "wealth_support", "closed_account", "loan", "balance",
    ],
    "EdTech": [
        "student_id", "learner_id", "course", "assignment", "quiz", "lessons",
        "mentor_support", "enrollment", "tuition", "completion_rate",
    ],
}


def detect_currency_from_dataframe(df: pd.DataFrame) -> Dict[str, str]:
    """Infer currency code and symbol from explicit columns, cell values, or headers."""
    for col in df.columns:
        low = col.strip().lower()
        if low in {"currency", "currency_code", "curr"}:
            vals = df[col].dropna().astype(str).str.strip().str.upper()
            if not vals.empty:
                top_code = vals.mode().iloc[0]
                if top_code in CURRENCY_CATALOG:
                    return {"code": top_code, "symbol": CURRENCY_CATALOG[top_code]}

    obj_cols = [c for c in df.columns if df[c].dtype == object]
    sample_text = " ".join(df[c].dropna().astype(str).head(40).str.cat(sep=" ") for c in obj_cols)
    header_text = " ".join(str(c) for c in df.columns).upper()
    combined = f"{sample_text} {header_text}"
    for token, code in SYMBOL_TO_CODE:
        if token in combined:
            return {"code": code, "symbol": CURRENCY_CATALOG[code]}
    return {"code": "USD", "symbol": "$"}


def clean_numeric_series(series: pd.Series) -> pd.Series:
    """Parse numeric series safely, stripping currency symbols and thousand separators."""
    if pd.api.types.is_numeric_dtype(series):
        return pd.to_numeric(series, errors="coerce")
    cleaned = (
        series.astype(str)
        .str.replace(r"[₹€£¥$,]", "", regex=True)
        .str.replace(r"\b(INR|USD|EUR|GBP|JPY|AUD|CAD|SGD|AED)\b", "", regex=True)
        .str.strip()
    )
    return pd.to_numeric(cleaned, errors="coerce")


def _looks_like_date(series: pd.Series) -> bool:
    if pd.api.types.is_datetime64_any_dtype(series):
        return True
    if series.dtype != object:
        return False
    sample = series.dropna().astype(str).head(20)
    if sample.empty:
        return False
    date_hits = sample.str.match(r"^\d{4}[-/]\d{1,2}[-/]\d{1,2}").sum()
    return date_hits >= max(3, int(len(sample) * 0.6))


def _looks_like_monetary(col_name: str, series: pd.Series) -> bool:
    low = col_name.lower()
    if any(k in low for k in ["spend", "charge", "price", "revenue", "mrr", "arr", "aov", "order_value", "fee", "balance", "inr", "usd", "eur", "gbp", "tuition"]):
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
    for col in df.columns:
        low = col.strip().lower()
        s = df[col]
        nunique = int(s.nunique(dropna=True))

        if any(low == alias or low.endswith("_id") or low == "id" for alias in CONCEPT_ALIASES["customer_id"]):
            if nunique >= min(10, n):
                col_types[col] = "identifier"
                continue

        if _looks_like_date(s) or any(k in low for k in ["_date", "signup_date", "created_at"]):
            col_types[col] = "date"
            continue

        if _looks_like_monetary(low, s):
            parsed = clean_numeric_series(s)
            if parsed.notna().sum() >= max(1, int(len(s) * 0.5)):
                col_types[col] = "monetary"
                continue

        if pd.api.types.is_bool_dtype(s) or (
            nunique == 2 and set(s.dropna().astype(str).str.lower().unique()).issubset({"0", "1", "yes", "no", "true", "false"})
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

        if nunique <= min(30, max(12, int(n * 0.15))):
            col_types[col] = "categorical"
        else:
            col_types[col] = "text"

    return col_types


def infer_industry_from_columns(df: pd.DataFrame, col_types: Dict[str, str]) -> Tuple[str, float, List[str]]:
    """Infer industry from column names and categorical values without forcing a wrong guess."""
    joined_cols = " ".join(c.lower() for c in df.columns)
    scores: Dict[str, int] = {k: 0 for k in INDUSTRY_EVIDENCE_TOKENS}
    evidence: Dict[str, List[str]] = {k: [] for k in INDUSTRY_EVIDENCE_TOKENS}

    for ind, tokens in INDUSTRY_EVIDENCE_TOKENS.items():
        for tok in tokens:
            if tok in joined_cols:
                scores[ind] += 2
                evidence[ind].append(tok)

    # Check categorical cell values for strong industry signals (e.g., Fiber optic, DSL)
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


def build_semantic_mapping(
    df: pd.DataFrame,
    col_types: Dict[str, str],
    manual_mapping: Optional[Dict[str, str]] = None,
) -> Tuple[Dict[str, Dict[str, Any]], List[str]]:
    """Map raw CSV columns to RetentionIQ semantic concepts with confidence & ambiguity checks."""
    manual_mapping = manual_mapping or {}
    mapping: Dict[str, Dict[str, Any]] = {}
    ambiguous: List[str] = []
    cols_lower = {c.strip().lower(): c for c in df.columns}

    for concept, aliases in CONCEPT_ALIASES.items():
        if concept in manual_mapping and manual_mapping[concept] in df.columns:
            src = manual_mapping[concept]
            mapping[concept] = {
                "source_column": src,
                "match_type": "manual",
                "confidence": 1.0,
                "column_type": col_types.get(src, "unknown"),
            }
            continue

        matches: List[Tuple[str, str, float]] = []
        for alias in aliases:
            if alias in cols_lower:
                src = cols_lower[alias]
                matches.append((src, "exact_alias", 0.96))
                break

        if not matches:
            for low, src in cols_lower.items():
                for alias in aliases:
                    if len(alias) >= 5 and alias in low:
                        matches.append((src, "semantic_substring", 0.78))
                        break

        if matches:
            # Validate data type compatibility so unrelated fields aren't mapped
            src, mtype, conf = matches[0]
            ctype = col_types.get(src, "")
            if concept in {"monetary_recurring", "monetary_total"} and ctype not in {"monetary", "numeric"}:
                continue
            if concept == "target_churn" and df[src].nunique(dropna=True) > 5:
                continue
            if len(matches) > 1:
                ambiguous.append(f"{concept}: {[m[0] for m in matches]}")
            mapping[concept] = {
                "source_column": src,
                "match_type": mtype,
                "confidence": conf,
                "column_type": ctype,
            }

    return mapping, ambiguous


def validate_target_column(df: pd.DataFrame, target_col: Optional[str]) -> Tuple[bool, Optional[pd.Series], str]:
    """Validate whether a target column is suitable for binary supervised churn classification."""
    if not target_col or target_col not in df.columns:
        return False, None, "No churn or retention target column detected in uploaded CSV."

    s = df[target_col].dropna()
    if len(s) < 30:
        return False, None, f"Target column '{target_col}' has fewer than 30 non-null observations."

    mapped = (
        df[target_col]
        .astype(str)
        .str.strip()
        .str.lower()
        .map({"yes": 1, "1": 1, "true": 1, "churn": 1, "churned": 1, "exited": 1, "no": 0, "0": 0, "false": 0, "retained": 0, "active": 0})
    )
    if mapped.isna().sum() > len(df) * 0.2:
        return False, None, f"Target column '{target_col}' is not cleanly binary (Yes/No or 1/0)."

    y = mapped.fillna(0).astype(int)
    counts = y.value_counts()
    if len(counts) < 2 or int(counts.min()) < 5:
        return False, None, f"Target column '{target_col}' lacks sufficient positive/negative class variation."

    return True, y, "Valid binary churn target detected."


def build_dataset_profile(
    df_raw: pd.DataFrame,
    dataset_id: str,
    org_id: int,
    filename: str,
    explicit_industry: Optional[str] = None,
    manual_mapping: Optional[Dict[str, str]] = None,
) -> Dict[str, Any]:
    """Generate the complete dataset_profile and capability contract for an uploaded dataset."""
    df = df_raw.copy()
    initial_rows = int(len(df))
    duplicates_removed = int(df.duplicated().sum())
    missing_cells = int(df.isna().sum().sum())

    col_types = infer_column_types(df)
    currency = detect_currency_from_dataframe(df)
    inferred_ind, ind_conf, ind_evidence = infer_industry_from_columns(df, col_types)

    if explicit_industry and explicit_industry != "Auto":
        industry = explicit_industry if explicit_industry in SUPPORTED_INDUSTRIES else "Unknown"
        industry_source = "user_selected"
    else:
        industry = inferred_ind
        industry_source = "inferred"

    feature_mapping, ambiguous_mappings = build_semantic_mapping(df, col_types, manual_mapping=manual_mapping)
    cust_id_col = feature_mapping.get("customer_id", {}).get("source_column")
    target_col = feature_mapping.get("target_churn", {}).get("source_column")
    has_valid_target, _, target_reason = validate_target_column(df, target_col)

    numeric_cols = [c for c, t in col_types.items() if t in {"numeric", "monetary"}]
    categorical_cols = [c for c, t in col_types.items() if t in {"categorical", "boolean"} and c != target_col]
    monetary_cols = [c for c, t in col_types.items() if t == "monetary"]

    # Determine available vs unavailable capabilities honestly
    available_caps: List[str] = ["descriptive_intelligence"]
    unavailable_caps: Dict[str, str] = {}

    if has_valid_target and len(numeric_cols) + len(categorical_cols) >= 2:
        available_caps.append("supervised_churn_prediction")
        available_caps.append("risk_simulator")
        available_caps.append("explainable_ai")
    else:
        unavailable_caps["supervised_churn_prediction"] = target_reason
        unavailable_caps["risk_simulator"] = "Requires a valid labeled churn target column to train a predictive model."

    if len(df) >= 20 and len(numeric_cols) >= 2:
        available_caps.append("customer_segmentation")
        available_caps.append("anomaly_detection")
    else:
        unavailable_caps["customer_segmentation"] = "Requires at least 20 rows and 2 numeric/behavioral features."
        unavailable_caps["anomaly_detection"] = "Requires at least 20 rows and 2 numeric features."

    if monetary_cols or feature_mapping.get("monetary_recurring") or feature_mapping.get("monetary_total"):
        available_caps.append("revenue_analytics")
        if feature_mapping.get("tenure_months") or feature_mapping.get("frequency_orders"):
            available_caps.append("clv_estimation")
        else:
            unavailable_caps["clv_estimation"] = "Requires tenure or order-frequency data alongside revenue."
    else:
        unavailable_caps["revenue_analytics"] = "No monetary or revenue columns detected in uploaded CSV."
        unavailable_caps["clv_estimation"] = "No monetary columns detected for CLV estimation."

    if has_valid_target and feature_mapping.get("tenure_months"):
        available_caps.append("survival_analysis")
    else:
        unavailable_caps["survival_analysis"] = "Requires both a tenure/duration column and a binary churn target."

    # Build dynamic display columns for Customer Directory (never hardcoded to Telco!)
    display_columns: List[Dict[str, str]] = []
    if cust_id_col:
        display_columns.append({"key": cust_id_col, "label": cust_id_col.replace("_", " ").title(), "type": "identifier"})
    if "customer_name" in feature_mapping:
        src = feature_mapping["customer_name"]["source_column"]
        display_columns.append({"key": src, "label": src.replace("_", " ").title(), "type": "text"})

    for concept in ["tier_or_contract", "monetary_total", "monetary_recurring", "frequency_orders", "recency_days", "category_preference", "payment_method"]:
        if concept in feature_mapping:
            src = feature_mapping[concept]["source_column"]
            if not any(d["key"] == src for d in display_columns):
                display_columns.append({"key": src, "label": src.replace("_", " ").title(), "type": col_types.get(src, "text")})

    # Top up with up to 6 informative raw columns if few concepts matched
    for c in df.columns:
        if len(display_columns) >= 6:
            break
        if c != target_col and not any(d["key"] == c for d in display_columns):
            display_columns.append({"key": c, "label": c.replace("_", " ").title(), "type": col_types.get(c, "text")})

    return {
        "dataset_id": dataset_id,
        "organization_id": org_id,
        "filename": filename,
        "schema_version": "2.0",
        "industry": industry,
        "industry_inferred": inferred_ind,
        "industry_confidence": ind_conf,
        "industry_evidence": ind_evidence,
        "industry_source": industry_source,
        "currency": currency,
        "detected_columns": list(df.columns),
        "column_types": col_types,
        "customer_identifier": cust_id_col,
        "target_column": target_col if has_valid_target else None,
        "has_valid_target": has_valid_target,
        "feature_mapping": feature_mapping,
        "ambiguous_mappings": ambiguous_mappings,
        "available_capabilities": available_caps,
        "unavailable_capabilities": unavailable_caps,
        "display_columns": display_columns[:6],
        "categorical_driver_columns": categorical_cols[:4],
        "numeric_columns": numeric_cols,
        "data_quality_report": {
            "initial_rows": initial_rows,
            "clean_rows": max(0, initial_rows - duplicates_removed),
            "duplicates_removed": duplicates_removed,
            "missing_values_total": missing_cells,
            "column_count": int(len(df.columns)),
            "has_churn_labels": has_valid_target,
        },
    }


def make_dataset_id(filename: str, row_count: int, cols: List[str]) -> str:
    raw = f"{filename}:{row_count}:{','.join(cols)}"
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()[:16]
