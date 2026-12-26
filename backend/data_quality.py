"""Data quality validation, currency detection, and safe numeric/date parsing."""

from __future__ import annotations

from typing import Any, Dict, List, Tuple

import pandas as pd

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


def detect_currency_from_dataframe(df: pd.DataFrame) -> Dict[str, str]:
    """Infer currency code and symbol from explicit columns, cell values, or headers."""
    for col in df.columns:
        low = str(col).strip().lower()
        if low in {"currency", "currency_code", "curr"}:
            vals = df[col].dropna().astype(str).str.strip().str.upper()
            if not vals.empty:
                top_code = vals.mode().iloc[0]
                if top_code in CURRENCY_CATALOG:
                    return {"code": top_code, "symbol": CURRENCY_CATALOG[top_code]}

    obj_cols = [c for c in df.columns if df[c].dtype == object or pd.api.types.is_string_dtype(df[c])]
    sample_text = " ".join(df[c].dropna().astype(str).head(40).str.cat(sep=" ") for c in obj_cols)
    header_text = " ".join(str(c) for c in df.columns).upper()
    combined = f"{sample_text} {header_text}"
    for token, code in SYMBOL_TO_CODE:
        if token in combined:
            return {"code": code, "symbol": CURRENCY_CATALOG[code]}
    return {"code": "USD", "symbol": "$"}


def clean_numeric_series(series: pd.Series) -> pd.Series:
    """Parse numeric series safely, stripping currency symbols, codes, and thousand separators."""
    if pd.api.types.is_numeric_dtype(series):
        return pd.to_numeric(series, errors="coerce")
    cleaned = (
        series.astype(str)
        .str.replace(r"[₹€£¥$,\s]", "", regex=True)
        .str.replace(r"(?i)\b(INR|USD|EUR|GBP|JPY|AUD|CAD|SGD|AED|Rs\.?)\b", "", regex=True)
        .str.strip()
    )
    return pd.to_numeric(cleaned, errors="coerce")


def parse_date_series(series: pd.Series) -> pd.Series:
    """Parse dates across ISO, day-first, and slash/dash formats without raising."""
    if pd.api.types.is_datetime64_any_dtype(series):
        return series
    parsed = pd.to_datetime(series, errors="coerce", format="mixed")
    if parsed.notna().sum() == 0:
        parsed = pd.to_datetime(series, errors="coerce", dayfirst=True)
    return parsed


def build_data_quality_report(
    df: pd.DataFrame,
    col_types: Dict[str, str],
    has_valid_target: bool,
    cust_id_col: str | None = None,
) -> Dict[str, Any]:
    """Audit missingness, duplicates, invalid monetary/date cells, and ID integrity."""
    initial_rows = int(len(df))
    duplicates_removed = int(df.duplicated().sum())
    missing_cells = int(df.isna().sum().sum())
    total_cells = max(1, initial_rows * max(1, len(df.columns)))

    warnings: List[str] = []
    invalid_values: Dict[str, int] = {}

    for col, ctype in col_types.items():
        s = df[col]
        non_null = int(s.notna().sum())
        if non_null == 0:
            warnings.append(f"Column '{col}' is completely empty.")
            continue
        if ctype == "monetary":
            parsed = clean_numeric_series(s)
            bad = int(s.notna().sum() - parsed.notna().sum())
            if bad > 0:
                invalid_values[col] = bad
                warnings.append(f"Monetary column '{col}' has {bad} unparseable value(s).")
            neg = int((parsed.dropna() < 0).sum())
            if neg > 0:
                warnings.append(f"Monetary column '{col}' contains {neg} negative value(s).")
        elif ctype == "date":
            parsed = parse_date_series(s)
            bad = int(s.notna().sum() - parsed.notna().sum())
            if bad > 0:
                invalid_values[col] = bad
                warnings.append(f"Date column '{col}' has {bad} invalid date value(s).")

    id_missing = 0
    if cust_id_col and cust_id_col in df.columns:
        id_missing = int(df[cust_id_col].isna().sum())
        if id_missing > 0:
            warnings.append(f"Customer ID column '{cust_id_col}' has {id_missing} missing value(s).")
    elif not cust_id_col:
        warnings.append("No customer identifier column detected; synthetic row IDs will be assigned.")

    completeness_pct = round((1.0 - (missing_cells / total_cells)) * 100.0, 1)

    return {
        "initial_rows": initial_rows,
        "clean_rows": max(0, initial_rows - duplicates_removed),
        "duplicates_removed": duplicates_removed,
        "missing_values_total": missing_cells,
        "completeness_pct": completeness_pct,
        "column_count": int(len(df.columns)),
        "has_churn_labels": has_valid_target,
        "invalid_values": invalid_values,
        "missing_customer_ids": id_missing,
        "warnings": warnings[:10],
    }
