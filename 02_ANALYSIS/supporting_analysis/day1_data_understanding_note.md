# Day 1 Deliverable: Data Understanding Note
**Project:** RetentionIQ  
**Lead Analyst:** Amogh Dixit  
**Date:** Day 1 Working Session  

---

## 1. What the Data Actually Looks Like
The IBM Telco dataset contains **7,043 unique customer accounts**. The overall churn rate is **26.54%** (1,869 churners vs. 5,174 retained accounts). This gives us a moderate class imbalance (~1:3 ratio). 

### Key Empirical Observations:
1. **The Contract Cliff:**
   - Customers on **Month-to-month contracts** churn at **42.7%**.
   - Customers on **One-year contracts** churn at **11.3%**.
   - Customers on **Two-year contracts** churn at **2.8%**.
   - That is not a subtle difference—it is a structural cliff ($\chi^2 = 1153.97$, $p < 0.001$). The Odds Ratio of churning for a month-to-month customer versus a long-term contract holder is **10.29** (95% CI: 8.83 to 11.99).
2. **The "First Year Danger Zone":**
   - Retained customers have a median tenure of **38 months**.
   - Churned customers have a median tenure of just **10 months**.
   - A non-parametric Mann-Whitney U test confirms this divergence with an effect size of **-0.480** ($p < 0.001$). If a customer makes it past month 18, their retention probability rises dramatically.
3. **The "Electronic Check" Warning Signal:**
   - 45.3% of customers who pay via Electronic Check churn. In contrast, customers paying via automated Bank Transfer or Credit Card churn at only 16.7%. Manual, monthly billing friction directly creates an exit window.
4. **The Value of Security Add-ons (The "Sticky Factor"):**
   - When looking at add-on services (`OnlineSecurity`, `OnlineBackup`, `DeviceProtection`, `TechSupport`), churn rate drops in direct proportion to adoption. Customers with zero add-ons churn at 41.8%; customers with 3 or more add-ons churn at under 12.5%.

---

## 2. Uncovering the Real-World Data Trap: The `TotalCharges` Whitespace
When inspecting raw columns, `TotalCharges` is stored as an `object` (string) rather than a float. 

### What went wrong in the raw data?
- Running a quick audit revealed **11 records** where `TotalCharges` contains an invisible single whitespace string: `' '`.
- Looking deeper at those 11 rows: **every single one of them has `tenure == 0`**. 
- These are brand-new customers who signed up right before the data snapshot was generated and have not yet completed their first monthly billing cycle.

### Why standard automated cleaning fails:
Many junior analysts blindly run `pd.to_numeric(df['TotalCharges'], errors='coerce').dropna()`. That silently drops 11 rows. While 11 rows out of 7,043 seems small, dropping them introduces **survivorship bias**: you are literally discarding all new accounts with zero tenure!

### How I handled it:
1. Converted the whitespace `' '` to `0.0`, reflecting their true accrued spend.
2. Created an explicit tracking flag: `TotalCharges_is_blank = 1`.
3. Kept all 11 customers in the dataset.

---

## 3. Pre-Modeling Feature Engineering Rationale
Rather than feeding raw categories directly into models, I engineered domain-specific metrics that reflect subscriber behavior:
- `security_services_count`: An integer sum (0 to 4) of security features (`OnlineSecurity`, `OnlineBackup`, `DeviceProtection`, `TechSupport`). This quantifies how embedded the subscriber is in the ecosystem.
- `streaming_services_count`: Integer sum (0 to 2) of entertainment features (`StreamingTV`, `StreamingMovies`).
- `monthly_to_total_ratio`: `MonthlyCharges / (TotalCharges + 1.0)`. For new accounts, this approaches 1.0; for tenured accounts, it approaches 0.0. It captures spend velocity relative to customer age.
- `month_to_month_electronic_check`: An interaction flag targeting the single most fragile customer cohort.
