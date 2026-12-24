# RetentionIQ — Customer Churn Prediction & Retention Prioritization System
## EduRankAI Pre-Interview 3-Day Competitive Challenge (Domain 02: Data Science & Analytics)

**Candidate:** Amogh Dixit  
**Project Name:** RetentionIQ  
**Dataset:** IBM Telco Customer Churn (`WA_Fn-UseC_-Telco-Customer-Churn.csv`, $N = 7,043$)  
**Domain:** Telecommunications / Customer Analytics  
**Primary Task:** Binary Churn Prediction  
**Secondary Task:** Churn-Risk Ranking & Retention Prioritization (Decile Lift & Cumulative Gains)  
**Explainability:** SHAP (TreeExplainer on Gradient Boosted Trees)  
**Models Evaluated:** Logistic Regression + Random Forest + XGBoost + LightGBM  
**Validation Framework:** Stratified 5-Fold Cross-Validation + 80/20 Holdout Test + Threshold/Lift Analysis  
**Output:** Reproducible Notebook + Formal Report (PDF & Markdown) + Evidence Charts + Interactive Dashboard  

---

## Quick Navigation for Reviewers

| Deliverable Component | File Link | Description |
| :--- | :--- | :--- |
| **01. Formal Analytical Report** | [`01_FINAL_REPORT_RetentionIQ.pdf`](01_FINAL_REPORT_RetentionIQ.pdf) (or [`01_FINAL_REPORT/01_FINAL_REPORT.pdf`](01_FINAL_REPORT/01_FINAL_REPORT.pdf)) | Publication-grade, 12-section PDF report with tables, callouts, and embedded high-res figures. |
| **02. Interactive Decision Dashboard** | [`02_ANALYSIS/dashboard_source/index.html`](02_ANALYSIS/dashboard_source/index.html) | Standalone interactive web dashboard with live threshold slider, decile lift table, customer health scorer, and evidence gallery. |
| **03. Interactive Jupyter Notebook** | [`02_ANALYSIS/notebook/edurank_data_science_challenge.ipynb`](02_ANALYSIS/notebook/edurank_data_science_challenge.ipynb) | Complete Jupyter notebook with narrative markdown, code cells, and diagnostics. |
| **04. Analytical Python Pipeline** | [`02_ANALYSIS/scripts/run_retentioniq_pipeline.py`](02_ANALYSIS/scripts/run_retentioniq_pipeline.py) | Python pipeline executing data cleaning, hypothesis testing, model benchmarking, SHAP explainability, and decile lift ranking. |
| **05. Day 1 Deliverables** | [`02_ANALYSIS/supporting_analysis/`](02_ANALYSIS/supporting_analysis/) | Contains `day1_question_exploration_brief.md`, `day1_source_shortlist.md`, and `day1_data_understanding_note.md`. |
| **06. Day 2 Deliverables** | [`02_ANALYSIS/supporting_analysis/day2_experimentation_log.md`](02_ANALYSIS/supporting_analysis/day2_experimentation_log.md) | 5-Fold cross-validation benchmarks across LR, RF, XGBoost, and LightGBM. |
| **07. Day 3 Deliverables** | [`02_ANALYSIS/supporting_analysis/day3_validation_refinement.md`](02_ANALYSIS/supporting_analysis/day3_validation_refinement.md) | Decile lift ranking table, cumulative gains, and decision frontier optimization (&tau;* = 0.21). |
| **08. Data Reference & Schema** | [`03_DATA_REFERENCE/`](03_DATA_REFERENCE/) | `source_information.md`, `data_dictionary.md`, `Telco-Customer-Churn-Raw.csv`, and `Telco-Customer-Churn-Cleaned.csv`. |
| **09. Visual Evidence Suite** | [`04_EVIDENCE/`](04_EVIDENCE/) | High-resolution publication charts across `exploration/`, `validation/`, and `final_outputs/` (including SHAP summary plot). |
| **10. AI & Tool Disclosure** | [`05_DECLARATION/AI_EXTERNAL_TOOLS.md`](05_DECLARATION/AI_EXTERNAL_TOOLS.md) | Transparent disclosure meeting Section 10 accountability guidelines. |

---

## Submission Package Folder Structure

As requested in Section 07 of the specification, the complete package is mirrored in:
```
AMOGH_DIXIT_DATA_SCIENCE_ANALYTICS/
├── 01_FINAL_REPORT.pdf
├── 02_ANALYSIS/
│   ├── notebook/
│   │   └── edurank_data_science_challenge.ipynb
│   ├── scripts/
│   │   ├── clean_and_prepare_telco.py
│   │   ├── run_retentioniq_pipeline.py
│   │   └── generate_pdf_report.py
│   ├── dashboard_source/
│   │   └── index.html
│   └── supporting_analysis/
│       ├── day1_question_exploration_brief.md
│       ├── day1_source_shortlist.md
│       ├── day1_data_understanding_note.md
│       ├── day2_experimentation_log.md
│       ├── day3_validation_refinement.md
│       └── pipeline_metrics.json
├── 03_DATA_REFERENCE/
│   ├── source_information.md
│   ├── data_dictionary.md
│   ├── Telco-Customer-Churn-Raw.csv
│   └── Telco-Customer-Churn-Cleaned.csv
├── 04_EVIDENCE/
│   ├── exploration/
│   │   ├── fig1_churn_by_contract_and_tenure.png
│   │   ├── fig2_monthly_charges_and_services.png
│   │   ├── fig3_spearman_correlation_matrix.png
│   │   └── fig4_payment_method_and_billing.png
│   ├── validation/
│   │   ├── fig5_roc_and_pr_curves.png
│   │   ├── fig6_calibration_curves.png
│   │   ├── fig7_shap_summary_plot.png
│   │   └── fig8_cumulative_gains_and_lift_curve.png
│   └── final_outputs/
│       ├── fig9_retention_cost_frontier.png
│       └── fig10_customer_risk_tier_distribution.png
└── 05_DECLARATION/
    └── AI_EXTERNAL_TOOLS.md
```

---

## Executive Results & Analytical Defense

1. **Contractual Vulnerability vs. Service Stickiness**:
   - Month-to-Month contracts have an **Odds Ratio of 10.29** (95% CI: 8.83–11.99, $\chi^2 = 1153.97$, $p < 0.001$) of churning over multi-year contracts.
   - Subscribers with zero security add-ons churn at **41.8%**, while subscribers with 3 or 4 security add-ons churn at under **12.5%**.

2. **Model Benchmark Results (80/20 Stratified Holdout Test)**:
   - **XGBoost**: Test ROC-AUC = **0.8462**, PR-AUC = **0.6626**, Brier Score = **0.1355**
   - **LightGBM**: Test ROC-AUC = **0.8421**, PR-AUC = **0.6548**, Brier Score = **0.1371**
   - **Random Forest**: Test ROC-AUC = **0.8446**, PR-AUC = **0.6573**, Brier Score = **0.1359**
   - **Logistic Regression**: Test ROC-AUC = **0.8425**, PR-AUC = **0.6368**, Brier Score = **0.1378**

3. **SHAP Explainability (TreeExplainer)**:
   - Evaluated game-theoretic feature attribution on the holdout test set.
   - Month-to-month contracts and Electronic check payment drive the strongest positive contributions to churn log-odds, while high tenure and security add-on counts provide a powerful negative push (retention anchor).

4. **Secondary Task: Decile Lift & Prioritization**:
   - **Decile 1 (Top 10% Risk)**: 76.6% churn rate, **2.89x Lift Multiplier**.
   - **Decile 1 & 2 (Top 20% Risk)**: Captures exactly **50.0% of all churners** in the customer base.
   - **Top 40% Risk**: Captures **78.9% of all churners**.

5. **Decision Frontier Optimization (Day 3 Refinement)**:
   - Default threshold ($\tau = 0.50$) misses **46.8% of churners** (175 subscribers).
   - Optimizing under telecom retention unit economics ($25 outreach cost, $650 lost customer LTV, 422 call capacity cap) identifies **$\tau^* = 0.21$**.
   - Captures **85.3% of churners** (319/374), yielding **+$16,110 in net incremental preserved value** on the holdout set.

---

## Visual Evidence & Diagnostic Gallery

### 1. Exploratory Churn Analysis & Risk Drivers

#### Figure 1: Churn by Contract Type & Tenure Distribution
![Figure 1: Churn by Contract Type & Tenure Distribution](04_EVIDENCE/exploration/fig1_churn_by_contract_and_tenure.png)
*Insight: Month-to-month contracts present an extreme churn vulnerability (Odds Ratio 10.29, $p < 0.001$), with churn rate concentrating heavily in the initial 12–20 months of tenure before stabilizing.*

#### Figure 2: Monthly Charges & Security Add-On Bundles
![Figure 2: Monthly Charges & Security Add-On Bundles](04_EVIDENCE/exploration/fig2_monthly_charges_and_services.png)
*Insight: Customers lacking security services (Online Security, Tech Support, Device Protection, Online Backup) exhibit a 41.8% churn rate, compared to under 12.5% for subscribers with 3 or more bundled security services.*

#### Figure 3: Spearman Rank Correlation Matrix
![Figure 3: Spearman Correlation Matrix](04_EVIDENCE/exploration/fig3_spearman_correlation_matrix.png)
*Insight: Strong positive rank correlations exist between tenure, monthly charges, and total lifetime spend, confirming the dual necessity of non-linear tree-based models and multi-collinearity checks.*

#### Figure 4: Payment Method Risk & Paperless Billing
![Figure 4: Payment Method Risk & Paperless Billing](04_EVIDENCE/exploration/fig4_payment_method_and_billing.png)
*Insight: Electronic check payment users experience disproportionately high attrition (45.3% churn), compared to automated ACH bank transfer (16.7%) and credit card payments (15.2%).*

---

### 2. Model Performance, Discrimination & Calibration

#### Figure 5: ROC-AUC and Precision-Recall Curves (Holdout Test Set)
![Figure 5: ROC and PR Curves](04_EVIDENCE/validation/fig5_roc_and_pr_curves.png)
*Insight: XGBoost and LightGBM achieve test ROC-AUC scores of 0.8462 and 0.8421, with PR-AUC of 0.6626, substantially outperforming the uncalibrated baseline.*

#### Figure 6: Probability Calibration & Brier Reliability Curves
![Figure 6: Calibration Curves](04_EVIDENCE/validation/fig6_calibration_curves.png)
*Insight: Calibration curves demonstrate close alignment with the ideal diagonal (Brier Score = 0.1355 for XGBoost), validating that predicted probabilities correspond directly to true empirical event likelihoods.*

---

### 3. Model Explainability & Feature Attribution

#### Figure 7: SHAP Beeswarm Summary Plot (Gradient Boosted Trees)
![Figure 7: SHAP Summary Plot](04_EVIDENCE/validation/fig7_shap_summary_plot.png)
*Insight: Game-theoretic SHAP feature attributions identify contract type, tenure, monthly charges, and electronic check billing as dominant churn drivers, providing transparent, auditable decision rationale for every prediction.*

---

### 4. Retention Prioritization & Decision Economics

#### Figure 8: Cumulative Gains & Decile Lift Curves
![Figure 8: Cumulative Gains and Lift Curve](04_EVIDENCE/validation/fig8_cumulative_gains_and_lift_curve.png)
*Insight: Decile 1 achieves a 2.89x Lift Multiplier with a 76.6% churn rate. Targeting the top 20% highest-risk accounts captures exactly 50.0% of all potential churners, maximizing marketing outreach efficiency.*

#### Figure 9: Retention Cost Frontier & Profit-Optimal Threshold
![Figure 9: Retention Cost Frontier](04_EVIDENCE/final_outputs/fig9_retention_cost_frontier.png)
*Insight: Under operational unit economics ($25 outreach cost, $650 preserved LTV, 422 outreach capacity), the optimal decision threshold shifts from default $\tau = 0.50$ to $\tau^* = 0.21$, unlocking +$16,110 in net preserved customer value.*

#### Figure 10: Customer Risk Tier Distribution
![Figure 10: Customer Risk Tier Distribution](04_EVIDENCE/final_outputs/fig10_customer_risk_tier_distribution.png)
*Insight: Actionable tier allocation (Low < 20%, Medium 20–50%, High 50–75%, Critical > 75%) allows retention teams to deploy automated re-engagement vs. high-touch account management accordingly.*

---

## Live Full-Stack Enterprise AI Platform (FastAPI + Next.js + LangGraph)

RetentionIQ is a unified multi-industry Customer Retention & Intelligence Platform combining Supervised Machine Learning, Unsupervised Learning, PyTorch Deep Learning, Explainable AI, Survival & CLV Analytics, and LangGraph Agentic Workflow Automation behind a clean business-facing Next.js interface (`frontend/`) powered by FastAPI (`backend/`).

### Core Platform Capabilities (8 Business Modules)
- **1. Business Overview (`GET /api/overview`)**: Organization-wide churn & revenue-at-risk KPIs, plain-language business takeaways, Apache ECharts capture curves, and automatic evaluation across 5 engines (**PyTorch Deep Learning `TabularResNet`**, XGBoost, LightGBM, Random Forest, and Logistic Regression) — automatically selecting the validated champion model.
- **2. Customer Intelligence (`GET /api/customers`)**: Interactive **TanStack Table** directory with search, risk/segment/anomaly filters, CLV & revenue-at-risk tracking, and one-click LangGraph workflow generation.
- **3. Retention Analytics**: Unsupervised **K-Means behavioral segmentation**, **PyTorch Autoencoder + Isolation Forest** anomaly detection, PCA cluster & anomaly scatter map, and **Kaplan-Meier Survival Curves** by contract length.
- **4. Predictive Intelligence (`POST /api/predict`)**: Real-time customer churn risk scoring with explainable risk drivers (Integrated Gradients for PyTorch / SHAP for trees) and suggested retention actions.
- **5. Revenue & CLV Intelligence (`POST /api/simulate-threshold`)**: 24-month CLV & revenue-at-risk breakdown, uplift actionability tiers, and an interactive Outreach Budget & Savings Planner.
- **6. Retention Campaigns (`GET/POST /api/campaigns`)**: Segment-targeted campaign planner with projected savings and ROI tracking persisted via SQLAlchemy.
- **7. AI Automation (`GET /api/workflows`, `POST /api/workflows/...`)**: **LangGraph** multi-agent pipeline (Supervisor, Risk Analysis, Retention Strategy, Communication, Workflow Prep) with **Human-in-the-Loop** manager approval, editable email drafts, n8n webhook payload generation, and closed-loop outcome tracking.
- **8. Data Sources (`POST /api/dataset/upload`, `POST /api/dataset/sample`, `POST /api/batch-predict`)**: Multi-industry adapters (**Telecom, SaaS, E-commerce, Banking, EdTech**), automated CSV validation/deduplication/imputation reports, bulk CSV scoring, and database ingestion audit logs.

### Run Locally (Single-Server Production Mode)
```bash
# 1. Install backend dependencies (if not already installed)
pip install -r backend/requirements.txt

# 2. Build the Next.js frontend static export
cd frontend
npm install
npm run build
cd ..

# 3. Start the live full-stack server (API + UI at http://127.0.0.1:8000)
python run_app.py
```

### Run With Docker Compose (PostgreSQL + FastAPI + n8n)
```bash
docker compose up --build
```

### Run in Development Mode (Hot Module Reload)
```bash
# Terminal 1: FastAPI Enterprise Backend
uvicorn backend.main:app --reload --port 8000

# Terminal 2: Next.js Dev Server (connects to FastAPI on :8000)
cd frontend && npm run dev
```

---

## How to Reproduce Analytical Pipeline

```bash
# 1. Clean data and engineer features
python 02_ANALYSIS/scripts/clean_and_prepare_telco.py

# 2. Run statistical tests, models, SHAP, and decile lift analysis
python 02_ANALYSIS/scripts/run_retentioniq_pipeline.py

# 3. Re-compile the publication-grade PDF report
python 02_ANALYSIS/scripts/generate_pdf_report.py
```

To view the standalone static snapshot dashboard:
- Open [`02_ANALYSIS/dashboard_source/index.html`](02_ANALYSIS/dashboard_source/index.html) in any web browser.
