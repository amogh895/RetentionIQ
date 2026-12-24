const API_BASE = '';

async function request(path, options = {}) {
  const res = await fetch(`${API_BASE}${path}`, options);
  if (!res.ok) {
    let msg = `Request failed (${res.status})`;
    try {
      const err = await res.json();
      if (err?.detail) msg = err.detail;
    } catch {
      // ignore non-json body
    }
    throw new Error(msg);
  }
  return res.json();
}

export const api = {
  health: () => request('/api/health'),
  overview: (modelName = 'LightGBM') =>
    request(`/api/overview?model_name=${encodeURIComponent(modelName)}`),
  uploadDataset: (file, modelName = 'LightGBM') => {
    const form = new FormData();
    form.append('file', file);
    form.append('model_name', modelName);
    return request('/api/dataset/upload', {
      method: 'POST',
      body: form,
    });
  },
  resetDataset: (modelName = 'LightGBM') =>
    request(`/api/dataset/reset?model_name=${encodeURIComponent(modelName)}`, {
      method: 'POST',
    }),
  predict: (payload) =>
    request('/api/predict', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),
  simulate: (payload) =>
    request('/api/simulate-threshold', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),
  customers: (params = {}) => {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== '') qs.set(k, String(v));
    });
    return request(`/api/customers?${qs.toString()}`);
  },
  batchPredict: (file, modelName = 'LightGBM', threshold = 0.21) => {
    const form = new FormData();
    form.append('file', file);
    form.append('model_name', modelName);
    form.append('threshold', String(threshold));
    return request('/api/batch-predict', {
      method: 'POST',
      body: form,
    });
  },
};
