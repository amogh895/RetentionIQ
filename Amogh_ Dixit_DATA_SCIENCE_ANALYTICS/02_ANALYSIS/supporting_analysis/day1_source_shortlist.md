# Day 1 Deliverable: Source Shortlist & Analytical Directions
**Project:** RetentionIQ  
**Lead Analyst:** Amogh Dixit  
**Date:** Day 1 Working Session  

---

## 1. How I Evaluated Candidate Datasets
To build a defensible retention system, I needed a dataset that combined three distinct dimensions:
1. **Contractual & Administrative Terms:** Contract commitment duration, paperless billing flags, payment channels.
2. **Product & Service Telemetry:** Types of lines, internet technology (DSL vs. Fiber), and security/streaming add-on adoption.
3. **Usage & Financial Scale:** Monthly recurring charges, tenure, and cumulative lifetime charges.

Here is how I assessed the options:

| Source Evaluated | Why It Looked Promising | Why I Rejected It / What Made It Risky | Final Verdict |
| :--- | :--- | :--- | :--- |
| **Synthetic Churn Generator** | Infinite sample size, customizable distributions, zero privacy concerns. | Lacks authentic human behavioral friction; relationships are mathematically artificial; cannot test real-world data traps. | **Rejected** |
| **Public CDR (Call Detail Records) Telemetry** | Massive scale (millions of records); millisecond-level network call and tower pings. | Massive engineering overhead with very low decision relevance for marketing retention; does not connect network dropped calls directly to billing contract terms. | **Rejected as Primary** |
| **Pure Financial & Billing Ledger** | Exact invoice dates, dispute timestamps, and failed credit card transactions. | Suffers from severe *lagging indicator bias*. By the time an account shows three delinquent invoices, the customer has usually already disconnected their equipment. Offers very little early warning window. | **Rejected** |
| **IBM Telco Customer Churn Benchmark ($N = 7,043$)** | Industry-standard benchmark; captures demographic factors, service bundling, billing channels, contract duration, tenure, and known subtle real-world data flaws (e.g. whitespace string trap in TotalCharges). | It is a cross-sectional snapshot rather than a streaming longitudinal event sequence. | **SELECTED AS PRIMARY DATASET** |

---

## 2. Developing and Testing 3 Hypotheses

### Hypothesis 1: "The Price Shock Theory"
- *The Intuition:* Customers leave primarily because their monthly bill (`MonthlyCharges`) is too high.
- *My Initial Skepticism:* In my experience, customers rarely churn solely over a $10 or $15 difference if they are heavily dependent on the service.
- *What the Data Shows:* While churners do pay slightly higher monthly charges on average ($79.65 vs. $64.43), this effect is heavily confounded by fiber optic subscriptions. Customers with identical high bills who hold multi-year contracts or multiple bundled security add-ons churn at a fraction of the rate. Price alone is not the culprit.

### Hypothesis 2: "The Deep Learning Panacea"
- *The Intuition:* Complex neural networks or heavily stacked gradient boosting ensembles with dozens of engineered polynomial interactions are required to beat linear baselines.
- *Why I Challenged This:* In tabular customer datasets of 7,000 rows, deep architectures frequently overfit to noise, require heavy GPU compute, and produce uncalibrated probabilities. Most importantly, call center managers cannot interpret an opaque neural network embedding when deciding whether to offer a customer a $50 credit.
- *My Decision:* I will benchmark regularized Logistic Regression against Random Forest, XGBoost, and LightGBM. If the tree ensembles show superior discrimination, I will use **SHAP (SHapley Additive exPlanations)** to ensure full transparency.

### Hypothesis 3 (The Thesis I Chose): "The Contractual Fragility & Ecosystem Stickiness Thesis"
- *The Formulation:* Subscriber churn is fundamentally a balance between **Contractual Fragility** (Month-to-month contracts combined with non-automated payment methods like Electronic checks) and **Ecosystem Stickiness** (adopting security add-ons like TechSupport and OnlineSecurity alongside tenure accumulation).
- *Actionable Rationale:* If this thesis holds true, call center retention teams shouldn't just offer temporary bill discounts; they should aggressively steer at-risk subscribers into annual contracts with complimentary 6-month security bundles to permanently drop their churn hazard rate.
