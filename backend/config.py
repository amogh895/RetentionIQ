from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = BASE_DIR / "03_DATA_REFERENCE"
CLEAN_DATA_PATH = DATA_DIR / "Telco-Customer-Churn-Cleaned.csv"
RAW_DATA_PATH = DATA_DIR / "Telco-Customer-Churn-Raw.csv"
METRICS_JSON_PATH = BASE_DIR / "02_ANALYSIS" / "supporting_analysis" / "pipeline_metrics.json"
EVIDENCE_DIR = BASE_DIR / "04_EVIDENCE"
ARTIFACTS_DIR = Path(__file__).resolve().parent / "artifacts"
BUNDLE_PATH = ARTIFACTS_DIR / "retentioniq_bundle.joblib"
FRONTEND_DIST_DIR = BASE_DIR / "frontend" / "dist"

NUM_FEATURES = [
    "tenure",
    "MonthlyCharges",
    "TotalCharges",
    "security_services_count",
    "streaming_services_count",
    "total_add_on_services",
    "monthly_to_total_ratio",
]

CAT_FEATURES = [
    "gender",
    "SeniorCitizen",
    "Partner",
    "Dependents",
    "PhoneService",
    "MultipleLines",
    "InternetService",
    "OnlineSecurity",
    "OnlineBackup",
    "DeviceProtection",
    "TechSupport",
    "StreamingTV",
    "StreamingMovies",
    "Contract",
    "PaperlessBilling",
    "PaymentMethod",
    "TotalCharges_is_blank",
    "month_to_month_electronic_check",
]

FEATURES = [
    "gender",
    "SeniorCitizen",
    "Partner",
    "Dependents",
    "tenure",
    "PhoneService",
    "MultipleLines",
    "InternetService",
    "OnlineSecurity",
    "OnlineBackup",
    "DeviceProtection",
    "TechSupport",
    "StreamingTV",
    "StreamingMovies",
    "Contract",
    "PaperlessBilling",
    "PaymentMethod",
    "MonthlyCharges",
    "TotalCharges",
    "TotalCharges_is_blank",
    "security_services_count",
    "streaming_services_count",
    "total_add_on_services",
    "monthly_to_total_ratio",
    "month_to_month_electronic_check",
]

DEFAULT_ECONOMICS = {
    "threshold": 0.21,
    "outreach_cost": 25.0,
    "lost_ltv": 650.0,
    "tp_adjustment_cost": 60.0,
    "recovery_rate": 0.45,
    "capacity_pct": 0.30,
    "overflow_penalty": 30.0,
}

FEATURE_LABELS = {
    "tenure": "Account Tenure",
    "MonthlyCharges": "Monthly Charges",
    "TotalCharges": "Total Lifetime Spend",
    "security_services_count": "Security Add-ons Count",
    "streaming_services_count": "Streaming Add-ons Count",
    "total_add_on_services": "Total Add-on Services",
    "monthly_to_total_ratio": "Monthly / Total Spend Ratio",
    "gender": "Gender",
    "SeniorCitizen": "Senior Citizen",
    "Partner": "Partner",
    "Dependents": "Dependents",
    "PhoneService": "Phone Service",
    "MultipleLines": "Multiple Lines",
    "InternetService": "Internet Service",
    "OnlineSecurity": "Online Security",
    "OnlineBackup": "Online Backup",
    "DeviceProtection": "Device Protection",
    "TechSupport": "Tech Support",
    "StreamingTV": "Streaming TV",
    "StreamingMovies": "Streaming Movies",
    "Contract": "Contract Type",
    "PaperlessBilling": "Paperless Billing",
    "PaymentMethod": "Payment Method",
    "TotalCharges_is_blank": "New Account (Blank TotalCharges)",
    "month_to_month_electronic_check": "M2M + Electronic Check Combo",
}
