# 03_DATA_REFERENCE: IBM Telco Customer Churn Data Dictionary

| Variable Name | Category | Data Type | Permissible Values | Definition & Measurement Unit | Audit / Processing Note |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `customerID` | Identifier | String | E.g. `7590-VHVEG` | Unique customer account identifier | Excluded from modeling feature space. |
| `gender` | Demographics | Categorical | Female, Male | Customer biological sex | Used for subgroup fairness auditing. |
| `SeniorCitizen` | Demographics | Binary | 0, 1 | 1 = Age &ge; 65 years, 0 = Under 65 | Protected demographic attribute. |
| `Partner` | Demographics | Categorical | Yes, No | Whether customer has a partner | Household stability indicator. |
| `Dependents` | Demographics | Categorical | Yes, No | Whether customer has dependents | Household churn buffer. |
| `tenure` | Account | Integer | 0 to 72 | Number of months customer has stayed with company | Primary continuous loyalty metric. |
| `PhoneService` | Service | Categorical | Yes, No | Whether customer subscribes to landline | Base telecom service. |
| `MultipleLines` | Service | Categorical | Yes, No, No phone service | Multiple phone lines | Feature adoption depth. |
| `InternetService` | Service | Categorical | DSL, Fiber optic, No | Internet provider technology | Fiber optic has highest baseline churn. |
| `OnlineSecurity` | Service Add-on | Categorical | Yes, No, No internet service | Cybersecurity protection add-on | High churn-reduction sticky factor. |
| `OnlineBackup` | Service Add-on | Categorical | Yes, No, No internet service | Cloud backup storage add-on | Sticky retention service. |
| `DeviceProtection` | Service Add-on | Categorical | Yes, No, No internet service | Hardware insurance coverage | Sticky retention service. |
| `TechSupport` | Service Add-on | Categorical | Yes, No, No internet service | Dedicated premium technical support | High retention protective buffer. |
| `StreamingTV` | Entertainment | Categorical | Yes, No, No internet service | IPTV streaming subscription | Bandwidth consumption driver. |
| `StreamingMovies`| Entertainment | Categorical | Yes, No, No internet service | VOD movie streaming subscription | Bandwidth consumption driver. |
| `Contract` | Contractual | Categorical | Month-to-month, One year, Two year | Contract commitment terms | Single most influential churn driver. |
| `PaperlessBilling`| Billing | Categorical | Yes, No | Whether paperless invoicing is enabled | Correlation with digital engagement. |
| `PaymentMethod` | Billing | Categorical | Electronic check, Mailed check, Bank transfer, Credit card | Account payment mechanism | Electronic check has 45%+ churn rate. |
| `MonthlyCharges`| Financial | Float | $18.25 to $118.75 | Current monthly subscription billing amount | Scaled continuous feature. |
| `TotalCharges` | Financial | Float | $0.00 to $8,684.80 | Cumulative lifetime billings paid | 11 blank spaces imputed to 0.0. |
| `TotalCharges_is_blank`| Data Quality| Binary | 0, 1 | 1 = Space string in raw data (tenure 0), 0 = Normal | Data quality tracking indicator. |
| `security_services_count`| Engineered | Integer | 0 to 4 | Count of active security add-on services | Key retention sticky factor. |
| `streaming_services_count`| Engineered| Integer | 0 to 2 | Count of active streaming entertainment services | Utility bundle depth. |
| `total_add_on_services`| Engineered | Integer | 0 to 6 | Total add-on ecosystem services | Churn inversely proportional to total. |
| `monthly_to_total_ratio`| Engineered | Float | 0.000 to 1.000 | `MonthlyCharges / (TotalCharges + 1)` | Inception recency index. |
| `month_to_month_electronic_check`| Engineered | Binary | 0, 1 | M2M contract AND electronic check payment | Highest acute risk segment. |
| `Churn` | Outcome | Categorical | Yes, No | Whether customer churned in last month | Raw ground truth target. |
| `churn_label` | Outcome | Binary | 0, 1 | 1 = Churned (26.54%), 0 = Retained | Primary binary classification target. |
