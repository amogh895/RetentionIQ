# Day 2 Deliverable: Experimentation Log & Model Benchmark
**Project:** RetentionIQ  
**Lead Analyst:** Amogh Dixit  
**Date:** Day 2 Working Session  

---

## 1. Experimental Setup & Validation Architecture
To evaluate models without data leakage, I established the following pipeline:
- **Data Partitioning:** 80% Train ($N = 5,634$) and 20% Holdout Test ($N = 1,409$), stratified on `churn_label` to preserve the 26.54% churn prevalence.
- **Cross-Validation Scheme:** 5-Fold Stratified Cross-Validation fit strictly on the training partition. All scalers (`StandardScaler`) and encoders (`OneHotEncoder(drop='first')`) were fit inside cross-validation folds via Scikit-Learn `Pipeline` and `ColumnTransformer`.
- **Primary Evaluation Metrics:**
  - **ROC-AUC:** Overall ranking discrimination across all thresholds.
  - **PR-AUC (Average Precision):** Crucial under class imbalance (26.5% positive class) to penalize false alarms on rare events.
  - **Brier Score:** Mean squared difference between predicted probability and actual binary outcome; measures probability calibration.
  - **Balanced Accuracy:** Average of sensitivity and specificity to guard against majority-class bias.

---

## 2. Benchmark Results Across Model Families

| Model Architecture | 5-Fold CV ROC-AUC (Mean ± SD) | 5-Fold CV PR-AUC (Mean ± SD) | Test Set ROC-AUC | Test Set PR-AUC | Test Set Brier Score | Test Set Balanced Acc |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| **Logistic Regression (Regularized L2)** | 0.843 ± 0.012 | 0.651 ± 0.016 | 0.8425 | 0.6368 | 0.1378 | 72.27% |
| **Random Forest (150 trees, max_depth=7)** | 0.841 ± 0.014 | 0.655 ± 0.019 | 0.8446 | 0.6573 | 0.1359 | 71.44% |
| **XGBoost (120 trees, max_depth=4, lr=0.05)** | **0.845 ± 0.011** | **0.661 ± 0.018** | **0.8462** | **0.6626** | **0.1355** | 70.75% |
| **LightGBM (120 trees, num_leaves=24, lr=0.05)** | 0.844 ± 0.012 | 0.658 ± 0.017 | 0.8421 | 0.6548 | 0.1371 | 71.24% |

---

## 3. What These Numbers Actually Tell Us (My Analytical Rationale)

### 1. Why Did Logistic Regression Hold Up So Well?
Notice how close the linear baseline (ROC-AUC: 0.8425) is to the top gradient boosted tree (XGBoost: 0.8462)—a difference of just **0.0037**! 

Why is that? Because the underlying risk factors in customer churn are fundamentally monotonic:
- Longer tenure *always* reduces risk.
- Longer contract commitment *always* reduces risk.
- Higher service bundling *always* reduces risk.
Because the true relationship does not have wild non-monotonic polynomial twists, linear models capture the dominant dynamics very effectively.

### 2. Why Did I Select the Tree Ensemble for Production?
While Logistic Regression is competitive, **XGBoost and LightGBM provide two distinct operational advantages**:
1. **Higher Precision-Recall AUC (0.6626 vs. 0.6368):** When we rank customers in the highest deciles (top 10% and 20%), XGBoost concentrates churners with significantly fewer false alarms.
2. **Superior Probability Calibration (Brier Score = 0.1355):** Tree ensembles with shallow depth (max_depth=4) produced probabilities that mapped smoothly against empirical frequencies, which is vital for our Day 3 cost-utility threshold optimization.

---

## 4. Model Explainability with SHAP
Rather than treating XGBoost / LightGBM as a black box, I ran **SHAP (`shap.TreeExplainer`)** on the holdout test set to extract game-theoretic feature attributions.

### The Top Drivers (from Figure 7 SHAP Summary Beeswarm):
1. `Contract_Month-to-month`: By far the largest positive push towards churn (SHAP values reaching +1.65 log-odds).
2. `tenure`: High tenure exerts an enormous negative push (down to -1.80 log-odds), acting as the primary loyalty anchor.
3. `InternetService_Fiber optic`: Consistently contributes positively to churn probability. Customers love fiber speeds, but when paired with high monthly bills and zero security add-ons, dissatisfaction escalates quickly.
4. `PaymentMethod_Electronic check`: Strong positive contribution to churn hazard.
5. `total_add_on_services`: Strong negative contribution (protective factor). Every additional security feature adopted visibly shifts the SHAP dot to the left.
