# 03_DATA_REFERENCE: Source Information & Lineage

## 1. Context & Dataset Provenance
- **Dataset Name**: IBM Telco Customer Churn (`WA_Fn-UseC_-Telco-Customer-Churn.csv`)
- **Origin**: IBM Business Analytics Community / Kaggle Benchmark
- **Domain**: Telecommunications & Subscription Customer Retention Analytics
- **Primary Task**: Binary Customer Churn Prediction (`churn_label` &isin; {0, 1})
- **Secondary Task**: Churn-Risk Ranking, Decile Lift Prioritization, and Capacity-Constrained Decision Optimization
- **Cohort Dimension**: 7,043 unique customer records across 21 raw features (30 features post-engineering)
- **Baseline Churn Rate**: 26.54% ($N = 1,869$ churned customers, $N = 5,174$ retained customers)

---

## 2. Ethical Data Governance & Privacy
1. **Anonymization**: All individual customer telephone numbers, billing street addresses, and social security credentials were excluded at the point of origin by IBM, using randomized pseudonymous keys (`customerID`).
2. **Fairness & Parity Auditing**: Monitored demographic variables (`gender`, `SeniorCitizen`, `Partner`, `Dependents`) to ensure algorithmic retention triage does not produce disparate impact or neglect senior citizen customer cohorts.

---

## 3. Data Collection Parameters & Extraction Integrity
- **Account Dimensions**: Contract length (Month-to-month, One year, Two year), PaymentMethod (Electronic check, Mailed check, Bank transfer, Credit card), PaperlessBilling.
- **Service Telemetry**: PhoneService, MultipleLines, InternetService (DSL, Fiber optic, No), OnlineSecurity, OnlineBackup, DeviceProtection, TechSupport, StreamingTV, StreamingMovies.
- **Billing Dimensions**: `tenure` (0 to 72 months), `MonthlyCharges` (\$18.25 to \$118.75), `TotalCharges` (\$18.80 to \$8,684.80).
- **Data Quality Trap Addressed**: 11 records in `TotalCharges` contained whitespace strings (`' '`) corresponding to new customers with `tenure == 0`. These were systematically converted to numeric 0.0 and tracked with `TotalCharges_is_blank` to prevent silent data drop.
