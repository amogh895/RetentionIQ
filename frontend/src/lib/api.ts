import type {
  CampaignItem,
  OverviewResponse,
  PredictionResponse,
  SimulationResponse,
  WorkflowItem,
} from './types';

function getBaseUrl(): string {
  if (process.env.NEXT_PUBLIC_API_URL) return process.env.NEXT_PUBLIC_API_URL;
  if (typeof window !== 'undefined' && window.location.port === '3000') {
    return 'http://127.0.0.1:8000';
  }
  return '';
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const res = await fetch(`${getBaseUrl()}${path}`, options);
  if (!res.ok) {
    let msg = `Request failed (${res.status})`;
    try {
      const err = await res.json();
      if (err?.detail) msg = err.detail;
    } catch {
      // ignore non-json error body
    }
    throw new Error(msg);
  }
  return res.json();
}

export const api = {
  health: () =>
    request<{
      status: string;
      dataset_name: string;
      industry: string;
      best_model: string;
      dataset_records: number;
      holdout_records: number;
      is_custom_dataset: boolean;
      has_ground_truth: boolean;
    }>('/api/health'),

  overview: (modelName?: string) =>
    request<OverviewResponse>(
      modelName ? `/api/overview?model_name=${encodeURIComponent(modelName)}` : '/api/overview'
    ),

  uploadDataset: (file: File, industry: string) => {
    const form = new FormData();
    form.append('file', file);
    form.append('industry', industry);
    return request<OverviewResponse>('/api/dataset/upload', { method: 'POST', body: form });
  },

  loadIndustrySample: (industry: string) =>
    request<OverviewResponse>('/api/dataset/sample', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ industry }),
    }),

  resetDataset: () => request<OverviewResponse>('/api/dataset/reset', { method: 'POST' }),

  ingestionHistory: () =>
    request<
      Array<{
        id: number;
        filename: string;
        industry: string;
        row_count: number;
        duplicates_removed: number;
        missing_imputed: number;
        champion_model: string;
        baseline_churn_rate: number;
        created_at: string;
      }>
    >('/api/dataset/history'),

  predict: (payload: Record<string, unknown>) =>
    request<PredictionResponse>('/api/predict', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),

  simulate: (payload: Record<string, unknown>) =>
    request<SimulationResponse>('/api/simulate-threshold', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),

  customers: (params: Record<string, unknown> = {}) => {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== '') qs.set(k, String(v));
    });
    return request<{
      total: number;
      page: number;
      page_size: number;
      total_pages: number;
      active_model: string;
      items: import('./types').CustomerRecord[];
    }>(`/api/customers?${qs.toString()}`);
  },

  batchPredict: (file: File, modelName?: string, threshold = 0.21) => {
    const form = new FormData();
    form.append('file', file);
    if (modelName) form.append('model_name', modelName);
    form.append('threshold', String(threshold));
    return request<{
      summary: {
        total_scored: number;
        flagged_count: number;
        avg_churn_probability: number;
        total_expected_ltv_at_risk: number;
      };
      top_at_risk: Array<Record<string, unknown>>;
      csv_content: string;
    }>('/api/batch-predict', { method: 'POST', body: form });
  },

  campaigns: () => request<CampaignItem[]>('/api/campaigns'),

  createCampaign: (payload: { name: string; target_segment: string; offer_type: string; budget: number }) =>
    request<CampaignItem>('/api/campaigns', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),

  workflows: () =>
    request<{
      stats: {
        total: number;
        pending_approval: number;
        approved_executed: number;
        retained_outcomes: number;
        churned_outcomes: number;
        retention_success_rate_pct: number;
      };
      items: WorkflowItem[];
    }>('/api/workflows'),

  generateWorkflow: (customerId: string) =>
    request<WorkflowItem>(`/api/workflows/generate/${encodeURIComponent(customerId)}`, {
      method: 'POST',
    }),

  decideWorkflow: (
    workflowId: number,
    decision: 'approve' | 'reject',
    edited_subject?: string,
    edited_message?: string
  ) =>
    request<WorkflowItem>(`/api/workflows/${workflowId}/decision`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ decision, edited_subject, edited_message }),
    }),

  updateWorkflowOutcome: (workflowId: number, outcome: 'retained' | 'churned') =>
    request<WorkflowItem>(`/api/workflows/${workflowId}/outcome`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ outcome }),
    }),
};
