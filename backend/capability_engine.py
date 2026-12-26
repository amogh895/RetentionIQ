"""Central capability engine determining which RetentionIQ operations are supported by a dataset."""

from __future__ import annotations

from typing import Any, Dict, List, Tuple


def evaluate_capabilities(
    row_count: int,
    numeric_cols: List[str],
    categorical_cols: List[str],
    monetary_cols: List[str],
    feature_mapping: Dict[str, Dict[str, Any]],
    has_valid_target: bool,
    target_reason: str,
    granularity: str = "customer_level",
) -> Tuple[List[str], Dict[str, str], Dict[str, Dict[str, Any]]]:
    """Return available list, unavailable reason map, and detailed capability matrix."""
    matrix: Dict[str, Dict[str, Any]] = {}

    def _register(
        cap: str,
        required: List[str],
        ok: bool,
        reason: str = "",
    ) -> None:
        matrix[cap] = {
            "capability": cap,
            "required_features": required,
            "available": ok,
            "status": "available" if ok else "unavailable",
            "missing_requirements": [] if ok else [reason],
            "execution_status": "ready" if ok else "skipped",
        }

    _register("descriptive_intelligence", ["any_column"], row_count >= 1, "Requires at least 1 row.")

    has_revenue = bool(
        monetary_cols
        or feature_mapping.get("monetary_total")
        or feature_mapping.get("monetary_recurring")
    )
    _register(
        "spending_analytics",
        ["customer_id", "revenue_column"],
        has_revenue,
        "No monetary or revenue columns detected in uploaded dataset.",
    )
    _register(
        "revenue_analytics",
        ["revenue_column"],
        has_revenue,
        "No monetary or revenue columns detected in uploaded CSV.",
    )

    has_rf = bool(
        feature_mapping.get("recency_days")
        or feature_mapping.get("transaction_date")
        or feature_mapping.get("frequency_orders")
        or granularity == "transaction_level"
    )
    _register(
        "recency_frequency_analysis",
        ["customer_id", "transaction_date_or_frequency"],
        has_rf,
        "Requires transaction dates, recency days, or order frequency data.",
    )

    has_rfm = has_revenue and (
        granularity == "transaction_level"
        or (bool(feature_mapping.get("recency_days")) and bool(feature_mapping.get("frequency_orders")))
    )
    _register(
        "rfm_cohort_analysis",
        ["customer_id", "revenue_column", "recency_and_frequency"],
        has_rfm,
        "Requires customer ID, revenue, and both recency and purchase frequency.",
    )

    has_sup = has_valid_target and (len(numeric_cols) + len(categorical_cols) >= 1) and row_count >= 30
    sup_reason = (
        target_reason
        if not has_valid_target
        else "Requires at least 30 rows and 1 usable numeric/categorical feature."
    )
    _register("supervised_churn_prediction", ["valid_churn_target", "predictive_features"], has_sup, sup_reason)
    _register(
        "risk_simulator",
        ["supervised_churn_prediction"],
        has_sup,
        "Requires a valid labeled churn target column to train a predictive model.",
    )
    _register(
        "explainable_ai",
        ["supervised_churn_prediction"],
        has_sup,
        "SHAP/feature attribution requires a trained supervised model.",
    )

    has_seg = row_count >= 20 and len(numeric_cols) >= 2
    _register(
        "customer_segmentation",
        ["min_20_rows", "min_2_numeric_features"],
        has_seg,
        "Requires at least 20 rows and 2 numeric/behavioral features.",
    )
    _register(
        "anomaly_detection",
        ["min_20_rows", "min_2_numeric_features"],
        has_seg,
        "Requires at least 20 rows and 2 numeric features.",
    )

    has_clv = has_revenue and bool(feature_mapping.get("tenure_months") or feature_mapping.get("frequency_orders"))
    _register(
        "clv_estimation",
        ["revenue_column", "tenure_or_frequency"],
        has_clv,
        "Requires monetary revenue alongside tenure or purchase frequency.",
    )

    has_surv = has_valid_target and bool(feature_mapping.get("tenure_months"))
    _register(
        "survival_analysis",
        ["valid_churn_target", "tenure_or_duration"],
        has_surv,
        "Requires both a tenure/duration column and a binary churn target.",
    )

    has_uplift = has_valid_target and bool(feature_mapping.get("treatment_flag"))
    _register(
        "uplift_modelling",
        ["valid_churn_target", "treatment_flag"],
        has_uplift,
        "Requires observed treatment/control assignment alongside churn/retention outcomes.",
    )

    available = [cap for cap, info in matrix.items() if info["available"]]
    unavailable = {cap: info["missing_requirements"][0] for cap, info in matrix.items() if not info["available"]}
    return available, unavailable, matrix
