'use client';

import React, { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { AlertTriangle, Bot, CheckCircle2, Loader2, RotateCcw, Sparkles, UserCheck } from 'lucide-react';
import { api } from '@/lib/api';
import type { CustomerRecord, OverviewResponse, PredictionResponse, SimulatorSchema } from '@/lib/types';
import InteractiveCard from './ui/InteractiveCard';
import StatusIndicator from './ui/StatusIndicator';
import { useCurrency } from './ui/CurrencyContext';

export const DEFAULT_CUSTOMER = {
  customerID: 'SIM-7590',
  gender: 'Female',
  SeniorCitizen: 0,
  Partner: 'No',
  Dependents: 'No',
  tenure: 4,
  PhoneService: 'Yes',
  MultipleLines: 'No',
  InternetService: 'Fiber optic',
  OnlineSecurity: 'No',
  OnlineBackup: 'No',
  DeviceProtection: 'No',
  TechSupport: 'No',
  StreamingTV: 'Yes',
  StreamingMovies: 'No',
  Contract: 'Month-to-month',
  PaperlessBilling: 'Yes',
  PaymentMethod: 'Electronic check',
  MonthlyCharges: 85.5,
  TotalCharges: 342.0,
};

const PRESETS = [
  { label: 'High-Risk Monthly Fiber', data: { ...DEFAULT_CUSTOMER } },
  {
    label: 'Medium-Risk DSL Plan',
    data: {
      ...DEFAULT_CUSTOMER,
      customerID: 'SIM-4102',
      gender: 'Male',
      Partner: 'Yes',
      tenure: 18,
      InternetService: 'DSL',
      OnlineSecurity: 'Yes',
      StreamingTV: 'No',
      PaymentMethod: 'Mailed check',
      MonthlyCharges: 54.0,
      TotalCharges: 972.0,
    },
  },
  {
    label: 'Loyal 2-Year Bundle',
    data: {
      ...DEFAULT_CUSTOMER,
      customerID: 'SIM-9088',
      Partner: 'Yes',
      Dependents: 'Yes',
      tenure: 62,
      MultipleLines: 'Yes',
      InternetService: 'DSL',
      OnlineSecurity: 'Yes',
      OnlineBackup: 'Yes',
      DeviceProtection: 'Yes',
      TechSupport: 'Yes',
      StreamingTV: 'Yes',
      StreamingMovies: 'Yes',
      Contract: 'Two year',
      PaperlessBilling: 'No',
      PaymentMethod: 'Credit card (automatic)',
      MonthlyCharges: 82.0,
      TotalCharges: 5084.0,
    },
  },
];

const INTERNET_ADDONS = [
  { key: 'OnlineSecurity', label: 'Online Security' },
  { key: 'OnlineBackup', label: 'Cloud Backup' },
  { key: 'DeviceProtection', label: 'Device Protection' },
  { key: 'TechSupport', label: 'Tech Support' },
  { key: 'StreamingTV', label: 'Streaming TV' },
  { key: 'StreamingMovies', label: 'Streaming Movies' },
] as const;

interface Props {
  overview: OverviewResponse;
  activeModel: string;
  seededCustomer: CustomerRecord | null;
  onTriggerAgent?: (customerId: string) => Promise<void>;
}

function PredictionResultCard({
  result,
  loading,
  error,
  agentBusy,
  customerId,
  onTriggerAgent,
  setAgentBusy,
}: {
  result: PredictionResponse | null;
  loading: boolean;
  error: string;
  agentBusy: boolean;
  customerId: string;
  onTriggerAgent?: (customerId: string) => Promise<void>;
  setAgentBusy: (v: boolean) => void;
}) {
  const probPct = result ? result.churn_probability * 100 : 0;
  const maxAbsShap = result?.shap_drivers?.length
    ? Math.max(...result.shap_drivers.map((d) => Math.abs(d.shap_value)), 0.05)
    : 1;

  return (
    <div className="lg:col-span-7 space-y-5">
      {error && (
        <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-xs text-rose-800 dark:text-rose-200">
          {error}
        </div>
      )}

      <InteractiveCard className="p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-indigo-500" />
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Predicted Churn Risk
              </span>
              {loading && <Loader2 className="w-3.5 h-3.5 animate-spin text-indigo-500" />}
            </div>
            <div className="text-4xl font-extrabold font-mono mt-2 text-slate-900 dark:text-white">
              {probPct.toFixed(1)}%
            </div>
            <div className="mt-2 flex items-center gap-2 flex-wrap">
              {result && (
                <StatusIndicator
                  label={result.risk_tier}
                  tone={probPct >= 45 ? 'critical' : probPct >= 25 ? 'warning' : 'success'}
                />
              )}
              {result && (
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  {result.recommended_action}
                </span>
              )}
            </div>
          </div>

          {onTriggerAgent && (
            <button
              type="button"
              disabled={agentBusy}
              onClick={async () => {
                setAgentBusy(true);
                try {
                  await onTriggerAgent(customerId);
                } finally {
                  setAgentBusy(false);
                }
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-xs font-semibold text-white disabled:opacity-60 cursor-pointer"
            >
              {agentBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Bot className="w-3.5 h-3.5" />}
              Generate AI Save Plan
            </button>
          )}
        </div>

        {result && (
          <div className="mt-5 pt-4 border-t border-slate-100 dark:border-slate-800 space-y-4">
            {/* Cross-Model Comparison */}
            {Object.keys(result.all_model_probabilities || {}).length > 1 && (
              <div className="flex flex-wrap gap-2">
                {Object.entries(result.all_model_probabilities).map(([mName, mProb]) => (
                  <div
                    key={mName}
                    className={`px-2.5 py-1 rounded-lg border text-[11px] font-mono ${
                      mName === result.active_model
                        ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 font-bold'
                        : 'border-slate-200 dark:border-slate-800 text-slate-500'
                    }`}
                  >
                    {mName}: {(mProb * 100).toFixed(1)}%
                  </div>
                ))}
              </div>
            )}

            <div className="space-y-3">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-slate-800 dark:text-slate-200">
                  Explainable AI Driver Impact (SHAP)
                </span>
                <span className="text-slate-400">{result.active_model}</span>
              </div>

              <div className="space-y-2.5">
                {(result.shap_drivers || []).slice(0, 6).map((d) => {
                  const widthPct = Math.max(8, Math.round((Math.abs(d.shap_value) / maxAbsShap) * 100));
                  const increasesRisk = d.shap_value >= 0;
                  return (
                    <div key={d.feature} className="space-y-1 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="font-medium text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                          {increasesRisk ? (
                            <AlertTriangle className="w-3 h-3 text-rose-500" />
                          ) : (
                            <CheckCircle2 className="w-3 h-3 text-emerald-500" />
                          )}
                          {d.label || d.feature}
                          <span className="text-slate-400 font-normal">({d.value})</span>
                        </span>
                        <span
                          className={`font-mono font-semibold ${
                            increasesRisk
                              ? 'text-rose-600 dark:text-rose-400'
                              : 'text-emerald-600 dark:text-emerald-400'
                          }`}
                        >
                          {increasesRisk ? '+' : ''}
                          {d.shap_value.toFixed(3)}
                        </span>
                      </div>
                      <div className="h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                        <motion.div
                          animate={{ width: `${widthPct}%` }}
                          transition={{ duration: 0.3 }}
                          className={`h-full rounded-full ${
                            increasesRisk ? 'bg-rose-500' : 'bg-emerald-500'
                          }`}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {result.retention_playbook?.length > 0 && (
              <div className="mt-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 p-3.5 text-xs">
                <div className="font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-1.5 mb-1.5">
                  <UserCheck className="w-3.5 h-3.5 text-indigo-500" /> Recommended Retention Playbook
                </div>
                <ul className="space-y-1 text-slate-600 dark:text-slate-300 list-disc list-inside">
                  {result.retention_playbook.map((step: string) => (
                    <li key={step}>{step}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </InteractiveCard>
    </div>
  );
}

export default function PredictiveIntelligenceModule({
  overview,
  activeModel,
  seededCustomer,
  onTriggerAgent,
}: Props) {
  const { formatMoney } = useCurrency();
  const [schema, setSchema] = useState<SimulatorSchema | null>(null);
  const [schemaLoading, setSchemaLoading] = useState(true);

  const [form, setForm] = useState<Record<string, string | number>>(DEFAULT_CUSTOMER);
  const [dynamicForm, setDynamicForm] = useState<Record<string, string | number>>({});
  const [autoTotal, setAutoTotal] = useState(true);
  const [result, setResult] = useState<PredictionResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [agentBusy, setAgentBusy] = useState(false);
  const [error, setError] = useState('');

  // Fetch schema contract from backend for active dataset
  useEffect(() => {
    let cancelled = false;
    async function loadSchema() {
      setSchemaLoading(true);
      setResult(null);
      setError('');
      try {
        const s = await api.simulatorSchema();
        if (cancelled) return;
        setSchema(s);
        if (s.mode === 'dynamic') {
          const defaults: Record<string, string | number> = {};
          s.fields.forEach((f) => {
            defaults[f.name] = f.default;
          });
          setDynamicForm(defaults);
        }
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Unable to load simulator schema.');
      } finally {
        if (!cancelled) setSchemaLoading(false);
      }
    }
    loadSchema();
    return () => {
      cancelled = true;
    };
  }, [overview.dataset_profile?.dataset_id, overview.dataset, overview.has_ground_truth]);

  // Seed form when user opens a customer from Customer Intelligence
  useEffect(() => {
    if (!seededCustomer) return;
    setAutoTotal(false);
    const { raw_attributes, ...rest } = seededCustomer;
    const flat: Record<string, string | number> = { ...DEFAULT_CUSTOMER };
    Object.entries(rest).forEach(([k, v]) => {
      if (typeof v === 'string' || typeof v === 'number') flat[k] = v;
    });
    setForm(flat);

    if (raw_attributes && schema?.mode === 'dynamic') {
      const nextDyn: Record<string, string | number> = {};
      schema.fields.forEach((f) => {
        const rawVal = raw_attributes[f.name];
        if (typeof rawVal === 'string' || typeof rawVal === 'number') {
          nextDyn[f.name] = rawVal;
        } else {
          nextDyn[f.name] = f.default;
        }
      });
      setDynamicForm(nextDyn);
    }
  }, [seededCustomer, schema]);

  // Live prediction for full Telco mode
  useEffect(() => {
    if (schema?.mode !== 'telco_full') return;
    let cancelled = false;
    async function runPrediction() {
      setLoading(true);
      setError('');
      try {
        const tenure = Number(form.tenure);
        const monthly = Number(form.MonthlyCharges);
        const payload = {
          ...form,
          TotalCharges: autoTotal ? Number((tenure * monthly).toFixed(2)) : Number(form.TotalCharges),
          model_name: activeModel,
        };
        const res = await api.predict(payload);
        if (!cancelled) setResult(res);
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Prediction failed');
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    const t = setTimeout(runPrediction, 160);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [form, autoTotal, activeModel, schema?.mode]);

  // Live prediction for dynamic arbitrary-schema mode
  useEffect(() => {
    if (schema?.mode !== 'dynamic' || Object.keys(dynamicForm).length === 0) return;
    let cancelled = false;
    async function runDynamic() {
      setLoading(true);
      setError('');
      try {
        const res = await api.predictDynamic(
          { ...dynamicForm, customerID: seededCustomer?.customerID || 'SIM-CUSTOM' },
          activeModel
        );
        if (!cancelled) setResult(res);
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Dynamic prediction failed');
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    const t = setTimeout(runDynamic, 180);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [dynamicForm, activeModel, schema?.mode, seededCustomer?.customerID]);

  const setField = (k: string, v: string | number) => setForm((p) => ({ ...p, [k]: v }));

  if (schemaLoading) {
    return (
      <InteractiveCard className="p-8 max-w-2xl mx-auto text-center" hoverable={false}>
        <Loader2 className="w-6 h-6 animate-spin text-indigo-500 mx-auto" />
        <p className="text-xs text-slate-500 mt-2">Loading dataset simulator schema...</p>
      </InteractiveCard>
    );
  }

  if (!schema || !schema.available || schema.mode === 'unavailable') {
    return (
      <InteractiveCard className="p-8 max-w-2xl mx-auto text-center space-y-3" hoverable={false}>
        <Sparkles className="w-8 h-8 text-indigo-500 mx-auto" />
        <h2 className="text-base font-bold text-slate-900 dark:text-slate-50">
          Supervised Risk Simulator Unavailable for Active Dataset
        </h2>
        <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 leading-relaxed">
          {schema?.reason ||
            overview.dataset_profile?.unavailable_capabilities?.risk_simulator ||
            `The active ${overview.industry} dataset does not have a valid labeled churn target column. RetentionIQ will not fabricate churn probabilities without supervised labels.`}
        </p>
      </InteractiveCard>
    );
  }

  // Dynamic Arbitrary-Schema What-If Simulator
  if (schema.mode === 'dynamic') {
    const resetDynamic = () => {
      const defaults: Record<string, string | number> = {};
      schema.fields.forEach((f) => {
        defaults[f.name] = f.default;
      });
      setDynamicForm(defaults);
    };

    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-50">
              Dynamic Risk Simulator ({overview.industry})
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Auto-generated from the {schema.fields.length} predictive features in{' '}
              <strong>{overview.dataset}</strong>. Powered by {activeModel}.
            </p>
          </div>
          <button
            type="button"
            onClick={resetDynamic}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-indigo-400 text-xs font-semibold transition cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" /> Reset to Dataset Medians
          </button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <InteractiveCard className="lg:col-span-5 p-5 space-y-4 text-xs max-h-[600px] overflow-y-auto" hoverable={false}>
            {schema.fields.map((field) => {
              const val = dynamicForm[field.name] ?? field.default;
              if (field.type === 'categorical') {
                return (
                  <div key={field.name}>
                    <label className="font-semibold text-slate-600 dark:text-slate-300 block mb-1">
                      {field.label}
                    </label>
                    <select
                      value={String(val)}
                      onChange={(e) =>
                        setDynamicForm((prev) => ({ ...prev, [field.name]: e.target.value }))
                      }
                      className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-2"
                    >
                      {(field.options || []).map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                  </div>
                );
              }
              const numVal = Number(val);
              return (
                <div key={field.name}>
                  <div className="flex justify-between font-semibold mb-1">
                    <span className="text-slate-600 dark:text-slate-300">{field.label}</span>
                    <span className="font-mono text-indigo-600 dark:text-indigo-400">
                      {field.type === 'monetary' ? formatMoney(numVal, 2) : numVal}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={field.min ?? 0}
                    max={field.max ?? 100}
                    step={field.step ?? 1}
                    value={Math.min(field.max ?? 100, Math.max(field.min ?? 0, numVal))}
                    onChange={(e) =>
                      setDynamicForm((prev) => ({ ...prev, [field.name]: Number(e.target.value) }))
                    }
                    className="w-full accent-indigo-600"
                  />
                </div>
              );
            })}
          </InteractiveCard>

          <PredictionResultCard
            result={result}
            loading={loading}
            error={error}
            agentBusy={agentBusy}
            customerId={seededCustomer?.customerID || 'SIM-CUSTOM'}
            onTriggerAgent={onTriggerAgent}
            setAgentBusy={setAgentBusy}
          />
        </div>
      </div>
    );
  }

  // Full Telco Schema Simulator
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-slate-900 dark:text-slate-50">
            Interactive Customer Risk Simulator
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Adjust account parameters to inspect live {activeModel} predictions and SHAP explanations.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {PRESETS.map((p) => (
            <button
              key={p.label}
              type="button"
              onClick={() => {
                setAutoTotal(true);
                setForm(p.data);
              }}
              className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-indigo-400 text-xs font-semibold transition cursor-pointer"
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <InteractiveCard className="lg:col-span-5 p-5 space-y-4 text-xs" hoverable={false}>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="font-semibold text-slate-600 dark:text-slate-300 block mb-1">
                Contract Term
              </label>
              <select
                value={String(form.Contract)}
                onChange={(e) => setField('Contract', e.target.value)}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-2"
              >
                <option value="Month-to-month">Month-to-month</option>
                <option value="One year">One year</option>
                <option value="Two year">Two year</option>
              </select>
            </div>

            <div>
              <label className="font-semibold text-slate-600 dark:text-slate-300 block mb-1">
                Internet Service
              </label>
              <select
                value={String(form.InternetService)}
                onChange={(e) => setField('InternetService', e.target.value)}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-2"
              >
                <option value="Fiber optic">Fiber optic</option>
                <option value="DSL">DSL</option>
                <option value="No">No internet</option>
              </select>
            </div>
          </div>

          <div>
            <label className="font-semibold text-slate-600 dark:text-slate-300 block mb-1">
              Payment Method
            </label>
            <select
              value={String(form.PaymentMethod)}
              onChange={(e) => setField('PaymentMethod', e.target.value)}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-2"
            >
              <option value="Electronic check">Electronic check</option>
              <option value="Mailed check">Mailed check</option>
              <option value="Bank transfer (automatic)">Bank transfer (automatic)</option>
              <option value="Credit card (automatic)">Credit card (automatic)</option>
            </select>
          </div>

          <div>
            <div className="flex justify-between font-semibold mb-1">
              <span className="text-slate-600 dark:text-slate-300">Tenure (Months)</span>
              <span className="font-mono text-indigo-600 dark:text-indigo-400">{form.tenure} mo</span>
            </div>
            <input
              type="range"
              min={1}
              max={72}
              value={Number(form.tenure)}
              onChange={(e) => setField('tenure', Number(e.target.value))}
              className="w-full accent-indigo-600"
            />
          </div>

          <div>
            <div className="flex justify-between font-semibold mb-1">
              <span className="text-slate-600 dark:text-slate-300">Monthly Charges</span>
              <span className="font-mono text-indigo-600 dark:text-indigo-400">
                {formatMoney(Number(form.MonthlyCharges), 2)}
              </span>
            </div>
            <input
              type="range"
              min={18}
              max={120}
              step={0.5}
              value={Number(form.MonthlyCharges)}
              onChange={(e) => setField('MonthlyCharges', Number(e.target.value))}
              className="w-full accent-indigo-600"
            />
          </div>

          <div>
            <span className="font-semibold text-slate-600 dark:text-slate-300 block mb-2">
              Active Add-On Services
            </span>
            <div className="grid grid-cols-2 gap-2">
              {INTERNET_ADDONS.map((a) => {
                const active = form[a.key] === 'Yes';
                return (
                  <button
                    key={a.key}
                    type="button"
                    onClick={() => setField(a.key, active ? 'No' : 'Yes')}
                    className={`px-2.5 py-1.5 rounded-lg border text-left font-medium transition cursor-pointer ${
                      active
                        ? 'bg-indigo-50 dark:bg-indigo-950/60 border-indigo-400 text-indigo-700 dark:text-indigo-300'
                        : 'border-slate-200 dark:border-slate-800 text-slate-500'
                    }`}
                  >
                    {a.label}
                  </button>
                );
              })}
            </div>
          </div>
        </InteractiveCard>

        <PredictionResultCard
          result={result}
          loading={loading}
          error={error}
          agentBusy={agentBusy}
          customerId={String(form.customerID)}
          onTriggerAgent={onTriggerAgent}
          setAgentBusy={setAgentBusy}
        />
      </div>
    </div>
  );
}
