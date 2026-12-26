'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { DollarSign, Loader2, RotateCcw, Sliders, Target, TrendingUp } from 'lucide-react';
import type { EChartsOption } from 'echarts';
import EChartBox from './EChartBox';
import AnimatedKpi from './ui/AnimatedKpi';
import InteractiveCard from './ui/InteractiveCard';
import StatusIndicator from './ui/StatusIndicator';
import { useCurrency } from './ui/CurrencyContext';
import { api } from '@/lib/api';
import type { OverviewResponse, SimulationResponse } from '@/lib/types';

const DEFAULT_ECON = {
  threshold: 0.21,
  outreach_cost: 25,
  lost_ltv: 650,
  tp_adjustment_cost: 60,
  recovery_rate: 0.45,
  capacity_pct: 0.30,
  overflow_penalty: 30,
};

export default function RevenueClvModule({
  overview,
  activeModel,
}: {
  overview: OverviewResponse;
  activeModel: string;
}) {
  const { code, symbol, formatMoney, formatCompactMoney } = useCurrency();
  const [params, setParams] = useState(DEFAULT_ECON);
  const [sim, setSim] = useState<SimulationResponse | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let cancelled = false;
    async function runSim() {
      setLoading(true);
      try {
        const res = await api.simulate({ ...params, model_name: activeModel });
        if (!cancelled) setSim(res);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    const t = setTimeout(runSim, 100);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [params, activeModel]);

  const clv = overview.analytics?.clv_summary;
  const uplift = overview.analytics?.uplift_summary || [];
  const upliftEval = overview.analytics?.uplift_model_eval;
  const forecast = overview.analytics?.six_month_forecast || [];

  const upliftOption: EChartsOption = useMemo(() => {
    const valKey = overview.has_ground_truth ? 'revenue_at_risk' : 'historical_value';
    return {
      tooltip: { trigger: 'axis' },
      grid: { left: 54, right: 20, top: 20, bottom: 52 },
      xAxis: {
        type: 'category',
        data: uplift.map((u) => u.tier.replace(' (No Offer Needed)', '')),
        axisLabel: { fontSize: 10, interval: 0 },
      },
      yAxis: {
        type: 'value',
        axisLabel: { formatter: (val: number) => formatCompactMoney(val) },
      },
      series: [
        {
          name: overview.has_ground_truth ? `Revenue at Risk (${code})` : `Historical Spend (${code})`,
          type: 'bar',
          barWidth: '45%',
          data: uplift.map((u) => Math.round(Number(u[valKey] ?? u.revenue_at_risk ?? 0))),
          itemStyle: { color: '#4F46E5', borderRadius: [6, 6, 0, 0] },
        },
      ],
    };
  }, [uplift, code, formatCompactMoney, overview.has_ground_truth]);

  const forecastOption: EChartsOption = useMemo(() => {
    return {
      tooltip: { trigger: 'axis' },
      legend: { bottom: 0, textStyle: { fontSize: 11 } },
      grid: { left: 54, right: 48, top: 22, bottom: 42 },
      xAxis: { type: 'category', data: forecast.map((f) => f.month) },
      yAxis: [
        {
          type: 'value',
          name: 'Retained Rev',
          axisLabel: { formatter: (v: number) => formatCompactMoney(v) },
        },
        {
          type: 'value',
          name: 'Retention %',
          min: 50,
          max: 100,
          axisLabel: { formatter: '{value}%' },
        },
      ],
      series: [
        {
          name: `Projected MRR (${code})`,
          type: 'bar',
          barWidth: '42%',
          data: forecast.map((f) => Math.round(f.projected_mrr)),
          itemStyle: { color: '#4F46E5', borderRadius: [6, 6, 0, 0] },
        },
        {
          name: 'Projected Retention Rate',
          type: 'line',
          yAxisIndex: 1,
          smooth: true,
          data: forecast.map((f) => f.projected_retention_pct),
          lineStyle: { width: 2.5, color: '#059669' },
          itemStyle: { color: '#059669' },
        },
      ],
    };
  }, [forecast, code, formatCompactMoney]);

  const frontierOption: EChartsOption = useMemo(() => {
    if (!sim?.curve?.length) return {};
    return {
      tooltip: { trigger: 'axis' },
      grid: { left: 58, right: 20, top: 24, bottom: 38 },
      xAxis: {
        type: 'category',
        data: sim.curve.map((p) => `${Math.round(p.threshold * 100)}%`),
        name: 'Risk Cutoff',
        nameLocation: 'middle',
        nameGap: 24,
      },
      yAxis: {
        type: 'value',
        axisLabel: { formatter: (v: number) => formatCompactMoney(v) },
      },
      series: [
        {
          name: 'Net Revenue Saved',
          type: 'line',
          smooth: true,
          data: sim.curve.map((p) => Math.round(p.net_savings)),
          lineStyle: { width: 3, color: '#059669' },
          itemStyle: { color: '#059669' },
          areaStyle: { color: 'rgba(5,150,105,0.12)' },
        },
      ],
    };
  }, [sim, formatCompactMoney]);

  const selected = sim?.selected;
  const optimal = sim?.optimal;

  return (
    <div className="space-y-6">
      {/* Financial KPI Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <AnimatedKpi
          label={overview.has_ground_truth ? '24m Portfolio Value' : 'Historical Customer Value'}
          value={Math.round(
            overview.has_ground_truth
              ? clv?.total_clv || 0
              : clv?.historical_customer_value || 0
          )}
          format={(v) => formatMoney(Math.round(v))}
          subtitle={
            overview.has_ground_truth
              ? `Avg CLV: ${formatMoney(Math.round(clv?.avg_clv || 0))}`
              : `Actual spend (${clv?.historical_value_column || 'CSV total'})`
          }
          badgeText={overview.has_ground_truth ? 'Estimated' : 'Available'}
          badgeTone={overview.has_ground_truth ? 'indigo' : 'emerald'}
          icon={DollarSign}
        />
        <AnimatedKpi
          label="Revenue at Risk"
          value={overview.has_ground_truth ? Math.round(clv?.total_revenue_at_risk || 0) : 0}
          format={(v) => (overview.has_ground_truth ? formatMoney(Math.round(v)) : 'Unavailable')}
          subtitle={
            overview.has_ground_truth
              ? `${clv?.high_value_at_risk_count || 0} high-value accounts`
              : 'Requires churn target label'
          }
          badgeText={overview.has_ground_truth ? 'Estimated' : 'Requires Data'}
          badgeTone={overview.has_ground_truth ? 'rose' : 'slate'}
          icon={Target}
        />
        <AnimatedKpi
          label="Optimal Net Savings"
          value={overview.has_ground_truth ? Math.round(optimal?.net_savings || 0) : 0}
          format={(v) => (overview.has_ground_truth ? formatMoney(Math.round(v)) : 'Unavailable')}
          subtitle={
            overview.has_ground_truth
              ? optimal
                ? `Optimal cutoff: ${Math.round(optimal.threshold * 100)}%`
                : 'Simulating...'
              : 'Requires labeled churn outcomes'
          }
          badgeText={overview.has_ground_truth ? 'Simulated' : 'Requires Data'}
          badgeTone={overview.has_ground_truth ? 'emerald' : 'slate'}
          icon={TrendingUp}
        />
        <AnimatedKpi
          label="T-Learner Uplift Qini"
          value={upliftEval?.available === false ? 0 : upliftEval?.qini_coefficient || 0}
          format={(v) => (upliftEval?.available === false ? 'Unavailable' : v.toFixed(3))}
          subtitle={
            upliftEval?.available === false
              ? 'Needs treatment/control labels'
              : upliftEval
                ? `AUUC: ${upliftEval.auuc.toFixed(3)}`
                : 'Uplift evaluation'
          }
          badgeText={
            upliftEval?.available === false
              ? 'Requires Data'
              : upliftEval?.source_mode === 'observed_treatment_control'
                ? 'Observed'
                : 'Experimental'
          }
          badgeTone={
            upliftEval?.available === false
              ? 'slate'
              : upliftEval?.source_mode === 'observed_treatment_control'
                ? 'emerald'
                : 'amber'
          }
          icon={Sliders}
        />
      </section>

      {/* Forecast & Uplift Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <InteractiveCard className="p-5 sm:p-6">
          <div className="flex items-center justify-between mb-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-50">
                6-Month Retention &amp; Revenue Forecast
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Projected retained revenue and cohort retention trajectory
              </p>
            </div>
            <StatusIndicator
              label={forecast.length > 0 ? 'Estimated' : 'Unavailable'}
              tone={forecast.length > 0 ? 'info' : 'neutral'}
            />
          </div>
          {forecast.length === 0 ? (
            <div className="h-[265px] flex items-center justify-center text-center px-6 text-xs text-slate-500 dark:text-slate-400 border border-dashed border-slate-200 dark:border-slate-800 rounded-xl">
              6-month revenue &amp; retention forecasting requires labeled churn history or recurring subscription cohorts. Heuristic behavioral scores are not extrapolated into revenue forecasts.
            </div>
          ) : (
            <EChartBox option={forecastOption} height={265} />
          )}
        </InteractiveCard>

        <InteractiveCard className="p-5 sm:p-6">
          <div className="flex items-center justify-between mb-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-50">
                {overview.has_ground_truth ? 'Uplift Actionability Tiers' : 'Value & Engagement Priority Tiers'}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {overview.has_ground_truth
                  ? 'Prioritize persuadable accounts and avoid wasted incentives'
                  : 'Customer counts grouped by historical spend and engagement recency (heuristic)'}
              </p>
            </div>
            <StatusIndicator label={overview.has_ground_truth ? 'Estimated' : 'Heuristic'} tone="neutral" />
          </div>
          <EChartBox option={upliftOption} height={265} />
        </InteractiveCard>
      </div>

      {/* Budget & Savings Planner */}
      <InteractiveCard className="p-5 sm:p-6" hoverable={false}>
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-50 flex items-center gap-2">
              Retention Budget &amp; Cutoff Planner
              {overview.has_ground_truth && loading && <Loader2 className="w-3.5 h-3.5 animate-spin text-indigo-500" />}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {overview.has_ground_truth
                ? 'Tune outreach costs, recovery assumptions, and team capacity to maximize net saved revenue'
                : 'Available when a labeled churn target column is present in the uploaded dataset'}
            </p>
          </div>
          {overview.has_ground_truth && (
            <button
              type="button"
              onClick={() => setParams(DEFAULT_ECON)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" /> Reset Defaults
            </button>
          )}
        </div>

        {!overview.has_ground_truth ? (
          <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-800 p-6 text-center text-xs text-slate-500 dark:text-slate-400">
            The Retention Budget &amp; Cutoff Planner requires verified churn probabilities evaluated on a labeled holdout set. Upload a dataset containing a historical churn/retention column to unlock simulated ROI optimization.
          </div>
        ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
          <div className="lg:col-span-5 space-y-3.5 text-xs">
            {[
              { key: 'threshold', label: 'Decision Cutoff', min: 0.05, max: 0.75, step: 0.01, fmt: (v: number) => `${Math.round(v * 100)}%` },
              { key: 'outreach_cost', label: 'Outreach Cost / Account', min: 5, max: 100, step: 5, fmt: (v: number) => `${symbol}${v}` },
              { key: 'lost_ltv', label: 'Lost LTV Value', min: 200, max: 2000, step: 50, fmt: (v: number) => `${symbol}${v}` },
              { key: 'recovery_rate', label: 'Save Recovery Rate', min: 0.1, max: 0.85, step: 0.05, fmt: (v: number) => `${Math.round(v * 100)}%` },
              { key: 'capacity_pct', label: 'Team Outreach Capacity', min: 0.05, max: 0.8, step: 0.05, fmt: (v: number) => `${Math.round(v * 100)}%` },
            ].map((ctrl) => (
              <div key={ctrl.key}>
                <div className="flex justify-between font-semibold mb-1">
                  <span className="text-slate-600 dark:text-slate-300">{ctrl.label}</span>
                  <span className="font-mono text-indigo-600 dark:text-indigo-400">
                    {ctrl.fmt(params[ctrl.key as keyof typeof params])}
                  </span>
                </div>
                <input
                  type="range"
                  min={ctrl.min}
                  max={ctrl.max}
                  step={ctrl.step}
                  value={params[ctrl.key as keyof typeof params]}
                  onChange={(e) => setParams((p) => ({ ...p, [ctrl.key]: Number(e.target.value) }))}
                  className="w-full accent-indigo-600"
                />
              </div>
            ))}

            {selected && (
              <div className="grid grid-cols-2 gap-2.5 pt-2">
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3">
                  <div className="text-slate-500">Selected Savings</div>
                  <div className="text-base font-bold font-mono text-emerald-600 dark:text-emerald-400 mt-0.5">
                    {formatMoney(Math.round(selected.net_savings))}
                  </div>
                </div>
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3">
                  <div className="text-slate-500">Accounts Targeted</div>
                  <div className="text-base font-bold font-mono mt-0.5">
                    {selected.total_flagged.toLocaleString()}
                  </div>
                </div>
              </div>
            )}
          </div>

          <div className="lg:col-span-7">
            <EChartBox option={frontierOption} height={270} />
          </div>
        </div>
        )}
      </InteractiveCard>
    </div>
  );
}
