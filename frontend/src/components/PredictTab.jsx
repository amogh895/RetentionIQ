import React, { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, Cpu, Loader2, Sparkles, UserCheck } from 'lucide-react';
import { api } from '../api';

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
  {
    label: 'High-Risk Fiber M2M',
    data: { ...DEFAULT_CUSTOMER },
  },
  {
    label: 'Moderate Transitioning DSL',
    data: {
      customerID: 'SIM-4102',
      gender: 'Male',
      SeniorCitizen: 0,
      Partner: 'Yes',
      Dependents: 'No',
      tenure: 18,
      PhoneService: 'Yes',
      MultipleLines: 'No',
      InternetService: 'DSL',
      OnlineSecurity: 'Yes',
      OnlineBackup: 'No',
      DeviceProtection: 'No',
      TechSupport: 'No',
      StreamingTV: 'No',
      StreamingMovies: 'No',
      Contract: 'Month-to-month',
      PaperlessBilling: 'Yes',
      PaymentMethod: 'Mailed check',
      MonthlyCharges: 54.0,
      TotalCharges: 972.0,
    },
  },
  {
    label: 'Loyal 2-Year Security Bundle',
    data: {
      customerID: 'SIM-9088',
      gender: 'Female',
      SeniorCitizen: 0,
      Partner: 'Yes',
      Dependents: 'Yes',
      tenure: 62,
      PhoneService: 'Yes',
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
  { key: 'OnlineBackup', label: 'Online Backup' },
  { key: 'DeviceProtection', label: 'Device Protection' },
  { key: 'TechSupport', label: 'Tech Support' },
  { key: 'StreamingTV', label: 'Streaming TV' },
  { key: 'StreamingMovies', label: 'Streaming Movies' },
];

export default function PredictTab({ activeModel, seededCustomer }) {
  const [form, setForm] = useState(DEFAULT_CUSTOMER);
  const [autoTotal, setAutoTotal] = useState(true);
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (seededCustomer) {
      setAutoTotal(false);
      setForm({ ...DEFAULT_CUSTOMER, ...seededCustomer });
    }
  }, [seededCustomer]);

  useEffect(() => {
    let cancelled = false;
    async function runPrediction() {
      setLoading(true);
      setError('');
      try {
        const payload = {
          ...form,
          TotalCharges: autoTotal ? Number((form.tenure * form.MonthlyCharges).toFixed(2)) : Number(form.TotalCharges),
          model_name: activeModel,
        };
        const res = await api.predict(payload);
        if (!cancelled) setResult(res);
      } catch (err) {
        if (!cancelled) setError(err.message);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    const timer = setTimeout(runPrediction, 160);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [form, activeModel, autoTotal]);

  const updateField = (key, value) => {
    setForm((prev) => {
      const next = { ...prev, [key]: value };
      if (key === 'PhoneService') {
        next.MultipleLines = value === 'No' ? 'No phone service' : prev.MultipleLines === 'No phone service' ? 'No' : prev.MultipleLines;
      }
      if (key === 'InternetService') {
        if (value === 'No') {
          INTERNET_ADDONS.forEach(({ key: k }) => (next[k] = 'No internet service'));
        } else if (prev.InternetService === 'No') {
          INTERNET_ADDONS.forEach(({ key: k }) => (next[k] = 'No'));
        }
      }
      return next;
    });
  };

  const probPct = result ? (result.churn_probability * 100).toFixed(1) : '--';
  const maxAbsShap = result?.shap_drivers?.length
    ? Math.max(0.05, ...result.shap_drivers.map((d) => Math.abs(d.shap_value)))
    : 1;

  const badgeColors = {
    low: 'bg-emerald-50 border-emerald-200 text-emerald-800',
    moderate: 'bg-amber-50 border-amber-200 text-amber-800',
    high: 'bg-rose-50 border-rose-200 text-rose-800',
  };

  const barColors = {
    low: 'bg-emerald-500',
    moderate: 'bg-amber-500',
    high: 'bg-rose-500',
  };

  return (
    <div className="space-y-6">
      {/* Presets Header */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-slate-900">Live Customer Churn Predictor &amp; SHAP Inspector</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Adjust subscriber attributes to run real-time inference via <code className="text-indigo-600 font-semibold">POST /api/predict</code> and inspect exact TreeExplainer feature attributions.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {PRESETS.map((p) => (
            <button
              key={p.label}
              onClick={() => {
                setAutoTotal(false);
                setForm({ ...p.data });
              }}
              className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 bg-slate-50 hover:bg-indigo-50 hover:border-indigo-300 text-slate-700 transition cursor-pointer"
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Input Controls */}
        <div className="lg:col-span-6 bg-white rounded-2xl border border-slate-200 p-6 shadow-sm space-y-5">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <h3 className="text-sm font-bold text-slate-800">Subscriber Profile ({form.customerID})</h3>
            <span className="text-[11px] font-mono text-slate-500">Model: {activeModel}</span>
          </div>

          {/* Sliders */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-200">
              <div className="flex justify-between text-xs font-semibold text-slate-700">
                <span>Tenure</span>
                <span className="font-mono text-indigo-700">{form.tenure} mos</span>
              </div>
              <input
                type="range"
                min={0}
                max={72}
                value={form.tenure}
                onChange={(e) => updateField('tenure', Number(e.target.value))}
                className="w-full mt-2 accent-indigo-600"
              />
            </div>

            <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-200">
              <div className="flex justify-between text-xs font-semibold text-slate-700">
                <span>Monthly Charges</span>
                <span className="font-mono text-indigo-700">${form.MonthlyCharges.toFixed(2)}</span>
              </div>
              <input
                type="range"
                min={18}
                max={120}
                step={0.5}
                value={form.MonthlyCharges}
                onChange={(e) => updateField('MonthlyCharges', Number(e.target.value))}
                className="w-full mt-2 accent-indigo-600"
              />
            </div>
          </div>

          {/* Core Risk Drivers */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <div>
              <label className="font-semibold text-slate-700 block mb-1">Contract Type</label>
              <select
                value={form.Contract}
                onChange={(e) => updateField('Contract', e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white p-2 text-slate-800 font-medium"
              >
                <option value="Month-to-month">Month-to-month</option>
                <option value="One year">One year</option>
                <option value="Two year">Two year</option>
              </select>
            </div>

            <div>
              <label className="font-semibold text-slate-700 block mb-1">Payment Method</label>
              <select
                value={form.PaymentMethod}
                onChange={(e) => updateField('PaymentMethod', e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white p-2 text-slate-800 font-medium"
              >
                <option value="Electronic check">Electronic check</option>
                <option value="Mailed check">Mailed check</option>
                <option value="Bank transfer (automatic)">Bank transfer (automatic)</option>
                <option value="Credit card (automatic)">Credit card (automatic)</option>
              </select>
            </div>

            <div>
              <label className="font-semibold text-slate-700 block mb-1">Internet Service</label>
              <select
                value={form.InternetService}
                onChange={(e) => updateField('InternetService', e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white p-2 text-slate-800 font-medium"
              >
                <option value="Fiber optic">Fiber optic</option>
                <option value="DSL">DSL</option>
                <option value="No">No internet service</option>
              </select>
            </div>

            <div>
              <label className="font-semibold text-slate-700 block mb-1">Paperless Billing</label>
              <select
                value={form.PaperlessBilling}
                onChange={(e) => updateField('PaperlessBilling', e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white p-2 text-slate-800 font-medium"
              >
                <option value="Yes">Yes</option>
                <option value="No">No</option>
              </select>
            </div>
          </div>

          {/* Security & Streaming Add-ons */}
          <div>
            <div className="text-xs font-semibold text-slate-700 mb-2">
              Service Bundles &amp; Sticky Security Add-ons
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-xs">
              {INTERNET_ADDONS.map(({ key: addon, label }) => {
                const disabled = form.InternetService === 'No';
                const checked = form[addon] === 'Yes';
                return (
                  <button
                    key={addon}
                    type="button"
                    disabled={disabled}
                    onClick={() => updateField(addon, checked ? 'No' : 'Yes')}
                    className={`p-2 rounded-lg border text-left transition cursor-pointer ${
                      disabled
                        ? 'bg-slate-100 border-slate-200 text-slate-400 cursor-not-allowed'
                        : checked
                        ? 'bg-indigo-50 border-indigo-400 text-indigo-900 font-semibold'
                        : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="truncate">{label}</span>
                      <span className="text-[10px] font-mono">{disabled ? 'N/A' : checked ? 'ON' : 'OFF'}</span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Demographics & Phone */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs pt-2 border-t border-slate-100">
            <div>
              <label className="font-semibold text-slate-600 block mb-1">Senior Citizen</label>
              <select
                value={form.SeniorCitizen}
                onChange={(e) => updateField('SeniorCitizen', Number(e.target.value))}
                className="w-full rounded-lg border border-slate-300 p-1.5"
              >
                <option value={0}>No (0)</option>
                <option value={1}>Yes (1)</option>
              </select>
            </div>
            <div>
              <label className="font-semibold text-slate-600 block mb-1">Partner</label>
              <select
                value={form.Partner}
                onChange={(e) => updateField('Partner', e.target.value)}
                className="w-full rounded-lg border border-slate-300 p-1.5"
              >
                <option value="Yes">Yes</option>
                <option value="No">No</option>
              </select>
            </div>
            <div>
              <label className="font-semibold text-slate-600 block mb-1">Dependents</label>
              <select
                value={form.Dependents}
                onChange={(e) => updateField('Dependents', e.target.value)}
                className="w-full rounded-lg border border-slate-300 p-1.5"
              >
                <option value="Yes">Yes</option>
                <option value="No">No</option>
              </select>
            </div>
            <div>
              <label className="font-semibold text-slate-600 block mb-1">Phone Service</label>
              <select
                value={form.PhoneService}
                onChange={(e) => updateField('PhoneService', e.target.value)}
                className="w-full rounded-lg border border-slate-300 p-1.5"
              >
                <option value="Yes">Yes</option>
                <option value="No">No</option>
              </select>
            </div>
          </div>

          <div className="flex items-center justify-between text-xs pt-2 border-t border-slate-100">
            <label className="flex items-center gap-2 text-slate-600">
              <input
                type="checkbox"
                checked={autoTotal}
                onChange={(e) => setAutoTotal(e.target.checked)}
                className="accent-indigo-600"
              />
              Auto-estimate TotalCharges (tenure &times; monthly)
            </label>
            {!autoTotal && (
              <input
                type="number"
                min={0}
                step={10}
                value={form.TotalCharges}
                onChange={(e) => updateField('TotalCharges', Number(e.target.value))}
                className="w-28 rounded-lg border border-slate-300 px-2 py-1 font-mono text-right"
              />
            )}
          </div>
        </div>

        {/* Live Output & SHAP Attribution */}
        <div className="lg:col-span-6 space-y-5">
          {error && (
            <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs">
              {error}
            </div>
          )}

          {/* Probability Score Card */}
          <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Real-Time Churn Prediction ({activeModel})
              </span>
              {loading && <Loader2 className="w-4 h-4 text-indigo-600 animate-spin" />}
            </div>

            {result && (
              <>
                <div className="flex flex-wrap items-baseline justify-between gap-4 mt-3">
                  <div className="flex items-baseline gap-3">
                    <span className="text-4xl font-black font-mono text-slate-900">{probPct}%</span>
                    <span className="text-xs font-mono text-slate-500">
                      Log-odds: {result.log_odds >= 0 ? `+${result.log_odds}` : result.log_odds}
                    </span>
                  </div>
                  <div className="text-right">
                    <div className="text-[11px] uppercase tracking-wider text-slate-500 font-semibold">
                      Expected LTV at Risk
                    </div>
                    <div className="text-lg font-bold font-mono text-slate-900">
                      ${result.estimated_expected_ltv_at_risk.toFixed(2)}
                    </div>
                  </div>
                </div>

                <div className="w-full h-3 bg-slate-100 rounded-full overflow-hidden mt-3">
                  <div
                    className={`h-full transition-all duration-300 ${barColors[result.risk_level]}`}
                    style={{ width: `${Math.min(100, result.churn_probability * 100)}%` }}
                  />
                </div>

                <div className={`mt-4 p-4 rounded-xl border ${badgeColors[result.risk_level]}`}>
                  <div className="font-bold text-sm flex items-center gap-2">
                    {result.risk_level === 'low' ? (
                      <CheckCircle2 className="w-4 h-4" />
                    ) : (
                      <AlertTriangle className="w-4 h-4" />
                    )}
                    {result.risk_tier}
                  </div>
                  <p className="text-xs mt-1">{result.recommended_action}</p>
                </div>

                {/* Multi-model consensus */}
                <div className="mt-4 pt-4 border-t border-slate-100">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-2 flex items-center gap-1.5">
                    <Cpu className="w-3.5 h-3.5" /> Multi-Model Consensus
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {Object.entries(result.all_model_probabilities).map(([mName, p]) => (
                      <div
                        key={mName}
                        className={`p-2 rounded-lg border text-xs ${
                          mName === activeModel
                            ? 'bg-indigo-50 border-indigo-300 font-semibold'
                            : 'bg-slate-50 border-slate-200'
                        }`}
                      >
                        <div className="text-[10px] text-slate-500 truncate">{mName}</div>
                        <div className="font-mono font-bold text-slate-900 mt-0.5">
                          {(p * 100).toFixed(1)}%
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </>
            )}
          </div>

          {/* SHAP Drivers Chart */}
          {result && (
            <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm">
              <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                <div>
                  <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                    <Sparkles className="w-4 h-4 text-indigo-600" />
                    Live SHAP Feature Attribution (Top Drivers)
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Base log-odds: {result.base_log_odds.toFixed(3)} &bull; Red pushes churn risk up, Green protects retention
                  </p>
                </div>
              </div>

              <div className="space-y-2.5 mt-4">
                {result.shap_drivers.slice(0, 8).map((d) => {
                  const widthPct = Math.min(100, (Math.abs(d.shap_value) / maxAbsShap) * 100);
                  const isRisk = d.shap_value >= 0;
                  return (
                    <div key={d.feature} className="text-xs">
                      <div className="flex justify-between items-center mb-1">
                        <span className="font-medium text-slate-700">
                          {d.label}: <span className="font-mono text-slate-500">{d.value}</span>
                        </span>
                        <span
                          className={`font-mono font-bold ${
                            isRisk ? 'text-rose-600' : 'text-emerald-600'
                          }`}
                        >
                          {isRisk ? `+${d.shap_value.toFixed(3)}` : d.shap_value.toFixed(3)}
                        </span>
                      </div>
                      <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all duration-300 ${
                            isRisk ? 'bg-rose-500' : 'bg-emerald-500'
                          }`}
                          style={{ width: `${widthPct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Actionable Playbook */}
          {result && (
            <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5 mb-3">
                <UserCheck className="w-4 h-4 text-emerald-600" />
                Recommended Retention Playbook
              </h3>
              <ul className="space-y-2">
                {result.retention_playbook.map((item, idx) => (
                  <li key={idx} className="text-xs text-slate-700 flex items-start gap-2">
                    <span className="w-5 h-5 rounded-full bg-indigo-50 text-indigo-700 font-bold text-[10px] flex items-center justify-center shrink-0 mt-0.5">
                      {idx + 1}
                    </span>
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
