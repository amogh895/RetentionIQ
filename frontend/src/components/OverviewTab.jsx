import React, { useState } from 'react';
import {
  Activity,
  Award,
  BarChart3,
  CheckCircle2,
  Database,
  Lightbulb,
  ShieldCheck,
  TrendingUp,
} from 'lucide-react';

const SEGMENT_TABS = [
  { key: 'contract', label: 'Contract Length' },
  { key: 'payment', label: 'Payment Method' },
  { key: 'internet', label: 'Internet Type' },
  { key: 'security', label: 'Security Add-ons' },
];

function CumulativeCaptureSvg({ deciles }) {
  const width = 460;
  const height = 240;
  const padL = 46;
  const padR = 16;
  const padT = 18;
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
          How Fast Priority Calling Catches Leaving Customers
        </h4>
        <p className="text-[11px] text-slate-500">
          Calling highest-risk customers first finds far more cancellations than random outreach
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
        <path d={pathD} fill="none" stroke="#4F46E5" strokeWidth="2.8" strokeLinejoin="round" />

        {pts.slice(1).map((p, i) => (
          <circle key={i} cx={toX(p.x)} cy={toY(p.y)} r="3.5" fill="#4F46E5" stroke="#FFFFFF" strokeWidth="1.2" />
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
              Top {top20.cum_customers_pct.toFixed(0)}% calls catch {top20.cum_gains_pct.toFixed(0)}% of departures
            </text>
          </g>
        )}

        <text x={width / 2} y={height - 4} fontSize="10" textAnchor="middle" fill="#475569">
          % of Customers Contacted (Highest Risk First)
        </text>
        <text
          x={12}
          y={height / 2}
          fontSize="10"
          textAnchor="middle"
          fill="#475569"
          transform={`rotate(-90 12 ${height / 2})`}
        >
          % of Departures Found
        </text>
      </svg>
      <div className="flex gap-4 mt-2 pt-2 border-t border-slate-100 text-[11px] text-slate-500">
        <span className="inline-flex items-center gap-1.5 font-semibold text-indigo-700">
          <span className="w-3 h-0.5 bg-indigo-600 inline-block" /> AI Priority Calling
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3 border-t border-dashed border-slate-400 inline-block" /> Random Calling
        </span>
      </div>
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
    best_model_accuracy_pct,
    model_rankings,
    decile_lift_summary,
    default_simulation,
    statistical_tests,
    global_importance,
    segment_drivers,
  } = overview;

  const activeDeciles = decile_lift_summary || [];
  const d1 = activeDeciles?.[0] || {};
  const d2 = activeDeciles?.[1] || {};
  const simGain = default_simulation?.savings_delta_vs_naive ?? 0;
  const activeImportance = global_importance?.[activeModel] || [];
  const maxImp = activeImportance.length ? Math.max(...activeImportance.map((i) => i.importance), 1) : 100;
  const activeSegments = segment_drivers?.[segmentTab] || [];

  return (
    <div className="space-y-7">
      {/* 4 Plain-English KPI Cards */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              {has_ground_truth ? 'Customers Leaving' : 'Predicted Risk Rate'}
            </span>
            <Activity className="w-4 h-4 text-amber-500" />
          </div>
          <div className="text-3xl font-extrabold text-slate-900 mt-2">
            {(baseline_churn_rate * 100).toFixed(1)}%
          </div>
          <p className="text-xs text-slate-500 mt-1">
            {total_churners.toLocaleString()} out of {sample_size_total.toLocaleString()} customers
          </p>
          {statistical_tests?.contract_test?.odds_ratio && (
            <div className="mt-3 inline-flex items-center text-[11px] font-semibold text-amber-700 bg-amber-50 px-2.5 py-0.5 rounded-full">
              Monthly plans {statistical_tests.contract_test.odds_ratio.toFixed(1)}x riskier
            </div>
          )}
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Winning AI Accuracy
            </span>
            <Award className="w-4 h-4 text-indigo-600" />
          </div>
          <div className="text-3xl font-extrabold text-indigo-600 mt-2">
            {best_model_accuracy_pct}%
          </div>
          <p className="text-xs text-slate-500 mt-1 truncate">
            Chosen: {activeModel}
          </p>
          <div className="mt-3 inline-flex items-center text-[11px] font-semibold text-indigo-700 bg-indigo-50 px-2.5 py-0.5 rounded-full">
            Best of 5 Tested Engines
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Top 10% Risk Hit Rate
            </span>
            <BarChart3 className="w-4 h-4 text-purple-600" />
          </div>
          <div className="text-3xl font-extrabold text-purple-600 mt-2">
            {((d1.churn_rate || 0) * 100).toFixed(0)}%
          </div>
          <p className="text-xs text-slate-500 mt-1">
            {(d1.lift || 0).toFixed(1)}x more likely to leave than average
          </p>
          <div className="mt-3 inline-flex items-center text-[11px] font-semibold text-purple-700 bg-purple-50 px-2.5 py-0.5 rounded-full">
            Top 20% catches {(d2.cum_gains_pct || 0).toFixed(0)}% of leavers
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Extra Value Protected
            </span>
            <TrendingUp className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="text-3xl font-extrabold text-emerald-600 mt-2">
            +${Math.round(simGain).toLocaleString()}
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Smart calling rule vs standard 50% rule
          </p>
          <div className="mt-3 inline-flex items-center text-[11px] font-semibold text-emerald-700 bg-emerald-50 px-2.5 py-0.5 rounded-full">
            Catches {((default_simulation?.optimal?.recall || 0) * 100).toFixed(0)}% of at-risk accounts
          </div>
        </div>
      </section>

      {/* Active Data + Key Takeaways in Plain Business Language */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-5 bg-gradient-to-br from-slate-900 via-indigo-950 to-indigo-900 rounded-2xl p-6 text-white flex flex-col justify-between shadow-md">
          <div>
            <div className="flex items-center gap-2 text-indigo-300 text-xs font-semibold uppercase tracking-wider">
              <Database className="w-4 h-4" />
              Active Customer Data
            </div>
            <h2 className="text-base font-bold mt-1.5 break-all">{dataset}</h2>
            <p className="text-xs text-slate-300 mt-1.5 leading-relaxed">
              Every chart, priority list, and customer forecast updates automatically when you upload a new CSV file. Our PyTorch Deep Learning network and 4 tree/linear models were evaluated to pick the strongest predictor.
            </p>
          </div>
          <div className="flex flex-wrap gap-2.5 mt-4">
            <button
              onClick={() => onNavigate('predict')}
              className="px-3.5 py-2 text-xs font-semibold rounded-xl bg-indigo-500 hover:bg-indigo-400 text-white transition cursor-pointer"
            >
              Check a Customer
            </button>
            <button
              onClick={() => onNavigate('queue')}
              className="px-3.5 py-2 text-xs font-semibold rounded-xl bg-white/10 hover:bg-white/20 text-white border border-white/20 transition cursor-pointer"
            >
              Open Call List
            </button>
          </div>
        </div>

        <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 p-6 shadow-sm">
          <div className="flex items-center gap-2 pb-3 border-b border-slate-100">
            <Lightbulb className="w-4 h-4 text-amber-500" />
            <h3 className="text-sm font-bold text-slate-900">
              Key Business Takeaways from Your Data
            </h3>
          </div>
          {statistical_tests?.contract_test ? (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mt-4 text-xs">
              <div className="p-3.5 rounded-xl bg-rose-50/70 border border-rose-200">
                <div className="font-semibold text-rose-900">Contract Type Matters Most</div>
                <div className="text-xl font-extrabold text-rose-700 mt-1">
                  {(statistical_tests.contract_test.m2m_churn_rate * 100).toFixed(0)}% vs{' '}
                  {(statistical_tests.contract_test.long_term_churn_rate * 100).toFixed(0)}%
                </div>
                <div className="text-[11px] text-rose-800 mt-1">
                  Monthly plan cancellations vs 1–2 year contract customers
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-amber-50/70 border border-amber-200">
                <div className="font-semibold text-amber-900">First Year Is Critical</div>
                <div className="text-xl font-extrabold text-amber-700 mt-1">
                  {statistical_tests.tenure_test.median_churn.toFixed(0)} vs{' '}
                  {statistical_tests.tenure_test.median_retained.toFixed(0)} mos
                </div>
                <div className="text-[11px] text-amber-800 mt-1">
                  Typical stay before leaving vs loyal customer stay
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-indigo-50/70 border border-indigo-200">
                <div className="font-semibold text-indigo-900">Price Sensitivity</div>
                <div className="text-xl font-extrabold text-indigo-700 mt-1">
                  ${statistical_tests.monthly_charges_test.median_churn.toFixed(0)} vs $
                  {statistical_tests.monthly_charges_test.median_retained.toFixed(0)}
                </div>
                <div className="text-[11px] text-indigo-800 mt-1">
                  Typical monthly bill of leavers vs stayed customers
                </div>
              </div>
            </div>
          ) : (
            <p className="text-xs text-slate-500 mt-4">
              Upload a CSV with a past Churn column to compare historical leavers vs stayed customers.
            </p>
          )}
        </div>
      </section>

      {/* Main Visual Charts Grid */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* 1. Segment Churn Drivers */}
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm flex flex-col justify-between">
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
              <div>
                <h4 className="text-sm font-bold text-slate-900">Why Customers Leave (By Category)</h4>
                <p className="text-[11px] text-slate-500">
                  Cancellation rate across {test_samples.toLocaleString()} evaluated accounts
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
                      <span className="font-normal text-slate-400">({seg.count} customers)</span>
                    </span>
                    <span className="font-mono font-bold text-slate-900">{seg.churn_rate}% leave</span>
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

        {/* 2. Top Risk Drivers */}
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
          <div className="pb-3 border-b border-slate-100">
            <h4 className="text-sm font-bold text-slate-900">
              Top Signals Our Winning AI Watches
            </h4>
            <p className="text-[11px] text-slate-500">
              How strongly each customer detail affects the {activeModel} forecast
            </p>
          </div>
          <div className="space-y-2.5 mt-4">
            {activeImportance.slice(0, 8).map((item) => (
              <div key={item.feature} className="text-xs">
                <div className="flex justify-between mb-1">
                  <span className="font-medium text-slate-700">{item.label}</span>
                  <span className="font-mono font-bold text-indigo-700">{item.importance.toFixed(1)}% weight</span>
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

        {/* 3. Cumulative Capture Curve */}
        <CumulativeCaptureSvg deciles={activeDeciles} />

        {/* 4. Auto-Selected Winning Model Comparison (1 Model Chosen Based on Performance) */}
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm flex flex-col justify-between">
          <div>
            <div className="pb-3 border-b border-slate-100">
              <h4 className="text-sm font-bold text-slate-900">
                AI Model Evaluation &amp; Automatic Winner Selection
              </h4>
              <p className="text-[11px] text-slate-500">
                We benchmark 5 engines (including PyTorch Deep Learning) and automatically activate the top performer
              </p>
            </div>
            <div className="overflow-x-auto mt-3">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="bg-slate-100 text-slate-700 font-semibold">
                    <th className="p-2.5 rounded-tl-lg">Engine Tested</th>
                    <th className="p-2.5">Prediction Accuracy</th>
                    <th className="p-2.5">Score Reliability</th>
                    <th className="p-2.5 rounded-tr-lg">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(model_rankings || []).map((row) => (
                    <tr
                      key={row.name}
                      className={row.is_selected ? 'bg-indigo-50/80 font-semibold' : ''}
                    >
                      <td className="p-2.5 text-slate-900">
                        <div className="flex items-center gap-1.5">
                          <span>{row.name}</span>
                          {row.is_deep_learning && (
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-purple-100 text-purple-800 font-semibold">
                              Neural Net
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="p-2.5 font-mono text-indigo-700 font-bold">{row.accuracy_score}%</td>
                      <td className="p-2.5 font-mono text-slate-700">{row.reliability_score}%</td>
                      <td className="p-2.5">
                        {row.is_selected ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800">
                            <CheckCircle2 className="w-3 h-3" /> Selected Winner
                          </span>
                        ) : (
                          <span className="text-[11px] text-slate-400">Tested</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </section>

      {/* Priority Tiers Table (Plain English) */}
      <section className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6">
        <div className="pb-4 border-b border-slate-100 flex items-center justify-between">
          <div>
            <h3 className="text-base font-bold text-slate-900">
              Customer Priority Groups (Highest Risk First)
            </h3>
            <p className="text-xs text-slate-500">
              Your customers split into 10 equal groups ranked by risk — focus retention offers on Groups 1–3
            </p>
          </div>
          <ShieldCheck className="w-5 h-5 text-indigo-600" />
        </div>
        <div className="overflow-x-auto mt-4">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="bg-slate-100 text-slate-700 font-semibold">
                <th className="p-2.5">Priority Group</th>
                <th className="p-2.5">Customers</th>
                <th className="p-2.5">Left Company</th>
                <th className="p-2.5">Cancel Rate</th>
                <th className="p-2.5">Risk vs Average</th>
                <th className="p-2.5">Total Departures Caught</th>
                <th className="p-2.5 w-44">Risk Level</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {activeDeciles.map((row, idx) => (
                <tr key={row.decile} className="hover:bg-slate-50">
                  <td className="p-2.5 font-bold text-slate-900">
                    Group {idx + 1} ({idx === 0 ? 'Highest Risk' : idx === activeDeciles.length - 1 ? 'Lowest Risk' : `Top ${(idx + 1) * 10}%`})
                  </td>
                  <td className="p-2.5 font-mono">{row.customers}</td>
                  <td className="p-2.5 font-mono font-semibold">{row.churners}</td>
                  <td className="p-2.5 font-mono">{(row.churn_rate * 100).toFixed(1)}%</td>
                  <td className="p-2.5 font-mono font-bold text-purple-700">{row.lift.toFixed(1)}x</td>
                  <td className="p-2.5 font-mono font-semibold text-indigo-700">
                    {row.cum_gains_pct.toFixed(1)}%
                  </td>
                  <td className="p-2.5">
                    <div className="w-full bg-slate-100 h-2.5 rounded-full overflow-hidden">
                      <div
                        className={`h-full rounded-full ${
                          row.lift >= 2 ? 'bg-rose-500' : row.lift >= 1 ? 'bg-amber-500' : 'bg-emerald-400'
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
