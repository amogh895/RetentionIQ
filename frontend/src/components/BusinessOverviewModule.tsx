'use client';

import React, { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Activity,
  AlertOctagon,
  Award,
  CheckCircle2,
  ChevronDown,
  Database,
  DollarSign,
  Lightbulb,
  ShieldCheck,
  TrendingUp,
} from 'lucide-react';
import type { EChartsOption } from 'echarts';
import EChartBox from './EChartBox';
import AnimatedKpi from './ui/AnimatedKpi';
import InteractiveCard from './ui/InteractiveCard';
import StatusIndicator from './ui/StatusIndicator';
import { useCurrency } from './ui/CurrencyContext';
import type { OverviewResponse } from '@/lib/types';

interface Props {
  overview: OverviewResponse;
  activeModel: string;
  onNavigate: (tab: string) => void;
}

export default function BusinessOverviewModule({ overview, activeModel, onNavigate }: Props) {
  const { formatMoney } = useCurrency();
  const [insightsExpanded, setInsightsExpanded] = useState(true);

  const { dataset, industry, dataset_profile, has_ground_truth, sample_size_total, total_churners, baseline_churn_rate, best_model_accuracy_pct, model_rankings, decile_lift_summary, default_simulation, statistical_tests, global_importance, analytics } = overview;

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
      {/* Animated KPI Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        <AnimatedKpi
          label={has_ground_truth ? 'Customers Leaving' : 'Customer Base'}
          value={has_ground_truth ? baseline_churn_rate * 100 : sample_size_total}
          format={(v) => (has_ground_truth ? `${v.toFixed(1)}%` : `${Math.round(v).toLocaleString()}`)}
          subtitle={
            has_ground_truth
              ? `${total_churners.toLocaleString()} of ${sample_size_total.toLocaleString()} accounts`
              : 'Uploaded customer records'
          }
          badgeText={has_ground_truth ? 'Observed' : 'Available'}
          badgeTone={has_ground_truth ? 'amber' : 'emerald'}
          icon={Activity}
          onClick={() => onNavigate('customers')}
        />

        <AnimatedKpi
          label={has_ground_truth ? 'Revenue at Risk' : 'Historical Spend'}
          value={Math.round(
            has_ground_truth
              ? clv?.total_revenue_at_risk || 0
              : clv?.historical_customer_value || 0
          )}
          format={(v) => formatMoney(Math.round(v))}
          subtitle={
            has_ground_truth
              ? `${clv?.high_value_at_risk_count || 0} high-value accounts`
              : `Avg: ${formatMoney(Math.round(clv?.avg_clv || 0))} / customer`
          }
          badgeText={has_ground_truth ? '24m Exposure' : 'Actual Spend'}
          badgeTone={has_ground_truth ? 'rose' : 'indigo'}
          icon={DollarSign}
          onClick={() => onNavigate('revenue')}
        />

        <AnimatedKpi
          label={has_ground_truth ? 'Model Accuracy' : 'Analysis Mode'}
          value={has_ground_truth ? best_model_accuracy_pct : analytics?.segments?.length || 0}
          format={(v) => (has_ground_truth ? `${v.toFixed(1)}%` : `${Math.round(v)} Segments`)}
          subtitle={has_ground_truth ? activeModel : 'No churn target column'}
          badgeText={has_ground_truth ? 'Validated' : 'Unsupervised'}
          badgeTone={has_ground_truth ? 'indigo' : 'amber'}
          icon={Award}
          onClick={() => onNavigate('data')}
        />

        <AnimatedKpi
          label={has_ground_truth ? 'Top 20% Capture' : 'Anomaly Watchlist'}
          value={has_ground_truth ? d2?.cum_gains_pct || 0 : anomalies?.total_anomalies || 0}
          format={(v) => (has_ground_truth ? `${v.toFixed(1)}%` : `${Math.round(v)} Flagged`)}
          subtitle={
            has_ground_truth
              ? d1
                ? `${d1.lift.toFixed(2)}x top-decile lift`
                : 'Priority ranking'
              : `${anomalies?.anomaly_rate_pct?.toFixed(1) || 0}% unusual behavior`
          }
          badgeText={has_ground_truth ? 'Lift' : 'Available'}
          badgeTone={has_ground_truth ? 'indigo' : 'amber'}
          icon={TrendingUp}
          onClick={() => onNavigate('analytics')}
        />

        <AnimatedKpi
          label={has_ground_truth ? 'Projected Savings' : 'Churn Forecast'}
          value={has_ground_truth ? Math.round(simGain) : 0}
          format={(v) =>
            has_ground_truth
              ? `${v >= 0 ? '+' : ''}${formatMoney(Math.round(v))}`
              : 'Needs Labels'
          }
          subtitle={
            has_ground_truth
              ? `${anomalies?.total_anomalies || 0} behavior anomalies`
              : 'Requires churn target column'
          }
          badgeText={has_ground_truth ? 'Estimated' : 'Requires Data'}
          badgeTone={has_ground_truth ? 'emerald' : 'slate'}
          icon={AlertOctagon}
          onClick={() => onNavigate('revenue')}
        />
      </section>

      {/* Executive Summary Banner */}
      <InteractiveCard className="p-5 sm:p-6" hoverable={false}>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="p-2 rounded-lg bg-indigo-50 dark:bg-indigo-950/70 text-indigo-600 dark:text-indigo-400">
              <Database className="w-4 h-4" />
            </span>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-sm font-bold text-slate-900 dark:text-slate-50">
                  Executive Intelligence Brief &mdash; {dataset}
                </h2>
                <StatusIndicator label={industry} tone="info" />
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {sample_size_total.toLocaleString()} accounts &bull; Champion: {activeModel} ({best_model_accuracy_pct}%)
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onNavigate('customers')}
              className="px-3.5 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-xs font-semibold text-white transition cursor-pointer"
            >
              Inspect Priority Accounts
            </button>
            <button
              type="button"
              onClick={() => setInsightsExpanded((v) => !v)}
              aria-expanded={insightsExpanded}
              className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-slate-900 dark:hover:text-white transition cursor-pointer"
            >
              <ChevronDown
                className={`w-4 h-4 transition-transform ${insightsExpanded ? 'rotate-180' : ''}`}
              />
            </button>
          </div>
        </div>

        <AnimatePresence initial={false}>
          {insightsExpanded && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              transition={{ duration: 0.2 }}
              className="overflow-hidden"
            >
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 mt-4 pt-4 border-t border-slate-100 dark:border-slate-800 text-xs">
                <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 p-3.5 border border-slate-200/70 dark:border-slate-700/60">
                  <div className="font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                    <Lightbulb className="w-3.5 h-3.5 text-amber-500" /> Dataset Profile
                  </div>
                  <p className="text-slate-600 dark:text-slate-400 mt-1 leading-relaxed">
                    Industry: <strong>{industry}</strong>{' '}
                    {dataset_profile?.industry_confidence
                      ? `(${Math.round(dataset_profile.industry_confidence * 100)}% confidence)`
                      : ''}{' '}
                    &bull; <strong>{dataset_profile?.detected_columns?.length || 0}</strong> source columns detected.
                  </p>
                </div>

                <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 p-3.5 border border-slate-200/70 dark:border-slate-700/60">
                  <div className="font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" /> Active Capabilities
                  </div>
                  <p className="text-slate-600 dark:text-slate-400 mt-1 leading-relaxed">
                    {has_ground_truth && statistical_tests?.tenure_test
                      ? `Median churned tenure: ${statistical_tests.tenure_test.median_churn} mo vs ${statistical_tests.tenure_test.median_retained} mo retained.`
                      : `Enabled: ${(dataset_profile?.available_capabilities || ['descriptive_intelligence']).map((c) => c.replace(/_/g, ' ')).join(', ')}.`}
                  </p>
                </div>

                <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 p-3.5 border border-slate-200/70 dark:border-slate-700/60">
                  <div className="font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5 text-indigo-500" /> Recommended Next Action
                  </div>
                  <p className="text-slate-600 dark:text-slate-400 mt-1 leading-relaxed">
                    {has_ground_truth
                      ? `Prioritize the top 20% risk cohort (${d2?.cum_gains_pct?.toFixed(1) || 0}% capture) and launch AI-drafted retention workflows.`
                      : `Review ${anomalies?.total_anomalies || 0} behavioral anomalies and high-exposure segments in Customer Intelligence.`}
                  </p>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </InteractiveCard>

      {/* Main Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <InteractiveCard className="p-5 sm:p-6">
          <div className="flex items-center justify-between mb-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-50">
                Priority Calling Capture Curve
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Cumulative churners captured vs random outreach
              </p>
            </div>
            <StatusIndicator label={`${d2?.cum_gains_pct?.toFixed(0) || 0}% @ Top 20%`} tone="info" />
          </div>
          <EChartBox option={captureOption} height={265} />
        </InteractiveCard>

        <InteractiveCard className="p-5 sm:p-6">
          <div className="flex items-center justify-between mb-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-50">
                Top Churn Risk Drivers ({activeModel})
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Global feature attribution ranking
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('predict')}
              className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
            >
              Simulate Risk &rarr;
            </button>
          </div>
          <div className="space-y-3 mt-2">
            {activeImportance.slice(0, 7).map((item, idx) => {
              const pct = Math.max(6, Math.round((item.importance / maxImp) * 100));
              return (
                <div key={item.feature} className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="font-medium text-slate-700 dark:text-slate-300">
                      {idx + 1}. {item.feature}
                    </span>
                    <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                      {item.importance.toFixed(1)}
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <motion.div
                      initial={{ width: 0 }}
                      animate={{ width: `${pct}%` }}
                      transition={{ duration: 0.45, delay: idx * 0.04 }}
                      className="h-full rounded-full bg-indigo-600 dark:bg-indigo-500"
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </InteractiveCard>
      </div>

      {/* Model Benchmark Table */}
      <InteractiveCard className="p-5 sm:p-6" hoverable={false}>
        <div className="flex items-center justify-between mb-4">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-50">
              Automated Model Benchmark &amp; Champion Selection
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Evaluated on independent stratified holdout split
            </p>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
              <tr>
                <th className="py-2.5 pr-4">Model</th>
                <th className="py-2.5 px-3">Accuracy Score</th>
                <th className="py-2.5 px-3">Reliability</th>
                <th className="py-2.5 px-3">Family</th>
                <th className="py-2.5 pl-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {(model_rankings || []).map((m) => (
                <tr
                  key={m.name}
                  className="hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors"
                >
                  <td className="py-2.5 pr-4 font-semibold text-slate-900 dark:text-slate-100">
                    {m.name}
                  </td>
                  <td className="py-2.5 px-3 font-mono">{m.accuracy_score.toFixed(1)}%</td>
                  <td className="py-2.5 px-3 font-mono">{m.reliability_score.toFixed(1)}%</td>
                  <td className="py-2.5 px-3">{m.is_deep_learning ? 'Deep Learning' : 'Classical ML'}</td>
                  <td className="py-2.5 pl-3">
                    {m.is_selected ? (
                      <StatusIndicator label="Champion" tone="success" />
                    ) : (
                      <StatusIndicator label="Evaluated" tone="neutral" />
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </InteractiveCard>
    </div>
  );
}
