import React, { useState } from 'react';
import {
  Activity,
  Award,
  BarChart3,
  Database,
  FlaskConical,
  ShieldCheck,
  TrendingUp,
} from 'lucide-react';

const MODEL_COLORS = {
  'Logistic Regression': '#2563EB',
  'Random Forest': '#059669',
  XGBoost: '#D97706',
  LightGBM: '#7C3AED',
};

const SEGMENT_TABS = [
  { key: 'contract', label: 'Contract Type' },
  { key: 'payment', label: 'Payment Method' },
  { key: 'internet', label: 'Internet Service' },
  { key: 'security', label: 'Security Add-ons' },
];

function LiveCurveSvg({ title, subtitle, seriesMap, xKey, yKey, xLabel, yLabel, activeModel, diagonalLabel }) {
  const width = 460;
  const height = 240;
  const padL = 46;
  const padR = 16;
  const padT = 16;
  const padB = 34;

  const toX = (v) => padL + v * (width - padL - padR);
  const toY = (v) => height - padB - v * (height - padT - padB);

  return (
    <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm flex flex-col">
      <div className="mb-2">
        <h4 className="text-sm font-bold text-slate-900">{title}</h4>
        <p className="text-[11px] text-slate-500">{subtitle}</p>
      </div>
      <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-auto mt-1">
        {[0, 0.25, 0.5, 0.75, 1].map((tick) => (
          <g key={tick}>
            <line
              x1={padL}
              y1={toY(tick)}
              x2={width - padR}
              y2={toY(tick)}
              stroke="#E2E8F0"
              strokeWidth="1"
            />
            <text x={padL - 6} y={toY(tick) + 3} fontSize="9" textAnchor="end" fill="#64748B">
              {(tick * 100).toFixed(0)}%
            </text>
            <text x={toX(tick)} y={height - padB + 12} fontSize="9" textAnchor="middle" fill="#64748B">
              {(tick * 100).toFixed(0)}%
            </text>
          </g>
        ))}

        {/* Diagonal reference */}
        <line
          x1={toX(0)}
          y1={toY(0)}
          x2={toX(1)}
          y2={toY(1)}
          stroke="#94A3B8"
          strokeDasharray="4 4"
          strokeWidth="1.2"
        />

        {Object.entries(seriesMap || {}).map(([name, pts]) => {
          if (!pts?.length) return null;
          const d = pts
            .map((p, i) => `${i === 0 ? 'M' : 'L'} ${toX(p[xKey]).toFixed(1)} ${toY(p[yKey]).toFixed(1)}`)
            .join(' ');
          const isAct = name === activeModel;
          return (
            <path
              key={name}
              d={d}
              fill="none"
              stroke={MODEL_COLORS[name] || '#4F46E5'}
              strokeWidth={isAct ? '3' : '1.6'}
              strokeOpacity={isAct ? '1' : '0.55'}
              strokeLinejoin="round"
            />
          );
        })}

        <text x={width / 2} y={height - 4} fontSize="10" textAnchor="middle" fill="#475569">
          {xLabel}
        </text>
        <text
          x={12}
          y={height / 2}
          fontSize="10"
          textAnchor="middle"
          fill="#475569"
          transform={`rotate(-90 12 ${height / 2})`}
        >
          {yLabel}
        </text>
      </svg>

      <div className="flex flex-wrap gap-3 mt-2 pt-2 border-t border-slate-100 text-[11px]">
        {Object.keys(seriesMap || {}).map((name) => (
          <span
            key={name}
            className={`inline-flex items-center gap-1.5 ${
              name === activeModel ? 'font-bold text-slate-900' : 'text-slate-500'
            }`}
          >
            <span
              className="w-2.5 h-2.5 rounded-full inline-block"
              style={{ backgroundColor: MODEL_COLORS[name] || '#4F46E5' }}
            />
            {name}
          </span>
        ))}
        {diagonalLabel && (
          <span className="inline-flex items-center gap-1.5 text-slate-400">
            <span className="w-3 border-t border-dashed border-slate-400 inline-block" />
            {diagonalLabel}
          </span>
        )}
      </div>
    </div>
  );
}

function CumulativeGainsSvg({ deciles, activeModel }) {
  const width = 460;
  const height = 240;
  const padL = 46;
  const padR = 16;
  const padT = 16;
  const padB = 34;

  const toX = (pct) => padL + (pct / 100) * (width - padL - padR);
  const toY = (pct) => height - padB - (pct / 100) * (height - padT - padB);

  const pts = [{ x: 0, y: 0 }, ...(deciles || []).map((d) => ({ x: d.cum_customers_pct, y: d.cum_gains_pct }))];
  const pathD = pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${toX(p.x).toFixed(1)} ${toY(p.y).toFixed(1)}`).join(' ');
  const top20 = deciles?.[1];

  return (
    <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm flex flex-col">
      <div className="mb-2">
        <h4 className="text-sm font-bold text-slate-900">
          Cumulative Gains Curve ({activeModel})
        </h4>
        <p className="text-[11px] text-slate-500">
          Share of churners captured as outreach expands across top-ranked deciles
        </p>
      </div>
      <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-auto mt-1">
        {[0, 25, 50, 75, 100].map((tick) => (
          <g key={tick}>
            <line x1={padL} y1={toY(tick)} x2={width - padR} y2={toY(tick)} stroke="#E2E8F0" strokeWidth="1" />
            <text x={padL - 6} y={toY(tick) + 3} fontSize="9" textAnchor="end" fill="#64748B">
              {tick}%
            </text>
            <text x={toX(tick)} y={height - padB + 12} fontSize="9" textAnchor="middle" fill="#64748B">
              {tick}%
            </text>
          </g>
        ))}

        <line x1={toX(0)} y1={toY(0)} x2={toX(100)} y2={toY(100)} stroke="#94A3B8" strokeDasharray="4 4" />
        <path d={pathD} fill="none" stroke="#7C3AED" strokeWidth="2.8" strokeLinejoin="round" />

        {pts.slice(1).map((p, i) => (
          <circle key={i} cx={toX(p.x)} cy={toY(p.y)} r="3.5" fill="#7C3AED" stroke="#FFFFFF" strokeWidth="1.2" />
        ))}

        {top20 && (
          <g>
            <circle cx={toX(top20.cum_customers_pct)} cy={toY(top20.cum_gains_pct)} r="5.5" fill="#DC2626" />
            <text
              x={toX(top20.cum_customers_pct) + 10}
              y={toY(top20.cum_gains_pct) + 4}
              fontSize="10"
              fontWeight="bold"
              fill="#DC2626"
            >
              Top {top20.cum_customers_pct.toFixed(0)}%: {top20.cum_gains_pct.toFixed(1)}% Captured
            </text>
          </g>
        )}

        <text x={width / 2} y={height - 4} fontSize="10" textAnchor="middle" fill="#475569">
          % Customers Targeted (Ranked by Risk)
        </text>
        <text
          x={12}
          y={height / 2}
          fontSize="10"
          textAnchor="middle"
          fill="#475569"
          transform={`rotate(-90 12 ${height / 2})`}
        >
          % Total Churn Captured
        </text>
      </svg>
    </div>
  );
}

export default function OverviewTab({ overview, activeModel, onNavigate }) {
  const [segmentTab, setSegmentTab] = useState('contract');

  if (!overview) return null;

  const {
    dataset,
    has_ground_truth,
    sample_size_total,
    total_churners,
    baseline_churn_rate,
    test_samples,
    test_evaluations,
    cv_results,
    decile_by_model,
    decile_lift_summary,
    default_simulation,
    statistical_tests,
    roc_curves,
    calibration_curves,
    global_importance,
    segment_drivers,
  } = overview;

  const activeDeciles = decile_by_model?.[activeModel] || decile_lift_summary || [];
  const activeEval = test_evaluations?.[activeModel] || {};
  const d1 = activeDeciles?.[0] || {};
  const d2 = activeDeciles?.[1] || {};
  const simGain = default_simulation?.savings_delta_vs_naive ?? 0;
  const activeImportance = global_importance?.[activeModel] || [];
  const maxImp = activeImportance.length ? Math.max(...activeImportance.map((i) => i.importance), 1) : 100;
  const activeSegments = segment_drivers?.[segmentTab] || [];

  return (
    <div className="space-y-8">
      {/* KPI Cards */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              {has_ground_truth ? 'Baseline Churn Rate' : 'Predicted Churn Rate'}
            </span>
            <Activity className="w-4 h-4 text-amber-500" />
          </div>
          <div className="text-3xl font-extrabold text-slate-900 mt-2">
            {(baseline_churn_rate * 100).toFixed(2)}%
          </div>
          <p className="text-xs text-slate-500 mt-1">
            {total_churners.toLocaleString()} of {sample_size_total.toLocaleString()} accounts
          </p>
          {statistical_tests?.contract_test?.odds_ratio && (
            <div className="mt-3 inline-flex items-center text-[11px] font-semibold text-amber-700 bg-amber-50 px-2.5 py-0.5 rounded-full">
              M2M Odds Ratio: {statistical_tests.contract_test.odds_ratio.toFixed(2)}x
            </div>
          )}
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              {activeModel} Holdout AUC
            </span>
            <Award className="w-4 h-4 text-indigo-600" />
          </div>
          <div className="text-3xl font-extrabold text-indigo-600 mt-2">
            {(activeEval.roc_auc || 0).toFixed(4)}
          </div>
          <p className="text-xs text-slate-500 mt-1">
            PR-AUC: {(activeEval.pr_auc || 0).toFixed(4)} | Brier: {(activeEval.brier_score || 0).toFixed(4)}
          </p>
          <div className="mt-3 inline-flex items-center text-[11px] font-semibold text-indigo-700 bg-indigo-50 px-2.5 py-0.5 rounded-full">
            Cohort N = {test_samples.toLocaleString()}
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Top Decile Lift (D1)
            </span>
            <BarChart3 className="w-4 h-4 text-purple-600" />
          </div>
          <div className="text-3xl font-extrabold text-purple-600 mt-2">
            {(d1.lift || 0).toFixed(2)}x
          </div>
          <p className="text-xs text-slate-500 mt-1">
            {((d1.churn_rate || 0) * 100).toFixed(1)}% churn density in top 10%
          </p>
          <div className="mt-3 inline-flex items-center text-[11px] font-semibold text-purple-700 bg-purple-50 px-2.5 py-0.5 rounded-full">
            Top 20% Captures {(d2.cum_gains_pct || 0).toFixed(1)}%
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Policy Refinement Gain
            </span>
            <TrendingUp className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="text-3xl font-extrabold text-emerald-600 mt-2">
            +${Math.round(simGain).toLocaleString()}
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Optimal τ* = {default_simulation?.optimal?.threshold?.toFixed(2)} vs default 0.50
          </p>
          <div className="mt-3 inline-flex items-center text-[11px] font-semibold text-emerald-700 bg-emerald-50 px-2.5 py-0.5 rounded-full">
            {((default_simulation?.optimal?.recall || 0) * 100).toFixed(1)}% Churner Coverage
          </div>
        </div>
      </section>

      {/* Active Dataset & Statistical Hypothesis Banner */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-5 bg-gradient-to-br from-slate-900 via-indigo-950 to-indigo-900 rounded-2xl p-6 text-white flex flex-col justify-between shadow-md">
          <div>
            <div className="flex items-center gap-2 text-indigo-300 text-xs font-semibold uppercase tracking-wider">
              <Database className="w-4 h-4" />
              Active CSV Analytics Context
            </div>
            <h2 className="text-base font-bold mt-1.5 break-all">{dataset}</h2>
            <p className="text-xs text-slate-300 mt-1.5">
              {has_ground_truth
                ? 'All models, statistical tests, ROC/calibration curves, decile lifts, and SHAP attributions were dynamically computed from this CSV.'
                : 'Unlabeled scoring CSV active: segment risk drivers, priority queues, and simulations reflect the uploaded cohort.'}
            </p>
          </div>
          <div className="flex flex-wrap gap-2.5 mt-4">
            <button
              onClick={() => onNavigate('predict')}
              className="px-3.5 py-2 text-xs font-semibold rounded-xl bg-indigo-500 hover:bg-indigo-400 text-white transition cursor-pointer"
            >
              Live SHAP Predictor
            </button>
            <button
              onClick={() => onNavigate('simulator')}
              className="px-3.5 py-2 text-xs font-semibold rounded-xl bg-white/10 hover:bg-white/20 text-white border border-white/20 transition cursor-pointer"
            >
              Policy Simulator
            </button>
          </div>
        </div>

        {/* Live Statistical Tests */}
        <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 p-6 shadow-sm">
          <div className="flex items-center gap-2 pb-3 border-b border-slate-100">
            <FlaskConical className="w-4 h-4 text-indigo-600" />
            <h3 className="text-sm font-bold text-slate-900">
              Live Statistical Hypothesis Tests (Computed from Active CSV)
            </h3>
          </div>
          {statistical_tests?.contract_test ? (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mt-4 text-xs">
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                <div className="font-semibold text-slate-600">Contract Chi-Square</div>
                <div className="text-lg font-extrabold font-mono text-slate-900 mt-1">
                  OR {statistical_tests.contract_test.odds_ratio.toFixed(2)}x
                </div>
                <div className="text-[11px] text-slate-500 mt-1">
                  M2M: {(statistical_tests.contract_test.m2m_churn_rate * 100).toFixed(1)}% vs Long-term:{' '}
                  {(statistical_tests.contract_test.long_term_churn_rate * 100).toFixed(1)}%
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                <div className="font-semibold text-slate-600">Tenure Mann-Whitney U</div>
                <div className="text-lg font-extrabold font-mono text-slate-900 mt-1">
                  {statistical_tests.tenure_test.median_churn.toFixed(0)} vs{' '}
                  {statistical_tests.tenure_test.median_retained.toFixed(0)} mos
                </div>
                <div className="text-[11px] text-slate-500 mt-1">
                  Median Churned vs Retained (r = {statistical_tests.tenure_test.rank_biserial_effect.toFixed(2)})
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                <div className="font-semibold text-slate-600">Monthly Bill Mann-Whitney</div>
                <div className="text-lg font-extrabold font-mono text-slate-900 mt-1">
                  ${statistical_tests.monthly_charges_test.median_churn.toFixed(2)} vs $
                  {statistical_tests.monthly_charges_test.median_retained.toFixed(2)}
                </div>
                <div className="text-[11px] text-slate-500 mt-1">
                  Median Churned vs Retained (r = {statistical_tests.monthly_charges_test.rank_biserial_effect.toFixed(2)})
                </div>
              </div>
            </div>
          ) : (
            <p className="text-xs text-slate-500 mt-4">
              Statistical contrast unavailable (requires both churned and retained groups in active CSV).
            </p>
          )}
        </div>
      </section>

      {/* Dynamic Exploratory & Model Charts Grid (ZERO Static Figures) */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* 1. Dynamic Segment Churn Drivers */}
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm flex flex-col justify-between">
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
              <div>
                <h4 className="text-sm font-bold text-slate-900">Live Cohort Churn Drivers by Segment</h4>
                <p className="text-[11px] text-slate-500">
                  Empirical rates across the active CSV cohort (N = {test_samples.toLocaleString()})
                </p>
              </div>
              <div className="flex flex-wrap gap-1">
                {SEGMENT_TABS.map((t) => (
                  <button
                    key={t.key}
                    onClick={() => setSegmentTab(t.key)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition cursor-pointer ${
                      segmentTab === t.key
                        ? 'bg-indigo-600 text-white'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-3 mt-4">
              {activeSegments.map((seg) => (
                <div key={seg.name} className="text-xs">
                  <div className="flex justify-between items-center mb-1">
                    <span className="font-semibold text-slate-800">
                      {seg.name}{' '}
                      <span className="font-normal text-slate-400">({seg.count} accounts)</span>
                    </span>
                    <span className="font-mono font-bold text-slate-900">{seg.churn_rate}%</span>
                  </div>
                  <div className="w-full h-2.5 bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${
                        seg.churn_rate >= 35
                          ? 'bg-rose-500'
                          : seg.churn_rate >= 20
                          ? 'bg-amber-500'
                          : 'bg-emerald-500'
                      }`}
                      style={{ width: `${Math.min(100, seg.churn_rate)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* 2. Dynamic Global Feature Importance */}
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
          <div className="pb-3 border-b border-slate-100">
            <h4 className="text-sm font-bold text-slate-900">
              Live Top Feature Importances ({activeModel})
            </h4>
            <p className="text-[11px] text-slate-500">
              Relative predictive weight across the active trained model on the loaded CSV
            </p>
          </div>
          <div className="space-y-2.5 mt-4">
            {activeImportance.slice(0, 8).map((item) => (
              <div key={item.feature} className="text-xs">
                <div className="flex justify-between mb-1">
                  <span className="font-medium text-slate-700">{item.label}</span>
                  <span className="font-mono font-bold text-indigo-700">{item.importance.toFixed(1)}%</span>
                </div>
                <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                  <div
                    className="h-full rounded-full bg-indigo-600 transition-all duration-300"
                    style={{ width: `${Math.min(100, (item.importance / maxImp) * 100)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* 3. Live ROC Curves (if labeled) */}
        {has_ground_truth ? (
          <LiveCurveSvg
            title="Live Holdout ROC Curves (All 4 Models)"
            subtitle="True Positive Rate vs False Positive Rate computed from active CSV holdout set"
            seriesMap={roc_curves}
            xKey="fpr"
            yKey="tpr"
            xLabel="False Positive Rate (1 - Specificity)"
            yLabel="True Positive Rate (Recall)"
            activeModel={activeModel}
            diagonalLabel="Random Chance"
          />
        ) : (
          <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm flex items-center justify-center text-xs text-slate-500">
            ROC Curve requires a ground-truth Churn column in the uploaded CSV.
          </div>
        )}

        {/* 4. Live Cumulative Gains Curve */}
        <CumulativeGainsSvg deciles={activeDeciles} activeModel={activeModel} />
      </section>

      {/* Calibration Curve + Model Benchmark Table */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {has_ground_truth && (
          <div className="lg:col-span-5">
            <LiveCurveSvg
              title="Live Probability Calibration Curves"
              subtitle="Predicted churn probability vs empirical churn rate across risk bins"
              seriesMap={calibration_curves}
              xKey="pred"
              yKey="true"
              xLabel="Mean Predicted Probability"
              yLabel="Empirical Churn Rate"
              activeModel={activeModel}
              diagonalLabel="Ideal Calibration"
            />
          </div>
        )}

        <div className={`${has_ground_truth ? 'lg:col-span-7' : 'lg:col-span-12'} bg-white rounded-2xl border border-slate-200 shadow-sm p-6`}>
          <div className="pb-4 border-b border-slate-100">
            <h3 className="text-base font-bold text-slate-900">Model Benchmark Comparison</h3>
            <p className="text-xs text-slate-500">
              Stratified Cross-Validation vs Holdout Test Performance on active dataset
            </p>
          </div>
          <div className="overflow-x-auto mt-4">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="bg-slate-900 text-white">
                  <th className="p-2.5 rounded-tl-lg">Model</th>
                  <th className="p-2.5">CV ROC-AUC</th>
                  <th className="p-2.5">Test ROC-AUC</th>
                  <th className="p-2.5">PR-AUC</th>
                  <th className="p-2.5">Brier</th>
                  <th className="p-2.5 rounded-tr-lg">TP / FP / FN</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {Object.entries(test_evaluations || {}).map(([name, m]) => {
                  const cv = cv_results?.[name] || {};
                  const isSelected = name === activeModel;
                  return (
                    <tr
                      key={name}
                      className={isSelected ? 'bg-indigo-50/70 font-semibold' : 'hover:bg-slate-50'}
                    >
                      <td className="p-2.5 text-slate-900">
                        <span className="inline-flex items-center gap-1.5">
                          <span
                            className="w-2 h-2 rounded-full"
                            style={{ backgroundColor: MODEL_COLORS[name] || '#4F46E5' }}
                          />
                          {name}
                        </span>
                      </td>
                      <td className="p-2.5 font-mono">{(cv.cv_roc_auc_mean || 0).toFixed(4)}</td>
                      <td className="p-2.5 font-mono text-indigo-700 font-bold">{m.roc_auc.toFixed(4)}</td>
                      <td className="p-2.5 font-mono">{m.pr_auc.toFixed(4)}</td>
                      <td className="p-2.5 font-mono">{m.brier_score.toFixed(4)}</td>
                      <td className="p-2.5 font-mono text-slate-600">
                        {m.tp} / {m.fp} / {m.fn}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* Decile Lift Table */}
      <section className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6">
        <div className="pb-4 border-b border-slate-100 flex items-center justify-between">
          <div>
            <h3 className="text-base font-bold text-slate-900">
              Decile Risk Ranking &amp; Cumulative Gains ({activeModel})
            </h3>
            <p className="text-xs text-slate-500">
              Active cohort sorted descending by {activeModel} predicted risk across outreach deciles
            </p>
          </div>
          <ShieldCheck className="w-5 h-5 text-indigo-600" />
        </div>
        <div className="overflow-x-auto mt-4">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="bg-slate-100 text-slate-700 font-semibold">
                <th className="p-2.5">Decile</th>
                <th className="p-2.5">Customers</th>
                <th className="p-2.5">Churners</th>
                <th className="p-2.5">Churn Rate</th>
                <th className="p-2.5">Lift Multiplier</th>
                <th className="p-2.5">Cumulative Gains</th>
                <th className="p-2.5 w-48">Lift Bar</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {activeDeciles.map((row) => (
                <tr key={row.decile} className="hover:bg-slate-50">
                  <td className="p-2.5 font-bold text-slate-900">{row.decile}</td>
                  <td className="p-2.5 font-mono">{row.customers}</td>
                  <td className="p-2.5 font-mono font-semibold">{row.churners}</td>
                  <td className="p-2.5 font-mono">{(row.churn_rate * 100).toFixed(1)}%</td>
                  <td className="p-2.5 font-mono font-bold text-purple-700">{row.lift.toFixed(2)}x</td>
                  <td className="p-2.5 font-mono font-semibold text-indigo-700">
                    {row.cum_gains_pct.toFixed(1)}%
                  </td>
                  <td className="p-2.5">
                    <div className="w-full bg-slate-100 h-2.5 rounded-full overflow-hidden">
                      <div
                        className={`h-full rounded-full ${
                          row.lift >= 2 ? 'bg-rose-500' : row.lift >= 1 ? 'bg-amber-500' : 'bg-slate-400'
                        }`}
                        style={{ width: `${Math.min(100, (row.lift / 3.0) * 100)}%` }}
                      />
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
