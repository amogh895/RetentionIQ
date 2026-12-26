"""Centralized dataset profiling orchestrator delegating to RetentionIQ's modular intelligence services."""

from __future__ import annotations

import hashlib
from typing import Any, Dict, List, Optional, Tuple

import pandas as pd

from backend.capability_engine import evaluate_capabilities
from backend.data_quality import (
    CURRENCY_CATALOG,
    SYMBOL_TO_CODE,
    build_data_quality_report,
    clean_numeric_series,
    detect_currency_from_dataframe,
)
from backend.feature_registry import (
    CANONICAL_CONCEPTS,
    CONCEPT_ALIASES,
    CONCEPT_LABELS,
    INDUSTRY_EVIDENCE_TOKENS,
    SUPPORTED_INDUSTRIES,
)
from backend.schema_detector import (
    detect_dataset_granularity,
    detect_file_relationships,
    infer_column_types,
    infer_industry_from_columns,
)
from backend.semantic_mapper import build_semantic_mapping as _build_semantic_mapping_v2

__all__ = [
    "SUPPORTED_INDUSTRIES",
    "CURRENCY_CATALOG",
    "SYMBOL_TO_CODE",
    "CANONICAL_CONCEPTS",
    "CONCEPT_ALIASES",
    "CONCEPT_LABELS",
    "INDUSTRY_EVIDENCE_TOKENS",
    "detect_currency_from_dataframe",
    "clean_numeric_series",
    "infer_column_types",
    "infer_industry_from_columns",
    "detect_dataset_granularity",
    "detect_file_relationships",
    "build_semantic_mapping",
    "validate_target_column",
    "build_dataset_profile",
    "make_dataset_id",
]


def build_semantic_mapping(
    df: pd.DataFrame,
    col_types: Dict[str, str],
    manual_mapping: Optional[Dict[str, str]] = None,
    ignored_columns: Optional[List[str]] = None,
) -> Tuple[Dict[str, Dict[str, Any]], List[str]]:
    """Backward-compatible wrapper returning (mapping, ambiguous)."""
    mapping, ambiguous, _ = _build_semantic_mapping_v2(
        df, col_types, manual_mapping=manual_mapping, ignored_columns=ignored_columns
    )
    return mapping, ambiguous


def validate_target_column(
    df: pd.DataFrame,
    target_col: Optional[str],
) -> Tuple[bool, Optional[pd.Series], str]:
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
        .map(
            {
                "yes": 1, "1": 1, "1.0": 1, "true": 1, "churn": 1, "churned": 1, "exited": 1,
                "no": 0, "0": 0, "0.0": 0, "false": 0, "retained": 0, "active": 0,
            }
        )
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
    ignored_columns: Optional[List[str]] = None,
    merge_metadata: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    """Generate the complete dataset_profile, mapping preview, quality report, and capability contract."""
    df = df_raw.copy()
    ignored_set = set(ignored_columns or [])

    col_types = infer_column_types(df)
    currency = detect_currency_from_dataframe(df)
    inferred_ind, ind_conf, ind_evidence = infer_industry_from_columns(df, col_types)

    if explicit_industry and explicit_industry != "Auto":
        industry = explicit_industry if explicit_industry in SUPPORTED_INDUSTRIES else "Unknown"
        industry_source = "user_selected"
    else:
        industry = inferred_ind
        industry_source = "inferred"

    feature_mapping, ambiguous_mappings, mapping_preview = _build_semantic_mapping_v2(
        df, col_types, manual_mapping=manual_mapping, ignored_columns=ignored_columns
    )

    cust_id_col = feature_mapping.get("customer_id", {}).get("source_column")
    order_id_col = feature_mapping.get("order_id", {}).get("source_column")
    target_col = feature_mapping.get("target_churn", {}).get("source_column")
    has_valid_target, _, target_reason = validate_target_column(df, target_col)

    granularity_info = detect_dataset_granularity(df, col_types, cust_id_col, order_id_col)

    numeric_cols = [
        c for c, t in col_types.items()
        if t in {"numeric", "monetary"} and c not in ignored_set and c != target_col and c != cust_id_col
    ]
    categorical_cols = [
        c for c, t in col_types.items()
        if t in {"categorical", "boolean"} and c not in ignored_set and c != target_col and c != cust_id_col
    ]
    monetary_cols = [c for c, t in col_types.items() if t == "monetary" and c not in ignored_set]

    available_caps, unavailable_caps, capability_matrix = evaluate_capabilities(
        row_count=len(df),
        numeric_cols=numeric_cols,
        categorical_cols=categorical_cols,
        monetary_cols=monetary_cols,
        feature_mapping=feature_mapping,
        has_valid_target=has_valid_target,
        target_reason=target_reason,
        granularity=granularity_info["granularity"],
    )

    quality_report = build_data_quality_report(
        df=df,
        col_types=col_types,
        has_valid_target=has_valid_target,
        cust_id_col=cust_id_col,
    )

    # Build dynamic display columns for Customer Directory (never hardcoded to Telco!)
    display_columns: List[Dict[str, str]] = []
    if cust_id_col:
        display_columns.append({"key": cust_id_col, "label": cust_id_col.replace("_", " ").title(), "type": "identifier"})
    if "customer_name" in feature_mapping:
        src = feature_mapping["customer_name"]["source_column"]
        display_columns.append({"key": src, "label": src.replace("_", " ").title(), "type": "text"})

    for concept in [
        "tier_or_contract",
        "monetary_total",
        "monetary_recurring",
        "frequency_orders",
        "recency_days",
        "category_preference",
        "payment_method",
    ]:
        if concept in feature_mapping:
            src = feature_mapping[concept]["source_column"]
            if not any(d["key"] == src for d in display_columns):
                display_columns.append({"key": src, "label": src.replace("_", " ").title(), "type": col_types.get(src, "text")})

    for c in df.columns:
        if len(display_columns) >= 6:
            break
        if c != target_col and c not in ignored_set and not any(d["key"] == c for d in display_columns):
            display_columns.append({"key": c, "label": c.replace("_", " ").title(), "type": col_types.get(c, "text")})

    return {
        "dataset_id": dataset_id,
        "organization_id": org_id,
        "filename": filename,
        "schema_version": "3.0",
        "industry": industry,
        "industry_inferred": inferred_ind,
        "industry_confidence": ind_conf,
        "industry_evidence": ind_evidence,
        "industry_source": industry_source,
        "currency": currency,
        "granularity": granularity_info["granularity"],
        "granularity_info": granularity_info,
        "detected_columns": list(df.columns),
        "column_types": col_types,
        "customer_identifier": cust_id_col,
        "target_column": target_col if has_valid_target else None,
        "has_valid_target": has_valid_target,
        "feature_mapping": feature_mapping,
        "mapping_preview": mapping_preview,
        "ignored_columns": sorted(ignored_set),
        "ambiguous_mappings": ambiguous_mappings,
        "available_capabilities": available_caps,
        "unavailable_capabilities": unavailable_caps,
        "capability_matrix": capability_matrix,
        "display_columns": display_columns[:6],
        "categorical_driver_columns": categorical_cols[:6],
        "numeric_columns": numeric_cols,
        "data_quality_report": quality_report,
        "merge_metadata": merge_metadata or {},
    }


def make_dataset_id(filename: str, row_count: int, cols: List[str]) -> str:
    raw = f"{filename}:{row_count}:{','.join(cols)}"
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()[:16]
