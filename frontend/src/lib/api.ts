import type {
  AuthUser,
  CampaignItem,
  IntegrationEventItem,
  ModelRegistryItem,
  MonitoringReport,
  OverviewResponse,
  PredictionResponse,
  SimulationResponse,
  WorkflowItem,
} from './types';

const TOKEN_KEY = 'retentioniq_access_token';
let sessionExpiredHandler: (() => void) | null = null;
const responseCache = new Map<string, { expiresAt: number; data: unknown }>();

export function setSessionExpiredHandler(cb: () => void) {
  sessionExpiredHandler = cb;
}

export function getStoredToken(): string | null {
  if (typeof window === 'undefined') return null;
  return window.localStorage.getItem(TOKEN_KEY);
}

export function setStoredToken(token: string | null) {
  if (typeof window === 'undefined') return;
  if (token) {
    window.localStorage.setItem(TOKEN_KEY, token);
  } else {
    window.localStorage.removeItem(TOKEN_KEY);
  }
  responseCache.clear();
}

export function invalidateApiCache() {
  responseCache.clear();
}

function getBaseUrl(): string {
  if (process.env.NEXT_PUBLIC_API_URL) return process.env.NEXT_PUBLIC_API_URL;
  if (typeof window !== 'undefined' && window.location.port === '3000') {
    return 'http://127.0.0.1:8000';
  }
  return '';
}

async function request<T>(path: string, options: RequestInit = {}, cacheTtlMs = 0): Promise<T> {
  const method = (options.method || 'GET').toUpperCase();
  if (method === 'GET' && cacheTtlMs > 0) {
    const hit = responseCache.get(path);
    if (hit && hit.expiresAt > Date.now()) {
      return hit.data as T;
    }
  }

  const token = getStoredToken();
  const headers = new Headers(options.headers || {});
  if (token && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const res = await fetch(`${getBaseUrl()}${path}`, { ...options, headers });
  if (res.status === 401 && !path.startsWith('/api/v1/auth/login') && !path.startsWith('/api/v1/auth/register')) {
    setStoredToken(null);
    if (sessionExpiredHandler) sessionExpiredHandler();
  }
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
  const data = (await res.json()) as T;
  if (method === 'GET' && cacheTtlMs > 0) {
    responseCache.set(path, { expiresAt: Date.now() + cacheTtlMs, data });
  } else if (method !== 'GET') {
    responseCache.clear();
  }
  return data;
}

export const api = {
  health: () =>
    request<{ status: string; database: string; service: string; api_version: string }>('/api/v1/health'),

  register: (payload: {
    email: string;
    password: string;
    full_name: string;
    organization_name: string;
    industry: string;
    currency_code?: string;
  }) =>
    request<{ access_token: string; token_type: string; user: AuthUser }>('/api/v1/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),

  updateOrgCurrency: (currency_code: string) =>
    request<{ code: string; symbol: string }>('/api/v1/orgs/currency', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ currency_code }),
    }),

  login: (payload: { email: string; password: string; org_id?: number }) =>
    request<{ access_token: string; token_type: string; user: AuthUser }>('/api/v1/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),

  me: () =>
    request<{
      user: AuthUser;
      organizations: Array<{ org_id: number; name: string; industry: string; role: string }>;
    }>('/api/v1/auth/me'),

  overview: (modelName?: string) =>
    request<OverviewResponse>(
      modelName ? `/api/v1/overview?model_name=${encodeURIComponent(modelName)}` : '/api/v1/overview',
      {},
      10000
    ),

  previewDataset: (files: File[], industry = 'Auto') => {
    const form = new FormData();
    files.forEach((f) => form.append('files', f));
    form.append('industry', industry);
    return request<{
      filename: string;
      files: Array<{ filename: string; rows: number; columns: string[] }>;
      relationships: Array<{
        left_file: string;
        left_key: string;
        right_file: string;
        right_key: string;
        matched_values: number;
        overlap_pct: number;
      }>;
      merge_metadata: Record<string, unknown>;
      profile: import('./types').DatasetProfile;
    }>('/api/v1/dataset/preview', { method: 'POST', body: form });
  },

  uploadMultiDataset: (
    files: File[],
    industry: string,
    retrainMode = 'evaluate_only',
    options?: {
      joinKey?: string;
      manualMapping?: Record<string, string>;
      ignoredColumns?: string[];
    }
  ) => {
    const form = new FormData();
    files.forEach((f) => form.append('files', f));
    form.append('industry', industry);
    form.append('retrain_mode', retrainMode);
    if (options?.joinKey) form.append('join_key', options.joinKey);
    if (options?.manualMapping && Object.keys(options.manualMapping).length > 0) {
      form.append('manual_mapping_json', JSON.stringify(options.manualMapping));
    }
    if (options?.ignoredColumns && options.ignoredColumns.length > 0) {
      form.append('ignored_columns_json', JSON.stringify(options.ignoredColumns));
    }
    return request<OverviewResponse>('/api/v1/dataset/upload-multi', { method: 'POST', body: form });
  },

  uploadDataset: (
    file: File,
    industry: string,
    retrainMode = 'evaluate_only',
    manualMapping?: Record<string, string>
  ) => {
    const form = new FormData();
    form.append('file', file);
    form.append('industry', industry);
    form.append('retrain_mode', retrainMode);
    if (manualMapping && Object.keys(manualMapping).length > 0) {
      form.append('manual_mapping_json', JSON.stringify(manualMapping));
    }
    return request<OverviewResponse>('/api/v1/dataset/upload', { method: 'POST', body: form });
  },

  remapDataset: (industry: string | undefined, manualMapping: Record<string, string>) =>
    request<OverviewResponse>('/api/v1/dataset/remap', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ industry, manual_mapping: manualMapping }),
    }),

  simulatorSchema: () => request<import('./types').SimulatorSchema>('/api/v1/simulator/schema'),

  predictDynamic: (features: Record<string, unknown>, modelName?: string) =>
    request<PredictionResponse>('/api/v1/predict/dynamic', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ features, model_name: modelName }),
    }),

  loadIndustrySample: (industry: string) =>
    request<OverviewResponse>('/api/v1/dataset/sample', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ industry }),
    }),

  resetDataset: () => request<OverviewResponse>('/api/v1/dataset/reset', { method: 'POST' }),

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
    >('/api/v1/dataset/history'),

  predict: (payload: Record<string, unknown>) =>
    request<PredictionResponse>('/api/v1/predict', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),

  simulate: (payload: Record<string, unknown>) =>
    request<SimulationResponse>('/api/v1/simulate-threshold', {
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
    }>(`/api/v1/customers?${qs.toString()}`);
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
    }>('/api/v1/batch-predict', { method: 'POST', body: form });
  },

  mlopsRegistry: () => request<ModelRegistryItem[]>('/api/v1/mlops/registry'),
  mlopsMonitoring: () => request<MonitoringReport>('/api/v1/mlops/monitoring'),
  promoteChallenger: () =>
    request<{ promoted_version: number; overview: OverviewResponse }>('/api/v1/mlops/promote-challenger', {
      method: 'POST',
    }),
  rollbackModel: (versionId: number) =>
    request<{ id: number; version: number; model_name: string; stage: string }>(
      `/api/v1/mlops/rollback/${versionId}`,
      { method: 'POST' }
    ),

  campaigns: () => request<CampaignItem[]>('/api/v1/campaigns'),
  createCampaign: (payload: { name: string; target_segment: string; offer_type: string; budget: number }) =>
    request<CampaignItem>('/api/v1/campaigns', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),

  workflows: (includeArchived = false) =>
    request<{
      active_dataset_id?: string;
      archived_count?: number;
      stats: {
        total: number;
        pending_approval: number;
        approved_executed: number;
        approved_real_dispatched?: number;
        approved_mock_simulated?: number;
        retained_outcomes: number;
        churned_outcomes: number;
        retention_success_rate_pct: number;
      };
      items: WorkflowItem[];
    }>(`/api/v1/workflows${includeArchived ? '?include_archived=true' : ''}`),

  generateWorkflow: (customerId: string) =>
    request<WorkflowItem>(`/api/v1/workflows/generate/${encodeURIComponent(customerId)}`, {
      method: 'POST',
    }),

  decideWorkflow: (
    workflowId: number,
    decision: 'approve' | 'reject',
    edited_subject?: string,
    edited_message?: string
  ) =>
    request<WorkflowItem>(`/api/v1/workflows/${workflowId}/decision`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ decision, edited_subject, edited_message }),
    }),

  updateWorkflowOutcome: (
    workflowId: number,
    outcome: 'retained' | 'churned',
    outcome_evidence?: string,
    outcome_source?: string
  ) =>
    request<WorkflowItem>(`/api/v1/workflows/${workflowId}/outcome`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ outcome, outcome_evidence, outcome_source }),
    }),

  integrationEvents: () => request<IntegrationEventItem[]>('/api/v1/integrations/events'),
};
