from __future__ import annotations

import os
from pathlib import Path

os.environ.setdefault("LOKY_MAX_CPU_COUNT", "4")

import json
import math
from typing import Any, Dict, List, Optional, Tuple

import joblib
import numpy as np
import pandas as pd
import shap
from lightgbm import LGBMClassifier
from scipy import stats
from sklearn.calibration import calibration_curve
from sklearn.compose import ColumnTransformer
from sklearn.ensemble import RandomForestClassifier
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import (
    average_precision_score,
    balanced_accuracy_score,
    brier_score_loss,
    confusion_matrix,
    roc_auc_score,
    roc_curve,
)
from sklearn.model_selection import StratifiedKFold, cross_validate, train_test_split
from sklearn.preprocessing import OneHotEncoder, StandardScaler
from xgboost import XGBClassifier

from backend.adapters import SUPPORTED_INDUSTRIES, adapt_industry_dataframe, generate_industry_sample_csv
from backend.analytics_engine import compute_unsupervised_and_clv
from backend.dataset_normalizer import compute_rfm_scores, merge_related_datasets
from backend.dataset_profiler import (
    build_dataset_profile,
    clean_numeric_series,
    detect_file_relationships,
    make_dataset_id,
    validate_target_column,
)
from backend.config import (
    ARTIFACTS_DIR,
    BUNDLE_PATH,
    CAT_FEATURES,
    CLEAN_DATA_PATH,
    FEATURE_LABELS,
    FEATURES,
    METRICS_JSON_PATH,
    NUM_FEATURES,
)
from backend.dl_model import PyTorchChurnClassifier
from backend.mlops import compute_monitoring_report, log_training_to_mlflow
from backend.observability import metrics_collector
from backend.schemas import (
    CustomerInput,
    PredictionResponse,
    ShapContribution,
    SimulationPoint,
    SimulationRequest,
    SimulationResponse,
)

REQUIRED_INPUT_COLS = [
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
]

DL_MODEL_NAME = "Deep Learning (PyTorch)"


def engineer_features(df: pd.DataFrame) -> pd.DataFrame:
    """Clean raw/input Telco records and compute derived RetentionIQ features."""
    out = df.copy()

    if "customerID" not in out.columns:
        out["customerID"] = [f"CUST-{i+1:04d}" for i in range(len(out))]

    if "TotalCharges_is_blank" not in out.columns:
        if "TotalCharges" in out.columns:
            raw_tc = out["TotalCharges"]
            is_space = raw_tc.astype(str).str.strip() == ""
            is_zero_tenure = pd.to_numeric(out["tenure"], errors="coerce").fillna(0) == 0
            out["TotalCharges_is_blank"] = (is_space | (raw_tc.isna() & is_zero_tenure)).astype(int)
        else:
            out["TotalCharges_is_blank"] = (pd.to_numeric(out["tenure"], errors="coerce").fillna(0) == 0).astype(int)

    if "TotalCharges" not in out.columns:
        out["TotalCharges"] = (
            pd.to_numeric(out["MonthlyCharges"], errors="coerce").fillna(0.0)
            * pd.to_numeric(out["tenure"], errors="coerce").fillna(0.0)
        )
    else:
        raw_tc = out["TotalCharges"]
        tc_clean = raw_tc.where(~raw_tc.astype(str).str.strip().isin(["", "nan", "None"]), np.nan)
        tc_num = pd.to_numeric(tc_clean, errors="coerce")
        fallback = (
            pd.to_numeric(out["MonthlyCharges"], errors="coerce").fillna(0.0)
            * pd.to_numeric(out["tenure"], errors="coerce").fillna(0.0)
        )
        is_explicit_blank = raw_tc.astype(str).str.strip() == ""
        out["TotalCharges"] = np.where(is_explicit_blank, 0.0, tc_num.fillna(fallback)).astype(float)

    out["tenure"] = pd.to_numeric(out["tenure"], errors="coerce").fillna(0).astype(int)
    out["MonthlyCharges"] = pd.to_numeric(out["MonthlyCharges"], errors="coerce").fillna(0.0).astype(float)
    out["SeniorCitizen"] = pd.to_numeric(out["SeniorCitizen"], errors="coerce").fillna(0).astype(int)

    security_cols = ["OnlineSecurity", "OnlineBackup", "DeviceProtection", "TechSupport"]
    streaming_cols = ["StreamingTV", "StreamingMovies"]

    out["security_services_count"] = (out[security_cols] == "Yes").sum(axis=1).astype(int)
    out["streaming_services_count"] = (out[streaming_cols] == "Yes").sum(axis=1).astype(int)
    out["total_add_on_services"] = (out["security_services_count"] + out["streaming_services_count"]).astype(int)
    out["monthly_to_total_ratio"] = (out["MonthlyCharges"] / (out["TotalCharges"] + 1.0)).round(4)
    out["month_to_month_electronic_check"] = (
        (out["Contract"] == "Month-to-month") & (out["PaymentMethod"] == "Electronic check")
    ).astype(int)

    if "churn_label" not in out.columns and "Churn" in out.columns:
        churn_str = out["Churn"].astype(str).str.strip().str.lower()
        out["churn_label"] = churn_str.isin(["yes", "1", "true"]).astype(int)
    elif "churn_label" in out.columns:
        out["churn_label"] = pd.to_numeric(out["churn_label"], errors="coerce").fillna(0).astype(int)

    return out


def compute_statistical_tests(df: pd.DataFrame, target_col: str = "churn_label") -> Dict[str, Any]:
    """Compute contract, tenure, and billing comparisons for the active dataset."""
    if target_col not in df.columns or df[target_col].nunique() < 2:
        return {}

    is_m2m = (df["Contract"] == "Month-to-month").astype(int)
    tbl_m2m = pd.crosstab(is_m2m, df[target_col])
    a = float(tbl_m2m.get(1, {}).get(1, 0))
    b = float(tbl_m2m.get(0, {}).get(1, 0))
    c = float(tbl_m2m.get(1, {}).get(0, 0))
    d = float(tbl_m2m.get(0, {}).get(0, 0))
    if min(a, b, c, d) == 0:
        a, b, c, d = a + 0.5, b + 0.5, c + 0.5, d + 0.5

    chi2_m2m, p_m2m, _, _ = stats.chi2_contingency([[d, c], [b, a]])
    or_m2m = (a * d) / (b * c)
    se_or = math.sqrt(1 / a + 1 / b + 1 / c + 1 / d)
    ci_lower_m2m = math.exp(math.log(or_m2m) - 1.96 * se_or)
    ci_upper_m2m = math.exp(math.log(or_m2m) + 1.96 * se_or)

    retained_tenure = df[df[target_col] == 0]["tenure"]
    churn_tenure = df[df[target_col] == 1]["tenure"]
    u_tenure, p_tenure = stats.mannwhitneyu(retained_tenure, churn_tenure, alternative="two-sided")
    rank_bis_tenure = 1 - (2 * u_tenure) / (len(retained_tenure) * len(churn_tenure))

    retained_mc = df[df[target_col] == 0]["MonthlyCharges"]
    churn_mc = df[df[target_col] == 1]["MonthlyCharges"]
    u_mc, p_mc = stats.mannwhitneyu(retained_mc, churn_mc, alternative="two-sided")
    rank_bis_mc = 1 - (2 * u_mc) / (len(retained_mc) * len(churn_mc))

    return {
        "contract_test": {
            "chi2": float(chi2_m2m),
            "p_value": float(p_m2m),
            "odds_ratio": float(or_m2m),
            "ci_95": [float(ci_lower_m2m), float(ci_upper_m2m)],
            "m2m_churn_rate": float(a / (a + b)),
            "long_term_churn_rate": float(c / (c + d)),
        },
        "tenure_test": {
            "u_stat": float(u_tenure),
            "p_value": float(p_tenure),
            "rank_biserial_effect": float(rank_bis_tenure),
            "median_retained": float(retained_tenure.median()),
            "median_churn": float(churn_tenure.median()),
        },
        "monthly_charges_test": {
            "u_stat": float(u_mc),
            "p_value": float(p_mc),
            "rank_biserial_effect": float(rank_bis_mc),
            "median_retained": float(retained_mc.median()),
            "median_churn": float(churn_mc.median()),
        },
    }


def compute_decile_summary(y_true: np.ndarray, proba: np.ndarray) -> List[Dict[str, Any]]:
    """Rank observations by predicted churn probability into deciles and compute cumulative capture."""
    tmp = pd.DataFrame({"actual": y_true.astype(float), "pred_proba": proba.astype(float)})
    tmp = tmp.sort_values("pred_proba", ascending=False).reset_index(drop=True)
    n_bins = min(10, len(tmp))
    labels = [f"D{i}" for i in range(1, n_bins + 1)]
    tmp["decile"] = pd.qcut(tmp.index, q=n_bins, labels=labels).astype(str)

    baseline_rate = float(tmp["actual"].mean()) or 1e-6
    total_churners = float(tmp["actual"].sum()) or 1e-6
    cum_churners = 0.0
    rows: List[Dict[str, Any]] = []
    for idx_d, d in enumerate(labels):
        d_data = tmp[tmp["decile"] == d]
        n_cust = len(d_data)
        d_churners = float(d_data["actual"].sum())
        d_rate = d_churners / max(1, n_cust)
        cum_churners += d_churners
        rows.append(
            {
                "decile": d,
                "customers": int(n_cust),
                "churners": int(round(d_churners)),
                "churn_rate": float(d_rate),
                "capture_pct": float(d_churners / total_churners),
                "lift": float(d_rate / baseline_rate),
                "cum_churners": int(round(cum_churners)),
                "cum_gains_pct": float((cum_churners / total_churners) * 100.0),
                "cum_customers_pct": float(((idx_d + 1) / n_bins) * 100.0),
            }
        )
    return rows


def _select_best_model(test_eval: Dict[str, Dict[str, Any]]) -> str:
    """Select the single top-performing model using holdout ranking accuracy with calibration tie-break."""
    def _rank_key(item: Tuple[str, Dict[str, Any]]) -> Tuple[float, float, float]:
        _, metrics = item
        return (
            round(float(metrics["roc_auc"]), 4),
            round(float(metrics["pr_auc"]), 4),
            -round(float(metrics["brier_score"]), 4),
        )

    best_name, _ = max(test_eval.items(), key=_rank_key)
    return best_name


def _build_feature_group_map(preprocessor: ColumnTransformer) -> List[Tuple[str, List[int]]]:
    """Map transformed feature matrix column indices back to original feature names dynamically."""
    groups: List[Tuple[str, List[int]]] = []
    idx = 0
    for name, trans, cols in getattr(preprocessor, "transformers_", []):
        if trans == "drop" or not cols:
            continue
        if name == "num":
            for feat in cols:
                groups.append((str(feat), [idx]))
                idx += 1
        elif name == "cat" and hasattr(trans, "categories_"):
            for i, feat in enumerate(cols):
                if i >= len(trans.categories_):
                    break
                n_cats = len(trans.categories_[i])
                has_drop = getattr(trans, "drop_idx_", None) is not None and trans.drop_idx_[i] is not None
                width = n_cats - (1 if has_drop else 0)
                col_indices = list(range(idx, idx + width))
                groups.append((str(feat), col_indices))
                idx += width
    return groups


def _extract_positive_shap(raw_shap: Any, expected_value: Any) -> Tuple[np.ndarray, float]:
    """Normalize SHAP output across TreeExplainer versions into (2D positive array, scalar base value)."""
    if isinstance(raw_shap, list):
        sv = np.asarray(raw_shap[1], dtype=float)
    else:
        arr = np.asarray(raw_shap, dtype=float)
        if arr.ndim == 3:
            sv = arr[:, :, 1]
        else:
            sv = arr

    if isinstance(expected_value, (list, tuple, np.ndarray)):
        ev_arr = np.asarray(expected_value, dtype=float).ravel()
        base_val = float(ev_arr[1] if len(ev_arr) > 1 else ev_arr[0])
    else:
        base_val = float(expected_value)
    return sv, base_val


class RetentionIQEngine:
    """Tenant-scoped Deep Learning + ML inference, explainability, monitoring, and planning engine."""

    def __init__(self, org_id: int = 1) -> None:
        self.org_id = org_id
        self.bundle: Dict[str, Any] = {}
        self.challenger_bundle: Optional[Dict[str, Any]] = None
        self.baseline_holdout_df: Optional[pd.DataFrame] = None
        self.baseline_probs: Optional[np.ndarray] = None
        self.explainers: Dict[str, Any] = {}
        self.feature_groups: List[Tuple[str, List[int]]] = []
        self._load_or_train_default()

    def _org_bundle_path(self) -> Path:
        if self.org_id == 1:
            return BUNDLE_PATH
        return ARTIFACTS_DIR / f"retentioniq_org_{self.org_id}.joblib"

    def _empty_bundle(self, industry: str = "Telecom") -> Dict[str, Any]:
        return {
            "is_empty": True,
            "is_custom_dataset": False,
            "has_ground_truth": False,
            "dataset_name": "No Dataset Uploaded",
            "industry": industry,
            "currency": {"code": "USD", "symbol": "$"},
            "data_quality": {"industry": industry, "currency": {"code": "USD", "symbol": "$"}, "clean_rows": 0},
            "holdout_df": pd.DataFrame(columns=["customerID", "pred_proba", "segment_name", "revenue_at_risk"]),
            "models": {},
            "best_model": "Awaiting Data",
            "best_model_accuracy_pct": 0.0,
            "test_evaluations": {},
            "analytics": {
                "segments": [],
                "cluster_scatter": [],
                "anomaly_summary": {"total_anomalies": 0, "anomaly_rate_pct": 0.0, "avg_anomaly_churn_pct": 0.0},
                "clv_summary": {"total_clv": 0.0, "total_revenue_at_risk": 0.0, "avg_clv": 0.0, "high_value_at_risk_count": 0},
                "uplift_summary": [],
                "survival_curves": {"curves": {}, "median_retention_months": {}},
                "cohort_retention": [],
                "six_month_forecast": [],
            },
        }

    def _load_or_train_default(self) -> None:
        ARTIFACTS_DIR.mkdir(parents=True, exist_ok=True)
        path = self._org_bundle_path()
        if path.exists():
            self.bundle = joblib.load(path)
        elif self.org_id > 1:
            self.bundle = self._empty_bundle(industry="Telecom")
            self.baseline_holdout_df = None
            self.baseline_probs = None
            self.feature_groups = []
            self.explainers = {}
            return
        elif BUNDLE_PATH.exists():
            self.bundle = joblib.load(BUNDLE_PATH)
        else:
            df = pd.read_csv(CLEAN_DATA_PATH)
            df_adapted, quality = adapt_industry_dataframe(df, industry="Telecom")
            self.bundle = self._train_bundle_from_df(
                df_adapted,
                dataset_name="IBM Telco Customer Churn (Default)",
                industry="Telecom",
                quality_report=quality,
                is_custom=False,
                use_cached_cv=True,
            )
            joblib.dump(self.bundle, BUNDLE_PATH, compress=3)

        self.baseline_holdout_df = self.bundle["holdout_df"].copy()
        self.baseline_probs = self.bundle["holdout_df"]["pred_proba"].to_numpy(dtype=float)
        self.feature_groups = _build_feature_group_map(self.bundle["preprocessor"])
        self._init_explainers()

    def _init_explainers(self) -> None:
        self.explainers = {}
        best = self.bundle.get("best_model", DL_MODEL_NAME)
        if best in ("LightGBM", "XGBoost", "Random Forest"):
            self.explainers[best] = shap.TreeExplainer(self.bundle["models"][best])

    def _get_explainer(self, model_name: str) -> Any:
        if model_name not in self.explainers:
            self.explainers[model_name] = shap.TreeExplainer(self.bundle["models"][model_name])
        return self.explainers[model_name]

    def _resolve_model_name(self, model_name: Optional[str]) -> str:
        best = str(self.bundle.get("best_model", DL_MODEL_NAME))
        if model_name and model_name in self.bundle["models"]:
            return model_name
        return best

    def _train_bundle_from_df(
        self,
        df_raw: pd.DataFrame,
        dataset_name: str,
        industry: str = "Telecom",
        quality_report: Optional[Dict[str, Any]] = None,
        is_custom: bool = False,
        use_cached_cv: bool = False,
    ) -> Dict[str, Any]:
        missing = [c for c in REQUIRED_INPUT_COLS if c not in df_raw.columns]
        if missing:
            raise ValueError(f"CSV is missing required customer columns: {', '.join(missing)}")

        df = engineer_features(df_raw)
        if "churn_label" not in df.columns:
            raise ValueError("Training a new CSV requires a 'Churn' (Yes/No) or 'churn_label' (1/0) column.")
        if len(df) < 30:
            raise ValueError("Dataset must contain at least 30 rows for training and testing.")
        if df["churn_label"].nunique() < 2 or df["churn_label"].value_counts().min() < 5:
            raise ValueError("Dataset must contain at least 5 retained and 5 churned customers.")

        X = df[FEATURES]
        y = df["churn_label"].astype(int)

        X_train, X_test, y_train, y_test = train_test_split(
            X, y, test_size=0.20, random_state=42, stratify=y
        )

        preprocessor = ColumnTransformer(
            transformers=[
                ("num", StandardScaler(), NUM_FEATURES),
                (
                    "cat",
                    OneHotEncoder(drop="first", handle_unknown="ignore", sparse_output=False),
                    CAT_FEATURES,
                ),
            ]
        )

        X_train_trans = preprocessor.fit_transform(X_train)
        X_test_trans = preprocessor.transform(X_test)

        models: Dict[str, Any] = {
            DL_MODEL_NAME: PyTorchChurnClassifier(
                hidden_dim=64,
                dropout=0.25,
                lr=4e-3,
                weight_decay=1e-3,
                epochs=28,
                batch_size=512,
                random_state=42,
            ),
            "XGBoost": XGBClassifier(
                n_estimators=100 if is_custom else 120,
                max_depth=4,
                learning_rate=0.05,
                subsample=0.8,
                colsample_bytree=0.8,
                eval_metric="logloss",
                random_state=42,
                n_jobs=2,
            ),
            "LightGBM": LGBMClassifier(
                n_estimators=100 if is_custom else 120,
                num_leaves=24,
                learning_rate=0.05,
                subsample=0.8,
                random_state=42,
                n_jobs=1,
                verbose=-1,
            ),
            "Random Forest": RandomForestClassifier(
                n_estimators=100 if is_custom else 150,
                max_depth=7,
                min_samples_leaf=15,
                random_state=42,
                n_jobs=1,
            ),
            "Logistic Regression": LogisticRegression(C=0.5, max_iter=1000, random_state=42),
        }

        target_splits = 3 if is_custom else 5
        n_splits = min(target_splits, int(y_train.value_counts().min()))
        cv = StratifiedKFold(n_splits=max(2, n_splits), shuffle=True, random_state=42)

        cv_results: Dict[str, Any] = {}
        test_eval: Dict[str, Any] = {}
        test_probas: Dict[str, np.ndarray] = {}

        existing_metrics: Dict[str, Any] = {}
        if use_cached_cv and METRICS_JSON_PATH.exists():
            with open(METRICS_JSON_PATH, "r", encoding="utf-8") as f:
                existing_metrics = json.load(f)

        for name, clf in models.items():
            if use_cached_cv and existing_metrics.get("cv_results", {}).get(name):
                cv_results[name] = existing_metrics["cv_results"][name]
            elif name == DL_MODEL_NAME:
                # Fast 2-fold validation pass before final neural network fit
                fast_dl = PyTorchChurnClassifier(epochs=14, batch_size=512, lr=5e-3, random_state=42)
                dl_cv = StratifiedKFold(n_splits=2, shuffle=True, random_state=42)
                scores = cross_validate(
                    fast_dl,
                    X_train_trans,
                    y_train.to_numpy(),
                    cv=dl_cv,
                    scoring=["roc_auc", "average_precision", "balanced_accuracy", "neg_brier_score"],
                    n_jobs=1,
                )
                cv_results[name] = {
                    "cv_roc_auc_mean": float(scores["test_roc_auc"].mean()),
                    "cv_roc_auc_std": float(scores["test_roc_auc"].std()),
                    "cv_pr_auc_mean": float(scores["test_average_precision"].mean()),
                    "cv_pr_auc_std": float(scores["test_average_precision"].std()),
                    "cv_bal_acc_mean": float(scores["test_balanced_accuracy"].mean()),
                    "cv_brier_mean": float(-scores["test_neg_brier_score"].mean()),
                }
            else:
                scores = cross_validate(
                    clf,
                    X_train_trans,
                    y_train.to_numpy(),
                    cv=cv,
                    scoring=["roc_auc", "average_precision", "balanced_accuracy", "neg_brier_score"],
                    n_jobs=1,
                )
                cv_results[name] = {
                    "cv_roc_auc_mean": float(scores["test_roc_auc"].mean()),
                    "cv_roc_auc_std": float(scores["test_roc_auc"].std()),
                    "cv_pr_auc_mean": float(scores["test_average_precision"].mean()),
                    "cv_pr_auc_std": float(scores["test_average_precision"].std()),
                    "cv_bal_acc_mean": float(scores["test_balanced_accuracy"].mean()),
                    "cv_brier_mean": float(-scores["test_neg_brier_score"].mean()),
                }

            clf.fit(X_train_trans, y_train.to_numpy())
            proba = clf.predict_proba(X_test_trans)[:, 1]
            test_probas[name] = proba
            pred = (proba >= 0.5).astype(int)
            cm = confusion_matrix(y_test, pred, labels=[0, 1])

            test_eval[name] = {
                "roc_auc": float(roc_auc_score(y_test, proba)),
                "pr_auc": float(average_precision_score(y_test, proba)),
                "brier_score": float(brier_score_loss(y_test, proba)),
                "balanced_accuracy": float(balanced_accuracy_score(y_test, pred)),
                "tn": int(cm[0, 0]),
                "fp": int(cm[0, 1]),
                "fn": int(cm[1, 0]),
                "tp": int(cm[1, 1]),
            }

        best_model = _select_best_model(test_eval)

        holdout_df = df.loc[X_test.index].copy().reset_index(drop=True)
        for name, proba in test_probas.items():
            holdout_df[f"prob_{name}"] = proba

        holdout_df["pred_proba"] = holdout_df[f"prob_{best_model}"]
        holdout_df, analytics_payload = compute_unsupervised_and_clv(
            holdout_df,
            X_test_trans,
            holdout_df["pred_proba"].to_numpy(dtype=float),
            is_custom=is_custom,
        )
        holdout_df = holdout_df.sort_values("pred_proba", ascending=False).reset_index(drop=True)
        n_deciles = min(10, len(holdout_df))
        holdout_df["decile"] = pd.qcut(
            holdout_df.index, q=n_deciles, labels=[f"D{i}" for i in range(1, n_deciles + 1)]
        ).astype(str)

        stat_tests = (
            existing_metrics["statistical_tests"]
            if (use_cached_cv and existing_metrics.get("statistical_tests"))
            else compute_statistical_tests(df)
        )
        decile_summary = compute_decile_summary(holdout_df["churn_label"].to_numpy(), holdout_df["pred_proba"].to_numpy())

        return {
            "dataset_name": dataset_name,
            "industry": industry,
            "data_quality": quality_report
            or {
                "industry": industry,
                "initial_rows": int(len(df_raw)),
                "clean_rows": int(len(df)),
                "duplicates_removed": 0,
                "missing_imputed": 0,
                "mapped_columns": [],
                "has_churn_labels": True,
            },
            "is_custom_dataset": is_custom,
            "has_ground_truth": True,
            "best_model": best_model,
            "preprocessor": preprocessor,
            "models": models,
            "X_train_mean": X_train_trans.mean(axis=0),
            "cv_results": cv_results,
            "test_evaluations": test_eval,
            "statistical_tests": stat_tests,
            "decile_lift_summary": decile_summary,
            "analytics": analytics_payload,
            "holdout_df": holdout_df,
            "total_dataset_rows": int(len(df)),
            "train_rows": int(len(X_train)),
            "test_rows": int(len(X_test)),
            "baseline_churn_rate": float(y.mean()),
            "test_churn_rate": float(y_test.mean()),
            "total_churners": int(y.sum()),
        }

    def load_custom_csv(
        self,
        df_raw: pd.DataFrame,
        filename: str,
        industry: str = "Auto",
        retrain_mode: str = "evaluate_only",
        manual_mapping: Optional[Dict[str, str]] = None,
        ignored_columns: Optional[List[str]] = None,
        merge_metadata: Optional[Dict[str, Any]] = None,
    ) -> Dict[str, Any]:
        """Profile any uploaded CSV dynamically, preserve raw columns, and run compatible ML/analytics."""
        if df_raw.empty:
            raise ValueError("Uploaded dataset contains zero rows.")
        raw_df = df_raw.drop_duplicates().reset_index(drop=True)
        # Auto-aggregate if single file is transaction-level
        if not merge_metadata:
            raw_df, auto_meta = merge_related_datasets({filename: raw_df})
            if auto_meta.get("mode") == "transaction_aggregated":
                merge_metadata = auto_meta
        raw_df = compute_rfm_scores(raw_df)
        dataset_id = make_dataset_id(filename, len(raw_df), list(raw_df.columns))
        profile = build_dataset_profile(
            raw_df,
            dataset_id=dataset_id,
            org_id=self.org_id,
            filename=filename,
            explicit_industry=industry,
            manual_mapping=manual_mapping,
            ignored_columns=ignored_columns,
            merge_metadata=merge_metadata,
        )
        resolved_industry = profile["industry"]

        # Full Telco schema with valid churn target uses the full Telco pipeline
        is_full_telco = all(c in raw_df.columns for c in REQUIRED_INPUT_COLS)
        if is_full_telco and profile["has_valid_target"]:
            df_adapted, quality = adapt_industry_dataframe(raw_df, industry=resolved_industry)
            if retrain_mode in {"propose_challenger", "promote_if_approved"}:
                new_bundle = self._train_bundle_from_df(
                    df_adapted,
                    dataset_name=filename,
                    industry=resolved_industry,
                    quality_report=quality,
                    is_custom=True,
                    use_cached_cv=False,
                )
                new_bundle["dataset_profile"] = profile
                new_bundle["raw_columns"] = list(raw_df.columns)
                run_id = log_training_to_mlflow(
                    org_id=self.org_id,
                    industry=resolved_industry,
                    champion_model=new_bundle["best_model"],
                    test_evaluations=new_bundle["test_evaluations"],
                    sample_size=new_bundle["total_dataset_rows"],
                )
                new_bundle["mlflow_run_id"] = run_id
                if retrain_mode == "propose_challenger":
                    self.challenger_bundle = new_bundle
                    self.bundle["dataset_profile"] = profile
                    self.bundle["data_quality"] = quality
                else:
                    self.bundle = new_bundle
                    self.challenger_bundle = None
                    self.feature_groups = _build_feature_group_map(self.bundle["preprocessor"])
                    self._init_explainers()
                    joblib.dump(self.bundle, self._org_bundle_path(), compress=3)
                return self.get_overview()

        # General dataset-driven ingestion (E-commerce, Banking, EdTech, SaaS, Unknown, or Unlabeled)
        work = raw_df.copy()
        mapping = profile["feature_mapping"]
        cust_col = profile.get("customer_identifier")
        if cust_col and cust_col in work.columns:
            work["customerID"] = work[cust_col].astype(str)
        else:
            work["customerID"] = [f"CUST-{i + 1:05d}" for i in range(len(work))]

        mon_rec_col = mapping.get("monetary_recurring", {}).get("source_column")
        mon_tot_col = mapping.get("monetary_total", {}).get("source_column")
        ten_col = mapping.get("tenure_months", {}).get("source_column")
        tier_col = mapping.get("tier_or_contract", {}).get("source_column")

        if ten_col and ten_col in work.columns:
            if profile["column_types"].get(ten_col) == "date":
                dt_start = pd.to_datetime(work[ten_col], errors="coerce")
                ref_dt = (
                    pd.to_datetime(work["last_purchase_date"], errors="coerce").fillna(dt_start.max())
                    if "last_purchase_date" in work.columns
                    else pd.Timestamp.now()
                )
                work["tenure"] = ((ref_dt - dt_start).dt.days / 30.0).round().fillna(1).clip(1, 240).astype(int)
            else:
                work["tenure"] = pd.to_numeric(work[ten_col], errors="coerce").fillna(1).clip(0, 240).astype(int)

        if mon_rec_col and mon_rec_col in work.columns:
            work["MonthlyCharges"] = clean_numeric_series(work[mon_rec_col]).fillna(0.0)
        if mon_tot_col and mon_tot_col in work.columns:
            work["TotalCharges"] = clean_numeric_series(work[mon_tot_col]).fillna(0.0)
            if "MonthlyCharges" not in work.columns:
                denom = work["tenure"].clip(lower=1) if "tenure" in work.columns else 1.0
                work["MonthlyCharges"] = np.round(work["TotalCharges"] / denom, 2)
        if tier_col and tier_col in work.columns:
            work["Contract"] = work[tier_col].astype(str)

        num_cols = [c for c in profile["numeric_columns"] if c in work.columns and c != profile.get("target_column")]
        cat_cols = [c for c in profile["categorical_driver_columns"] if c in work.columns and c != profile.get("target_column")]

        X_frame = pd.DataFrame(index=work.index)
        valid_num_cols: List[str] = []
        for c in num_cols:
            s = clean_numeric_series(work[c])
            if s.notna().any():
                med = float(s.median())
                X_frame[c] = s.fillna(med)
                valid_num_cols.append(c)

        valid_cat_cols: List[str] = []
        for c in cat_cols:
            s = work[c].fillna("Missing").astype(str)
            if s.nunique(dropna=True) >= 1:
                X_frame[c] = s
                valid_cat_cols.append(c)

        transformers: List[Tuple[str, Any, List[str]]] = []
        if valid_num_cols:
            transformers.append(("num", StandardScaler(), valid_num_cols))
        if valid_cat_cols:
            transformers.append(("cat", OneHotEncoder(handle_unknown="ignore", sparse_output=False), valid_cat_cols))

        if not transformers:
            # Safe fallback when dataset contains only IDs/text/dates (never triggers empty-array NumPy error)
            X_frame["_row_index"] = np.arange(len(work), dtype=float)
            valid_num_cols = ["_row_index"]
            transformers.append(("num", StandardScaler(), valid_num_cols))

        num_cols = valid_num_cols
        cat_cols = valid_cat_cols

        dyn_pre = ColumnTransformer(
            transformers=transformers,
            remainder="drop",
        )
        X_trans = np.asarray(dyn_pre.fit_transform(X_frame), dtype=float)
        if X_trans.ndim == 1:
            X_trans = X_trans.reshape(-1, 1)

        has_target = bool(profile["has_valid_target"])
        target_col = profile.get("target_column")
        models: Dict[str, Any] = {}
        test_eval: Dict[str, Dict[str, float]] = {}
        best_model = "Unsupervised Behavioral Engine"

        if has_target and target_col:
            _, y_series, _ = validate_target_column(work, target_col)
            y = y_series.to_numpy(dtype=int)  # type: ignore[union-attr]
            work["churn_label"] = y
            idx_train, idx_test = train_test_split(np.arange(len(work)), test_size=0.25, stratify=y, random_state=42)
            X_tr, X_te = X_trans[idx_train], X_trans[idx_test]
            y_tr, y_te = y[idx_train], y[idx_test]

            candidates = {
                "Logistic Regression": LogisticRegression(C=1.0, max_iter=500, class_weight="balanced", random_state=42),
                "Random Forest": RandomForestClassifier(n_estimators=120, max_depth=8, class_weight="balanced", random_state=42, n_jobs=1),
                "XGBoost": XGBClassifier(n_estimators=100, max_depth=4, learning_rate=0.08, eval_metric="logloss", random_state=42, n_jobs=1),
                "LightGBM": LGBMClassifier(n_estimators=100, learning_rate=0.08, class_weight="balanced", random_state=42, n_jobs=1, verbose=-1),
            }
            for m_name, clf in candidates.items():
                clf.fit(X_tr, y_tr)
                models[m_name] = clf
                p_te = clf.predict_proba(X_te)[:, 1]
                p_all = clf.predict_proba(X_trans)[:, 1]
                work[f"prob_{m_name}"] = p_all
                test_eval[m_name] = {
                    "roc_auc": round(float(roc_auc_score(y_te, p_te)), 4),
                    "pr_auc": round(float(average_precision_score(y_te, p_te)), 4),
                    "brier_score": round(float(brier_score_loss(y_te, p_te)), 4),
                    "balanced_accuracy": round(float(balanced_accuracy_score(y_te, (p_te >= 0.5).astype(int))), 4),
                }
            best_model = max(test_eval.keys(), key=lambda k: (test_eval[k]["roc_auc"], -test_eval[k]["brier_score"]))
            work["pred_proba"] = work[f"prob_{best_model}"]
        else:
            # Smooth, documented multi-factor Behavioral Priority Index (Heuristic — NOT an ML churn probability).
            # Uses percentile ranks so values vary smoothly across customers without clamping top tails at 95%.
            index_parts: List[Tuple[float, np.ndarray]] = []
            rec_col = mapping.get("recency_days", {}).get("source_column")
            if rec_col and rec_col in work.columns:
                r_s = pd.to_numeric(work[rec_col], errors="coerce")
                r_rank = r_s.fillna(r_s.median() if r_s.notna().any() else 0.0).rank(pct=True).to_numpy(dtype=float)
                index_parts.append((0.40, r_rank))

            for cand_col, weight, invert in [
                ("cart_abandonment_rate", 0.20, False),
                ("product_return_rate", 0.15, False),
                ("support_tickets_last_90d", 0.10, False),
                ("email_engagement_rate", 0.15, True),
                ("website_visits_last_30d", 0.10, True),
            ]:
                if cand_col in work.columns:
                    c_s = pd.to_numeric(work[cand_col], errors="coerce")
                    c_rank = c_s.fillna(c_s.median() if c_s.notna().any() else 0.0).rank(pct=True).to_numpy(dtype=float)
                    index_parts.append((weight, (1.0 - c_rank) if invert else c_rank))

            if index_parts:
                w_sum = sum(w for w, _ in index_parts)
                raw_idx = sum(w * arr for w, arr in index_parts) / max(w_sum, 1e-9)
                behav_score = 0.05 + 0.87 * raw_idx  # Smoothly scaled into [0.05, 0.92]
            else:
                behav_score = np.full(len(work), 0.25, dtype=float)
            work["pred_proba"] = np.round(behav_score, 4)
            work["churn_label"] = 0

        scored_df, analytics_payload = compute_unsupervised_and_clv(
            work,
            X_trans,
            work["pred_proba"].to_numpy(dtype=float),
            is_custom=True,
            has_ground_truth=has_target,
        )
        scored_df = scored_df.sort_values("pred_proba", ascending=False).reset_index(drop=True)
        n_deciles = min(10, max(1, len(scored_df)))
        scored_df["decile"] = pd.qcut(
            scored_df.index, q=n_deciles, labels=[f"D{i}" for i in range(1, n_deciles + 1)], duplicates="drop"
        ).astype(str)

        # Build dynamic simulator field descriptors strictly from actual uploaded columns
        feature_schema: List[Dict[str, Any]] = []
        for c in num_cols:
            vals = X_frame[c].dropna().astype(float)
            if vals.empty:
                continue
            mn = float(vals.quantile(0.01))
            mx = float(vals.quantile(0.99))
            if mx <= mn:
                mn = float(vals.min())
                mx = float(vals.max()) if float(vals.max()) > mn else mn + 1.0
            med = float(vals.median())
            is_int_like = bool(np.all(np.isclose(vals.head(50), np.round(vals.head(50)))))
            step = 1.0 if is_int_like and (mx - mn) >= 5 else round(max((mx - mn) / 100.0, 0.01), 2)
            col_type = profile["column_types"].get(c, "numeric")
            feature_schema.append(
                {
                    "name": c,
                    "label": c.replace("_", " ").title(),
                    "type": "monetary" if col_type == "monetary" else "numeric",
                    "min": round(mn, 2),
                    "max": round(mx, 2),
                    "step": step,
                    "default": round(med, 2),
                }
            )
        for c in cat_cols:
            opts = sorted(str(v) for v in X_frame[c].dropna().unique().tolist())[:30]
            if not opts:
                continue
            mode_val = str(X_frame[c].mode().iloc[0]) if not X_frame[c].mode().empty else opts[0]
            feature_schema.append(
                {
                    "name": c,
                    "label": c.replace("_", " ").title(),
                    "type": "categorical",
                    "options": opts,
                    "default": mode_val,
                }
            )

        self.bundle = {
            "is_empty": False,
            "is_custom_dataset": True,
            "has_ground_truth": has_target,
            "dataset_name": filename,
            "industry": resolved_industry,
            "currency": profile["currency"],
            "dataset_profile": profile,
            "raw_columns": list(raw_df.columns),
            "dynamic_num_cols": num_cols,
            "dynamic_cat_cols": cat_cols,
            "feature_schema": feature_schema,
            "data_quality": profile["data_quality_report"],
            "analytics": analytics_payload,
            "holdout_df": scored_df,
            "models": models,
            "best_model": best_model,
            "best_model_accuracy_pct": round(float(test_eval.get(best_model, {}).get("roc_auc", 0.0)) * 100.0, 1) if has_target else 0.0,
            "preprocessor": dyn_pre,
            "X_train_mean": X_trans.mean(axis=0),
            "cv_results": {},
            "test_evaluations": test_eval,
            "statistical_tests": {},
            "decile_lift_summary": [],
            "total_dataset_rows": int(len(scored_df)),
            "train_rows": int(len(scored_df) * 0.75) if has_target else 0,
            "test_rows": int(len(scored_df) * 0.25) if has_target else int(len(scored_df)),
            "baseline_churn_rate": float(scored_df["churn_label"].mean()) if has_target else 0.0,
            "test_churn_rate": float(scored_df["churn_label"].mean()) if has_target else 0.0,
            "total_churners": int(scored_df["churn_label"].sum()) if has_target else 0,
        }
        self.challenger_bundle = None
        self.baseline_holdout_df = scored_df.copy()
        self.baseline_probs = scored_df["pred_proba"].to_numpy(dtype=float)
        self.feature_groups = _build_feature_group_map(dyn_pre)
        self._init_explainers()
        joblib.dump(self.bundle, self._org_bundle_path(), compress=3)
        return self.get_overview()

    def remap_active_dataset(
        self,
        industry: Optional[str] = None,
        manual_mapping: Optional[Dict[str, str]] = None,
    ) -> Dict[str, Any]:
        """Re-profile and re-analyse the currently loaded dataset with user-supplied column overrides."""
        if self.bundle.get("is_empty"):
            raise ValueError("No dataset is currently loaded to remap.")
        holdout = self.bundle.get("holdout_df")
        if holdout is None or holdout.empty:
            raise ValueError("Active dataset contains no records to remap.")
        raw_cols = self.bundle.get("raw_columns") or [
            c for c in holdout.columns
            if not c.startswith("prob_") and c not in {
                "pred_proba", "churn_label", "pca_x", "pca_y", "is_anomaly",
                "anomaly_score", "segment_name", "estimated_clv", "revenue_at_risk",
                "uplift_tier", "decile",
            }
        ]
        raw_cols_present = [c for c in raw_cols if c in holdout.columns]
        raw_df = holdout[raw_cols_present].copy().reset_index(drop=True)
        chosen_industry = industry or self.bundle.get("industry", "Auto")
        filename = self.bundle.get("dataset_name", "active_dataset.csv")
        return self.load_custom_csv(
            raw_df,
            filename=filename,
            industry=chosen_industry,
            retrain_mode="evaluate_only",
            manual_mapping=manual_mapping or {},
        )

    def get_simulator_schema(self) -> Dict[str, Any]:
        """Return interactive what-if simulator schema matched strictly to the active dataset."""
        if self.bundle.get("is_empty"):
            return {
                "available": False,
                "mode": "unavailable",
                "reason": "No dataset has been uploaded yet.",
                "fields": [],
                "model_name": "Awaiting Data",
                "available_models": [],
            }
        has_gt = bool(self.bundle.get("has_ground_truth", False))
        models = list(self.bundle.get("models", {}).keys())
        if not has_gt or not models:
            profile = self.bundle.get("dataset_profile") or {}
            reason = (profile.get("unavailable_capabilities") or {}).get(
                "risk_simulator",
                "Requires a valid labeled churn target column to train a supervised predictive model.",
            )
            return {
                "available": False,
                "mode": "unavailable",
                "reason": reason,
                "fields": [],
                "model_name": self.bundle.get("best_model", "Unsupervised Behavioral Engine"),
                "available_models": [],
            }

        is_full_telco = (
            not self.bundle.get("is_custom_dataset")
            and self.bundle.get("industry") == "Telecom"
        ) or (
            self.bundle.get("industry") == "Telecom"
            and all(c in (self.bundle.get("raw_columns") or []) for c in REQUIRED_INPUT_COLS)
        )
        if is_full_telco:
            return {
                "available": True,
                "mode": "telco_full",
                "reason": "",
                "fields": [],
                "model_name": self._resolve_model_name(None),
                "available_models": models,
            }

        return {
            "available": True,
            "mode": "dynamic",
            "reason": "",
            "fields": self.bundle.get("feature_schema", []),
            "model_name": self._resolve_model_name(None),
            "available_models": models,
            "industry": self.bundle.get("industry", "Unknown"),
            "currency": self.bundle.get("currency", {"code": "USD", "symbol": "$"}),
        }

    def predict_dynamic(
        self, features: Dict[str, Any], model_name: Optional[str] = None
    ) -> Dict[str, Any]:
        """Run live what-if prediction and explanation against an arbitrary labeled uploaded schema."""
        if self.bundle.get("is_empty") or not self.bundle.get("models") or not self.bundle.get("has_ground_truth"):
            raise ValueError("Dynamic supervised prediction is unavailable for the active dataset.")

        num_cols: List[str] = self.bundle.get("dynamic_num_cols", [])
        cat_cols: List[str] = self.bundle.get("dynamic_cat_cols", [])
        schema_map = {f["name"]: f for f in self.bundle.get("feature_schema", [])}

        row: Dict[str, Any] = {}
        for c in num_cols:
            raw_v = features.get(c, schema_map.get(c, {}).get("default", 0.0))
            parsed = pd.to_numeric(pd.Series([raw_v]), errors="coerce").iloc[0]
            row[c] = float(0.0 if pd.isna(parsed) else parsed)
        for c in cat_cols:
            raw_v = features.get(c, schema_map.get(c, {}).get("default", "Missing"))
            row[c] = "Missing" if raw_v is None or str(raw_v).strip() == "" else str(raw_v)

        X_one = pd.DataFrame([row])
        X_trans = self.bundle["preprocessor"].transform(X_one)

        all_probs: Dict[str, float] = {}
        for name, clf in self.bundle["models"].items():
            all_probs[name] = round(float(clf.predict_proba(X_trans)[0, 1]), 4)

        active_model = self._resolve_model_name(model_name)
        prob = all_probs[active_model]
        clipped = min(max(prob, 1e-6), 1.0 - 1e-6)
        log_odds = round(float(math.log(clipped / (1.0 - clipped))), 4)

        # Compute feature attributions using active dynamic feature_groups
        base_val = 0.0
        contributions: List[Dict[str, Any]] = []
        if self.feature_groups:
            clf = self.bundle["models"][active_model]
            sv_1d: Optional[np.ndarray] = None
            if active_model == "Logistic Regression":
                x_mean = self.bundle["X_train_mean"]
                sv_1d = (X_trans[0] - x_mean) * clf.coef_[0]
                base_val = float(clf.intercept_[0] + np.dot(x_mean, clf.coef_[0]))
            elif active_model in ("LightGBM", "XGBoost", "Random Forest"):
                try:
                    explainer = self._get_explainer(active_model)
                    raw_sv = explainer.shap_values(X_trans)
                    sv_2d, base_val = _extract_positive_shap(raw_sv, explainer.expected_value)
                    sv_1d = sv_2d[0]
                except Exception:
                    sv_1d = None
            if sv_1d is not None:
                for feat, indices in self.feature_groups:
                    valid_idx = [i for i in indices if i < len(sv_1d)]
                    if not valid_idx:
                        continue
                    val_sum = float(np.sum(sv_1d[valid_idx]))
                    raw_val = row.get(feat, "")
                    contributions.append(
                        {
                            "feature": feat,
                            "label": feat.replace("_", " ").title(),
                            "value": str(raw_val),
                            "shap_value": round(val_sum, 4),
                            "direction": "increases_risk" if val_sum >= 0 else "reduces_risk",
                        }
                    )
                contributions.sort(key=lambda c: abs(c["shap_value"]), reverse=True)

        if prob < 0.25:
            tier, level = "Low Risk (Under 25%)", "low"
            action = "Customer profile shows healthy retention signals; maintain standard engagement."
        elif prob < 0.45:
            tier, level = "Moderate Risk (25% – 45%)", "moderate"
            action = "Schedule proactive nurture outreach focused on top risk drivers below."
        else:
            tier, level = "High Risk — Priority Action (45%+)", "high"
            action = "Trigger targeted retention intervention based on the highest-impact attributes."

        top_inc = [c for c in contributions if c["shap_value"] > 0][:3]
        playbook = (
            [f"Address '{d['label']}' (current value: {d['value']}), which increases predicted churn risk." for d in top_inc]
            if top_inc
            else ["No strong upward risk drivers identified; continue standard customer care."]
        )

        avg_clv = float(((self.bundle.get("analytics") or {}).get("clv_summary") or {}).get("avg_clv", 0.0))
        return {
            "customerID": str(features.get("customerID", "SIM-CUSTOM")),
            "active_model": active_model,
            "churn_probability": prob,
            "log_odds": log_odds,
            "base_log_odds": round(base_val, 4),
            "risk_tier": tier,
            "risk_level": level,
            "recommended_action": action,
            "estimated_expected_ltv_at_risk": round(prob * avg_clv, 2),
            "all_model_probabilities": all_probs,
            "engineered_features": {},
            "shap_drivers": contributions[:10],
            "retention_playbook": playbook,
        }

    def promote_challenger(self) -> Dict[str, Any]:
        """Promote the staged challenger bundle to production champion for this tenant."""
        if self.challenger_bundle is None:
            raise ValueError("No challenger model is currently staged for promotion.")
        self.bundle = self.challenger_bundle
        self.challenger_bundle = None
        self.feature_groups = _build_feature_group_map(self.bundle["preprocessor"])
        self._init_explainers()
        joblib.dump(self.bundle, self._org_bundle_path(), compress=3)
        return self.get_overview()

    def get_monitoring(self) -> Dict[str, Any]:
        if self.bundle.get("is_empty"):
            return {
                "feature_drift": {},
                "max_feature_psi": 0.0,
                "prediction_drift": {
                    "psi": 0.0,
                    "status": "awaiting_data",
                    "baseline_mean_prob": 0.0,
                    "current_mean_prob": 0.0,
                },
                "data_quality": {"missing_imputed": 0, "duplicates_removed": 0, "degradation_alert": False},
                "telemetry": {
                    "requests_total": 0,
                    "errors_5xx_total": 0,
                    "avg_api_latency_ms": 0.0,
                    "ml_inferences_total": 0,
                    "avg_inference_latency_ms": 0.0,
                },
            }
        base_df = self.baseline_holdout_df if self.baseline_holdout_df is not None else self.bundle["holdout_df"]
        base_p = self.baseline_probs if self.baseline_probs is not None else self.bundle["holdout_df"]["pred_proba"].to_numpy(dtype=float)
        cur_df = self.bundle["holdout_df"]
        cur_p = cur_df["pred_proba"].to_numpy(dtype=float)
        return compute_monitoring_report(
            baseline_df=base_df,
            current_df=cur_df,
            baseline_probs=base_p,
            current_probs=cur_p,
            data_quality=self.bundle.get("data_quality", {}),
        )

    def load_industry_sample(self, industry: str = "SaaS") -> Dict[str, Any]:
        """Generate and ingest a realistic demo dataset for a chosen industry."""
        if industry == "Telecom":
            return self.reset_default_dataset()
        df_demo = generate_industry_sample_csv(industry=industry, n_rows=450, seed=42)
        return self.load_custom_csv(
            df_demo,
            filename=f"{industry}_Sample_Cohort.csv",
            industry=industry,
            retrain_mode="promote_if_approved",
        )

    def reset_default_dataset(self) -> Dict[str, Any]:
        """Restore the default IBM Telco dataset and cached/trained models."""
        if BUNDLE_PATH.exists():
            self.bundle = joblib.load(BUNDLE_PATH)
        else:
            df = pd.read_csv(CLEAN_DATA_PATH)
            df_adapted, quality = adapt_industry_dataframe(df, industry="Telecom")
            self.bundle = self._train_bundle_from_df(
                df_adapted,
                dataset_name="IBM Telco Customer Churn (Default)",
                industry="Telecom",
                quality_report=quality,
                is_custom=False,
                use_cached_cv=True,
            )
            joblib.dump(self.bundle, BUNDLE_PATH, compress=3)

        self.feature_groups = _build_feature_group_map(self.bundle["preprocessor"])
        self._init_explainers()
        return self.get_overview()

    def get_overview(self, active_model: Optional[str] = None) -> Dict[str, Any]:
        if self.bundle.get("is_empty"):
            return {
                "project_name": "RetentionIQ",
                "has_data": False,
                "dataset": "No Dataset Uploaded",
                "industry": self.bundle.get("industry", "Telecom"),
                "currency": self.bundle.get("currency", {"code": "USD", "symbol": "$"}),
                "supported_industries": SUPPORTED_INDUSTRIES,
                "data_quality": self.bundle.get("data_quality", {}),
                "analytics": self.bundle.get("analytics", {}),
                "is_custom_dataset": False,
                "has_ground_truth": False,
                "sample_size_total": 0,
                "train_samples": 0,
                "test_samples": 0,
                "total_churners": 0,
                "baseline_churn_rate": 0.0,
                "test_churn_rate": 0.0,
                "available_models": [],
                "best_model": "Awaiting Data",
                "best_model_accuracy_pct": 0.0,
                "default_model": "Awaiting Data",
                "model_rankings": [],
                "statistical_tests": {},
                "decile_lift_summary": [],
                "default_simulation": {
                    "model_name": "Awaiting Data",
                    "cohort_size": 0,
                    "total_churners": 0,
                    "capacity_limit": 0,
                    "selected": {"threshold": 0.21, "net_savings": 0, "cost_incurred": 0, "total_flagged": 0, "tp": 0, "fp": 0, "fn": 0, "tn": 0, "precision": 0, "recall": 0, "overflow": 0},
                    "naive_default": {"threshold": 0.5, "net_savings": 0, "cost_incurred": 0, "total_flagged": 0, "tp": 0, "fp": 0, "fn": 0, "tn": 0, "precision": 0, "recall": 0, "overflow": 0},
                    "optimal": {"threshold": 0.21, "net_savings": 0, "cost_incurred": 0, "total_flagged": 0, "tp": 0, "fp": 0, "fn": 0, "tn": 0, "precision": 0, "recall": 0, "overflow": 0},
                    "savings_delta_vs_naive": 0.0,
                    "curve": [],
                },
                "global_importance": {},
                "segment_drivers": {"contract": [], "payment": [], "internet": [], "security": []},
                "tier_counts": {"low": 0, "moderate": 0, "high": 0},
            }
        holdout_df: pd.DataFrame = self.bundle["holdout_df"]
        has_gt = bool(self.bundle.get("has_ground_truth", True))
        best_model = self._resolve_model_name(active_model)

        if self.bundle.get("models"):
            sim = self.simulate_policy(SimulationRequest(model_name=best_model))
        else:
            zero_pt = SimulationPoint(threshold=0.21, net_savings=0.0, cost_incurred=0.0, total_flagged=0, tp=0, fp=0, fn=0, tn=0, precision=0.0, recall=0.0, overflow=0)
            sim = SimulationResponse(model_name=best_model, cohort_size=len(holdout_df), total_churners=0, capacity_limit=0, selected=zero_pt, naive_default=zero_pt, optimal=zero_pt, savings_delta_vs_naive=0.0, curve=[])
        y_true = holdout_df["churn_label"].to_numpy(dtype=int)

        roc_curves: Dict[str, List[Dict[str, float]]] = {}
        calibration_curves: Dict[str, List[Dict[str, float]]] = {}
        global_importance: Dict[str, List[Dict[str, Any]]] = {}
        decile_by_model: Dict[str, List[Dict[str, Any]]] = {}

        n_cal_bins = min(8, max(2, len(y_true) // 25))
        for name, clf in self.bundle["models"].items():
            proba = holdout_df[f"prob_{name}"].to_numpy(dtype=float)

            if has_gt and len(np.unique(y_true)) > 1:
                fpr, tpr, _ = roc_curve(y_true, proba)
                idx = np.linspace(0, len(fpr) - 1, min(32, len(fpr)), dtype=int)
                roc_curves[name] = [
                    {"fpr": round(float(fpr[i]), 4), "tpr": round(float(tpr[i]), 4)} for i in idx
                ]

                prob_true, prob_pred = calibration_curve(y_true, proba, n_bins=n_cal_bins, strategy="uniform")
                calibration_curves[name] = [
                    {"pred": round(float(pp), 4), "true": round(float(pt), 4)}
                    for pp, pt in zip(prob_pred, prob_true)
                ]
                decile_by_model[name] = compute_decile_summary(y_true, proba)
            else:
                roc_curves[name] = []
                calibration_curves[name] = []
                decile_by_model[name] = compute_decile_summary(proba, proba)

            if name == "Logistic Regression":
                raw_imp = np.abs(clf.coef_[0])
            else:
                raw_imp = np.asarray(clf.feature_importances_, dtype=float)

            grouped: List[Dict[str, Any]] = []
            total_imp = float(np.sum(raw_imp)) or 1.0
            for feat, indices in self.feature_groups:
                score = float(np.sum(raw_imp[indices])) / total_imp
                grouped.append(
                    {
                        "feature": feat,
                        "label": FEATURE_LABELS.get(feat, feat),
                        "importance": round(score * 100.0, 2),
                    }
                )
            grouped.sort(key=lambda x: x["importance"], reverse=True)
            global_importance[name] = grouped[:10]

        metric_col = "churn_label" if has_gt else (f"prob_{best_model}" if f"prob_{best_model}" in holdout_df.columns else "pred_proba")
        spend_col = next(
            (c for c in ["TotalCharges", "total_spend_inr", "total_spend", "lifetime_spend", "total_revenue"] if c in holdout_df.columns),
            None,
        )
        total_holdout_n = max(1, len(holdout_df))

        def _segment_rates(col: str) -> List[Dict[str, Any]]:
            if col not in holdout_df.columns:
                return []
            grp = (
                holdout_df.groupby(col, observed=False)[metric_col]
                .agg(["count", "mean"])
                .reset_index()
            )
            if spend_col:
                spend_means = holdout_df.groupby(col, observed=False)[spend_col].mean()
            else:
                spend_means = None
            sort_col = "mean" if has_gt else "count"
            rows_out: List[Dict[str, Any]] = []
            for _, r in grp.sort_values(sort_col, ascending=False).head(12).iterrows():
                cat_val = r[col]
                cnt = int(r["count"])
                rows_out.append(
                    {
                        "name": str(cat_val),
                        "count": cnt,
                        "share_pct": round(cnt / total_holdout_n * 100.0, 1),
                        "churn_rate": round(float(r["mean"]) * 100.0, 1) if has_gt else 0.0,
                        "behavioral_index_pct": round(float(r["mean"]) * 100.0, 1),
                        "avg_spend": round(float(spend_means.get(cat_val, 0.0)), 2) if spend_means is not None else 0.0,
                    }
                )
            return rows_out

        if "security_services_count" in holdout_df.columns:
            sec_bucket = holdout_df["security_services_count"].clip(upper=3).astype(str).replace({"3": "3+"})
            sec_df = (
                holdout_df.assign(sec_bucket=sec_bucket)
                .groupby("sec_bucket")[metric_col]
                .agg(["count", "mean"])
                .reset_index()
            )
            sec_rates = [
                {
                    "name": f"{r['sec_bucket']} Add-ons",
                    "count": int(r["count"]),
                    "churn_rate": round(float(r["mean"]) * 100.0, 1),
                }
                for _, r in sec_df.sort_values("sec_bucket").iterrows()
            ]
        else:
            sec_rates = []

        profile = self.bundle.get("dataset_profile")
        if profile is None and not self.bundle.get("is_empty"):
            profile = build_dataset_profile(
                holdout_df[[c for c in holdout_df.columns if not c.startswith("prob_") and c not in {"pred_proba", "churn_label", "pca_x", "pca_y", "is_anomaly", "anomaly_score", "segment_name", "estimated_clv", "revenue_at_risk", "uplift_tier", "decile"}]],
                dataset_id=make_dataset_id(self.bundle.get("dataset_name", "default"), len(holdout_df), list(holdout_df.columns)),
                org_id=self.org_id,
                filename=self.bundle.get("dataset_name", "default"),
                explicit_industry=self.bundle.get("industry", "Telecom"),
            )

        dynamic_drivers = []
        if profile:
            for c in profile.get("categorical_driver_columns", [])[:4]:
                items = _segment_rates(c)
                if items:
                    dynamic_drivers.append({"column": c, "label": c.replace("_", " ").title(), "items": items})

        # Build plain-English ranked comparison table
        test_eval = self.bundle.get("test_evaluations", {})
        ranked_models = sorted(
            test_eval.items(),
            key=lambda kv: (round(kv[1]["roc_auc"], 4), round(kv[1]["pr_auc"], 4), -round(kv[1]["brier_score"], 4)),
            reverse=True,
        )
        model_rankings = [
            {
                "name": m_name,
                "accuracy_score": round(float(m_metrics["roc_auc"]) * 100.0, 1),
                "reliability_score": round((1.0 - float(m_metrics["brier_score"])) * 100.0, 1),
                "is_selected": m_name == self.bundle.get("best_model", best_model),
                "is_deep_learning": m_name == DL_MODEL_NAME,
            }
            for m_name, m_metrics in ranked_models
        ]

        active_proba = holdout_df[f"prob_{best_model}"] if f"prob_{best_model}" in holdout_df.columns else holdout_df["pred_proba"]
        best_eval = test_eval.get(best_model, {})

        return {
            "project_name": "RetentionIQ",
            "has_data": True,
            "dataset": self.bundle.get("dataset_name", "IBM Telco Customer Churn (Default)"),
            "industry": self.bundle.get("industry", "Telecom"),
            "currency": self.bundle.get("currency") or (self.bundle.get("data_quality") or {}).get("currency", {"code": "USD", "symbol": "$"}),
            "dataset_profile": profile,
            "dynamic_drivers": dynamic_drivers,
            "supported_industries": SUPPORTED_INDUSTRIES,
            "data_quality": self.bundle.get("data_quality", {}),
            "analytics": self.bundle.get("analytics", {}),
            "is_custom_dataset": bool(self.bundle.get("is_custom_dataset", False)),
            "has_ground_truth": has_gt,
            "sample_size_total": self.bundle["total_dataset_rows"],
            "train_samples": self.bundle["train_rows"],
            "test_samples": self.bundle["test_rows"],
            "total_churners": self.bundle["total_churners"],
            "baseline_churn_rate": self.bundle["baseline_churn_rate"],
            "test_churn_rate": self.bundle["test_churn_rate"],
            "available_models": list(self.bundle["models"].keys()),
            "best_model": self.bundle.get("best_model", best_model),
            "best_model_accuracy_pct": round(float(best_eval.get("roc_auc", 0.0)) * 100.0, 1),
            "default_model": best_model,
            "model_rankings": model_rankings,
            "statistical_tests": self.bundle["statistical_tests"],
            "cv_results": self.bundle["cv_results"],
            "test_evaluations": test_eval,
            "decile_lift_summary": decile_by_model.get(best_model, self.bundle["decile_lift_summary"]),
            "decile_by_model": decile_by_model,
            "default_simulation": sim.model_dump(),
            "roc_curves": roc_curves,
            "calibration_curves": calibration_curves,
            "global_importance": global_importance,
            "segment_drivers": {
                "contract": _segment_rates("Contract"),
                "payment": _segment_rates("PaymentMethod"),
                "internet": _segment_rates("InternetService"),
                "security": sec_rates,
            },
            "tier_counts": {
                "low": int((active_proba < 0.25).sum()),
                "moderate": int(((active_proba >= 0.25) & (active_proba < 0.45)).sum()),
                "high": int((active_proba >= 0.45).sum()),
            },
        }

    def _compute_shap_contributions(
        self, model_name: str, row_raw: pd.Series, row_trans: np.ndarray
    ) -> Tuple[List[ShapContribution], float]:
        if model_name == DL_MODEL_NAME:
            dl_clf: PyTorchChurnClassifier = self.bundle["models"][DL_MODEL_NAME]
            sv_1d, base_val = dl_clf.compute_integrated_gradients(
                row_trans[0], self.bundle["X_train_mean"], steps=16
            )
        elif model_name == "Logistic Regression":
            lr: LogisticRegression = self.bundle["models"]["Logistic Regression"]
            x_mean = self.bundle["X_train_mean"]
            sv_1d = (row_trans[0] - x_mean) * lr.coef_[0]
            base_val = float(lr.intercept_[0] + np.dot(x_mean, lr.coef_[0]))
        else:
            explainer = self._get_explainer(model_name)
            raw_sv = explainer.shap_values(row_trans)
            sv_2d, base_val = _extract_positive_shap(raw_sv, explainer.expected_value)
            sv_1d = sv_2d[0]

        contributions: List[ShapContribution] = []
        for feat, indices in self.feature_groups:
            val_sum = float(np.sum(sv_1d[indices]))
            raw_val = row_raw[feat]
            if isinstance(raw_val, float):
                val_str = f"{raw_val:.2f}"
            else:
                val_str = str(raw_val)
            contributions.append(
                ShapContribution(
                    feature=feat,
                    label=FEATURE_LABELS.get(feat, feat),
                    value=val_str,
                    shap_value=round(val_sum, 4),
                    direction="increases_risk" if val_sum >= 0 else "reduces_risk",
                )
            )

        contributions.sort(key=lambda c: abs(c.shap_value), reverse=True)
        return contributions, base_val

    def _build_playbook(self, row: pd.Series, prob: float) -> Tuple[str, str, str, List[str]]:
        if prob < 0.25:
            tier = "Low Risk (Under 25%)"
            level = "low"
            action = "Customer looks happy — keep on standard billing with no special discount needed."
        elif prob < 0.45:
            tier = "Moderate Risk (25% – 45%)"
            level = "moderate"
            action = "Send an automated check-in email with an autopay credit or free add-on trial."
        else:
            tier = "High Risk — Call Immediately (45%+)"
            level = "high"
            action = "Assign a retention specialist to call now with a 1-year loyalty discount + security bundle."

        playbook: List[str] = []
        if row["Contract"] == "Month-to-month":
            playbook.append("Offer a 15% loyalty discount to switch from Month-to-Month to a 1-Year plan.")
        if row["PaymentMethod"] == "Electronic check":
            playbook.append("Offer a $10 one-time bill credit to switch from Electronic Check to automatic Bank/Card autopay.")
        if int(row["security_services_count"]) == 0 and row["InternetService"] != "No":
            playbook.append("Include 3 free months of Online Security & Tech Support to increase product value.")
        if row["InternetService"] == "Fiber optic" and float(row["MonthlyCharges"]) >= 75:
            playbook.append("Review their Fiber Internet bill and offer a bundle discount or right-sized speed tier.")
        if int(row["tenure"]) <= 12:
            playbook.append("Schedule a first-year customer care check-in to resolve any setup or billing friction.")
        if not playbook:
            playbook.append("Customer shows strong loyalty signals; continue standard service with no discount needed.")

        return tier, level, action, playbook

    def predict_customer(self, payload: CustomerInput) -> PredictionResponse:
        raw_dict = payload.model_dump(exclude={"model_name"})
        df_one = engineer_features(pd.DataFrame([raw_dict]))
        X_one = df_one[FEATURES]
        X_trans = self.bundle["preprocessor"].transform(X_one)

        all_probs: Dict[str, float] = {}
        for name, clf in self.bundle["models"].items():
            all_probs[name] = round(float(clf.predict_proba(X_trans)[0, 1]), 4)

        active_model = self._resolve_model_name(payload.model_name)
        prob = all_probs[active_model]
        clipped = min(max(prob, 1e-6), 1.0 - 1e-6)
        log_odds = round(float(math.log(clipped / (1.0 - clipped))), 4)

        row_raw = df_one.iloc[0]
        shap_drivers, base_val = self._compute_shap_contributions(active_model, row_raw, X_trans)
        tier, level, action, playbook = self._build_playbook(row_raw, prob)

        engineered = {
            "TotalCharges": round(float(row_raw["TotalCharges"]), 2),
            "security_services_count": int(row_raw["security_services_count"]),
            "streaming_services_count": int(row_raw["streaming_services_count"]),
            "total_add_on_services": int(row_raw["total_add_on_services"]),
            "monthly_to_total_ratio": float(row_raw["monthly_to_total_ratio"]),
            "month_to_month_electronic_check": int(row_raw["month_to_month_electronic_check"]),
        }

        return PredictionResponse(
            customerID=str(row_raw["customerID"]),
            active_model=active_model,
            churn_probability=prob,
            log_odds=log_odds,
            base_log_odds=round(base_val, 4),
            risk_tier=tier,
            risk_level=level,  # type: ignore[arg-type]
            recommended_action=action,
            estimated_expected_ltv_at_risk=round(prob * 650.0, 2),
            all_model_probabilities=all_probs,
            engineered_features=engineered,
            shap_drivers=shap_drivers[:10],
            retention_playbook=playbook,
        )

    def _eval_threshold(
        self,
        y_true: np.ndarray,
        proba: np.ndarray,
        th: float,
        req: SimulationRequest,
        capacity_limit: int,
    ) -> SimulationPoint:
        preds = (proba >= th).astype(int)
        tn, fp, fn, tp = confusion_matrix(y_true, preds, labels=[0, 1]).ravel()
        total_flagged = int(fp + tp)
        overflow = max(0, total_flagged - capacity_limit)

        baseline_lost = (int(tp) + int(fn)) * req.lost_ltv
        intervention_cost = (
            fp * req.outreach_cost
            + fn * req.lost_ltv
            + tp * req.tp_adjustment_cost
            + (1.0 - req.recovery_rate) * tp * req.lost_ltv
            + overflow * req.overflow_penalty
        )
        net_savings = baseline_lost - intervention_cost

        return SimulationPoint(
            threshold=round(float(th), 2),
            net_savings=round(float(net_savings), 2),
            cost_incurred=round(float(intervention_cost), 2),
            total_flagged=total_flagged,
            tp=int(tp),
            fp=int(fp),
            fn=int(fn),
            tn=int(tn),
            precision=round(float(tp / total_flagged), 4) if total_flagged > 0 else 0.0,
            recall=round(float(tp / (tp + fn)), 4) if (tp + fn) > 0 else 0.0,
            overflow=int(overflow),
        )

    def simulate_policy(self, req: SimulationRequest) -> SimulationResponse:
        if self.bundle.get("is_empty"):
            zero_pt = SimulationPoint(threshold=0.21, net_savings=0.0, cost_incurred=0.0, total_flagged=0, tp=0, fp=0, fn=0, tn=0, precision=0.0, recall=0.0, overflow=0)
            return SimulationResponse(model_name="Awaiting Data", cohort_size=0, total_churners=0, capacity_limit=0, selected=zero_pt, naive_default=zero_pt, optimal=zero_pt, savings_delta_vs_naive=0.0, curve=[])
        holdout_df: pd.DataFrame = self.bundle["holdout_df"]
        y_true = holdout_df["churn_label"].to_numpy(dtype=int) if "churn_label" in holdout_df.columns else np.zeros(len(holdout_df), dtype=int)
        model_name = self._resolve_model_name(req.model_name)
        proba = holdout_df[f"prob_{model_name}"].to_numpy(dtype=float) if f"prob_{model_name}" in holdout_df.columns else holdout_df["pred_proba"].to_numpy(dtype=float)

        cohort_size = len(y_true)
        total_churners = int(y_true.sum())
        capacity_limit = int(req.capacity_pct * cohort_size)

        thresholds = np.round(np.linspace(0.05, 0.95, 91), 2)
        curve = [self._eval_threshold(y_true, proba, float(th), req, capacity_limit) for th in thresholds]
        selected = self._eval_threshold(y_true, proba, req.threshold, req, capacity_limit)
        naive_default = self._eval_threshold(y_true, proba, 0.50, req, capacity_limit)
        optimal = max(curve, key=lambda p: p.net_savings)

        return SimulationResponse(
            model_name=model_name,
            cohort_size=cohort_size,
            total_churners=total_churners,
            capacity_limit=capacity_limit,
            selected=selected,
            naive_default=naive_default,
            optimal=optimal,
            savings_delta_vs_naive=round(selected.net_savings - naive_default.net_savings, 2),
            curve=curve,
        )

    def get_customer_record(self, customer_id: str) -> Optional[Dict[str, Any]]:
        df: pd.DataFrame = self.bundle["holdout_df"]
        matches = df[df["customerID"].astype(str) == str(customer_id)]
        if matches.empty:
            return None
        r = matches.iloc[0]
        resolved = self._resolve_model_name(None)
        prob_col = f"prob_{resolved}"
        raw_cols = self.bundle.get("raw_columns") or [
            c for c in df.columns if not c.startswith("prob_") and c not in {"pred_proba", "churn_label", "pca_x", "pca_y", "is_anomaly", "anomaly_score", "segment_name", "estimated_clv", "revenue_at_risk", "uplift_tier", "decile"}
        ]
        raw_attrs = {c: (None if pd.isna(r[c]) else (r[c].item() if hasattr(r[c], "item") else r[c])) for c in raw_cols if c in r.index}
        return {
            "customerID": str(r["customerID"]),
            "churn_probability": float(r[prob_col]) if prob_col in r.index else float(r.get("pred_proba", 0.0)),
            "estimated_clv": float(r.get("estimated_clv", 0.0)),
            "revenue_at_risk": float(r.get("revenue_at_risk", 0.0)),
            "segment_name": str(r.get("segment_name", "At-Risk Account")),
            "is_anomaly": int(r.get("is_anomaly", 0)),
            "raw_attributes": raw_attrs,
            "raw_row": r,
        }

    def get_customers(
        self,
        model_name: Optional[str] = None,
        search: Optional[str] = None,
        risk_tier: Optional[str] = None,
        contract: Optional[str] = None,
        decile: Optional[str] = None,
        segment: Optional[str] = None,
        anomaly_only: bool = False,
        page: int = 1,
        page_size: int = 20,
    ) -> Dict[str, Any]:
        if self.bundle.get("is_empty"):
            return {
                "total": 0,
                "page": page,
                "page_size": page_size,
                "total_pages": 1,
                "active_model": "Awaiting Data",
                "items": [],
            }
        df: pd.DataFrame = self.bundle["holdout_df"].copy()
        resolved = self._resolve_model_name(model_name)
        prob_col = f"prob_{resolved}"
        df["active_prob"] = df[prob_col] if prob_col in df.columns else df["pred_proba"]
        df = df.sort_values("active_prob", ascending=False).reset_index(drop=True)
        n_deciles = min(10, max(1, len(df)))
        df["active_decile"] = pd.qcut(
            df.index, q=n_deciles, labels=[f"D{i}" for i in range(1, n_deciles + 1)], duplicates="drop"
        ).astype(str)

        def _tier(p: float) -> str:
            if p >= 0.45:
                return "high"
            if p >= 0.25:
                return "moderate"
            return "low"

        df["risk_level"] = df["active_prob"].apply(_tier)

        if search:
            q = search.strip().lower()
            search_cols = [c for c in ["customerID", "customer_name", "full_name", "city"] if c in df.columns]
            mask = pd.Series(False, index=df.index)
            for sc in search_cols:
                mask = mask | df[sc].astype(str).str.lower().str.contains(q, na=False)
            df = df[mask]
        if risk_tier and risk_tier != "all":
            df = df[df["risk_level"] == risk_tier]
        if contract and contract != "all" and "Contract" in df.columns:
            df = df[df["Contract"] == contract]
        if decile and decile != "all":
            df = df[df["active_decile"] == decile]
        if segment and segment != "all" and "segment_name" in df.columns:
            df = df[df["segment_name"] == segment]
        if anomaly_only and "is_anomaly" in df.columns:
            df = df[df["is_anomaly"] == 1]

        total = len(df)
        start = max(0, (page - 1) * page_size)
        end = start + page_size
        slice_df = df.iloc[start:end]

        raw_cols = self.bundle.get("raw_columns") or [
            c for c in df.columns
            if not c.startswith("prob_") and c not in {"pred_proba", "active_prob", "active_decile", "risk_level", "churn_label", "pca_x", "pca_y", "is_anomaly", "anomaly_score", "segment_name", "estimated_clv", "revenue_at_risk", "uplift_tier", "decile"}
        ]

        records = []
        for _, r in slice_df.iterrows():
            raw_attrs = {
                c: (None if pd.isna(r[c]) else (r[c].item() if hasattr(r[c], "item") else r[c]))
                for c in raw_cols
                if c in r.index
            }
            rec: Dict[str, Any] = {
                "customerID": str(r["customerID"]),
                "churn_probability": round(float(r["active_prob"]), 4),
                "actual_churn": int(r.get("churn_label", 0)),
                "decile": r["active_decile"],
                "risk_level": r["risk_level"],
                "segment_name": str(r.get("segment_name", "Core Value Accounts")),
                "estimated_clv": round(float(r.get("estimated_clv", 0.0)), 2),
                "revenue_at_risk": round(float(r.get("revenue_at_risk", 0.0)), 2),
                "uplift_tier": str(r.get("uplift_tier", "Standard")),
                "is_anomaly": int(r.get("is_anomaly", 0)),
                "anomaly_score": round(float(r.get("anomaly_score", 0.0)), 3),
                "raw_attributes": raw_attrs,
            }
            # Include normalized fields ONLY if those columns genuinely exist in the active dataset
            for opt_col in ["Contract", "tenure", "MonthlyCharges", "TotalCharges", "PaymentMethod", "InternetService"]:
                if opt_col in raw_cols and opt_col in r.index and not pd.isna(r[opt_col]):
                    rec[opt_col] = r[opt_col].item() if hasattr(r[opt_col], "item") else r[opt_col]
            records.append(rec)

        return {
            "total": total,
            "page": page,
            "page_size": page_size,
            "total_pages": max(1, math.ceil(total / page_size)),
            "active_model": resolved,
            "items": records,
        }

    def score_batch_dataframe(
        self, df_raw: pd.DataFrame, model_name: Optional[str] = None, threshold: float = 0.21
    ) -> Dict[str, Any]:
        missing = [c for c in REQUIRED_INPUT_COLS if c not in df_raw.columns]
        if missing:
            raise ValueError(f"Missing required columns in uploaded CSV: {', '.join(missing)}")

        resolved = self._resolve_model_name(model_name)
        df_clean = engineer_features(df_raw)
        X_trans = self.bundle["preprocessor"].transform(df_clean[FEATURES])
        clf = self.bundle["models"][resolved]
        probs = clf.predict_proba(X_trans)[:, 1]

        df_clean["churn_probability"] = np.round(probs, 4)
        df_clean["flagged_for_retention"] = (probs >= threshold).astype(int)
        df_clean["risk_level"] = np.where(
            probs >= 0.45, "High Risk", np.where(probs >= 0.25, "Moderate Risk", "Low Risk")
        )
        df_clean["expected_ltv_at_risk"] = np.round(probs * 650.0, 2)

        df_sorted = df_clean.sort_values("churn_probability", ascending=False).reset_index(drop=True)

        summary = {
            "total_scored": int(len(df_sorted)),
            "flagged_count": int(df_sorted["flagged_for_retention"].sum()),
            "avg_churn_probability": round(float(probs.mean()), 4),
            "high_risk_count": int((probs >= 0.45).sum()),
            "moderate_risk_count": int(((probs >= 0.25) & (probs < 0.45)).sum()),
            "low_risk_count": int((probs < 0.25).sum()),
            "total_expected_ltv_at_risk": round(float(df_sorted["expected_ltv_at_risk"].sum()), 2),
            "threshold_used": threshold,
            "model_used": resolved,
        }

        preview_cols = [
            "customerID",
            "Contract",
            "tenure",
            "MonthlyCharges",
            "PaymentMethod",
            "InternetService",
            "security_services_count",
            "churn_probability",
            "risk_level",
            "flagged_for_retention",
            "expected_ltv_at_risk",
        ]
        top_records = df_sorted[preview_cols].head(50).to_dict(orient="records")
        csv_export = df_sorted[preview_cols].to_csv(index=False)

        return {
            "summary": summary,
            "top_at_risk": top_records,
            "csv_content": csv_export,
        }


_tenant_engines: Dict[int, RetentionIQEngine] = {}


def get_engine(org_id: int = 1) -> RetentionIQEngine:
    oid = int(org_id)
    if oid not in _tenant_engines:
        _tenant_engines[oid] = RetentionIQEngine(org_id=oid)
    return _tenant_engines[oid]
