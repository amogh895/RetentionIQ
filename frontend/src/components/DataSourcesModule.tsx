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
  RotateCcw,
  UploadCloud,
} from 'lucide-react';
import { api } from '@/lib/api';
import type { ModelRegistryItem, MonitoringReport, OverviewResponse } from '@/lib/types';
import InteractiveCard from './ui/InteractiveCard';
import StatusIndicator from './ui/StatusIndicator';
import { useProcessing } from './ui/ProcessingContext';
import { useToast } from './ui/ToastContext';
import { useCurrency } from './ui/CurrencyContext';

interface Props {
  overview: OverviewResponse;
  userRole?: string;
  onOverviewUpdate: (ov: OverviewResponse) => void;
}

const SEMANTIC_CONCEPTS = [
  { key: 'customer_id', label: 'Customer ID' },
  { key: 'customer_name', label: 'Customer Name' },
  { key: 'target_churn', label: 'Churn / Target Label' },
  { key: 'monetary_recurring', label: 'Recurring Revenue / AOV' },
  { key: 'monetary_total', label: 'Total Spend / Balance' },
  { key: 'tenure_months', label: 'Tenure / Signup Date' },
  { key: 'recency_days', label: 'Recency (Days Idle)' },
  { key: 'frequency_orders', label: 'Orders / Sessions' },
  { key: 'tier_or_contract', label: 'Tier / Contract / Plan' },
  { key: 'payment_method', label: 'Payment Method' },
  { key: 'engagement_rate', label: 'Engagement Rate' },
  { key: 'support_tickets', label: 'Support Tickets' },
  { key: 'category_preference', label: 'Category / Service' },
] as const;

export default function DataSourcesModule({ overview, userRole = 'admin', onOverviewUpdate }: Props) {
  const { runProcess } = useProcessing();
  const { notify } = useToast();
  const { formatMoney } = useCurrency();

  const [selectedIndustry, setSelectedIndustry] = useState(overview.industry || 'Telecom');
  const [retrainMode, setRetrainMode] = useState<'evaluate_only' | 'propose_challenger' | 'promote_if_approved'>(
    'evaluate_only'
  );
  const [mappingOverrides, setMappingOverrides] = useState<Record<string, string>>({});
  const [mappingIndustry, setMappingIndustry] = useState(overview.industry || 'Auto');
  const [mappingExpanded, setMappingExpanded] = useState(false);

  useEffect(() => {
    const profile = overview.dataset_profile;
    if (!profile) return;
    setMappingIndustry(profile.industry || 'Auto');
    const initial: Record<string, string> = {};
    Object.entries(profile.feature_mapping || {}).forEach(([concept, info]) => {
      initial[concept] = info.source_column;
    });
    setMappingOverrides(initial);
  }, [overview.dataset_profile?.dataset_id, overview.dataset_profile?.industry]);

  const handleApplyMapping = async () => {
    const cleaned: Record<string, string> = {};
    Object.entries(mappingOverrides).forEach(([k, v]) => {
      if (v) cleaned[k] = v;
    });
    await runProcess({
      title: 'Applying Manual Column Mapping',
      description:
        'Re-profiling the active dataset with your schema overrides, updating capabilities, and refreshing downstream intelligence.',
      completionTitle: 'Schema Mapping Applied',
      actionLabel: 'View Updated Workspace',
      stages: [
        'Validating manual column overrides',
        'Re-evaluating target suitability & industry',
        'Rebuilding segments, analytics & models',
        'Refreshing workspace overview',
      ],
      task: async ({ setStage }) => {
        setStage(0, `Applying ${Object.keys(cleaned).length} column mappings...`);
        const ov = await api.remapDataset(mappingIndustry, cleaned);
        setStage(3, 'Refreshing tenant metadata...');
        onOverviewUpdate(ov);
        await loadMetadata();
        return {
          result: ov,
          summaryMetrics: [
            { label: 'Industry', value: ov.industry },
            { label: 'Rows', value: ov.sample_size_total.toLocaleString() },
            { label: 'Overrides', value: String(Object.keys(cleaned).length) },
            { label: 'Labeled Target', value: ov.has_ground_truth ? 'Yes' : 'No' },
          ],
        };
      },
      onSuccess: () => notify('Column mapping updated and re-analysed', 'success'),
    });
  };
  const [pendingFiles, setPendingFiles] = useState<File[]>([]);
  const [previewData, setPreviewData] = useState<{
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
    profile: import('@/lib/types').DatasetProfile;
  } | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewMapping, setPreviewMapping] = useState<Record<string, string>>({});
  const [previewIgnored, setPreviewIgnored] = useState<string[]>([]);
  const [selectedJoinKey, setSelectedJoinKey] = useState<string>('');
  const [dragActive, setDragActive] = useState(false);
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

  const handlePreviewFiles = async (fileList: File[]) => {
    if (!fileList.length) return;
    setError('');
    setPendingFiles(fileList);
    setPreviewLoading(true);
    try {
      const prev = await api.previewDataset(fileList, selectedIndustry);
      setPreviewData(prev);
      const initMap: Record<string, string> = {};
      Object.entries(prev.profile.feature_mapping || {}).forEach(([concept, info]) => {
        initMap[info.source_column] = concept;
      });
      setPreviewMapping(initMap);
      setPreviewIgnored([]);
      setSelectedJoinKey(prev.relationships?.[0]?.left_key || '');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to preview uploaded schema.');
      setPreviewData(null);
    } finally {
      setPreviewLoading(false);
    }
  };

  const handleConfirmPreviewUpload = async () => {
    if (!pendingFiles.length) return;
    setError('');
    const manualMapping: Record<string, string> = {};
    Object.entries(previewMapping).forEach(([col, concept]) => {
      if (concept && !previewIgnored.includes(col)) {
        manualMapping[concept] = col;
      }
    });
    await runProcess({
      title: 'Analysing Your Customer Data',
      description:
        'RetentionIQ is normalizing your schema, checking data quality, running compatible ML/analytics, and updating your workspace.',
      completionTitle: 'Your Customer Intelligence Report Is Ready',
      actionLabel: 'Explore Updated Workspace',
      stages: [
        'Normalizing schema & joining files',
        'Validating data quality & capabilities',
        'Preparing behavioural features',
        'Running compatible models & segmentation',
        'Updating workspace intelligence',
      ],
      task: async ({ setStage }) => {
        setStage(0, `Processing ${pendingFiles.length} file(s)...`);
        const ov = await api.uploadMultiDataset(pendingFiles, selectedIndustry, retrainMode, {
          joinKey: selectedJoinKey || undefined,
          manualMapping,
          ignoredColumns: previewIgnored,
        });
        setStage(4, 'Refreshing MLOps registry & drift metrics...');
        onOverviewUpdate(ov);
        await loadMetadata();
        setPreviewData(null);
        setPendingFiles([]);
        return {
          result: ov,
          summaryMetrics: [
            { label: 'Customers Analysed', value: ov.sample_size_total.toLocaleString() },
            { label: 'Industry', value: ov.industry },
            { label: 'Segments', value: String(ov.analytics?.segments?.length || 0) },
            { label: 'Labeled Target', value: ov.has_ground_truth ? 'Yes' : 'No' },
          ],
        };
      },
      onSuccess: () => notify('Schema confirmed and workspace updated', 'success'),
    });
  };

  const handleFullUpload = async (file: File) => {
    await handlePreviewFiles([file]);
  };

  const handleSwitchIndustrySample = async (ind: string) => {
    setError('');
    await runProcess({
      title: `Loading ${ind} Intelligence Workspace`,
      description:
        'Adapting schema contracts, feature engineering, predictive scoring, and behavioral segments for the selected industry.',
      completionTitle: `${ind} Workspace Ready`,
      actionLabel: 'View Dashboard',
      stages: [
        `Applying ${ind} industry adapter`,
        'Scoring customer cohort & survival curves',
        'Computing CLV & uplift intelligence',
        'Updating MLOps registry & drift monitor',
      ],
      task: async ({ setStage }) => {
        setStage(0, `Loading ${ind} reference dataset...`);
        const ov = await api.loadIndustrySample(ind);
        setSelectedIndustry(ind);
        setStage(3, 'Refreshing tenant metadata...');
        onOverviewUpdate(ov);
        await loadMetadata();
        return {
          result: ov,
          summaryMetrics: [
            { label: 'Industry', value: ov.industry },
            { label: 'Customers', value: ov.sample_size_total.toLocaleString() },
            { label: 'Champion', value: ov.best_model },
            { label: 'Accuracy', value: `${ov.best_model_accuracy_pct}%` },
          ],
        };
      },
    });
  };

  const handleBatchPredict = async () => {
    if (!batchFile) return;
    await runProcess({
      title: `Batch Scoring: ${batchFile.name}`,
      description: 'Scoring uploaded accounts with the active champion model without mutating production models.',
      completionTitle: 'Batch Scoring Complete',
      actionLabel: 'View Scored Results',
      stages: [
        'Validating batch CSV columns',
        'Running champion churn inference',
        'Calculating LTV exposure & CSV export',
      ],
      task: async ({ setStage }) => {
        setStage(0, 'Uploading batch file...');
        const res = await api.batchPredict(batchFile, overview.best_model, batchThreshold);
        setBatchResult(res);
        return {
          result: res,
          summaryMetrics: [
            { label: 'Total Scored', value: res.summary.total_scored.toLocaleString() },
            { label: 'Flagged Risk', value: res.summary.flagged_count.toLocaleString() },
            { label: 'Avg Risk', value: `${(res.summary.avg_churn_probability * 100).toFixed(1)}%` },
            { label: 'LTV at Risk', value: formatMoney(Math.round(res.summary.total_expected_ltv_at_risk)) },
          ],
        };
      },
    });
  };

  const handleRollback = async (versionId: number) => {
    try {
      await api.rollbackModel(versionId);
      await loadMetadata();
      notify(`Rolled back to registry version #${versionId}`, 'success');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Rollback failed');
    }
  };

  const handlePromoteChallenger = async () => {
    try {
      const res = await api.promoteChallenger();
      onOverviewUpdate(res.overview);
      await loadMetadata();
      notify(`Promoted challenger version v${res.promoted_version} to champion`, 'success');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Promotion failed');
    }
  };

  const downloadBatchCsv = () => {
    if (!batchResult?.csv_content) return;
    const blob = new Blob([batchResult.csv_content], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'retentioniq_batch_scored.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      {error && (
        <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-xs text-rose-800 dark:text-rose-200">
          {error}
        </div>
      )}

      {/* Industry Switcher & CSV Upload */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <InteractiveCard className="lg:col-span-6 p-5 sm:p-6 space-y-4" hoverable={false}>
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-50 flex items-center gap-2">
                <Database className="w-4 h-4 text-indigo-600" />
                Upload &amp; Analyse Customer CSV
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Drag and drop a CSV file or select an industry adapter and retraining policy.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div>
              <label className="font-semibold text-slate-600 dark:text-slate-300 block mb-1">
                Industry Adapter
              </label>
              <select
                value={selectedIndustry}
                onChange={(e) => setSelectedIndustry(e.target.value)}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2"
              >
                {['Auto', 'Telecom', 'SaaS', 'E-commerce', 'Banking', 'EdTech', 'Unknown'].map((ind) => (
                  <option key={ind} value={ind}>
                    {ind === 'Auto' ? 'Auto-Detect from CSV' : ind}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="font-semibold text-slate-600 dark:text-slate-300 block mb-1">
                Model Lifecycle Policy
              </label>
              <select
                value={retrainMode}
                onChange={(e) =>
                  setRetrainMode(
                    e.target.value as 'evaluate_only' | 'propose_challenger' | 'promote_if_approved'
                  )
                }
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2"
              >
                <option value="evaluate_only">Score Only (Preserve Champion)</option>
                <option value="propose_challenger">Evaluate &amp; Propose Challenger</option>
                <option value="promote_if_approved">Auto-Promote if Validated</option>
              </select>
            </div>
          </div>

          <label
            onDragOver={(e) => {
              e.preventDefault();
              setDragActive(true);
            }}
            onDragLeave={() => setDragActive(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragActive(false);
              const list = Array.from(e.dataTransfer.files || []);
              if (list.length) void handlePreviewFiles(list);
            }}
            className={`flex flex-col items-center justify-center rounded-xl border-2 border-dashed p-7 text-center transition cursor-pointer ${
              dragActive
                ? 'border-indigo-500 bg-indigo-50/70 dark:bg-indigo-950/40'
                : 'border-slate-300 dark:border-slate-700 hover:border-indigo-400 bg-slate-50/60 dark:bg-slate-950/40'
            }`}
          >
            <UploadCloud className="w-8 h-8 text-indigo-500 mb-2" />
            <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
              {previewLoading
                ? 'Profiling uploaded schema...'
                : 'Drop one or more CSV/Excel files here or click to browse'}
            </span>
            <span className="text-[11px] text-slate-400 mt-1">
              Supports customer-level, transaction-level, and multi-file schemas across any industry
            </span>
            <input
              type="file"
              accept=".csv,.xlsx,.xls"
              multiple
              className="hidden"
              onChange={(e) => {
                const list = Array.from(e.target.files || []);
                if (list.length) void handlePreviewFiles(list);
                e.currentTarget.value = '';
              }}
            />
          </label>
        </InteractiveCard>

        {/* Multi-Industry Sample Workspaces */}
        <InteractiveCard className="lg:col-span-6 p-5 sm:p-6 space-y-4" hoverable={false}>
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-50 flex items-center gap-2">
              <Building2 className="w-4 h-4 text-indigo-600" />
              Industry Reference Workspaces
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Switch between validated multi-industry datasets to test adapters and dashboards.
            </p>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
            {['Telecom', 'SaaS', 'E-commerce', 'Banking', 'EdTech'].map((ind) => {
              const active = overview.industry === ind;
              return (
                <button
                  key={ind}
                  type="button"
                  onClick={() => void handleSwitchIndustrySample(ind)}
                  className={`p-3 rounded-xl border text-left transition cursor-pointer ${
                    active
                      ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300'
                      : 'border-slate-200 dark:border-slate-800 hover:border-indigo-400'
                  }`}
                >
                  <div className="text-xs font-bold">{ind}</div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                    {active ? 'Active Workspace' : 'Load Sample'}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Batch Scorer */}
          <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-3 text-xs">
            <div className="font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-500" /> Quick Batch Scoring
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <input
                type="file"
                accept=".csv"
                onChange={(e) => setBatchFile(e.target.files?.[0] || null)}
                className="text-xs flex-1 min-w-[180px]"
              />
              <input
                type="number"
                min={0.05}
                max={0.9}
                step={0.05}
                value={batchThreshold}
                onChange={(e) => setBatchThreshold(Number(e.target.value))}
                aria-label="Risk cutoff threshold"
                className="w-20 rounded-lg border border-slate-200 dark:border-slate-700 px-2 py-1.5 font-mono"
              />
              <button
                type="button"
                disabled={!batchFile}
                onClick={() => void handleBatchPredict()}
                className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white font-semibold cursor-pointer"
              >
                Score Batch
              </button>
              {batchResult && (
                <button
                  type="button"
                  onClick={downloadBatchCsv}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 font-semibold cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" /> CSV
                </button>
              )}
            </div>
          </div>
        </InteractiveCard>
      </div>

      {/* Intelligent Schema-Mapping Preview (Pre-Ingestion) */}
      {previewData && (
        <InteractiveCard className="p-5 sm:p-6 space-y-4 border-indigo-300 dark:border-indigo-700" hoverable={false}>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-50 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-indigo-600" />
                Schema-Mapping Preview &mdash; {previewData.filename}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Detected <strong>{previewData.profile.industry}</strong> ({Math.round((previewData.profile.industry_confidence || 0) * 100)}% confidence)
                &bull; Granularity: <strong>{(previewData.profile.granularity || 'customer_level').replace(/_/g, ' ')}</strong>
                &bull; {previewData.profile.data_quality_report.clean_rows.toLocaleString()} rows
                &bull; {previewData.profile.currency.code} ({previewData.profile.currency.symbol})
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setPreviewData(null);
                  setPendingFiles([]);
                }}
                className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmPreviewUpload()}
                className="px-4 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold cursor-pointer"
              >
                Confirm &amp; Analyse Dataset
              </button>
            </div>
          </div>

          {previewData.relationships.length > 0 && (
            <div className="rounded-xl bg-indigo-50/70 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800 p-3 text-xs flex flex-wrap items-center gap-3">
              <span className="font-semibold text-indigo-800 dark:text-indigo-200">
                Multi-File Relationship Detected:
              </span>
              <select
                value={selectedJoinKey}
                onChange={(e) => setSelectedJoinKey(e.target.value)}
                className="rounded-lg border border-indigo-300 dark:border-indigo-700 bg-white dark:bg-slate-900 px-2.5 py-1 text-xs"
              >
                {previewData.relationships.map((r, i) => (
                  <option key={i} value={r.left_key}>
                    {r.left_file}.{r.left_key} ↔ {r.right_file}.{r.right_key} ({r.overlap_pct}% match)
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="overflow-x-auto max-h-[340px] overflow-y-auto border border-slate-200 dark:border-slate-800 rounded-xl">
            <table className="w-full text-xs text-left">
              <thead className="sticky top-0 bg-slate-50 dark:bg-slate-900 text-[11px] uppercase text-slate-500 border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="py-2 px-3">Original Column</th>
                  <th className="py-2 px-3">Type</th>
                  <th className="py-2 px-3">Business Concept</th>
                  <th className="py-2 px-3">Confidence</th>
                  <th className="py-2 px-3">Status</th>
                  <th className="py-2 px-3 text-center">Ignore</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {(previewData.profile.mapping_preview || []).map((row) => {
                  const ignored = previewIgnored.includes(row.column);
                  const currentConcept = ignored ? '' : (previewMapping[row.column] ?? row.concept ?? '');
                  return (
                    <tr key={row.column} className={ignored ? 'opacity-50' : ''}>
                      <td className="py-2 px-3 font-mono font-semibold text-slate-800 dark:text-slate-200">
                        {row.column}
                      </td>
                      <td className="py-2 px-3 text-slate-500">{row.detected_type}</td>
                      <td className="py-2 px-3">
                        <select
                          disabled={ignored}
                          value={currentConcept}
                          onChange={(e) => {
                            const val = e.target.value;
                            setPreviewMapping((prev) => ({ ...prev, [row.column]: val }));
                          }}
                          className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1 text-xs"
                        >
                          <option value="">Unmapped (Preserved)</option>
                          {SEMANTIC_CONCEPTS.map((c) => (
                            <option key={c.key} value={c.key}>
                              {c.label}
                            </option>
                          ))}
                          <option value="order_id">Order / Transaction ID</option>
                          <option value="transaction_date">Transaction / Order Date</option>
                          <option value="treatment_flag">Campaign Treatment Flag</option>
                        </select>
                      </td>
                      <td className="py-2 px-3 font-mono">
                        {row.confidence > 0 ? `${Math.round(row.confidence * 100)}%` : '—'}
                      </td>
                      <td className="py-2 px-3">
                        <StatusIndicator
                          label={
                            ignored
                              ? 'Ignored'
                              : row.status === 'auto_accepted'
                                ? 'Auto'
                                : row.status === 'needs_confirmation'
                                  ? 'Confirm'
                                  : row.status === 'manual'
                                    ? 'Manual'
                                    : 'Preserved'
                          }
                          tone={
                            ignored
                              ? 'neutral'
                              : row.status === 'auto_accepted' || row.status === 'manual'
                                ? 'success'
                                : row.status === 'needs_confirmation'
                                  ? 'warning'
                                  : 'neutral'
                          }
                        />
                      </td>
                      <td className="py-2 px-3 text-center">
                        <input
                          type="checkbox"
                          checked={ignored}
                          onChange={(e) => {
                            const checked = e.target.checked;
                            setPreviewIgnored((prev) =>
                              checked ? [...prev, row.column] : prev.filter((c) => c !== row.column)
                            );
                          }}
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="flex flex-wrap gap-2 text-[11px]">
            <span className="font-semibold text-slate-600 dark:text-slate-300">Available capabilities:</span>
            {previewData.profile.available_capabilities.map((cap) => (
              <span
                key={cap}
                className="px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800"
              >
                {cap.replace(/_/g, ' ')}
              </span>
            ))}
          </div>
        </InteractiveCard>
      )}

      {/* MLOps Registry & Drift Monitoring */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <InteractiveCard className="lg:col-span-7 p-5 sm:p-6 space-y-3" hoverable={false}>
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-50 flex items-center gap-2">
              <GitBranch className="w-4 h-4 text-indigo-500" />
              MLOps Model Registry
            </h3>
            {canPromote && (
              <button
                type="button"
                onClick={() => void handlePromoteChallenger()}
                className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-xs font-semibold text-white cursor-pointer"
              >
                Promote Challenger
              </button>
            )}
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="text-[11px] uppercase text-slate-500 border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="py-2 pr-3">Ver</th>
                  <th className="py-2 px-3">Model</th>
                  <th className="py-2 px-3">ROC-AUC</th>
                  <th className="py-2 px-3">Stage</th>
                  <th className="py-2 pl-3">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {registry.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="py-2 pr-3 font-mono font-bold">v{r.version}</td>
                    <td className="py-2 px-3">{r.model_name}</td>
                    <td className="py-2 px-3 font-mono">
                      {(r.metrics?.roc_auc ?? r.metrics?.accuracy_score ?? 0).toFixed(4)}
                    </td>
                    <td className="py-2 px-3">
                      <StatusIndicator
                        label={r.stage}
                        tone={r.stage === 'champion' ? 'success' : r.stage === 'challenger' ? 'warning' : 'neutral'}
                      />
                    </td>
                    <td className="py-2 pl-3">
                      {canPromote && r.stage !== 'champion' && (
                        <button
                          type="button"
                          onClick={() => void handleRollback(r.id)}
                          className="inline-flex items-center gap-1 text-indigo-600 dark:text-indigo-400 hover:underline font-semibold cursor-pointer"
                        >
                          <RotateCcw className="w-3 h-3" /> Rollback
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </InteractiveCard>

        <InteractiveCard className="lg:col-span-5 p-5 sm:p-6 space-y-3" hoverable={false}>
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-50 flex items-center gap-2">
              <Activity className="w-4 h-4 text-emerald-500" />
              Drift &amp; Latency Monitor
            </h3>
            {monitoring && (
              <StatusIndicator
                label={monitoring.prediction_drift.status}
                tone={monitoring.prediction_drift.status === 'healthy' ? 'success' : 'warning'}
              />
            )}
          </div>
          {monitoring && (
            <div className="space-y-2 text-xs">
              <div className="flex justify-between py-1.5 border-b border-slate-100 dark:border-slate-800">
                <span className="text-slate-500">Prediction Drift (PSI)</span>
                <span className="font-mono font-semibold">
                  {monitoring.prediction_drift.psi.toFixed(4)}
                </span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-slate-100 dark:border-slate-800">
                <span className="text-slate-500">Avg Inference Latency</span>
                <span className="font-mono font-semibold">
                  {monitoring.telemetry.avg_inference_latency_ms.toFixed(1)} ms
                </span>
              </div>
              <div className="flex justify-between py-1.5">
                <span className="text-slate-500">Total Monitored Requests</span>
                <span className="font-mono font-semibold">{monitoring.telemetry.requests_total}</span>
              </div>
            </div>
          )}
        </InteractiveCard>
      </div>

      {/* Active Dataset Profile & Capabilities */}
      {overview.dataset_profile && (
        <InteractiveCard className="p-5 sm:p-6 space-y-4" hoverable={false}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-50">
                Active Dataset Profile ({overview.dataset_profile.filename})
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Dataset ID: <span className="font-mono">{overview.dataset_profile.dataset_id}</span> &bull; Industry:{' '}
                <strong>{overview.dataset_profile.industry}</strong> ({Math.round(overview.dataset_profile.industry_confidence * 100)}% confidence)
              </p>
            </div>
            <StatusIndicator
              label={overview.dataset_profile.has_valid_target ? 'Labeled Churn Target' : 'Unlabeled Behavioral Data'}
              tone={overview.dataset_profile.has_valid_target ? 'success' : 'warning'}
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 space-y-1.5">
              <div className="font-semibold text-emerald-700 dark:text-emerald-400">
                Supported Capabilities ({overview.dataset_profile.available_capabilities.length})
              </div>
              <div className="flex flex-wrap gap-1.5 pt-1">
                {overview.dataset_profile.available_capabilities.map((cap) => (
                  <StatusIndicator key={cap} label={cap.replace(/_/g, ' ')} tone="success" />
                ))}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 space-y-1.5">
              <div className="font-semibold text-amber-700 dark:text-amber-400">
                Unavailable Capabilities ({Object.keys(overview.dataset_profile.unavailable_capabilities || {}).length})
              </div>
              {Object.entries(overview.dataset_profile.unavailable_capabilities || {}).map(([cap, reason]) => (
                <div key={cap} className="text-[11px] text-slate-500 dark:text-slate-400">
                  <strong className="text-slate-700 dark:text-slate-300">{cap.replace(/_/g, ' ')}:</strong> {reason}
                </div>
              ))}
            </div>
          </div>

          {/* Interactive Manual Column-Mapping Override UI */}
          <div className="pt-3 border-t border-slate-100 dark:border-slate-800">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-xs font-bold text-slate-800 dark:text-slate-200">
                  Manual Column-Mapping Override
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Correct any auto-detected semantic mapping or industry classification and re-run analysis on the active CSV.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setMappingExpanded((v) => !v)}
                className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
              >
                {mappingExpanded ? 'Hide Mapper' : 'Edit Column Mapping'}
              </button>
            </div>

            {mappingExpanded && (
              <div className="mt-4 space-y-4 text-xs">
                <div className="flex flex-wrap items-end gap-3">
                  <div className="min-w-[180px]">
                    <label className="font-semibold text-slate-600 dark:text-slate-300 block mb-1">
                      Override Industry
                    </label>
                    <select
                      value={mappingIndustry}
                      onChange={(e) => setMappingIndustry(e.target.value)}
                      className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2"
                    >
                      {['Auto', 'Telecom', 'E-commerce', 'SaaS', 'Banking', 'EdTech', 'Unknown'].map((ind) => (
                        <option key={ind} value={ind}>
                          {ind === 'Auto' ? 'Auto-Detect' : ind}
                        </option>
                      ))}
                    </select>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleApplyMapping()}
                    className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-semibold transition cursor-pointer"
                  >
                    Apply Column Mapping &amp; Re-Analyse
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {SEMANTIC_CONCEPTS.map((concept) => {
                    const detected = overview.dataset_profile?.feature_mapping?.[concept.key];
                    const selectedVal = mappingOverrides[concept.key] || '';
                    return (
                      <div
                        key={concept.key}
                        className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 p-2.5 space-y-1.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <label className="font-semibold text-slate-700 dark:text-slate-200">
                            {concept.label}
                          </label>
                          {detected && (
                            <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">
                              {Math.round(detected.confidence * 100)}%
                            </span>
                          )}
                        </div>
                        <select
                          value={selectedVal}
                          onChange={(e) =>
                            setMappingOverrides((prev) => ({
                              ...prev,
                              [concept.key]: e.target.value,
                            }))
                          }
                          aria-label={`Map ${concept.label}`}
                          className="w-full rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-[11px]"
                        >
                          <option value="">— Auto / Unmapped —</option>
                          {(overview.dataset_profile?.detected_columns || []).map((col) => (
                            <option key={col} value={col}>
                              {col} ({overview.dataset_profile?.column_types?.[col] || 'col'})
                            </option>
                          ))}
                        </select>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </InteractiveCard>
      )}

      {/* Ingestion History */}
      {history.length > 0 && (
        <InteractiveCard className="p-5 sm:p-6" hoverable={false}>
          <h3 className="text-sm font-bold text-slate-900 dark:text-slate-50 mb-3">
            Dataset Ingestion History
          </h3>
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="text-[11px] uppercase text-slate-500 border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="py-2 pr-3">File</th>
                  <th className="py-2 px-3">Industry</th>
                  <th className="py-2 px-3">Rows</th>
                  <th className="py-2 px-3">Cleaned</th>
                  <th className="py-2 px-3">Champion</th>
                  <th className="py-2 pl-3">Churn Rate</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {history.map((h) => (
                  <tr key={h.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="py-2 pr-3 font-medium flex items-center gap-1.5">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
                      {h.filename}
                    </td>
                    <td className="py-2 px-3">{h.industry}</td>
                    <td className="py-2 px-3 font-mono">{h.row_count.toLocaleString()}</td>
                    <td className="py-2 px-3 font-mono">
                      {h.duplicates_removed} dup / {h.missing_imputed} imp
                    </td>
                    <td className="py-2 px-3">{h.champion_model}</td>
                    <td className="py-2 pl-3 font-mono">{(h.baseline_churn_rate * 100).toFixed(1)}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </InteractiveCard>
      )}
    </div>
  );
}
