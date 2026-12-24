# RetentionIQ ML Model Lifecycle & Monitoring

## 1. Candidate Models & Deep Learning
- **Supervised & Deep Learning**: `Logistic Regression`, `Random Forest`, `XGBoost`, `LightGBM`, and `PyTorchChurnClassifier` (`TabularResNet` with `LayerNorm`, `SiLU`, `Dropout`, `BCEWithLogitsLoss` class weighting, early stopping, and best-checkpoint restoration).
- **Unsupervised & Survival**: `KMeans` segmentation (evaluated with Silhouette Score, Davies-Bouldin Index, and bootstrap ARI stability), `PCA` 2D projection, `IsolationForest` + `PyTorchAutoencoderDetector` anomaly ensemble, and Kaplan-Meier survival curves with right-censoring awareness.
- **Uplift & CLV**: Two-Model (T-Learner) uplift evaluation reporting **Qini coefficient**, **AUUC**, and decile uplift curves, clearly separated from heuristic 24-month CLV & actionability tiers.

## 2. Controlled Retraining & MLflow Registry
- Uploading a CSV uses `retrain_mode="evaluate_only"` by default—scoring with the active champion without overwriting production models.
- Analysts/managers can stage a candidate with `retrain_mode="propose_challenger"`, logging metrics (`roc_auc`, `pr_auc`, `brier_score`, `balanced_accuracy`) to MLflow (`mlruns/`) and `model_registry` (`stage="challenger"`).
- Only `manager` or `admin` roles can promote a challenger (`POST /api/v1/mlops/promote-challenger`) or roll back (`POST /api/v1/mlops/rollback/{version_id}`).

## 3. Drift & Latency Monitoring (`GET /api/v1/mlops/monitoring`)
- **Feature Drift**: Population Stability Index (`PSI`) across `tenure`, `MonthlyCharges`, `TotalCharges`, `security_services_count`.
- **Prediction Drift**: PSI between baseline holdout probabilities and current cohort probabilities.
- **Telemetry**: Request count, 5xx errors, average API latency, and average ML inference latency.
