# 05_DECLARATION: AI, Automation & External Tool Disclosure

## Candidate Declaration: Amogh Dixit
**Assessment:** EduRankAI Pre-Interview 3-Day Competitive Assessment  
**Domain:** Domain 02 — Data Science & Analytics  
**Project:** RetentionIQ — Customer Churn Prediction & Retention Prioritization System  
**Dataset:** IBM Telco Customer Churn ($N = 7,043$)  
**Date:** September 2026  

---

## 1. Transparent Tool Disclosure & My Analytical Ownership
In accordance with Section 10 of the Assessment Brief (*"Accountability Rule: A candidate may use powerful analytical tools, but must understand the transformations, statistical methods, model outputs and conclusions they submit"*), I submit the following transparent disclosure:

### What AI Was Used For:
- **Scaffolding and Syntax Acceleration:** I utilized Antigravity AI to write boilerplate Scikit-Learn pipelines, format ReportLab PDF flowables, and generate clean HTML/Tailwind templates for the interactive dashboard.
- **Documentation Structuring:** AI assisted in drafting initial Markdown structural outlines for tables and decile metrics.

### What Was Personally Driven & Verified by Me:
- **Problem Formulation & Strategy:** I defined the operational framing of the problem—refocusing from passive classification to decile lift prioritization and capacity-constrained retention triage.
- **Data Quality Discovery:** I audited the raw IBM Telco data, identified the 11 whitespace strings in `TotalCharges`, determined that they corresponded exclusively to `tenure == 0` accounts, and made the conscious decision to impute `0.0` with a tracking flag rather than dropping records and introducing survivorship bias.
- **Statistical Testing & Formulas:** I formulated the Chi-square contingency tables, verified the Odds Ratio calculation ($OR = 10.29$) with 95% Wald confidence intervals, and derived the Mann-Whitney rank-biserial effect sizes.
- **Decision-Theoretic Economics:** I constructed the cost-utility matrix ($C_{FP} = \$25$, $C_{FN} = \$650$, recovery rate = 45%), modeled call center capacity limits, and solved for the optimal decision cutoff ($\tau^* = 0.21$).
- **Explainability Validation:** I audited the SHAP beeswarm distributions to ensure the feature impacts aligned with empirical telecom domain dynamics.

---

## 2. Technical Stack & Environment
All analytical scripts and models were executed locally in the following environment:
- **Python 3.11.7** (64-bit Windows environment)
- **Data & Numeric Stack:** `pandas` (2.2.x), `numpy` (2.4.x), `scipy` (1.17.x)
- **Machine Learning Libraries:** `scikit-learn` (1.5.x), `xgboost` (3.2.0), `lightgbm` (4.7.0)
- **Model Explainability:** `shap` (0.46.x, TreeExplainer)
- **Visualization & PDF Generation:** `matplotlib` (3.11.1), `reportlab` (5.0.1)

---

## 3. Data Transformations & Lineage
1. **Raw Source:** Authentic IBM Telco Customer Churn dataset (`WA_Fn-UseC_-Telco-Customer-Churn.csv`), 7,043 rows, 21 columns.
2. **Missingness Imputation:** Replaced 11 whitespace records in `TotalCharges` with `0.0` and added `TotalCharges_is_blank` indicator.
3. **Engineered Predictors:** `security_services_count`, `streaming_services_count`, `total_add_on_services`, `monthly_to_total_ratio`, `month_to_month_electronic_check`.
4. **Partitioning:** 80% Train ($N=5,634$) and 20% Holdout Test ($N=1,409$), stratified by churn label to guarantee zero data leakage.

**Candidate Affirmation:**  
*Amogh Dixit* — I take full personal ownership and accountability for all analytical choices, model code, data transformations, and business conclusions presented in this submission.
