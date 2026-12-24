from __future__ import annotations

import json
from pathlib import Path
from typing import Any, Dict, List, Optional

import mlflow
import numpy as np
import pandas as pd
from sqlalchemy import desc, select
from sqlalchemy.orm import Session

from backend.config import ARTIFACTS_DIR, BASE_DIR
from backend.db_models import ModelRegistryRecord
from backend.observability import logger, metrics_collector

MLFLOW_DIR = BASE_DIR / "mlruns"
mlflow.set_tracking_uri(MLFLOW_DIR.as_uri())


def compute_psi(expected: np.ndarray, actual: np.ndarray, bins: int = 10) -> float:
    """Compute Population Stability Index (PSI) for numeric feature or prediction drift."""
    exp = np.asarray(expected, dtype=float)
    act = np.asarray(actual, dtype=float)
    if len(exp) < 10 or len(act) < 10:
        return 0.0

    quantiles = np.linspace(0.0, 1.0, bins + 1)
    edges = np.unique(np.quantile(exp, quantiles))
    if len(edges) < 3:
        return 0.0

    edges[0] = -np.inf
    edges[-1] = np.inf
    exp_counts, _ = np.histogram(exp, bins=edges)
    act_counts, _ = np.histogram(act, bins=edges)

    exp_pct = np.clip(exp_counts / max(1, len(exp)), 1e-4, 1.0)
    act_pct = np.clip(act_counts / max(1, len(act)), 1e-4, 1.0)
    psi = float(np.sum((act_pct - exp_pct) * np.log(act_pct / exp_pct)))
    return round(max(0.0, psi), 4)


def log_training_to_mlflow(
    org_id: int,
    industry: str,
    champion_model: str,
    test_evaluations: Dict[str, Dict[str, Any]],
    sample_size: int,
) -> str:
    """Record training run metadata and evaluation metrics in MLflow."""
    try:
        mlflow.set_experiment(f"retentioniq-org-{org_id}")
        with mlflow.start_run(run_name=f"{industry}-{champion_model}") as run:
            mlflow.log_params(
                {
                    "org_id": org_id,
                    "industry": industry,
                    "champion_model": champion_model,
                    "sample_size": sample_size,
                }
            )
            best_m = test_evaluations.get(champion_model, {})
            for k in ("roc_auc", "pr_auc", "brier_score", "balanced_accuracy"):
                if k in best_m:
                    mlflow.log_metric(k, float(best_m[k]))
            return run.info.run_id
    except Exception as exc:
        logger.warning("mlflow_log_skipped", extra={"extra_fields": {"reason": str(exc)}})
        return ""


def register_model_version(
    db: Session,
    org_id: int,
    model_name: str,
    industry: str,
    metrics: Dict[str, Any],
    stage: str = "challenger",
    mlflow_run_id: str = "",
    artifact_path: str = "",
    user_id: Optional[int] = None,
) -> ModelRegistryRecord:
    latest = db.execute(
        select(ModelRegistryRecord)
        .where(ModelRegistryRecord.org_id == org_id)
        .order_by(desc(ModelRegistryRecord.version))
        .limit(1)
    ).scalar_one_or_none()
    next_ver = (latest.version + 1) if latest else 1

    if stage == "champion":
        current_champs = db.execute(
            select(ModelRegistryRecord).where(
                ModelRegistryRecord.org_id == org_id,
                ModelRegistryRecord.stage == "champion",
            )
        ).scalars().all()
        for ch in current_champs:
            ch.stage = "archived"

    rec = ModelRegistryRecord(
        org_id=org_id,
        model_name=model_name,
        version=next_ver,
        stage=stage,
        industry=industry,
        metrics_json=json.dumps(metrics),
        mlflow_run_id=mlflow_run_id,
        artifact_path=artifact_path or str(ARTIFACTS_DIR / f"org_{org_id}_v{next_ver}.joblib"),
        approved_by_user_id=user_id,
    )
    db.add(rec)
    db.commit()
    db.refresh(rec)
    return rec


def promote_or_rollback_model(
    db: Session, org_id: int, version_id: int, user_id: int
) -> Optional[ModelRegistryRecord]:
    target = db.execute(
        select(ModelRegistryRecord).where(
            ModelRegistryRecord.id == version_id,
            ModelRegistryRecord.org_id == org_id,
        )
    ).scalar_one_or_none()
    if target is None:
        return None

    existing_champs = db.execute(
        select(ModelRegistryRecord).where(
            ModelRegistryRecord.org_id == org_id,
            ModelRegistryRecord.stage == "champion",
        )
    ).scalars().all()
    for ch in existing_champs:
        ch.stage = "archived"

    target.stage = "champion"
    target.approved_by_user_id = user_id
    db.commit()
    db.refresh(target)
    return target


def compute_monitoring_report(
    baseline_df: pd.DataFrame,
    current_df: pd.DataFrame,
    baseline_probs: np.ndarray,
    current_probs: np.ndarray,
    data_quality: Dict[str, Any],
) -> Dict[str, Any]:
    """Compute feature drift (PSI), prediction drift, quality degradation, and latency telemetry."""
    monitored_cols = ["tenure", "MonthlyCharges", "TotalCharges", "security_services_count"]
    feature_drift: Dict[str, Dict[str, Any]] = {}
    max_psi = 0.0
    for col in monitored_cols:
        if col in baseline_df.columns and col in current_df.columns:
            psi = compute_psi(
                pd.to_numeric(baseline_df[col], errors="coerce").fillna(0).to_numpy(),
                pd.to_numeric(current_df[col], errors="coerce").fillna(0).to_numpy(),
            )
            max_psi = max(max_psi, psi)
            status = "stable" if psi < 0.1 else "moderate_drift" if psi < 0.25 else "significant_drift"
            feature_drift[col] = {"psi": psi, "status": status}

    pred_psi = compute_psi(baseline_probs, current_probs)
    pred_status = "stable" if pred_psi < 0.1 else "moderate_drift" if pred_psi < 0.25 else "significant_drift"

    return {
        "feature_drift": feature_drift,
        "max_feature_psi": max_psi,
        "prediction_drift": {
            "psi": pred_psi,
            "status": pred_status,
            "baseline_mean_prob": round(float(np.mean(baseline_probs)), 4),
            "current_mean_prob": round(float(np.mean(current_probs)), 4),
        },
        "data_quality": {
            "missing_imputed": int(data_quality.get("missing_imputed", 0)),
            "duplicates_removed": int(data_quality.get("duplicates_removed", 0)),
            "degradation_alert": int(data_quality.get("missing_imputed", 0)) > 50,
        },
        "telemetry": metrics_collector.snapshot(),
    }
