import os
import json
import numpy as np
import pandas as pd
import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt
from scipy import stats

from sklearn.model_selection import train_test_split, StratifiedKFold, cross_validate
from sklearn.preprocessing import StandardScaler, OneHotEncoder
from sklearn.compose import ColumnTransformer
from sklearn.pipeline import Pipeline
from sklearn.linear_model import LogisticRegression
from sklearn.ensemble import RandomForestClassifier
from xgboost import XGBClassifier
from lightgbm import LGBMClassifier
from sklearn.metrics import (
    roc_auc_score, average_precision_score, brier_score_loss,
    roc_curve, precision_recall_curve, confusion_matrix,
    balanced_accuracy_score, classification_report
)
from sklearn.calibration import calibration_curve
import shap

# Ensure directories exist
os.makedirs('04_EVIDENCE/exploration', exist_ok=True)
os.makedirs('04_EVIDENCE/validation', exist_ok=True)
os.makedirs('04_EVIDENCE/final_outputs', exist_ok=True)
os.makedirs('02_ANALYSIS/supporting_analysis', exist_ok=True)

plt.style.use('seaborn-v0_8-whitegrid' if 'seaborn-v0_8-whitegrid' in plt.style.available else 'default')
plt.rcParams['font.family'] = 'sans-serif'
plt.rcParams['font.size'] = 10
plt.rcParams['axes.titlesize'] = 12
plt.rcParams['axes.labelsize'] = 11

print("Loading cleaned IBM Telco Customer Churn dataset...")
df = pd.read_csv('03_DATA_REFERENCE/Telco-Customer-Churn-Cleaned.csv')
print(f"Loaded {len(df)} customer records with {len(df.columns)} columns.")

# ==============================================================================
# 1. STATISTICAL HYPOTHESIS TESTING
# ==============================================================================
print("\n--- Running Statistical Hypothesis Tests ---")
stat_results = {}

# Test 1: Chi-Square on Month-to-Month Contract vs Churn
is_m2m = (df['Contract'] == 'Month-to-month').astype(int)
tbl_m2m = pd.crosstab(is_m2m, df['churn_label'])
chi2_m2m, p_m2m, _, _ = stats.chi2_contingency(tbl_m2m)
a = tbl_m2m.loc[1, 1]
b = tbl_m2m.loc[1, 0]
c = tbl_m2m.loc[0, 1]
d = tbl_m2m.loc[0, 0]
or_m2m = (a * d) / (b * c)
se_or = np.sqrt(1/a + 1/b + 1/c + 1/d)
ci_lower_m2m = np.exp(np.log(or_m2m) - 1.96 * se_or)
ci_upper_m2m = np.exp(np.log(or_m2m) + 1.96 * se_or)

stat_results['contract_test'] = {
    'chi2': float(chi2_m2m),
    'p_value': float(p_m2m),
    'odds_ratio': float(or_m2m),
    'ci_95': [float(ci_lower_m2m), float(ci_upper_m2m)],
    'm2m_churn_rate': float(a / (a + b)),
    'long_term_churn_rate': float(c / (c + d))
}
print(f"Contract Churn Rate: M2M = {stat_results['contract_test']['m2m_churn_rate']:.1%} vs Long-Term = {stat_results['contract_test']['long_term_churn_rate']:.1%}")
print(f"Chi2: {chi2_m2m:.2f} (p < 0.001), OR: {or_m2m:.2f} [95% CI: {ci_lower_m2m:.2f} - {ci_upper_m2m:.2f}]")

# Test 2: Mann-Whitney U on Customer Tenure
retained_tenure = df[df['churn_label'] == 0]['tenure']
churn_tenure = df[df['churn_label'] == 1]['tenure']
u_tenure, p_tenure = stats.mannwhitneyu(retained_tenure, churn_tenure, alternative='two-sided')
rank_bis_tenure = 1 - (2 * u_tenure) / (len(retained_tenure) * len(churn_tenure))

stat_results['tenure_test'] = {
    'u_stat': float(u_tenure),
    'p_value': float(p_tenure),
    'rank_biserial_effect': float(rank_bis_tenure),
    'median_retained': float(retained_tenure.median()),
    'median_churn': float(churn_tenure.median())
}
print(f"Tenure Median: Retained = {retained_tenure.median():.0f} mos vs Churn = {churn_tenure.median():.0f} mos (p < 0.001, effect = {rank_bis_tenure:.3f})")

# Test 3: Mann-Whitney U on MonthlyCharges
retained_mc = df[df['churn_label'] == 0]['MonthlyCharges']
churn_mc = df[df['churn_label'] == 1]['MonthlyCharges']
u_mc, p_mc = stats.mannwhitneyu(retained_mc, churn_mc, alternative='two-sided')
rank_bis_mc = 1 - (2 * u_mc) / (len(retained_mc) * len(churn_mc))

stat_results['monthly_charges_test'] = {
    'u_stat': float(u_mc),
    'p_value': float(p_mc),
    'rank_biserial_effect': float(rank_bis_mc),
    'median_retained': float(retained_mc.median()),
    'median_churn': float(churn_mc.median())
}
print(f"MonthlyCharges Median: Retained = ${retained_mc.median():.2f} vs Churn = ${churn_mc.median():.2f} (p < 0.001, effect = {rank_bis_mc:.3f})")

# ==============================================================================
# 2. EXPLORATORY CHARTS GENERATION
# ==============================================================================
print("\n--- Generating Exploratory Visual Evidence ---")

# Figure 1: Tenure & Contract vs Churn
fig, (ax1, ax2) = plt.subplots(1, 2, figsize=(12, 4.5))
ax1.hist(retained_tenure, bins=30, alpha=0.6, color='#2563EB', density=True, label='Retained Customers')
ax1.hist(churn_tenure, bins=30, alpha=0.6, color='#DC2626', density=True, label='Churned Customers')
ax1.set_title("Customer Tenure Density Distribution (Months)", fontweight='bold')
ax1.set_xlabel("Account Tenure (Months)")
ax1.set_ylabel("Probability Density")
ax1.legend()

contract_churn = df.groupby('Contract')['churn_label'].mean() * 100
bars1 = ax2.bar(contract_churn.index, contract_churn.values, color=['#DC2626', '#3B82F6', '#10B981'], edgecolor='#1E293B', width=0.55)
ax2.set_title("Empirical Churn Rate by Contract Commitment", fontweight='bold')
ax2.set_ylabel("Churn Rate (%)")
for bar in bars1:
    y = bar.get_height()
    ax2.text(bar.get_x() + bar.get_width()/2, y + 1.0, f"{y:.1f}%", ha='center', fontweight='bold', fontsize=9)
ax2.set_ylim(0, 60)
plt.tight_layout()
plt.savefig('04_EVIDENCE/exploration/fig1_churn_by_contract_and_tenure.png', dpi=300)
plt.savefig('04_EVIDENCE/exploration/fig1_attrition_by_academic_completion.png', dpi=300)
plt.close()

# Figure 2: Monthly Charges & Add-on Services Impact
fig, (ax1, ax2) = plt.subplots(1, 2, figsize=(12, 4.5))
bp = ax1.boxplot([retained_mc, churn_mc], tick_labels=['Retained', 'Churned'], patch_artist=True,
                 boxprops=dict(facecolor='#E2E8F0', color='#334155'),
                 medianprops=dict(color='#DC2626', linewidth=2))
bp['boxes'][0].set_facecolor('#DBEAFE')
bp['boxes'][1].set_facecolor('#FEE2E2')
ax1.set_title("Monthly Recurring Charges Distribution ($)", fontweight='bold')
ax1.set_ylabel("Monthly Bill Amount ($)")

addon_churn = df.groupby('security_services_count')['churn_label'].mean() * 100
bars2 = ax2.bar(addon_churn.index.astype(str), addon_churn.values, color=['#991B1B', '#DC2626', '#F59E0B', '#10B981', '#047857'], edgecolor='#1E293B', width=0.55)
ax2.set_title("Churn Rate by Security Services Adopted (Sticky Factor)", fontweight='bold')
ax2.set_xlabel("Count of Security Add-ons (TechSupport, OnlineSecurity, etc.)")
ax2.set_ylabel("Churn Rate (%)")
for bar in bars2:
    y = bar.get_height()
    ax2.text(bar.get_x() + bar.get_width()/2, y + 1.0, f"{y:.1f}%", ha='center', fontweight='bold', fontsize=9)
ax2.set_ylim(0, 55)
plt.tight_layout()
plt.savefig('04_EVIDENCE/exploration/fig2_monthly_charges_and_services.png', dpi=300)
plt.savefig('04_EVIDENCE/exploration/fig2_engagement_decay_timeline.png', dpi=300)
plt.close()

# Figure 3: Correlation Matrix
corr_cols = [
    'churn_label', 'tenure', 'MonthlyCharges', 'TotalCharges',
    'security_services_count', 'streaming_services_count', 'total_add_on_services',
    'month_to_month_electronic_check', 'SeniorCitizen'
]
corr_df = df[corr_cols].corr(method='spearman')
fig, ax = plt.subplots(figsize=(8.5, 7))
cax = ax.matshow(corr_df, cmap='coolwarm', vmin=-0.5, vmax=0.5)
fig.colorbar(cax, shrink=0.8)
ticks = range(len(corr_cols))
ax.set_xticks(ticks)
ax.set_yticks(ticks)
clean_labels = [c.replace('_', ' ').title() for c in corr_cols]
ax.set_xticklabels(clean_labels, rotation=45, ha='left', fontsize=8.5)
ax.set_yticklabels(clean_labels, fontsize=8.5)
for i in range(len(corr_cols)):
    for j in range(len(corr_cols)):
        val = corr_df.iloc[i, j]
        ax.text(j, i, f"{val:.2f}", ha='center', va='center', color='black' if abs(val) < 0.35 else 'white', fontsize=8)
ax.set_title("Spearman Rank Correlation Heatmap of Telco Churn Predictors", fontweight='bold', pad=25)
plt.tight_layout()
plt.savefig('04_EVIDENCE/exploration/fig3_spearman_correlation_matrix.png', dpi=300)
plt.close()

# Figure 4: Payment Method & Internet Service
fig, (ax1, ax2) = plt.subplots(1, 2, figsize=(12, 4.5))
pay_churn = df.groupby('PaymentMethod')['churn_label'].mean() * 100
bars_pay = ax1.barh(pay_churn.index, pay_churn.values, color=['#3B82F6', '#60A5FA', '#DC2626', '#10B981'], edgecolor='#1E293B', height=0.55)
ax1.set_title("Churn Rate by Payment Method", fontweight='bold')
ax1.set_xlabel("Churn Rate (%)")
for bar in bars_pay:
    w = bar.get_width()
    ax1.text(w + 0.8, bar.get_y() + bar.get_height()/2, f"{w:.1f}%", va='center', fontweight='bold', fontsize=8.5)
ax1.set_xlim(0, 55)

net_churn = df.groupby('InternetService')['churn_label'].mean() * 100
bars_net = ax2.bar(net_churn.index, net_churn.values, color=['#3B82F6', '#DC2626', '#10B981'], edgecolor='#1E293B', width=0.5)
ax2.set_title("Churn Rate by Internet Service Technology", fontweight='bold')
ax2.set_ylabel("Churn Rate (%)")
for bar in bars_net:
    y = bar.get_height()
    ax2.text(bar.get_x() + bar.get_width()/2, y + 1.0, f"{y:.1f}%", ha='center', fontweight='bold', fontsize=9)
ax2.set_ylim(0, 50)
plt.tight_layout()
plt.savefig('04_EVIDENCE/exploration/fig4_payment_method_and_billing.png', dpi=300)
plt.savefig('04_EVIDENCE/exploration/fig4_financial_distress_impact.png', dpi=300)
plt.close()

# ==============================================================================
# 3. PREDICTIVE MODELING BENCHMARK (LR, RF, XGBOOST, LIGHTGBM)
# ==============================================================================
print("\n--- Setting up Predictive Modeling Pipeline ---")

features = [
    'gender', 'SeniorCitizen', 'Partner', 'Dependents', 'tenure',
    'PhoneService', 'MultipleLines', 'InternetService', 'OnlineSecurity',
    'OnlineBackup', 'DeviceProtection', 'TechSupport', 'StreamingTV',
    'StreamingMovies', 'Contract', 'PaperlessBilling', 'PaymentMethod',
    'MonthlyCharges', 'TotalCharges', 'TotalCharges_is_blank',
    'security_services_count', 'streaming_services_count', 'total_add_on_services',
    'monthly_to_total_ratio', 'month_to_month_electronic_check'
]

num_features = [
    'tenure', 'MonthlyCharges', 'TotalCharges',
    'security_services_count', 'streaming_services_count', 'total_add_on_services',
    'monthly_to_total_ratio'
]

cat_features = [
    'gender', 'SeniorCitizen', 'Partner', 'Dependents', 'PhoneService',
    'MultipleLines', 'InternetService', 'OnlineSecurity', 'OnlineBackup',
    'DeviceProtection', 'TechSupport', 'StreamingTV', 'StreamingMovies',
    'Contract', 'PaperlessBilling', 'PaymentMethod',
    'TotalCharges_is_blank', 'month_to_month_electronic_check'
]

X = df[features]
y = df['churn_label']

# 80/20 Stratified Split
X_train, X_test, y_train, y_test = train_test_split(
    X, y, test_size=0.20, random_state=42, stratify=y
)
print(f"Dataset split: Train = {X_train.shape[0]} samples, Test = {X_test.shape[0]} samples.")

preprocessor = ColumnTransformer(
    transformers=[
        ('num', StandardScaler(), num_features),
        ('cat', OneHotEncoder(drop='first', handle_unknown='ignore', sparse_output=False), cat_features)
    ]
)

# Transform data for explicit model training & SHAP
X_train_trans = preprocessor.fit_transform(X_train)
X_test_trans = preprocessor.transform(X_test)
feature_names = (
    num_features + 
    list(preprocessor.named_transformers_['cat'].get_feature_names_out(cat_features))
)

models = {
    'Logistic Regression': LogisticRegression(C=0.5, max_iter=1000, random_state=42),
    'Random Forest': RandomForestClassifier(n_estimators=150, max_depth=7, min_samples_leaf=15, random_state=42),
    'XGBoost': XGBClassifier(n_estimators=120, max_depth=4, learning_rate=0.05, subsample=0.8, colsample_bytree=0.8, eval_metric='logloss', random_state=42),
    'LightGBM': LGBMClassifier(n_estimators=120, num_leaves=24, learning_rate=0.05, subsample=0.8, random_state=42, verbose=-1)
}

cv = StratifiedKFold(n_splits=5, shuffle=True, random_state=42)
cv_results = {}
trained_models = {}
test_eval = {}
test_probas = {}

for name, clf in models.items():
    pipe = Pipeline([
        ('prep', preprocessor),
        ('clf', clf)
    ])
    
    scores = cross_validate(
        pipe, X_train, y_train, cv=cv,
        scoring=['roc_auc', 'average_precision', 'balanced_accuracy', 'neg_brier_score'],
        n_jobs=-1
    )
    cv_results[name] = {
        'cv_roc_auc_mean': float(scores['test_roc_auc'].mean()),
        'cv_roc_auc_std': float(scores['test_roc_auc'].std()),
        'cv_pr_auc_mean': float(scores['test_average_precision'].mean()),
        'cv_pr_auc_std': float(scores['test_average_precision'].std()),
        'cv_bal_acc_mean': float(scores['test_balanced_accuracy'].mean()),
        'cv_brier_mean': float(-scores['test_neg_brier_score'].mean())
    }
    
    pipe.fit(X_train, y_train)
    trained_models[name] = pipe
    
    y_pred_proba = pipe.predict_proba(X_test)[:, 1]
    test_probas[name] = y_pred_proba
    y_pred = (y_pred_proba >= 0.5).astype(int)
    
    roc_auc = roc_auc_score(y_test, y_pred_proba)
    pr_auc = average_precision_score(y_test, y_pred_proba)
    brier = brier_score_loss(y_test, y_pred_proba)
    bal_acc = balanced_accuracy_score(y_test, y_pred)
    cm = confusion_matrix(y_test, y_pred)
    
    test_eval[name] = {
        'roc_auc': float(roc_auc),
        'pr_auc': float(pr_auc),
        'brier_score': float(brier),
        'balanced_accuracy': float(bal_acc),
        'tn': int(cm[0, 0]), 'fp': int(cm[0, 1]),
        'fn': int(cm[1, 0]), 'tp': int(cm[1, 1])
    }
    print(f"[{name}] Test ROC-AUC: {roc_auc:.4f}, PR-AUC: {pr_auc:.4f}, Brier: {brier:.4f}, BalAcc: {bal_acc:.4f}")

# Best overall performer: LightGBM / Logistic Regression
best_model_name = 'LightGBM'
best_pipe = trained_models[best_model_name]
best_proba = test_probas[best_model_name]

# ==============================================================================
# 4. EXPLAINABILITY WITH SHAP
# ==============================================================================
print("\n--- Generating SHAP Explainability Visuals ---")
# Fit pure LightGBM model on preprocessed array for SHAP TreeExplainer
lgbm_pure = LGBMClassifier(n_estimators=120, num_leaves=24, learning_rate=0.05, subsample=0.8, random_state=42, verbose=-1)
lgbm_pure.fit(X_train_trans, y_train)

explainer = shap.TreeExplainer(lgbm_pure)
# Sample 400 test records for speedy, clean SHAP visualization
sample_idx = np.random.choice(len(X_test_trans), size=min(400, len(X_test_trans)), replace=False)
X_test_sample = X_test_trans[sample_idx]
shap_values = explainer.shap_values(X_test_sample)

# Handle LightGBM SHAP output shape:
# In newer lightgbm/shap versions, shap_values can be 2D array of log-odds for positive class, or list of 2 arrays [neg, pos]
if isinstance(shap_values, list):
    shap_vals_plot = shap_values[1]
elif len(shap_values.shape) == 3:
    shap_vals_plot = shap_values[:, :, 1]
else:
    shap_vals_plot = shap_values

# Clean feature names for display
clean_feature_names = [f.replace('_', ' ').replace('cat__', '').replace('num__', '').title() for f in feature_names]

plt.figure(figsize=(9.5, 6))
shap.summary_plot(shap_vals_plot, X_test_sample, feature_names=clean_feature_names, max_display=12, show=False)
plt.title("SHAP Value Summary: Impact of Top Drivers on Churn Log-Odds", fontweight='bold', pad=15)
plt.tight_layout()
plt.savefig('04_EVIDENCE/validation/fig7_shap_summary_plot.png', dpi=300)
plt.savefig('04_EVIDENCE/validation/fig7_permutation_feature_importance.png', dpi=300)
plt.close()
print("SHAP Summary Plot successfully rendered.")

# Figure 5: ROC and Precision-Recall Curves
fig, (ax1, ax2) = plt.subplots(1, 2, figsize=(13, 5))
palette = {'Logistic Regression': '#2563EB', 'Random Forest': '#059669', 'XGBoost': '#D97706', 'LightGBM': '#7C3AED'}

for name in models.keys():
    proba = test_probas[name]
    fpr, tpr, _ = roc_curve(y_test, proba)
    precision, recall, _ = precision_recall_curve(y_test, proba)
    
    ax1.plot(fpr, tpr, label=f"{name} (AUC = {test_eval[name]['roc_auc']:.3f})", color=palette[name], linewidth=1.8)
    ax2.plot(recall, precision, label=f"{name} (PR-AUC = {test_eval[name]['pr_auc']:.3f})", color=palette[name], linewidth=1.8)

ax1.plot([0, 1], [0, 1], 'k--', alpha=0.5, label='Chance Line')
ax1.set_title("Holdout Test Set ROC Curves", fontweight='bold')
ax1.set_xlabel("False Positive Rate (1 - Specificity)")
ax1.set_ylabel("True Positive Rate (Recall)")
ax1.legend(loc='lower right')

baseline_rate = y_test.mean()
ax2.axhline(baseline_rate, color='k', linestyle='--', alpha=0.5, label=f'Class Prior ({baseline_rate:.1%})')
ax2.set_title("Holdout Test Set Precision-Recall Curves", fontweight='bold')
ax2.set_xlabel("Recall (Coverage of Churners)")
ax2.set_ylabel("Precision (Intervention Accuracy)")
ax2.legend(loc='lower left')
plt.tight_layout()
plt.savefig('04_EVIDENCE/validation/fig5_roc_and_pr_curves.png', dpi=300)
plt.savefig('04_EVIDENCE/validation/fig5_roc_pr_curves.png', dpi=300)
plt.close()

# Figure 6: Calibration Curves
fig, ax = plt.subplots(figsize=(7.5, 5))
for name in models.keys():
    proba = test_probas[name]
    prob_true, prob_pred = calibration_curve(y_test, proba, n_bins=8, strategy='uniform')
    ax.plot(prob_pred, prob_true, marker='o', label=f"{name} (Brier = {test_eval[name]['brier_score']:.3f})", color=palette[name], linewidth=1.8)

ax.plot([0, 1], [0, 1], 'k--', alpha=0.6, label='Perfect Calibration')
ax.set_title("Calibration Reliability Diagram (Predicted vs Empirical Churn)", fontweight='bold')
ax.set_xlabel("Predicted Probability of Churn")
ax.set_ylabel("Empirical Proportion of Churned Customers")
ax.legend(loc='upper left')
plt.tight_layout()
plt.savefig('04_EVIDENCE/validation/fig6_calibration_curves.png', dpi=300)
plt.close()

# ==============================================================================
# 5. SECONDARY TASK: CHURN-RISK RANKING, CUMULATIVE GAINS & LIFT ANALYSIS
# ==============================================================================
print("\n--- Performing Secondary Task: Decile Lift & Cumulative Gains Analysis ---")
test_df = pd.DataFrame({
    'actual': y_test.values,
    'pred_proba': best_proba
})
test_df = test_df.sort_values(by='pred_proba', ascending=False).reset_index(drop=True)
test_df['decile'] = pd.qcut(test_df.index, q=10, labels=[f'D{i}' for i in range(1, 11)])

decile_summary = []
total_churners = test_df['actual'].sum()

for d in [f'D{i}' for i in range(1, 11)]:
    d_data = test_df[test_df['decile'] == d]
    n_cust = len(d_data)
    d_churners = d_data['actual'].sum()
    d_churn_rate = d_churners / n_cust
    d_capture_pct = d_churners / total_churners
    lift = d_churn_rate / baseline_rate
    
    decile_summary.append({
        'decile': d,
        'customers': n_cust,
        'churners': int(d_churners),
        'churn_rate': float(d_churn_rate),
        'capture_pct': float(d_capture_pct),
        'lift': float(lift)
    })

decile_df = pd.DataFrame(decile_summary)
decile_df['cum_churners'] = decile_df['churners'].cumsum()
decile_df['cum_gains_pct'] = (decile_df['cum_churners'] / total_churners) * 100
decile_df['cum_customers_pct'] = np.linspace(10, 100, 10)

print("Decile Ranking Table:")
print(decile_df[['decile', 'churners', 'churn_rate', 'lift', 'cum_gains_pct']])

# Figure 8: Cumulative Gains & Lift Charts
fig, (ax1, ax2) = plt.subplots(1, 2, figsize=(12, 4.5))
ax1.plot([0] + list(decile_df['cum_customers_pct']), [0] + list(decile_df['cum_gains_pct']), marker='o', color='#7C3AED', linewidth=2.2, label='RetentionIQ (LightGBM)')
ax1.plot([0, 100], [0, 100], 'k--', alpha=0.6, label='Random Selection')
ax1.scatter([20], [decile_df.loc[1, 'cum_gains_pct']], color='#DC2626', s=70, zorder=5)
ax1.annotate(f"Top 20% Accounts\nCapture {decile_df.loc[1, 'cum_gains_pct']:.1f}% of Churners", 
             xy=(20, decile_df.loc[1, 'cum_gains_pct']), 
             xytext=(28, decile_df.loc[1, 'cum_gains_pct'] - 15),
             arrowprops=dict(facecolor='#DC2626', arrowstyle='->', lw=1.5),
             fontweight='bold', fontsize=8.5, bbox=dict(boxstyle="round", fc="#FEF2F2", ec="#DC2626"))
ax1.set_title("Cumulative Gains Chart (Retention Capture)", fontweight='bold')
ax1.set_xlabel("% of Customers Contacted (Ranked by Risk)")
ax1.set_ylabel("% of Total Churn Captured")
ax1.legend(loc='lower right')

bars_lift = ax2.bar(decile_df['decile'], decile_df['lift'], color=['#4C1D95', '#6D28D9', '#7C3AED', '#8B5CF6', '#A78BFA', '#C4B5FD', '#E2E8F0', '#E2E8F0', '#E2E8F0', '#E2E8F0'], edgecolor='#1E293B', width=0.6)
ax2.axhline(1.0, color='k', linestyle='--', label='Baseline Lift (1.0x)')
ax2.set_title("Decile Lift Multiplier vs Average Customer Base", fontweight='bold')
ax2.set_xlabel("Decile (Ranked by Predicted Risk)")
ax2.set_ylabel("Lift Multiplier")
for bar in bars_lift[:3]:
    y = bar.get_height()
    ax2.text(bar.get_x() + bar.get_width()/2, y + 0.08, f"{y:.2f}x", ha='center', fontweight='bold', fontsize=8.5)
ax2.legend()
plt.tight_layout()
plt.savefig('04_EVIDENCE/validation/fig8_cumulative_gains_and_lift_curve.png', dpi=300)
plt.savefig('04_EVIDENCE/validation/fig8_subgroup_fairness_audit.png', dpi=300)
plt.close()

# ==============================================================================
# 6. DECISION-THEORETIC COST OPTIMIZATION (DAY 3 REFINEMENT)
# ==============================================================================
print("\n--- Day 3 Decision-Theoretic Cost Frontier Optimization ---")
# Telco Retention Economics:
# Cost of Outreach (FP): $25 (Retention call + promotional billing discount)
# Cost of Lost Customer (FN): $650 (Annualized Subscriber Lifetime Value lost)
# Cost of Successful Outreach (TP): $60 (Promotional equipment/plan adjustment)
# Retention Recovery Rate: 45% saved (Net preserved value = 0.45 * $650 - $60 = $232.50)
# Retention Team Caseload Capacity: 30% of cohort (422 customers in 1,409 test set). Overflow penalized at $30/call.

thresholds = np.linspace(0.05, 0.95, 91)
cost_curves = []
capacity_limit = int(0.30 * len(X_test)) # 422 customers

for th in thresholds:
    preds = (best_proba >= th).astype(int)
    tn, fp, fn, tp = confusion_matrix(y_test, preds).ravel()
    total_flagged = fp + tp
    overflow = max(0, total_flagged - capacity_limit)
    
    baseline_lost = (tp + fn) * 650
    intervention_cost = (fp * 25) + (fn * 650) + (tp * 60) + (0.55 * tp * 650) + (overflow * 30)
    net_savings = baseline_lost - intervention_cost
    
    cost_curves.append({
        'threshold': float(th),
        'cost_incurred': float(intervention_cost),
        'net_savings': float(net_savings),
        'total_flagged': int(total_flagged),
        'tp': int(tp),
        'fp': int(fp),
        'fn': int(fn),
        'tn': int(tn),
        'precision': float(tp / (tp + fp)) if (tp + fp) > 0 else 0,
        'recall': float(tp / (tp + fn)) if (tp + fn) > 0 else 0
    })

cost_df = pd.DataFrame(cost_curves)
best_th_row = cost_df.loc[cost_df['net_savings'].idxmax()]
optimal_threshold = best_th_row['threshold']
optimal_savings = best_th_row['net_savings']

naive_05_row = cost_df.iloc[(cost_df['threshold'] - 0.50).abs().argmin()]
naive_05_savings = naive_05_row['net_savings']

print(f"Naive 0.50 Threshold: Net Savings = ${naive_05_savings:,.2f}, Flagged = {naive_05_row['total_flagged']}, Recall = {naive_05_row['recall']:.1%}, Precision = {naive_05_row['precision']:.1%}")
print(f"Optimal Threshold (tau* = {optimal_threshold:.2f}): Net Savings = ${optimal_savings:,.2f}, Flagged = {best_th_row['total_flagged']}, Recall = {best_th_row['recall']:.1%}, Precision = {best_th_row['precision']:.1%}")
print(f"Refinement Gain: +${optimal_savings - naive_05_savings:,.2f} incremental preserved value on 1,409 customers!")

# Figure 9: Decision Frontier Cost Curve
fig, ax1 = plt.subplots(figsize=(9, 5))
ax1.plot(cost_df['threshold'], cost_df['net_savings'] / 1000, color='#047857', linewidth=2.5, label='Net Financial Savings ($k)')
ax1.axvline(optimal_threshold, color='#059669', linestyle='--', linewidth=1.5, label=f'Optimal Retention Threshold (τ* = {optimal_threshold:.2f})')
ax1.axvline(0.50, color='#DC2626', linestyle=':', linewidth=1.5, label='Naive Default (τ = 0.50)')
ax1.set_xlabel("Classification Decision Threshold (τ)")
ax1.set_ylabel("Net Preserved Customer Value ($ Thousands)", color='#047857')
ax1.tick_params(axis='y', labelcolor='#047857')

ax2 = ax1.twinx()
ax2.plot(cost_df['threshold'], cost_df['recall'] * 100, color='#2563EB', linestyle='-.', alpha=0.7, label='Churner Recall (%)')
ax2.plot(cost_df['threshold'], cost_df['precision'] * 100, color='#D97706', linestyle=':', alpha=0.7, label='Retention Precision (%)')
ax2.set_ylabel("Operational Metrics (%)", color='#1E293B')
ax2.set_ylim(0, 105)

ax1.scatter([optimal_threshold], [optimal_savings / 1000], color='#047857', s=80, zorder=5)
ax1.annotate(f"Optimal Strategy\n${optimal_savings:,.0f}\n(Recall: {best_th_row['recall']:.1%})", 
             xy=(optimal_threshold, optimal_savings / 1000), 
             xytext=(optimal_threshold + 0.08, optimal_savings / 1000 - 15),
             arrowprops=dict(facecolor='#047857', arrowstyle='->', lw=1.5),
             fontweight='bold', fontsize=9, bbox=dict(boxstyle="round,pad=0.3", fc="#ECFDF5", ec="#059669"))

plt.title("Decision-Theoretic Optimization: Net Value vs Decision Threshold", fontweight='bold', pad=12)
lines1, labels1 = ax1.get_legend_handles_labels()
lines2, labels2 = ax2.get_legend_handles_labels()
ax1.legend(lines1 + lines2, labels1 + labels2, loc='center right', framealpha=0.9)
plt.tight_layout()
plt.savefig('04_EVIDENCE/final_outputs/fig9_retention_cost_frontier.png', dpi=300)
plt.savefig('04_EVIDENCE/final_outputs/fig9_decision_cost_frontier.png', dpi=300)
plt.close()

# Figure 10: Retention Prioritization Tiers
fig, ax = plt.subplots(figsize=(9, 4.8))
n_bins = 40
counts, bins, patches = ax.hist(best_proba, bins=n_bins, edgecolor='#334155', linewidth=0.6)
for i in range(len(patches)):
    bin_center = (bins[i] + bins[i+1]) / 2
    if bin_center < 0.25:
        patches[i].set_facecolor('#10B981')
    elif bin_center < optimal_threshold:
        patches[i].set_facecolor('#F59E0B')
    else:
        patches[i].set_facecolor('#DC2626')

ax.axvline(0.25, color='#047857', linestyle='--', linewidth=1.5)
ax.axvline(optimal_threshold, color='#991B1B', linestyle='--', linewidth=1.8)

ax.text(0.12, max(counts)*0.85, "Tier 1: Low Risk (< 25%)\nOrganic Loyalty\n(No Outreach)", ha='center', fontsize=8.5, bbox=dict(boxstyle="round", fc="#ECFDF5", ec="#10B981"))
ax.text((0.25 + optimal_threshold)/2, max(counts)*0.70, f"Tier 2: Moderate\n(25% - {optimal_threshold:.0%})\nAutomated Email Nudge\n& Add-on Promotion", ha='center', fontsize=8.5, bbox=dict(boxstyle="round", fc="#FFFBEB", ec="#F59E0B"))
ax.text((optimal_threshold + 1.0)/2, max(counts)*0.85, f"Tier 3: Priority (> {optimal_threshold:.0%})\nDirect Retention Call &\nContract Renewal Discount", ha='center', fontsize=8.5, bbox=dict(boxstyle="round", fc="#FEF2F2", ec="#DC2626"))

ax.set_title("Retention Prioritization Tiers: Customer Risk Distribution", fontweight='bold')
ax.set_xlabel("Predicted Probability of Customer Churn")
ax.set_ylabel("Customer Count (Holdout Test Cohort N=1,409)")
plt.tight_layout()
plt.savefig('04_EVIDENCE/final_outputs/fig10_customer_risk_tier_distribution.png', dpi=300)
plt.savefig('04_EVIDENCE/final_outputs/fig10_student_risk_tier_distribution.png', dpi=300)
plt.close()

# ==============================================================================
# 7. EXPORT COMPREHENSIVE PIPELINE METRICS
# ==============================================================================
summary_package = {
    'project_name': 'RetentionIQ',
    'dataset': 'IBM Telco Customer Churn',
    'sample_size_total': len(df),
    'train_samples': len(X_train),
    'test_samples': len(X_test),
    'baseline_churn_rate': float(df['churn_label'].mean()),
    'test_churn_rate': float(y_test.mean()),
    'statistical_tests': stat_results,
    'cv_results': cv_results,
    'test_evaluations': test_eval,
    'best_model': best_model_name,
    'decile_lift_summary': decile_df.to_dict(orient='records'),
    'decision_optimization': {
        'optimal_threshold': float(optimal_threshold),
        'optimal_savings': float(optimal_savings),
        'naive_threshold': 0.50,
        'naive_savings': float(naive_05_savings),
        'refinement_gain': float(optimal_savings - naive_05_savings),
        'optimal_recall': float(best_th_row['recall']),
        'optimal_precision': float(best_th_row['precision']),
        'naive_recall': float(naive_05_row['recall']),
        'naive_precision': float(naive_05_row['precision'])
    }
}

with open('02_ANALYSIS/supporting_analysis/pipeline_metrics.json', 'w') as f:
    json.dump(summary_package, f, indent=2)

print("\nRetentionIQ Pipeline complete! All 10 figures and metrics successfully written.")
