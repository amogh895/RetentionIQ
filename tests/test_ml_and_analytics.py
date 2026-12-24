from __future__ import annotations

import numpy as np
import pandas as pd
from fastapi.testclient import TestClient

from backend.adapters import SUPPORTED_INDUSTRIES, adapt_industry_dataframe, generate_industry_sample_csv
from backend.analytics_engine import compute_genuine_uplift_evaluation
from backend.dl_model import PyTorchChurnClassifier
from backend.main import app


def test_all_five_industry_adapters():
    for ind in SUPPORTED_INDUSTRIES:
        df = generate_industry_sample_csv(industry=ind, n_rows=60, seed=42)
        adapted, report = adapt_industry_dataframe(df, industry=ind)
        assert report["industry"] == ind
        assert report["clean_rows"] == 60
        assert "compatibility_note" in report
        assert set(["tenure", "Contract", "PaymentMethod", "MonthlyCharges"]).issubset(adapted.columns)


def test_pytorch_reproducibility_and_early_stopping():
    rng = np.random.default_rng(42)
    X = rng.normal(0, 1, size=(120, 10)).astype(np.float32)
    y = (X[:, 0] + 0.5 * X[:, 1] > 0).astype(int)

    clf1 = PyTorchChurnClassifier(epochs=10, batch_size=32, random_state=42).fit(X, y)
    clf2 = PyTorchChurnClassifier(epochs=10, batch_size=32, random_state=42).fit(X, y)
    p1 = clf1.predict_proba(X)[:, 1]
    p2 = clf2.predict_proba(X)[:, 1]
    assert np.allclose(p1, p2, atol=1e-5)
    assert clf1.best_val_loss_ < float("inf")


def test_genuine_uplift_qini_and_auuc():
    df = generate_industry_sample_csv("Telecom", n_rows=180, seed=7)
    df["churn_label"] = (df["Churn"] == "Yes").astype(int)
    rng = np.random.default_rng(7)
    X_trans = rng.normal(0, 1, size=(180, 8))
    probs = np.clip(0.2 + 0.5 * (df["Contract"] == "Month-to-month").to_numpy(), 0.05, 0.95)
    res = compute_genuine_uplift_evaluation(df, X_trans, probs)
    assert "qini_coefficient" in res
    assert "auuc" in res
    assert len(res["uplift_curve"]) == 10


def test_controlled_retraining_and_monitoring():
    with TestClient(app) as client:
        login = client.post(
            "/api/v1/auth/login",
            json={"email": "admin@retentioniq.ai", "password": "RetentionIQ!2026"},
        ).json()
        hdr = {"Authorization": f"Bearer {login['access_token']}"}

        mon = client.get("/api/v1/mlops/monitoring", headers=hdr)
        assert mon.status_code == 200
        assert "max_feature_psi" in mon.json()
        assert "prediction_drift" in mon.json()

        reg = client.get("/api/v1/mlops/registry", headers=hdr)
        assert reg.status_code == 200
        assert len(reg.json()) >= 1
