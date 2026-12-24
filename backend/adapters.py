from __future__ import annotations

from typing import Any, Dict, List, Tuple

import numpy as np
import pandas as pd

SUPPORTED_INDUSTRIES = ["Telecom", "SaaS", "E-commerce", "Banking", "EdTech"]

INDUSTRY_CONTRACTS: Dict[str, Dict[str, Any]] = {
    "Telecom": {
        "required_fields": ["tenure", "Contract", "PaymentMethod", "MonthlyCharges"],
        "recommended_fields": ["InternetService", "OnlineSecurity", "TechSupport", "TotalCharges"],
        "min_tenure": 0,
        "max_tenure": 120,
        "model_compatibility": "Native IBM Telco baseline; retrain recommended for new carriers.",
    },
    "SaaS": {
        "required_fields": ["tenure", "Contract", "PaymentMethod", "MonthlyCharges"],
        "recommended_fields": ["OnlineSecurity", "OnlineBackup", "TechSupport", "TotalCharges"],
        "min_tenure": 0,
        "max_tenure": 120,
        "model_compatibility": "Requires labeled SaaS cohort retraining; Telecom weights are not assumed valid.",
    },
    "E-commerce": {
        "required_fields": ["tenure", "Contract", "PaymentMethod", "MonthlyCharges"],
        "recommended_fields": ["DeviceProtection", "TechSupport", "TotalCharges"],
        "min_tenure": 0,
        "max_tenure": 120,
        "model_compatibility": "Requires labeled E-commerce cohort retraining for purchase-cadence calibration.",
    },
    "Banking": {
        "required_fields": ["tenure", "Contract", "PaymentMethod", "MonthlyCharges"],
        "recommended_fields": ["OnlineSecurity", "TechSupport", "TotalCharges"],
        "min_tenure": 0,
        "max_tenure": 240,
        "model_compatibility": "Requires labeled Banking cohort retraining due to regulatory & product tenure differences.",
    },
    "EdTech": {
        "required_fields": ["tenure", "Contract", "PaymentMethod", "MonthlyCharges"],
        "recommended_fields": ["DeviceProtection", "TechSupport", "TotalCharges"],
        "min_tenure": 0,
        "max_tenure": 120,
        "model_compatibility": "Requires labeled EdTech cohort retraining for semester/cohort seasonality.",
    },
}

INDUSTRY_COLUMN_ALIASES: Dict[str, Dict[str, str]] = {
    "Telecom": {},
    "SaaS": {
        "account_id": "customerID",
        "company_id": "customerID",
        "months_active": "tenure",
        "subscription_months": "tenure",
        "plan_term": "Contract",
        "billing_cycle": "Contract",
        "mrr": "MonthlyCharges",
        "monthly_fee": "MonthlyCharges",
        "arr_to_date": "TotalCharges",
        "total_spend": "TotalCharges",
        "sso_enabled": "OnlineSecurity",
        "cloud_backup": "OnlineBackup",
        "priority_support": "TechSupport",
        "payment_type": "PaymentMethod",
        "churned": "Churn",
    },
    "E-commerce": {
        "buyer_id": "customerID",
        "user_id": "customerID",
        "months_since_signup": "tenure",
        "membership_plan": "Contract",
        "avg_monthly_spend": "MonthlyCharges",
        "lifetime_spend": "TotalCharges",
        "buyer_protection": "DeviceProtection",
        "vip_support": "TechSupport",
        "payment_channel": "PaymentMethod",
        "churned": "Churn",
    },
    "Banking": {
        "client_id": "customerID",
        "account_months": "tenure",
        "product_commitment": "Contract",
        "monthly_fees": "MonthlyCharges",
        "total_fees_paid": "TotalCharges",
        "fraud_shield": "OnlineSecurity",
        "wealth_support": "TechSupport",
        "autopay_method": "PaymentMethod",
        "closed_account": "Churn",
    },
    "EdTech": {
        "learner_id": "customerID",
        "student_id": "customerID",
        "months_enrolled": "tenure",
        "enrollment_plan": "Contract",
        "monthly_tuition": "MonthlyCharges",
        "total_tuition_paid": "TotalCharges",
        "mentor_support": "TechSupport",
        "cert_protection": "DeviceProtection",
        "payment_mode": "PaymentMethod",
        "dropped_out": "Churn",
    },
}

DEFAULTS_FOR_MISSING_OPTIONAL = {
    "gender": "Female",
    "SeniorCitizen": 0,
    "Partner": "No",
    "Dependents": "No",
    "PhoneService": "Yes",
    "MultipleLines": "No",
    "InternetService": "Fiber optic",
    "OnlineSecurity": "No",
    "OnlineBackup": "No",
    "DeviceProtection": "No",
    "TechSupport": "No",
    "StreamingTV": "No",
    "StreamingMovies": "No",
    "PaperlessBilling": "Yes",
}


def adapt_industry_dataframe(
    df_raw: pd.DataFrame, industry: str = "Telecom"
) -> Tuple[pd.DataFrame, Dict[str, Any]]:
    """Map industry-specific CSV columns to canonical RetentionIQ schema and report data quality."""
    if industry not in SUPPORTED_INDUSTRIES:
        industry = "Telecom"

    df = df_raw.copy()
    initial_rows = len(df)
    aliases = INDUSTRY_COLUMN_ALIASES.get(industry, {})
    mapped_cols: List[Dict[str, str]] = []

    rename_map: Dict[str, str] = {}
    for col in df.columns:
        low = col.strip().lower()
        for src_alias, target_col in aliases.items():
            if low == src_alias and target_col not in df.columns:
                rename_map[col] = target_col
                mapped_cols.append({"source": col, "mapped_to": target_col})
                break

    if rename_map:
        df = df.rename(columns=rename_map)

    if "customerID" not in df.columns:
        prefix = industry[:3].upper()
        df["customerID"] = [f"{prefix}-{i+1:04d}" for i in range(len(df))]

    # Deduplicate by customerID
    dup_count = int(df.duplicated(subset=["customerID"]).sum())
    if dup_count > 0:
        df = df.drop_duplicates(subset=["customerID"]).reset_index(drop=True)

    # Fill missing optional columns gracefully for multi-industry compatibility
    missing_imputed = 0
    for col, default_val in DEFAULTS_FOR_MISSING_OPTIONAL.items():
        if col not in df.columns:
            df[col] = default_val
        else:
            null_n = int(df[col].isna().sum())
            if null_n > 0:
                df[col] = df[col].fillna(default_val)
                missing_imputed += null_n

    # Ensure core behavioral/commercial columns exist
    required_core = ["tenure", "Contract", "PaymentMethod", "MonthlyCharges"]
    missing_core = [c for c in required_core if c not in df.columns]
    if missing_core:
        raise ValueError(
            f"Uploaded {industry} CSV needs columns for tenure/Contract/PaymentMethod/MonthlyCharges "
            f"(missing: {', '.join(missing_core)})."
        )

    # Normalize Contract aliases across industries
    contract_norm = {
        "monthly": "Month-to-month",
        "month": "Month-to-month",
        "annual": "One year",
        "yearly": "One year",
        "1-year": "One year",
        "2-year": "Two year",
        "biennial": "Two year",
    }
    df["Contract"] = (
        df["Contract"]
        .astype(str)
        .str.strip()
        .replace({k: v for k, v in contract_norm.items()})
    )
    valid_contracts = {"Month-to-month", "One year", "Two year"}
    df.loc[~df["Contract"].isin(valid_contracts), "Contract"] = "Month-to-month"

    # Normalize PaymentMethod if custom industry uses simpler terms
    pay_map = {
        "ach": "Bank transfer (automatic)",
        "bank transfer": "Bank transfer (automatic)",
        "credit card": "Credit card (automatic)",
        "card": "Credit card (automatic)",
        "invoice": "Electronic check",
        "echeck": "Electronic check",
        "check": "Mailed check",
    }
    def _norm_pay(v: Any) -> str:
        s = str(v).strip()
        if s in {
            "Electronic check",
            "Mailed check",
            "Bank transfer (automatic)",
            "Credit card (automatic)",
        }:
            return s
        return pay_map.get(s.lower(), "Electronic check")

    df["PaymentMethod"] = df["PaymentMethod"].apply(_norm_pay)

    # Count blank TotalCharges strings for data quality reporting
    if "TotalCharges" in df.columns:
        blank_tc = int((df["TotalCharges"].astype(str).str.strip().isin(["", "nan", "None"])).sum())
        missing_imputed += blank_tc

    # Industry-specific range and feature validation
    contract = INDUSTRY_CONTRACTS.get(industry, INDUSTRY_CONTRACTS["Telecom"])
    tenure_num = pd.to_numeric(df["tenure"], errors="coerce")
    monthly_num = pd.to_numeric(df["MonthlyCharges"], errors="coerce")
    invalid_tenure = int(((tenure_num < contract["min_tenure"]) | (tenure_num > contract["max_tenure"]) | tenure_num.isna()).sum())
    invalid_charges = int(((monthly_num <= 0) | monthly_num.isna()).sum())
    if invalid_tenure > 0:
        df["tenure"] = tenure_num.fillna(0).clip(contract["min_tenure"], contract["max_tenure"]).astype(int)
    if invalid_charges > 0:
        median_charge = float(monthly_num.dropna().median()) if not monthly_num.dropna().empty else 50.0
        df["MonthlyCharges"] = monthly_num.fillna(median_charge).clip(lower=1.0)

    quality_report = {
        "industry": industry,
        "initial_rows": initial_rows,
        "clean_rows": len(df),
        "duplicates_removed": dup_count,
        "missing_imputed": missing_imputed + invalid_tenure + invalid_charges,
        "invalid_tenure_fixed": invalid_tenure,
        "invalid_charges_fixed": invalid_charges,
        "mapped_columns": mapped_cols,
        "has_churn_labels": ("Churn" in df.columns) or ("churn_label" in df.columns),
        "compatibility_note": contract["model_compatibility"],
    }
    return df, quality_report


def generate_industry_sample_csv(industry: str, n_rows: int = 450, seed: int = 42) -> pd.DataFrame:
    """Create a realistic demo CSV for SaaS, E-commerce, Banking, or EdTech industry testing."""
    rng = np.random.default_rng(seed)
    prefix = industry[:3].upper()
    ids = [f"{prefix}-{1000 + i}" for i in range(n_rows)]
    tenure = rng.integers(1, 60, size=n_rows)
    contracts = rng.choice(["Month-to-month", "One year", "Two year"], size=n_rows, p=[0.55, 0.25, 0.20])
    payments = rng.choice(
        ["Electronic check", "Mailed check", "Bank transfer (automatic)", "Credit card (automatic)"],
        size=n_rows,
        p=[0.35, 0.18, 0.24, 0.23],
    )

    base_price = {"SaaS": 95.0, "E-commerce": 68.0, "Banking": 45.0, "EdTech": 62.0}.get(industry, 75.0)
    monthly = np.round(np.clip(rng.normal(base_price, 22.0, size=n_rows), 19.0, 145.0), 2)
    total = np.round(monthly * tenure * rng.uniform(0.92, 1.05, size=n_rows), 2)

    sec = rng.choice(["Yes", "No"], size=n_rows, p=[0.35, 0.65])
    sup = rng.choice(["Yes", "No"], size=n_rows, p=[0.35, 0.65])
    internet = rng.choice(["Fiber optic", "DSL", "No"], size=n_rows, p=[0.48, 0.37, 0.15])

    logits = (
        -0.8
        + 1.65 * (contracts == "Month-to-month")
        + 0.65 * (payments == "Electronic check")
        - 0.042 * tenure
        + 0.014 * (monthly - base_price)
        - 0.55 * (sec == "Yes")
        - 0.50 * (sup == "Yes")
    )
    probs = 1.0 / (1.0 + np.exp(-logits))
    churn = np.where(rng.random(n_rows) < probs, "Yes", "No")

    return pd.DataFrame(
        {
            "customerID": ids,
            "gender": rng.choice(["Female", "Male"], size=n_rows),
            "SeniorCitizen": rng.choice([0, 1], size=n_rows, p=[0.84, 0.16]),
            "Partner": rng.choice(["Yes", "No"], size=n_rows),
            "Dependents": rng.choice(["Yes", "No"], size=n_rows, p=[0.32, 0.68]),
            "tenure": tenure,
            "PhoneService": "Yes",
            "MultipleLines": rng.choice(["Yes", "No"], size=n_rows),
            "InternetService": internet,
            "OnlineSecurity": np.where(internet == "No", "No internet service", sec),
            "OnlineBackup": np.where(internet == "No", "No internet service", rng.choice(["Yes", "No"], size=n_rows)),
            "DeviceProtection": np.where(internet == "No", "No internet service", rng.choice(["Yes", "No"], size=n_rows)),
            "TechSupport": np.where(internet == "No", "No internet service", sup),
            "StreamingTV": np.where(internet == "No", "No internet service", rng.choice(["Yes", "No"], size=n_rows)),
            "StreamingMovies": np.where(internet == "No", "No internet service", rng.choice(["Yes", "No"], size=n_rows)),
            "Contract": contracts,
            "PaperlessBilling": rng.choice(["Yes", "No"], size=n_rows, p=[0.62, 0.38]),
            "PaymentMethod": payments,
            "MonthlyCharges": monthly,
            "TotalCharges": total,
            "Churn": churn,
        }
    )
