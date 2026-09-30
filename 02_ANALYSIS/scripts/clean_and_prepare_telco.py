import pandas as pd
import numpy as np

def prepare_telco_data():
    raw_path = '03_DATA_REFERENCE/Telco-Customer-Churn-Raw.csv'
    clean_path = '03_DATA_REFERENCE/Telco-Customer-Churn-Cleaned.csv'
    
    df = pd.read_csv(raw_path)
    print(f"Loaded raw Telco data: {df.shape}")
    
    # 1. Address TotalCharges missingness / space string trap
    df['TotalCharges_is_blank'] = (df['TotalCharges'] == ' ').astype(int)
    # When tenure is 0, TotalCharges is blank space -> clean to 0.0
    df['TotalCharges'] = pd.to_numeric(df['TotalCharges'].replace(' ', '0.0'))
    
    # 2. Binary target
    df['churn_label'] = (df['Churn'] == 'Yes').astype(int)
    
    # 3. Feature Engineering
    # Service counts
    security_cols = ['OnlineSecurity', 'OnlineBackup', 'DeviceProtection', 'TechSupport']
    streaming_cols = ['StreamingTV', 'StreamingMovies']
    
    df['security_services_count'] = (df[security_cols] == 'Yes').sum(axis=1)
    df['streaming_services_count'] = (df[streaming_cols] == 'Yes').sum(axis=1)
    df['total_add_on_services'] = df['security_services_count'] + df['streaming_services_count']
    
    # Financial ratios
    df['monthly_to_total_ratio'] = (df['MonthlyCharges'] / (df['TotalCharges'] + 1.0)).round(4)
    df['estimated_contract_value'] = np.where(df['Contract'] == 'Two year', df['MonthlyCharges'] * 24,
                                     np.where(df['Contract'] == 'One year', df['MonthlyCharges'] * 12, df['MonthlyCharges']))
    
    # Tenure brackets
    df['tenure_cohort'] = pd.cut(
        df['tenure'], 
        bins=[-1, 12, 24, 48, 60, 100], 
        labels=['0-12 Mo', '13-24 Mo', '25-48 Mo', '49-60 Mo', '>60 Mo']
    )
    
    # High risk combination indicator
    df['month_to_month_electronic_check'] = (
        (df['Contract'] == 'Month-to-month') & (df['PaymentMethod'] == 'Electronic check')
    ).astype(int)
    
    df.to_csv(clean_path, index=False)
    print(f"Cleaned dataset saved to {clean_path}: {df.shape}")
    print(f"Baseline Churn Rate: {df['churn_label'].mean():.2%}")
    return df

if __name__ == '__main__':
    prepare_telco_data()
