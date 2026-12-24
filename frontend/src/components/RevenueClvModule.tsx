'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { DollarSign, Loader2, RotateCcw, Sliders, Target, TrendingUp } from 'lucide-react';
import type { EChartsOption } from 'echarts';
import EChartBox from './EChartBox';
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
        axisLabel: { formatter: (val: number) => `$${Math.round(val / 1000)}k` },
      },
      series: [
        {
          name: 'Revenue at Risk ($)',
          type: 'bar',
          barWidth: '45%',
          data: uplift.map((u) => Math.round(u.revenue_at_risk)),
          itemStyle: { color: '#4F46E5', borderRadius: [6, 6, 0, 0] },
        },
      ],
    };
  }, [uplift]);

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
        axisLabel: { formatter: (v: number) => `$${Math.round(v / 1000)}k` },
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
  }, [sim]);

  const selected = sim?.selected;
  const optimal = sim?.optimal;

  return (
    <div className="space-y-6">
      {/* CLV & Revenue Summary Cards */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold uppercase text-slate-500">
            <span>Total Portfolio Value (24m)</span>
            <DollarSign className="w-4 h-4 text-indigo-600" />
          </div>
          <div className="text-2xl font-extrabold text-slate-900 mt-2">
            ${Math.round(clv?.total_clv || 0).toLocaleString()}
          </div>
          <p className="text-xs text-slate-500 mt-1">Projected 24-month Customer Lifetime Value</p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold uppercase text-slate-500">
            <span>Revenue at Risk</span>
            <TrendingUp className="w-4 h-4 text-rose-600" />
          </div>
          <div className="text-2xl font-extrabold text-rose-600 mt-2">
            ${Math.round(clv?.total_revenue_at_risk || 0).toLocaleString()}
          </div>
          <p className="text-xs text-slate-500 mt-1">Weighted by individual churn risk</p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold uppercase text-slate-500">
            <span>Average Customer Value</span>
            <Target className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="text-2xl font-extrabold text-emerald-600 mt-2">
            ${Math.round(clv?.avg_clv || 0).toLocaleString()}
          </div>
          <p className="text-xs text-slate-500 mt-1">Expected 24-month revenue per account</p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold uppercase text-slate-500">
            <span>High-Value VIPs at Risk</span>
            <DollarSign className="w-4 h-4 text-amber-600" />
          </div>
          <div className="text-2xl font-extrabold text-amber-600 mt-2">
            {clv?.high_value_at_risk_count || 0} Accounts
          </div>
          <p className="text-xs text-slate-500 mt-1">Above-median CLV &amp; 45%+ churn risk</p>
        </div>
      </section>

      {/* Uplift Tiers Chart */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-6 bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
          <h3 className="text-sm font-bold text-slate-900">Intervention Targeting Tiers (Uplift Modeling)</h3>
          <p className="text-xs text-slate-500 mb-2">
            Separate customers who need an incentive from loyal accounts that stay without discounts
          </p>
          <EChartBox option={upliftOption} height={255} />
        </div>

        <div className="lg:col-span-6 bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
          <h3 className="text-sm font-bold text-slate-900 mb-1">
            T-Learner Uplift Validation &amp; 6-Month Revenue Forecast
          </h3>
          <p className="text-xs text-slate-500 mb-3">
            {upliftEval
              ? `Qini: ${upliftEval.qini_coefficient} | AUUC: ${upliftEval.auuc} (${upliftEval.source_mode === 'observed_treatment_control' ? 'Observed RCT' : 'Simulated Treatment Benchmark'})`
              : 'Heuristic actionability tiers'}
          </p>
          <div className="space-y-2.5">
            {uplift.map((u) => (
              <div key={u.tier} className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between text-xs">
                <div>
                  <div className="font-bold text-slate-900">{u.tier}</div>
                  <div className="text-slate-500">
                    {u.customers} accounts &bull; Avg CLV ${Math.round(u.avg_clv).toLocaleString()}
                  </div>
                </div>
                <div className="text-right font-mono font-bold text-indigo-700">
                  ${Math.round(u.revenue_at_risk).toLocaleString()} at risk
                </div>
              </div>
            ))}
          </div>
          {forecast.length > 0 && (
            <div className="mt-4 pt-3 border-t border-slate-100">
              <div className="text-[11px] font-bold uppercase text-slate-500 mb-2">6-Month Projected Retention &amp; MRR</div>
              <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 text-[11px]">
                {forecast.map((f) => (
                  <div key={f.month} className="p-2 rounded-lg bg-indigo-50/70 border border-indigo-100 text-center">
                    <div className="font-semibold text-slate-700">{f.month.replace('Month ', 'M')}</div>
                    <div className="font-mono font-bold text-indigo-700">{f.projected_retention_pct}%</div>
                    <div className="font-mono text-[10px] text-slate-500">${Math.round(f.projected_mrr / 1000)}k</div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Budget & Outreach Threshold Planner */}
      <section className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm space-y-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-100 pb-4">
          <div>
            <h3 className="text-base font-bold text-slate-900">Outreach Budget &amp; Savings Planner</h3>
            <p className="text-xs text-slate-500">
              Balance retention call costs against saved annual customer revenue
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              onClick={() => setParams((p) => ({ ...p, threshold: 0.5 }))}
              className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-300 hover:bg-slate-50 text-slate-700 cursor-pointer"
            >
              Standard 50% Cutoff
            </button>
            {optimal && (
              <button
                onClick={() => setParams((p) => ({ ...p, threshold: optimal.threshold }))}
                className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white cursor-pointer"
              >
                Use Best Cutoff ({Math.round(optimal.threshold * 100)}%)
              </button>
            )}
            <button
              onClick={() => setParams(DEFAULT_ECON)}
              className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 flex items-center gap-1 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" /> Reset
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-4 space-y-4 bg-slate-50 p-5 rounded-xl border border-slate-200 text-xs">
            <div className="flex items-center justify-between">
              <span className="font-bold text-slate-800 flex items-center gap-1.5">
                <Sliders className="w-4 h-4 text-indigo-600" /> Assumptions
              </span>
              {loading && <Loader2 className="w-4 h-4 text-indigo-600 animate-spin" />}
            </div>

            <div>
              <div className="flex justify-between font-bold text-indigo-900 mb-1">
                <span>Call Above Risk</span>
                <span className="font-mono">{Math.round(params.threshold * 100)}%</span>
              </div>
              <input
                type="range"
                min={0.05}
                max={0.95}
                step={0.01}
                value={params.threshold}
                onChange={(e) => setParams((p) => ({ ...p, threshold: Number(e.target.value) }))}
                className="w-full accent-indigo-600"
              />
            </div>

            <div>
              <div className="flex justify-between font-medium text-slate-700 mb-1">
                <span>Cost per Call</span>
                <span className="font-mono">${params.outreach_cost}</span>
              </div>
              <input
                type="range"
                min={5}
                max={100}
                step={5}
                value={params.outreach_cost}
                onChange={(e) => setParams((p) => ({ ...p, outreach_cost: Number(e.target.value) }))}
                className="w-full accent-slate-700"
              />
            </div>

            <div>
              <div className="flex justify-between font-medium text-slate-700 mb-1">
                <span>Customer Annual Value</span>
                <span className="font-mono">${params.lost_ltv}</span>
              </div>
              <input
                type="range"
                min={200}
                max={1500}
                step={25}
                value={params.lost_ltv}
                onChange={(e) => setParams((p) => ({ ...p, lost_ltv: Number(e.target.value) }))}
                className="w-full accent-slate-700"
              />
            </div>

            <div>
              <div className="flex justify-between font-medium text-slate-700 mb-1">
                <span>Offer Save Rate</span>
                <span className="font-mono">{Math.round(params.recovery_rate * 100)}%</span>
              </div>
              <input
                type="range"
                min={0.15}
                max={0.85}
                step={0.05}
                value={params.recovery_rate}
                onChange={(e) => setParams((p) => ({ ...p, recovery_rate: Number(e.target.value) }))}
                className="w-full accent-slate-700"
              />
            </div>
          </div>

          <div className="lg:col-span-8 space-y-4">
            {selected && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
                <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200">
                  <div className="font-semibold text-emerald-800 uppercase">Net Revenue Saved</div>
                  <div className="text-2xl font-extrabold font-mono text-emerald-900 mt-1">
                    ${Math.round(selected.net_savings).toLocaleString()}
                  </div>
                </div>
                <div className="p-4 rounded-xl bg-indigo-50 border border-indigo-200">
                  <div className="font-semibold text-indigo-800 uppercase">At-Risk Caught</div>
                  <div className="text-2xl font-extrabold font-mono text-indigo-900 mt-1">
                    {(selected.recall * 100).toFixed(1)}%
                  </div>
                </div>
                <div className="p-4 rounded-xl bg-slate-100 border border-slate-200">
                  <div className="font-semibold text-slate-700 uppercase">Calls Scheduled</div>
                  <div className="text-2xl font-extrabold font-mono text-slate-900 mt-1">
                    {selected.total_flagged}
                  </div>
                </div>
              </div>
            )}
            <EChartBox option={frontierOption} height={240} />
          </div>
        </div>
      </section>
    </div>
  );
}
