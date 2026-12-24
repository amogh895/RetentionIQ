'use client';

import React, { useMemo } from 'react';
import {
  Activity,
  AlertOctagon,
  Award,
  CheckCircle2,
  Database,
  DollarSign,
  Lightbulb,
  ShieldCheck,
  TrendingUp,
} from 'lucide-react';
import type { EChartsOption } from 'echarts';
import EChartBox from './EChartBox';
import type { OverviewResponse } from '@/lib/types';

interface Props {
  overview: OverviewResponse;
  activeModel: string;
  onNavigate: (tab: string) => void;
}

export default function BusinessOverviewModule({ overview, activeModel, onNavigate }: Props) {
  const {
    dataset,
    industry,
    has_ground_truth,
    sample_size_total,
    total_churners,
    baseline_churn_rate,
    best_model_accuracy_pct,
    model_rankings,
    decile_lift_summary,
    default_simulation,
    statistical_tests,
    global_importance,
    analytics,
  } = overview;

  const activeDeciles = decile_lift_summary || [];
  const d1 = activeDeciles[0];
  const d2 = activeDeciles[1];
  const simGain = default_simulation?.savings_delta_vs_naive ?? 0;
  const activeImportance = global_importance?.[activeModel] || [];
  const maxImp = activeImportance.length ? Math.max(...activeImportance.map((i) => i.importance), 1) : 100;
  const clv = analytics?.clv_summary;
  const anomalies = analytics?.anomaly_summary;

  const captureOption: EChartsOption = useMemo(() => {
    const xCats = ['0%', ...activeDeciles.map((d) => `${d.cum_customers_pct.toFixed(0)}%`)];
    const aiSeries = [0, ...activeDeciles.map((d) => Number(d.cum_gains_pct.toFixed(1)))];
    const randSeries = [0, ...activeDeciles.map((d) => Number(d.cum_customers_pct.toFixed(0)))];
    return {
      tooltip: { trigger: 'axis' },
      legend: { bottom: 0, textStyle: { fontSize: 11 } },
      grid: { left: 48, right: 20, top: 20, bottom: 42 },
      xAxis: { type: 'category', data: xCats, name: '% Contacted', nameLocation: 'middle', nameGap: 24 },
      yAxis: { type: 'value', max: 100, axisLabel: { formatter: '{value}%' } },
      series: [
        {
          name: 'AI Priority Calling',
          type: 'line',
          smooth: true,
          data: aiSeries,
          lineStyle: { width: 3, color: '#4F46E5' },
          itemStyle: { color: '#4F46E5' },
          areaStyle: { color: 'rgba(79,70,229,0.12)' },
        },
        {
          name: 'Random Calling',
          type: 'line',
          data: randSeries,
          lineStyle: { width: 1.5, type: 'dashed', color: '#94A3B8' },
          itemStyle: { color: '#94A3B8' },
          symbol: 'none',
        },
      ],
    };
  }, [activeDeciles]);

  return (
    <div className="space-y-6">
      {/* KPI Cards */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              {has_ground_truth ? 'Customers Leaving' : 'Predicted Risk Rate'}
            </span>
            <Activity className="w-4 h-4 text-amber-500" />
          </div>
          <div className="text-2xl font-extrabold text-slate-900 mt-2">
            {(baseline_churn_rate * 100).toFixed(1)}%
          </div>
          <p className="text-xs text-slate-500 mt-1">
            {total_churners.toLocaleString()} of {sample_size_total.toLocaleString()} accounts
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Revenue at Risk
            </span>
            <DollarSign className="w-4 h-4 text-rose-600" />
          </div>
          <div className="text-2xl font-extrabold text-rose-600 mt-2">
            ${Math.round(clv?.total_revenue_at_risk || 0).toLocaleString()}
          </div>
          <p className="text-xs text-slate-500 mt-1">
            {clv?.high_value_at_risk_count || 0} high-value accounts exposed
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Winning AI Accuracy
            </span>
            <Award className="w-4 h-4 text-indigo-600" />
          </div>
          <div className="text-2xl font-extrabold text-indigo-600 mt-2">{best_model_accuracy_pct}%</div>
          <p className="text-xs text-slate-500 mt-1 truncate">Auto-picked: {activeModel}</p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Top 10% Hit Rate
            </span>
            <TrendingUp className="w-4 h-4 text-purple-600" />
          </div>
          <div className="text-2xl font-extrabold text-purple-600 mt-2">
            {((d1?.churn_rate || 0) * 100).toFixed(0)}%
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Top 20% catches {(d2?.cum_gains_pct || 0).toFixed(0)}% of departures
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Extra Value Protected
            </span>
            <AlertOctagon className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="text-2xl font-extrabold text-emerald-600 mt-2">
            +${Math.round(simGain).toLocaleString()}
          </div>
          <p className="text-xs text-slate-500 mt-1">
            {anomalies?.total_anomalies || 0} unusual accounts flagged
          </p>
        </div>
      </section>

      {/* Workspace Summary + Plain-English Takeaways */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-5 bg-gradient-to-br from-slate-900 via-indigo-950 to-indigo-900 rounded-2xl p-6 text-white flex flex-col justify-between shadow-md">
          <div>
            <div className="flex items-center gap-2 text-indigo-300 text-xs font-semibold uppercase tracking-wider">
              <Database className="w-4 h-4" />
              {industry} Workspace &bull; Active Data
            </div>
            <h2 className="text-base font-bold mt-1.5 break-all">{dataset}</h2>
            <p className="text-xs text-slate-300 mt-2 leading-relaxed">
              RetentionIQ combines Supervised Prediction, Unsupervised Segmentation, PyTorch Deep Learning, Explainable Drivers, and LangGraph AI Automation behind one simple business dashboard.
            </p>
          </div>
          <div className="flex flex-wrap gap-2.5 mt-5">
            <button
              onClick={() => onNavigate('customers')}
              className="px-3.5 py-2 text-xs font-semibold rounded-xl bg-indigo-500 hover:bg-indigo-400 text-white transition cursor-pointer"
            >
              View Customer Directory
            </button>
            <button
              onClick={() => onNavigate('automation')}
              className="px-3.5 py-2 text-xs font-semibold rounded-xl bg-white/10 hover:bg-white/20 text-white border border-white/20 transition cursor-pointer"
            >
              AI Agent Approvals
            </button>
          </div>
        </div>

        <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 p-6 shadow-sm">
          <div className="flex items-center gap-2 pb-3 border-b border-slate-100">
            <Lightbulb className="w-4 h-4 text-amber-500" />
            <h3 className="text-sm font-bold text-slate-900">Key Business Takeaways</h3>
          </div>
          {statistical_tests?.contract_test ? (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mt-4 text-xs">
              <div className="p-3.5 rounded-xl bg-rose-50/70 border border-rose-200">
                <div className="font-semibold text-rose-900">Contract Flexibility Risk</div>
                <div className="text-xl font-extrabold text-rose-700 mt-1">
                  {(statistical_tests.contract_test.m2m_churn_rate * 100).toFixed(0)}% vs{' '}
                  {(statistical_tests.contract_test.long_term_churn_rate * 100).toFixed(0)}%
                </div>
                <div className="text-[11px] text-rose-800 mt-1">
                  Monthly plan exits vs annual/2-year contract exits
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-amber-50/70 border border-amber-200">
                <div className="font-semibold text-amber-900">Early Loyalty Window</div>
                <div className="text-xl font-extrabold text-amber-700 mt-1">
                  {statistical_tests.tenure_test?.median_churn.toFixed(0)} vs{' '}
                  {statistical_tests.tenure_test?.median_retained.toFixed(0)} mos
                </div>
                <div className="text-[11px] text-amber-800 mt-1">
                  Typical stay of departing vs loyal customers
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-indigo-50/70 border border-indigo-200">
                <div className="font-semibold text-indigo-900">Monthly Spend Sensitivity</div>
                <div className="text-xl font-extrabold text-indigo-700 mt-1">
                  ${statistical_tests.monthly_charges_test?.median_churn.toFixed(0)} vs $
                  {statistical_tests.monthly_charges_test?.median_retained.toFixed(0)}
                </div>
                <div className="text-[11px] text-indigo-800 mt-1">
                  Typical monthly bill of leaving vs staying accounts
                </div>
              </div>
            </div>
          ) : (
            <p className="text-xs text-slate-500 mt-4">
              Historical comparisons will appear automatically when labeled history is present.
            </p>
          )}
        </div>
      </section>

      {/* Capture Chart + Winning Engine Comparison + Top Signals */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-6 bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
          <h4 className="text-sm font-bold text-slate-900">
            How Fast Priority Calling Catches Leaving Customers
          </h4>
          <p className="text-[11px] text-slate-500 mb-2">
            Contacting highest-risk customers first saves dramatically more accounts than random outreach
          </p>
          <EChartBox option={captureOption} height={255} />
        </div>

        <div className="lg:col-span-6 bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
          <div className="pb-3 border-b border-slate-100">
            <h4 className="text-sm font-bold text-slate-900">
              AI Engine Evaluation &amp; Automatic Winner Selection
            </h4>
            <p className="text-[11px] text-slate-500">
              5 predictive &amp; PyTorch Deep Learning engines tested automatically — best engine runs live
            </p>
          </div>
          <div className="overflow-x-auto mt-3">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="bg-slate-100 text-slate-700 font-semibold">
                  <th className="p-2.5 rounded-tl-lg">Engine Evaluated</th>
                  <th className="p-2.5">Prediction Accuracy</th>
                  <th className="p-2.5">Score Reliability</th>
                  <th className="p-2.5 rounded-tr-lg">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(model_rankings || []).map((row) => (
                  <tr key={row.name} className={row.is_selected ? 'bg-indigo-50/80 font-semibold' : ''}>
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
      </section>

      {/* Top Signals */}
      <section className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm">
        <div className="flex items-center justify-between pb-3 border-b border-slate-100">
          <div>
            <h4 className="text-sm font-bold text-slate-900">Top Risk Signals Monitored by {activeModel}</h4>
            <p className="text-[11px] text-slate-500">Customer details that carry the highest predictive weight</p>
          </div>
          <ShieldCheck className="w-5 h-5 text-indigo-600" />
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-4">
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
      </section>
    </div>
  );
}
