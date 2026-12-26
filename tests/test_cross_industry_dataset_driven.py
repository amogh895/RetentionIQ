import numpy as np
import pandas as pd

from backend.agents import run_retention_agent_workflow
from backend.dataset_profiler import build_dataset_profile, make_dataset_id
from backend.ml_engine import RetentionIQEngine


def _make_ecommerce_df(n: int = 80) -> pd.DataFrame:
    rng = np.random.default_rng(7)
    return pd.DataFrame(
        {
            "customer_id": [f"NC{i:05d}" for i in range(1, n + 1)],
            "customer_name": [f"Shopper {i}" for i in range(1, n + 1)],
            "city": rng.choice(["Mumbai", "Delhi", "Bengaluru", "Pune"], size=n),
            "membership_type": rng.choice(["Regular", "Silver", "Gold", "Platinum"], size=n),
            "signup_date": pd.date_range("2023-01-01", periods=n, freq="7D").strftime("%Y-%m-%d"),
            "last_purchase_date": "2025-12-15",
            "total_orders": rng.integers(1, 25, size=n),
            "total_spend_inr": [f"₹{v:,.2f}" for v in rng.uniform(1500, 45000, size=n)],
            "average_order_value_inr": [f"₹{v:,.2f}" for v in rng.uniform(400, 4500, size=n)],
            "days_since_last_purchase": rng.integers(1, 180, size=n),
            "website_visits_last_30d": rng.integers(0, 15, size=n),
            "cart_abandonment_rate": np.round(rng.uniform(0.05, 0.75, size=n), 3),
            "preferred_category": rng.choice(["Womenswear", "Menswear", "Footwear", "Ethnicwear"], size=n),
        }
    )


def test_ecommerce_unlabeled_inr_no_telecom_leakage():
    df_ecom = _make_ecommerce_df(80)
    eng = RetentionIQEngine(org_id=9901)
    ov = eng.load_custom_csv(df_ecom, "newclothings_customers.csv", industry="Auto")

    assert ov["industry"] == "E-commerce"
    assert ov["currency"]["code"] == "INR"
    assert ov["currency"]["symbol"] == "₹"
    assert ov["has_ground_truth"] is False
    assert "supervised_churn_prediction" in ov["dataset_profile"]["unavailable_capabilities"]
    assert "customer_segmentation" in ov["dataset_profile"]["available_capabilities"]

    custs = eng.get_customers(page=1, page_size=5)["items"]
    assert len(custs) == 5
    first = custs[0]
    assert "InternetService" not in first
    assert "Fiber optic" not in str(first)
    assert "OnlineSecurity" not in first
    assert "preferred_category" in first["raw_attributes"]
    assert "total_orders" in first["raw_attributes"]


def test_banking_labeled_dynamic_training_no_telecom_leakage():
    rng = np.random.default_rng(11)
    n = 120
    bal = rng.uniform(1000, 120000, size=n)
    tx = rng.integers(1, 60, size=n)
    closed = ((bal < 25000) & (tx < 15)).astype(int)
    # Ensure both classes exist with >= 5 samples
    closed[:15] = 1
    closed[15:30] = 0
    df_bank = pd.DataFrame(
        {
            "client_id": [f"BK-{i:04d}" for i in range(n)],
            "account_type": rng.choice(["Savings", "Checking", "Wealth"], size=n),
            "account_balance": np.round(bal, 2),
            "transaction_frequency": tx,
            "num_of_products": rng.integers(1, 5, size=n),
            "account_months": rng.integers(3, 120, size=n),
            "closed_account": closed,
        }
    )
    eng = RetentionIQEngine(org_id=9902)
    ov = eng.load_custom_csv(df_bank, "retail_banking.csv", industry="Auto")

    assert ov["industry"] == "Banking"
    assert ov["has_ground_truth"] is True
    assert len(ov["available_models"]) >= 3
    cust = eng.get_customers(page=1, page_size=5)["items"][0]
    assert "InternetService" not in cust
    assert "account_balance" in cust["raw_attributes"]


def test_edtech_and_unknown_industry_profiling():
    df_ed = pd.DataFrame(
        {
            "student_id": [f"STU-{i}" for i in range(30)],
            "course": ["Data Science"] * 15 + ["Web Dev"] * 15,
            "learning_sessions": list(range(1, 31)),
            "completion_rate": [0.5] * 30,
        }
    )
    p_ed = build_dataset_profile(df_ed, make_dataset_id("ed.csv", 30, list(df_ed.columns)), 9903, "ed.csv")
    assert p_ed["industry"] == "EdTech"

    df_unknown = pd.DataFrame(
        {
            "entity_ref": [f"X-{i}" for i in range(30)],
            "alpha_metric": list(range(30)),
            "beta_metric": [i * 2.5 for i in range(30)],
        }
    )
    p_unk = build_dataset_profile(df_unknown, make_dataset_id("unk.csv", 30, list(df_unknown.columns)), 9904, "unk.csv")
    assert p_unk["industry"] == "Unknown"


def test_agent_workflow_grounded_in_ecommerce_context():
    rec = {
        "customerID": "NC00001",
        "churn_probability": 0.62,
        "estimated_clv": 15000.0,
        "revenue_at_risk": 9300.0,
        "segment_name": "High-Spend Segment",
        "is_anomaly": 0,
        "raw_attributes": {
            "customer_name": "Aditya Malhotra",
            "preferred_category": "Womenswear",
            "membership_type": "Silver",
            "days_since_last_purchase": 65,
            "cart_abandonment_rate": 0.45,
        },
    }
    out = run_retention_agent_workflow(
        rec,
        industry="E-commerce",
        top_drivers=["days_since_last_purchase: 65"],
        org_id=9901,
        dataset_id="ds-ecom-01",
        currency_symbol="₹",
    )
    assert "Womenswear" in out["recommended_strategy"] or "Womenswear" in out["draft_message"]
    assert "Fiber optic" not in out["recommended_strategy"]
    assert "Online Security" not in out["draft_message"]
    assert "₹" in out["risk_summary"]


def test_dynamic_simulator_and_manual_remap():
    rng = np.random.default_rng(21)
    n = 100
    bal = rng.uniform(5000, 150000, size=n)
    tx = rng.integers(1, 50, size=n)
    attrited = ((bal < 35000) & (tx < 20)).astype(int)
    attrited[:15] = 1
    attrited[15:30] = 0
    df = pd.DataFrame(
        {
            "cust_ref": [f"BNK-{i:03d}" for i in range(n)],
            "acct_tier": rng.choice(["Basic", "Gold", "Premier"], size=n),
            "acct_bal": np.round(bal, 2),
            "tx_cnt": tx,
            "left_bank": attrited,
        }
    )
    eng = RetentionIQEngine(org_id=9905)
    # Initial load without manual mapping: 'left_bank' isn't a known alias so it starts unlabeled
    ov1 = eng.load_custom_csv(df, "custom_bank.csv", industry="Auto")
    assert ov1["has_ground_truth"] is False
    assert eng.get_simulator_schema()["mode"] == "unavailable"

    # Now apply manual column-mapping override
    ov2 = eng.remap_active_dataset(
        industry="Banking",
        manual_mapping={
            "customer_id": "cust_ref",
            "target_churn": "left_bank",
            "monetary_total": "acct_bal",
            "frequency_orders": "tx_cnt",
            "tier_or_contract": "acct_tier",
        },
    )
    assert ov2["industry"] == "Banking"
    assert ov2["has_ground_truth"] is True

    sim_schema = eng.get_simulator_schema()
    assert sim_schema["available"] is True
    assert sim_schema["mode"] == "dynamic"
    field_names = [f["name"] for f in sim_schema["fields"]]
    assert "acct_bal" in field_names
    assert "tx_cnt" in field_names
    assert "acct_tier" in field_names

    pred = eng.predict_dynamic(
        {"acct_bal": 12000.0, "tx_cnt": 5, "acct_tier": "Basic"},
    )
    assert 0.0 <= pred["churn_probability"] <= 1.0
    assert len(pred["all_model_probabilities"]) >= 3
    assert len(pred["shap_drivers"]) >= 1

