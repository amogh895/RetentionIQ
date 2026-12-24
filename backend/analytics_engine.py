from __future__ import annotations

from typing import Any, Dict, List, Tuple

import numpy as np
import pandas as pd
from sklearn.cluster import KMeans
from sklearn.decomposition import PCA
from sklearn.ensemble import IsolationForest
from sklearn.preprocessing import StandardScaler

from backend.dl_model import PyTorchAutoencoderDetector

UNSUPERVISED_COLS = [
    "tenure",
    "MonthlyCharges",
    "TotalCharges",
    "security_services_count",
    "total_add_on_services",
    "monthly_to_total_ratio",
]


def _assign_segment_names(centroids_df: pd.DataFrame) -> Dict[int, str]:
    """Assign intuitive business persona names to K-Means clusters based on centroid metrics."""
    remaining = list(centroids_df.index)
    mapping: Dict[int, str] = {}

    # 1. Highest tenure -> High-Value Loyalists
    loyalist_id = int(centroids_df.loc[remaining, "tenure"].idxmax())
    mapping[loyalist_id] = "High-Value Loyalists"
    remaining.remove(loyalist_id)

    # 2. Lowest tenure -> New & Vulnerable Accounts
    if remaining:
        new_id = int(centroids_df.loc[remaining, "tenure"].idxmin())
        mapping[new_id] = "New & Vulnerable"
        remaining.remove(new_id)

    # 3. Highest monthly charges among remaining -> Price-Sensitive High Spenders
    if remaining:
        high_spend_id = int(centroids_df.loc[remaining, "MonthlyCharges"].idxmax())
        mapping[high_spend_id] = "Price-Sensitive High Spenders"
        remaining.remove(high_spend_id)

    # 4. Remaining -> Core Value Subscribers
    for cid in remaining:
        mapping[int(cid)] = "Core Value Subscribers"

    return mapping


def compute_unsupervised_and_clv(
    df: pd.DataFrame,
    X_trans: np.ndarray,
    proba: np.ndarray,
    is_custom: bool = False,
) -> Tuple[pd.DataFrame, Dict[str, Any]]:
    """Run K-Means clustering, PCA projection, Isolation Forest, PyTorch Autoencoder, and CLV/Uplift."""
    work = df.copy().reset_index(drop=True)
    work["active_prob"] = proba

    # 1. Unsupervised Behavioral Segmentation (K-Means + PCA)
    scaler = StandardScaler()
    X_unsup = scaler.fit_transform(work[UNSUPERVISED_COLS].astype(float))

    n_clusters = min(4, max(2, len(work) // 20))
    kmeans = KMeans(n_clusters=n_clusters, random_state=42, n_init=10)
    clusters = kmeans.fit_predict(X_unsup)

    centroids_df = work.assign(cluster=clusters).groupby("cluster")[UNSUPERVISED_COLS].mean()
    cluster_names = _assign_segment_names(centroids_df)
    work["segment_name"] = [cluster_names[int(c)] for c in clusters]

    pca = PCA(n_components=2, random_state=42)
    coords = pca.fit_transform(X_unsup)
    work["pca_x"] = np.round(coords[:, 0], 3)
    work["pca_y"] = np.round(coords[:, 1], 3)

    # 2. Anomaly Detection Ensemble (Isolation Forest + PyTorch Autoencoder)
    iso = IsolationForest(contamination=0.05, random_state=42, n_jobs=1)
    iso_pred = iso.fit_predict(X_unsup)  # -1 = anomaly

    ae = PyTorchAutoencoderDetector(latent_dim=6, epochs=12 if is_custom else 16, batch_size=512, random_state=42)
    ae.fit(X_trans)
    ae_scores, ae_flags = ae.anomaly_flags(X_trans)

    work["anomaly_score"] = np.round(ae_scores, 3)
    work["is_anomaly"] = ((iso_pred == -1) | (ae_flags == 1)).astype(int)

    # 3. Customer Lifetime Value (CLV) & Revenue at Risk (24-month horizon)
    contract_horizon = np.where(
        work["Contract"] == "Two year",
        24.0,
        np.where(work["Contract"] == "One year", 16.0, 12.0),
    )
    expected_retained_months = contract_horizon * (1.0 - 0.65 * work["active_prob"])
    work["estimated_clv"] = np.round(work["MonthlyCharges"].astype(float) * expected_retained_months, 2)
    work["revenue_at_risk"] = np.round(work["estimated_clv"] * work["active_prob"], 2)

    # 4. Uplift / Intervention Actionability Quadrant
    median_clv = float(work["estimated_clv"].median())
    uplift_labels: List[str] = []
    for p, clv in zip(work["active_prob"], work["estimated_clv"]):
        if p < 0.25:
            uplift_labels.append("Organic Loyal (No Offer Needed)")
        elif p >= 0.72 and clv >= median_clv:
            uplift_labels.append("Urgent VIP Save")
        elif p >= 0.25 and clv >= median_clv:
            uplift_labels.append("High-Priority Persuadable")
        else:
            uplift_labels.append("Automated Digital Nudge")
    work["uplift_tier"] = uplift_labels

    # Build summary payloads for UI
    seg_summary = []
    for seg_name, grp in work.groupby("segment_name"):
        seg_summary.append(
            {
                "segment": seg_name,
                "customers": int(len(grp)),
                "avg_churn_risk_pct": round(float(grp["active_prob"].mean()) * 100.0, 1),
                "avg_monthly_bill": round(float(grp["MonthlyCharges"].mean()), 2),
                "avg_tenure_months": round(float(grp["tenure"].mean()), 1),
                "total_revenue_at_risk": round(float(grp["revenue_at_risk"].sum()), 2),
                "anomaly_count": int(grp["is_anomaly"].sum()),
            }
        )
    seg_summary.sort(key=lambda x: x["total_revenue_at_risk"], reverse=True)

    # Sample up to 240 points for 2D cluster map visualization
    sample_n = min(240, len(work))
    sample_df = work.sample(n=sample_n, random_state=42)
    cluster_points = [
        {
            "customerID": str(r["customerID"]),
            "x": float(r["pca_x"]),
            "y": float(r["pca_y"]),
            "segment": str(r["segment_name"]),
            "risk_pct": round(float(r["active_prob"]) * 100.0, 1),
            "is_anomaly": int(r["is_anomaly"]),
        }
        for _, r in sample_df.iterrows()
    ]

    uplift_summary = []
    for u_name, grp in work.groupby("uplift_tier"):
        uplift_summary.append(
            {
                "tier": u_name,
                "customers": int(len(grp)),
                "revenue_at_risk": round(float(grp["revenue_at_risk"].sum()), 2),
                "avg_clv": round(float(grp["estimated_clv"].mean()), 2),
            }
        )

    analytics_payload = {
        "segments": seg_summary,
        "cluster_scatter": cluster_points,
        "anomaly_summary": {
            "total_anomalies": int(work["is_anomaly"].sum()),
            "anomaly_rate_pct": round(float(work["is_anomaly"].mean()) * 100.0, 1),
            "avg_anomaly_churn_pct": round(
                float(work[work["is_anomaly"] == 1]["active_prob"].mean()) * 100.0, 1
            )
            if (work["is_anomaly"] == 1).any()
            else 0.0,
        },
        "clv_summary": {
            "total_clv": round(float(work["estimated_clv"].sum()), 2),
            "total_revenue_at_risk": round(float(work["revenue_at_risk"].sum()), 2),
            "avg_clv": round(float(work["estimated_clv"].mean()), 2),
            "high_value_at_risk_count": int(
                ((work["active_prob"] >= 0.45) & (work["estimated_clv"] >= median_clv)).sum()
            ),
        },
        "uplift_summary": uplift_summary,
        "survival_curves": compute_kaplan_meier_survival(work),
    }
    return work, analytics_payload


def compute_kaplan_meier_survival(df: pd.DataFrame) -> Dict[str, Any]:
    """Compute exact Kaplan-Meier customer retention survival curves S(t) by Contract Length."""
    time_grid = list(range(0, 73, 6))
    curves: Dict[str, List[Dict[str, float]]] = {}
    median_stay: Dict[str, float] = {}

    for contract_name in ["Month-to-month", "One year", "Two year"]:
        sub = df[df["Contract"] == contract_name]
        if len(sub) < 5:
            curves[contract_name] = [{"month": float(t), "survival_pct": 100.0} for t in time_grid]
            median_stay[contract_name] = 72.0
            continue

        times = sub["tenure"].to_numpy(dtype=float)
        events = sub["churn_label"].to_numpy(dtype=int)

        unique_t = np.sort(np.unique(times))
        s = 1.0
        km_times = [0.0]
        km_vals = [1.0]
        for t in unique_t:
            if t <= 0:
                continue
            at_risk = int(np.sum(times >= t))
            d_i = int(np.sum((times == t) & (events == 1)))
            if at_risk > 0 and d_i > 0:
                s = s * (1.0 - d_i / at_risk)
            km_times.append(float(t))
            km_vals.append(float(s))

        # Interpolate onto 6-month grid
        sampled: List[Dict[str, float]] = []
        for g in time_grid:
            idx = max(0, np.searchsorted(km_times, g, side="right") - 1)
            sampled.append({"month": float(g), "survival_pct": round(km_vals[idx] * 100.0, 1)})
        curves[contract_name] = sampled

        below_half = [t for t, v in zip(km_times, km_vals) if v <= 0.5]
        median_stay[contract_name] = round(float(below_half[0]), 1) if below_half else 72.0

    return {"curves": curves, "median_retention_months": median_stay}
