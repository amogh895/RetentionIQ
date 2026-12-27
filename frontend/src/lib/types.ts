export interface ModelRanking {
  name: string;
  accuracy_score: number;
  reliability_score: number;
  is_selected: boolean;
  is_deep_learning: boolean;
}

export interface DecileRow {
  decile: string;
  customers: number;
  churners: number;
  churn_rate: number;
  capture_pct: number;
  lift: number;
  cum_churners: number;
  cum_gains_pct: number;
  cum_customers_pct: number;
}

export interface SegmentSummary {
  segment: string;
  customers: number;
  avg_churn_risk_pct: number;
  avg_monthly_bill: number;
  avg_total_spend?: number;
  avg_tenure_months: number;
  total_revenue_at_risk: number;
  total_historical_spend?: number;
  anomaly_count: number;
}

export interface ClusterPoint {
  customerID: string;
  x: number;
  y: number;
  segment: string;
  risk_pct: number;
  is_anomaly: number;
}

export interface UpliftSummaryItem {
  tier: string;
  customers: number;
  revenue_at_risk: number;
  historical_value?: number;
  avg_clv: number;
}

export interface SurvivalPoint {
  month: number;
  survival_pct: number;
}

export interface SimulatorField {
  name: string;
  label: string;
  type: 'numeric' | 'monetary' | 'categorical';
  min?: number;
  max?: number;
  step?: number;
  options?: string[];
  default: string | number;
}

export interface SimulatorSchema {
  available: boolean;
  mode: 'telco_full' | 'dynamic' | 'unavailable';
  reason: string;
  fields: SimulatorField[];
  model_name: string;
  available_models: string[];
  industry?: string;
  currency?: { code: string; symbol: string };
}

export interface DatasetProfile {
  dataset_id: string;
  organization_id: number;
  filename: string;
  schema_version: string;
  industry: string;
  industry_inferred: string;
  industry_confidence: number;
  industry_evidence: string[];
  industry_source: string;
  currency: { code: string; symbol: string };
  detected_columns: string[];
  column_types: Record<string, string>;
  customer_identifier?: string | null;
  target_column?: string | null;
  has_valid_target: boolean;
  feature_mapping: Record<string, { source_column: string; match_type: string; confidence: number; column_type: string; status?: string }>;
  mapping_preview?: Array<{
    column: string;
    detected_type: string;
    concept: string | null;
    concept_label: string;
    confidence: number;
    status: string;
    alternatives: Array<{ concept: string; label: string; confidence: number }>;
  }>;
  granularity?: string;
  granularity_info?: {
    granularity: string;
    unique_customers: number;
    avg_rows_per_customer: number;
    reason: string;
  };
  ignored_columns?: string[];
  capability_matrix?: Record<
    string,
    {
      capability: string;
      required_features: string[];
      available: boolean;
      status: string;
      missing_requirements: string[];
      execution_status: string;
    }
  >;
  ambiguous_mappings: string[];
  available_capabilities: string[];
  unavailable_capabilities: Record<string, string>;
  display_columns: Array<{ key: string; label: string; type: string }>;
  categorical_driver_columns: string[];
  numeric_columns: string[];
  data_quality_report: {
    initial_rows: number;
    clean_rows: number;
    duplicates_removed: number;
    missing_values_total: number;
    column_count: number;
    has_churn_labels: boolean;
  };
}

export interface DynamicDriverGroup {
  column: string;
  label: string;
  items: Array<{
    name: string;
    count: number;
    share_pct?: number;
    churn_rate: number;
    behavioral_index_pct?: number;
    avg_spend?: number;
  }>;
}

export interface OverviewResponse {
  project_name: string;
  has_data?: boolean;
  dataset: string;
  industry: string;
  currency?: { code: string; symbol: string };
  dataset_profile?: DatasetProfile | null;
  dynamic_drivers?: DynamicDriverGroup[];
  supported_industries: string[];
  data_quality: {
    industry?: string;
    initial_rows?: number;
    clean_rows?: number;
    duplicates_removed?: number;
    missing_imputed?: number;
    mapped_columns?: Array<{ source: string; mapped_to: string }>;
    has_churn_labels?: boolean;
  };
  analytics: {
    segments: SegmentSummary[];
    cluster_scatter: ClusterPoint[];
    anomaly_summary: {
      total_anomalies: number;
      anomaly_rate_pct: number;
      avg_anomaly_churn_pct: number;
    };
    clv_summary: {
      has_ground_truth?: boolean;
      historical_customer_value?: number;
      historical_value_column?: string | null;
      total_clv: number;
      total_revenue_at_risk: number;
      avg_clv: number;
      high_value_at_risk_count: number;
      methodology?: string;
    };
    uplift_summary: UpliftSummaryItem[];
    uplift_model_eval?: {
      available?: boolean;
      reason?: string;
      source_mode: string;
      qini_coefficient: number;
      auuc: number;
      uplift_curve: Array<{ pct_targeted: number; uplift_pct: number; qini_gain: number; random_gain: number }>;
    };
    cluster_quality?: {
      silhouette_score: number;
      davies_bouldin_index: number;
      stability_ari: number;
    };
    cohort_retention?: Array<{ cohort: string; customers: number; retention_rate_pct: number; monthly_revenue: number }>;
    six_month_forecast?: Array<{ month: string; projected_retention_pct: number; projected_mrr: number }>;
    survival_curves: {
      available?: boolean;
      curves: Record<string, SurvivalPoint[]>;
      median_retention_months: Record<string, number>;
      censoring_rate_pct?: number;
      censoring_note?: string;
    };
  };
  is_custom_dataset: boolean;
  has_ground_truth: boolean;
  sample_size_total: number;
  train_samples: number;
  test_samples: number;
  total_churners: number;
  baseline_churn_rate: number;
  test_churn_rate: number;
  available_models: string[];
  best_model: string;
  best_model_accuracy_pct: number;
  default_model: string;
  model_rankings: ModelRanking[];
  statistical_tests: {
    contract_test?: {
      odds_ratio: number;
      m2m_churn_rate: number;
      long_term_churn_rate: number;
    };
    tenure_test?: {
      median_retained: number;
      median_churn: number;
    };
    monthly_charges_test?: {
      median_retained: number;
      median_churn: number;
    };
  };
  decile_lift_summary: DecileRow[];
  default_simulation: SimulationResponse;
  global_importance: Record<string, Array<{ feature: string; label: string; importance: number }>>;
  segment_drivers: {
    contract: Array<{ name: string; count: number; churn_rate: number; share_pct?: number; avg_spend?: number }>;
    payment: Array<{ name: string; count: number; churn_rate: number; share_pct?: number; avg_spend?: number }>;
    internet: Array<{ name: string; count: number; churn_rate: number; share_pct?: number; avg_spend?: number }>;
    security: Array<{ name: string; count: number; churn_rate: number; share_pct?: number; avg_spend?: number }>;
  };
  tier_counts: { low: number; moderate: number; high: number };
}

export interface CustomerRecord {
  customerID: string;
  churn_probability: number;
  actual_churn: number;
  decile: string;
  risk_level: 'low' | 'moderate' | 'high';
  segment_name: string;
  estimated_clv: number;
  revenue_at_risk: number;
  uplift_tier: string;
  is_anomaly: number;
  anomaly_score: number;
  raw_attributes?: Record<string, string | number | boolean | null>;
  gender?: 'Female' | 'Male';
  SeniorCitizen?: 0 | 1;
  Partner?: 'Yes' | 'No';
  Dependents?: 'Yes' | 'No';
  tenure?: number;
  PhoneService?: 'Yes' | 'No';
  MultipleLines?: 'Yes' | 'No' | 'No phone service';
  InternetService?: 'DSL' | 'Fiber optic' | 'No';
  OnlineSecurity?: 'Yes' | 'No' | 'No internet service';
  OnlineBackup?: 'Yes' | 'No' | 'No internet service';
  DeviceProtection?: 'Yes' | 'No' | 'No internet service';
  TechSupport?: 'Yes' | 'No' | 'No internet service';
  StreamingTV?: 'Yes' | 'No' | 'No internet service';
  StreamingMovies?: 'Yes' | 'No' | 'No internet service';
  Contract?: 'Month-to-month' | 'One year' | 'Two year' | string;
  PaperlessBilling?: 'Yes' | 'No';
  PaymentMethod?: string;
  MonthlyCharges?: number;
  TotalCharges?: number;
  security_services_count?: number;
}

export interface PredictionResponse {
  customerID: string;
  active_model: string;
  churn_probability: number;
  log_odds: number;
  base_log_odds: number;
  risk_tier: string;
  risk_level: 'low' | 'moderate' | 'high';
  recommended_action: string;
  estimated_expected_ltv_at_risk: number;
  all_model_probabilities: Record<string, number>;
  engineered_features: Record<string, number>;
  shap_drivers: Array<{
    feature: string;
    label: string;
    value: string;
    shap_value: number;
    direction: 'increases_risk' | 'reduces_risk';
  }>;
  retention_playbook: string[];
}

export interface SimulationPoint {
  threshold: number;
  net_savings: number;
  cost_incurred: number;
  total_flagged: number;
  tp: number;
  fp: number;
  fn: number;
  tn: number;
  precision: number;
  recall: number;
  overflow: number;
}

export interface SimulationResponse {
  model_name: string;
  cohort_size: number;
  total_churners: number;
  capacity_limit: number;
  selected: SimulationPoint;
  naive_default: SimulationPoint;
  optimal: SimulationPoint;
  savings_delta_vs_naive: number;
  curve: SimulationPoint[];
}

export interface CampaignItem {
  id: number;
  name: string;
  target_segment: string;
  offer_type: string;
  budget: number;
  target_count: number;
  projected_savings: number;
  roi_pct: number;
  status: string;
  created_at?: string;
}

export interface WorkflowItem {
  id: number;
  customer_id: string;
  industry: string;
  dataset_id?: string;
  is_active_dataset?: boolean;
  score_type?: string;
  currency_symbol?: string;
  is_mock_execution?: boolean;
  risk_score_pct: number;
  clv_at_risk: number;
  segment_name: string;
  risk_summary: string;
  recommended_strategy: string;
  draft_subject: string;
  draft_message: string;
  n8n_payload: Record<string, unknown>;
  status: 'pending_approval' | 'approved_executed' | 'approved_simulated' | 'rejected';
  outcome: 'pending' | 'retained' | 'churned';
  outcome_evidence?: string | null;
  outcome_source?: string | null;
  outcome_date?: string | null;
  agent_trace?: string[];
  n8n_delivery?: string;
}

export interface AuthUser {
  id: number;
  email: string;
  full_name: string;
  org_id: number;
  org_name: string;
  org_industry: string;
  role: 'admin' | 'manager' | 'analyst' | 'viewer';
}

export interface ModelRegistryItem {
  id: number;
  model_name: string;
  version: number;
  stage: 'champion' | 'challenger' | 'archived';
  industry: string;
  metrics: Record<string, number>;
  mlflow_run_id: string;
  created_at?: string;
}

export interface MonitoringReport {
  feature_drift: Record<string, { psi: number; status: string }>;
  max_feature_psi: number;
  prediction_drift: {
    psi: number;
    status: string;
    baseline_mean_prob: number;
    current_mean_prob: number;
  };
  data_quality: {
    missing_imputed: number;
    duplicates_removed: number;
    degradation_alert: boolean;
  };
  telemetry: {
    requests_total: number;
    errors_5xx_total: number;
    avg_api_latency_ms: number;
    ml_inferences_total: number;
    avg_inference_latency_ms: number;
  };
}

export interface IntegrationEventItem {
  id: number;
  provider: string;
  event_type: string;
  customer_id: string;
  status: string;
  attempts: number;
  idempotency_key: string;
  created_at?: string;
}
