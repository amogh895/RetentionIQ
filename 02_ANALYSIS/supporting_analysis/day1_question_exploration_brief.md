# Day 1 Deliverable: Question Exploration Brief
**Project:** RetentionIQ — Customer Churn Prediction & Retention Prioritization System  
**Lead Analyst:** Amogh Dixit  
**Date:** Day 1 Working Session  

---

## 1. Why This Problem Matters (and Who Needs the Answer)
When speaking with retention leads in telecommunications, one reality becomes clear very quickly: **customer acquisition is bleeding cash**. Acquiring a new postpaid subscriber routinely costs $300 to $450 in handset subsidies, sales commissions, and marketing overhead. Meanwhile, Average Revenue Per User (ARPU) sits between $60 and $85 per month. 

If a subscriber churns within their first 12 months, the telecom provider never breaks even on that customer. 

The primary stakeholders for this work are:
1. **The VP of Customer Retention & Lifecycle Marketing**: Needs to know which segments of the subscriber base are actively eroding and where to allocate the quarterly promotional retention budget.
2. **Call Center Retention Supervisors**: Manage outbound calling queues. They have finite capacity—an outbound retention agent can realistically make 35 to 45 high-touch calls a day. If we hand them 10,000 "flagged" customers without ranking, they drown.
3. **Product & Plan Managers**: Need to understand which contract terms and service bundles (e.g., TechSupport, OnlineSecurity) actually act as retention anchors versus which ones correlate with immediate churn.

---

## 2. Framing the Core Question
Rather than asking a generic textbook question like *"Can an algorithm predict churn?"*, I framed this project around an operational decision problem:

> **Core Analytical Question:**  
> *"How accurately can we identify at-risk telecom subscribers before their billing cycle lapses, and how can we rank them into prioritized risk tiers so a retention team with finite call capacity captures the maximum possible lost revenue?"*

### Breaking Down the Mechanics:
- **Leading vs. Lagging Signals:** Does contract type (Month-to-month vs. Multi-year) and payment channel (Electronic check) tell us enough about customer fragility before they actually phone in to cancel?
- **The Service Bundle Moat:** Many telcos push add-ons like streaming or device protection. Do these add-ons actually build "stickiness," or do they just drive up monthly bills to the point where customers experience bill shock and leave?
- **Operational Feasibility:** What percentage of total churners can we capture if retention agents only have bandwidth to call the top 20% highest-risk subscribers?

---

## 3. What I Chose NOT to Do (Scope Discipline)
A common mistake in churn modeling is trying to solve too many things at once:
- **I am NOT predicting customer lifetime value (LTV) from scratch.** Instead, I use empirical annualized revenue ($MonthlyCharges \times 12 \approx \$650) as a benchmark to ground the decision economics.
- **I am NOT treating this as a simple accuracy contest.** In a dataset where ~26.5% of customers churn, a naive dummy model that predicts "Nobody churns" achieves 73.5% accuracy while being 100% useless to the business. My focus is strictly on **ROC-AUC, PR-AUC, Calibration (Brier Score), and Decile Lift**.
- **I am avoiding black-box complexity without justification.** If a regularized Logistic Regression model can provide 95% of the predictive lift of a tuned tree ensemble while offering direct, transparent odds ratios that call center managers can explain to agents, that trade-off must be tested and defended honestly.
