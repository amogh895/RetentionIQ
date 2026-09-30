# Day 3 Deliverable: Validation, Decile Lift & Decision Economics
**Project:** RetentionIQ  
**Lead Analyst:** Amogh Dixit  
**Date:** Day 3 Working Session  

---

## 1. The Secondary Task: Why Decile Ranking Matters More Than Accuracy
In an operational telecommunications setting, a churn prediction model is rarely used as an automated binary on/off switch. 

Instead, it functions as a **priority queue**: every Monday morning, the data pipeline runs, scores all 100,000+ active subscribers, and ranks them from highest to lowest risk. The call center then calls down the list until their weekly outbound dialer budget is exhausted.

### Decile Lift Table (Holdout Test Set $N = 1,409$, Baseline Churn = 26.54%):

| Decile Rank | Customers | True Churners | Empirical Churn Rate | Lift Factor vs. Average | Cumulative Churn Captured |
| :--- | :---: | :---: | :---: | :---: | :---: |
| **D1 (Top 10% Risk)** | 141 | 108 | **76.6%** | **2.89x** | **28.9%** |
| **D2 (Top 20% Risk)** | 141 | 79 | **56.0%** | **2.11x** | **50.0%** |
| **D3 (Top 30% Risk)** | 141 | 52 | 36.9% | 1.39x | 63.9% |
| **D4 (Top 40% Risk)** | 141 | 56 | 39.7% | 1.50x | **78.9%** |
| **D5 (Top 50% Risk)** | 141 | 34 | 24.1% | 0.91x | 88.0% |
| **D6 to D10** | 704 | 45 | 6.4% | 0.24x | 100.0% |

### Strategic Insight:
- In Decile 1, **more than 3 out of every 4 customers contacted are actual churners**. That is a **2.89x lift multiplier** over random outreach.
- By contacting just the **top 20% of the customer base (Deciles 1 and 2)**, the retention team intercepts **exactly 50.0% of all churners**!
- By contacting the top 40%, they intercept **nearly 80% of all churners**.
- Deciles 6 through 10 have an average churn rate of under 6.4%. Giving discounts to these customers is pure margin giveaway.

---

## 2. Decision-Theoretic Cost Frontier: Challenging the 0.50 Threshold
A standard mistake in academic machine learning is defaulting to a probability cutoff of $\tau = 0.50$. 

### Why $\tau = 0.50$ is Financially Irresponsible:
- At $\tau = 0.50$, the model flags only 310 customers out of 1,409. It catches 199 churners, but **completely misses 175 churners (46.8% false negative rate)**!
- Why does this happen? Because defaulting to 0.50 assumes that the cost of a false alarm is equal to the cost of a missed churner. In reality:
  - **Cost of a False Alarm ($C_{FP}$):** An outreach call + retention offer costs roughly **$25**.
  - **Cost of a Missed Churner ($C_{FN}$):** An unmitigated churned customer forfeits their annual contract revenue, costing roughly **$650** in lost lifetime margin.
  - A missed churner is **26 times more expensive** than an unnecessary phone call!

### Building the Cost-Utility Matrix:
- $C_{FP} = \$25$ (outreach labor & promotional discount)
- $C_{FN} = \$650$ (lost customer annualized LTV)
- $C_{TP} = \$60$ (successful concession / equipment upgrade)
- **Retention Recovery Rate:** 45% of reached customers accept the retention offer and stay (Net value preserved = $0.45 \times \$650 - \$60 = \$232.50$).
- **Call Center Capacity Cap:** 30% of cohort (~422 calls in this test sample). Overflow calls incur an overtime/contractor penalty of \$30/call.

### Optimization Results:

| Policy Formulation | Threshold ($\tau$) | Flagged Customers | Churner Recall | Precision | Net Preserved LTV |
| :--- | :---: | :---: | :---: | :---: | :---: |
| **Zero Outreach Baseline** | — | 0 | 0.0% | — | $0 (All churn lost) |
| **Naive Default Model** | $\tau = 0.50$ | 310 | 53.2% (199/374) | 64.2% | \$43,492.50 |
| **Optimal Policy Frontier** | **$\tau^* = 0.21$** | **640** | **85.3% (319/374)** | **49.8%** | **\$59,602.50** |
| **Net Operational Benefit** | **Shift $\tau \to \tau^*$** | **+330 calls** | **+32.1% (+120 churners)** | — | **+$16,110.00 Net Gain** |

### The Policy Refinement:
By lowering the decision threshold from $\tau = 0.50$ to the mathematically optimal **$\tau^* = 0.21$**, we capture **85.3% of all churners** (saving an additional 120 subscribers), generating **+$16,110 in net incremental revenue** on this test cohort alone after paying for every single phone call and promotional concession!

---

## 3. The Three-Tier Retention Action Playbook
Rather than handing retention agents a single list of names, RetentionIQ routes customers into three distinct operational tiers:

### Tier 1: Low Risk ($\hat{p} < 0.25$) — 55% of Subscriber Base
- **Profile:** Multi-year contract holders, customers with 2+ security add-ons, tenure > 24 months.
- **Action:** **Zero human outreach**. Do not offer discounts. Deliver standard billing notices and organic loyalty rewards.

### Tier 2: Moderate Risk ($0.25 \le \hat{p} < 0.45$) — 25% of Subscriber Base
- **Profile:** Month-to-month subscribers with moderate tenure; customers paying by manual check without security features.
- **Action:** **Automated digital nudge**. In-app notifications offering a $5 monthly bill credit for switching to automated credit card payment, plus a free 3-month trial of TechSupport.

### Tier 3: Priority At-Risk ($\hat{p} \ge 0.45$) — 20% of Subscriber Base
- **Profile:** Month-to-month contracts, electronic check payment, fiber optic line with zero security add-ons, tenure < 12 months.
- **Action:** **Mandatory outbound senior retention agent call**. The agent is authorized to offer a 1-year contract lock-in with a discounted rate and a complimentary security bundle.
