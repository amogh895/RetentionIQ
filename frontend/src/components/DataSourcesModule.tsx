'use client';

import React, { useEffect, useState } from 'react';
import {
  Activity,
  Building2,
  CheckCircle2,
  Database,
  Download,
  FileSpreadsheet,
  GitBranch,
  Loader2,
  RotateCcw,
  UploadCloud,
} from 'lucide-react';
import { api } from '@/lib/api';
import type { ModelRegistryItem, MonitoringReport, OverviewResponse } from '@/lib/types';

interface Props {
  overview: OverviewResponse;
  userRole?: string;
  onOverviewUpdate: (ov: OverviewResponse) => void;
}

export default function DataSourcesModule({ overview, userRole = 'admin', onOverviewUpdate }: Props) {
  const [selectedIndustry, setSelectedIndustry] = useState(overview.industry || 'Telecom');
  const [retrainMode, setRetrainMode] = useState<'evaluate_only' | 'propose_challenger' | 'promote_if_approved'>(
    'evaluate_only'
  );
  const [uploading, setUploading] = useState(false);
  const [sampleLoading, setSampleLoading] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [registry, setRegistry] = useState<ModelRegistryItem[]>([]);
  const [monitoring, setMonitoring] = useState<MonitoringReport | null>(null);
  const [history, setHistory] = useState<
    Array<{
      id: number;
      filename: string;
      industry: string;
      row_count: number;
      duplicates_removed: number;
      missing_imputed: number;
      champion_model: string;
      baseline_churn_rate: number;
    }>
  >([]);

  const [batchFile, setBatchFile] = useState<File | null>(null);
  const [batchThreshold, setBatchThreshold] = useState(0.21);
  const [batchLoading, setBatchLoading] = useState(false);
  const [batchResult, setBatchResult] = useState<{
    summary: {
      total_scored: number;
      flagged_count: number;
      avg_churn_probability: number;
      total_expected_ltv_at_risk: number;
    };
    top_at_risk: Array<Record<string, unknown>>;
    csv_content: string;
  } | null>(null);

  const canPromote = userRole === 'admin' || userRole === 'manager';

  const loadMetadata = async () => {
    try {
      const [h, reg, mon] = await Promise.all([
        api.ingestionHistory(),
        api.mlopsRegistry(),
        api.mlopsMonitoring(),
      ]);
      setHistory(h);
      setRegistry(reg);
      setMonitoring(mon);
    } catch {
      // ignore transient metadata load errors
    }
  };

  useEffect(() => {
    loadMetadata();
  }, [overview.dataset]);

  const handleFullUpload = async (file: File) => {
    setUploading(true);
    setError('');
    try {
      const ov = await api.uploadDataset(file, selectedIndustry, retrainMode);
      onOverviewUpdate(ov);
      await loadMetadata();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed');
    } finally {
      setUploading(false);
    }
  };

  const handleSwitchIndustrySample = async (ind: string) => {
    setSampleLoading(ind);
    setError('');
    try {
      const ov = await api.loadIndustrySample(ind);
      setSelectedIndustry(ind);
      onOverviewUpdate(ov);
      await loadMetadata();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Industry switch failed');
    } finally {
      setSampleLoading(null);
    }
  };

  const handleRollback = async (versionId: number) => {
    try {
      await api.rollbackModel(versionId);
      await loadMetadata();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Rollback failed');
    }
  };

  const handleBatchSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!batchFile) return;
    setBatchLoading(true);
    setError('');
    try {
      const res = await api.batchPredict(batchFile, overview.best_model, batchThreshold);
      setBatchResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Batch scoring failed');
    } finally {
      setBatchLoading(false);
    }
  };

  const downloadScoredCsv = () => {
    if (!batchResult?.csv_content) return;
    const blob = new Blob([batchResult.csv_content], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'retentioniq_scored_call_list.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const dq = overview.data_quality;

  return (
    <div className="space-y-6">
      {error && (
        <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex justify-between">
          <span>{error}</span>
          <button onClick={() => setError('')} className="font-bold underline cursor-pointer">
            Dismiss
          </button>
        </div>
      )}

      {/* Multi-Industry Adapters & Controlled CSV Ingestion */}
      <section className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div>
            <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
              <Building2 className="w-5 h-5 text-indigo-600" />
              Multi-Industry Adapters &amp; Controlled Data Ingestion
            </h2>
            <p className="text-xs text-slate-500">
              Upload CSVs safely — production champion models are never overwritten automatically unless promoted by a manager/admin.
            </p>
          </div>
          <button
            onClick={() => handleSwitchIndustrySample('Telecom')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" /> Restore Default Telco
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
          {(overview.supported_industries || ['Telecom', 'SaaS', 'E-commerce', 'Banking', 'EdTech']).map((ind) => {
            const active = overview.industry === ind;
            const busy = sampleLoading === ind;
            return (
              <button
                key={ind}
                disabled={busy || uploading}
                onClick={() => handleSwitchIndustrySample(ind)}
                className={`p-3.5 rounded-xl border text-left transition cursor-pointer ${
                  active
                    ? 'bg-indigo-600 text-white border-indigo-600 shadow-sm'
                    : 'bg-slate-50 hover:bg-indigo-50 text-slate-800 border-slate-200'
                }`}
              >
                <div className="flex items-center justify-between text-xs font-bold">
                  <span>{ind}</span>
                  {busy ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : active ? (
                    <CheckCircle2 className="w-3.5 h-3.5" />
                  ) : null}
                </div>
                <div className={`text-[11px] mt-1 ${active ? 'text-indigo-100' : 'text-slate-500'}`}>
                  {ind === 'Telecom' ? 'IBM Telco (7,043)' : `Load ${ind} Cohort`}
                </div>
              </button>
            );
          })}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 pt-2">
          <div className="lg:col-span-6 p-5 rounded-xl bg-slate-50 border border-slate-200 space-y-3 text-xs">
            <div className="font-bold text-slate-900">Upload Customer CSV</div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="font-semibold text-slate-600 block mb-1">Industry Mapping:</label>
                <select
                  value={selectedIndustry}
                  onChange={(e) => setSelectedIndustry(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-medium"
                >
                  {['Telecom', 'SaaS', 'E-commerce', 'Banking', 'EdTech'].map((ind) => (
                    <option key={ind} value={ind}>
                      {ind}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="font-semibold text-slate-600 block mb-1">Model Update Policy:</label>
                <select
                  value={retrainMode}
                  onChange={(e) =>
                    setRetrainMode(e.target.value as 'evaluate_only' | 'propose_challenger' | 'promote_if_approved')
                  }
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-medium"
                >
                  <option value="evaluate_only">Score Only (Keep Champion)</option>
                  <option value="propose_challenger">Stage Challenger for Review</option>
                  {canPromote && <option value="promote_if_approved">Train &amp; Promote (Admin/Mgr)</option>}
                </select>
              </div>
            </div>
            <label className="flex items-center justify-center gap-2 p-4 rounded-xl border-2 border-dashed border-indigo-300 bg-white hover:bg-indigo-50/40 cursor-pointer font-semibold text-indigo-700">
              {uploading ? <Loader2 className="w-4 h-4 animate-spin" /> : <UploadCloud className="w-4 h-4" />}
              <span>{uploading ? 'Validating & Scoring...' : 'Choose Customer CSV File'}</span>
              <input
                type="file"
                accept=".csv"
                disabled={uploading}
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) handleFullUpload(f);
                }}
                className="hidden"
              />
            </label>
          </div>

          <div className="lg:col-span-6 p-5 rounded-xl bg-slate-50 border border-slate-200 space-y-2 text-xs">
            <div className="font-bold text-slate-900 flex items-center gap-1.5">
              <Database className="w-4 h-4 text-emerald-600" /> Active Data Quality Report
            </div>
            <div className="grid grid-cols-3 gap-3 pt-2">
              <div className="p-2.5 rounded-lg bg-white border border-slate-200">
                <div className="text-slate-400">Clean Rows</div>
                <div className="font-mono font-bold text-sm text-slate-900">
                  {(dq?.clean_rows ?? overview.sample_size_total).toLocaleString()}
                </div>
              </div>
              <div className="p-2.5 rounded-lg bg-white border border-slate-200">
                <div className="text-slate-400">Duplicates Removed</div>
                <div className="font-mono font-bold text-sm text-slate-900">{dq?.duplicates_removed ?? 0}</div>
              </div>
              <div className="p-2.5 rounded-lg bg-white border border-slate-200">
                <div className="text-slate-400">Values Cleaned</div>
                <div className="font-mono font-bold text-sm text-slate-900">{dq?.missing_imputed ?? 0}</div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* MLOps Drift Monitoring & Model Registry */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-3 text-xs">
          <div className="flex items-center justify-between border-b border-slate-100 pb-2">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
              <Activity className="w-4 h-4 text-indigo-600" /> Live Model &amp; Drift Monitoring
            </h3>
          </div>
          {monitoring && (
            <div className="space-y-2.5">
              <div className="flex justify-between p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                <span className="font-semibold text-slate-700">Max Feature Drift (PSI)</span>
                <span className="font-mono font-bold text-slate-900">{monitoring.max_feature_psi}</span>
              </div>
              <div className="flex justify-between p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                <span className="font-semibold text-slate-700">Prediction Drift (PSI)</span>
                <span className="font-mono font-bold text-slate-900">
                  {monitoring.prediction_drift.psi} ({monitoring.prediction_drift.status})
                </span>
              </div>
              <div className="flex justify-between p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                <span className="font-semibold text-slate-700">Avg API / ML Latency</span>
                <span className="font-mono font-bold text-slate-900">
                  {monitoring.telemetry.avg_api_latency_ms}ms / {monitoring.telemetry.avg_inference_latency_ms}ms
                </span>
              </div>
            </div>
          )}
        </div>

        <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-3 text-xs">
          <div className="flex items-center justify-between border-b border-slate-100 pb-2">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
              <GitBranch className="w-4 h-4 text-indigo-600" /> MLflow Model Registry &amp; Rollback
            </h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <thead>
                <tr className="bg-slate-100 text-slate-700">
                  <th className="p-2">Ver</th>
                  <th className="p-2">Engine</th>
                  <th className="p-2">Industry</th>
                  <th className="p-2">Stage</th>
                  <th className="p-2 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {registry.map((r) => (
                  <tr key={r.id}>
                    <td className="p-2 font-mono font-bold">v{r.version}</td>
                    <td className="p-2">{r.model_name}</td>
                    <td className="p-2">{r.industry}</td>
                    <td className="p-2">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                          r.stage === 'champion'
                            ? 'bg-emerald-100 text-emerald-800'
                            : r.stage === 'challenger'
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {r.stage}
                      </span>
                    </td>
                    <td className="p-2 text-right">
                      {r.stage !== 'champion' && canPromote && (
                        <button
                          onClick={() => handleRollback(r.id)}
                          className="px-2 py-1 rounded bg-indigo-50 text-indigo-700 font-semibold hover:bg-indigo-100 cursor-pointer"
                        >
                          Promote / Rollback
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* Batch Scoring */}
      <section className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm space-y-4">
        <div className="border-b border-slate-100 pb-3">
          <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
            <FileSpreadsheet className="w-5 h-5 text-indigo-600" />
            Quick Batch Risk Scoring (Export Call List)
          </h3>
        </div>
        <form onSubmit={handleBatchSubmit} className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end text-xs">
          <div className="md:col-span-6">
            <label className="flex items-center gap-3 px-4 py-2.5 rounded-xl border border-dashed border-slate-300 bg-slate-50 cursor-pointer text-slate-600">
              <UploadCloud className="w-4 h-4 text-indigo-600 shrink-0" />
              <span className="truncate">{batchFile ? batchFile.name : 'Choose CSV file to score...'}</span>
              <input
                type="file"
                accept=".csv"
                onChange={(e) => setBatchFile(e.target.files?.[0] || null)}
                className="hidden"
              />
            </label>
          </div>
          <div className="md:col-span-3">
            <div className="flex justify-between font-semibold text-slate-700 mb-1">
              <span>Flag Above Risk</span>
              <span className="font-mono text-indigo-700">{Math.round(batchThreshold * 100)}%</span>
            </div>
            <input
              type="range"
              min={0.05}
              max={0.8}
              step={0.01}
              value={batchThreshold}
              onChange={(e) => setBatchThreshold(Number(e.target.value))}
              className="w-full accent-indigo-600"
            />
          </div>
          <div className="md:col-span-3">
            <button
              type="submit"
              disabled={!batchFile || batchLoading}
              className="w-full py-2.5 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white font-semibold flex items-center justify-center gap-2 cursor-pointer"
            >
              {batchLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <UploadCloud className="w-4 h-4" />}
              Score File
            </button>
          </div>
        </form>

        {batchResult && (
          <div className="flex flex-wrap items-center justify-between gap-4 p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-xs">
            <div className="flex flex-wrap gap-6">
              <div>
                <span className="text-emerald-700">Scored:</span>{' '}
                <strong className="font-mono">{batchResult.summary.total_scored}</strong>
              </div>
              <div>
                <span className="text-emerald-700">Flagged:</span>{' '}
                <strong className="font-mono">{batchResult.summary.flagged_count}</strong>
              </div>
              <div>
                <span className="text-emerald-700">Revenue at Risk:</span>{' '}
                <strong className="font-mono">
                  ${Math.round(batchResult.summary.total_expected_ltv_at_risk).toLocaleString()}
                </strong>
              </div>
            </div>
            <button
              onClick={downloadScoredCsv}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 text-white font-semibold cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" /> Download CSV
            </button>
          </div>
        )}
      </section>

      {/* Ingestion Audit History */}
      <section className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm">
        <h3 className="text-sm font-bold text-slate-900 mb-3">Database Ingestion Audit Log</h3>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="bg-slate-100 text-slate-700">
                <th className="p-2.5">Dataset</th>
                <th className="p-2.5">Industry</th>
                <th className="p-2.5">Rows</th>
                <th className="p-2.5">Champion Engine</th>
                <th className="p-2.5">Leave Rate</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {history.map((h) => (
                <tr key={h.id}>
                  <td className="p-2.5 font-medium text-slate-900">{h.filename}</td>
                  <td className="p-2.5">{h.industry}</td>
                  <td className="p-2.5 font-mono">{h.row_count.toLocaleString()}</td>
                  <td className="p-2.5 font-semibold text-indigo-700">{h.champion_model}</td>
                  <td className="p-2.5 font-mono">{h.baseline_churn_rate}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
