'use client';

import React, { useMemo, useState } from 'react';
import { AlertTriangle, Compass, ShieldAlert, Users } from 'lucide-react';
import type { EChartsOption } from 'echarts';
import EChartBox from './EChartBox';
import type { OverviewResponse } from '@/lib/types';

const SEGMENT_COLORS: Record<string, string> = {
  'New & Vulnerable': '#E11D48',
  'Price-Sensitive High Spenders': '#D97706',
  'Core Value Subscribers': '#4F46E5',
  'High-Value Loyalists': '#059669',
};

const DRIVER_TABS = [
  { key: 'contract', label: 'Contract Length' },
  { key: 'payment', label: 'Payment Method' },
  { key: 'internet', label: 'Internet Type' },
  { key: 'security', label: 'Security Add-ons' },
] as const;

export default function RetentionAnalyticsModule({ overview }: { overview: OverviewResponse }) {
  const [driverTab, setDriverTab] = useState<'contract' | 'payment' | 'internet' | 'security'>('contract');
  const { analytics, segment_drivers } = overview;
  const segments = analytics?.segments || [];
  const scatter = analytics?.cluster_scatter || [];
  const survival = analytics?.survival_curves;
  const anomalies = analytics?.anomaly_summary;
  const activeDrivers = segment_drivers?.[driverTab] || [];

  const clusterOption: EChartsOption = useMemo(() => {
    const grouped: Record<string, number[][]> = {};
    const anomalyPts: number[][] = [];
    scatter.forEach((pt) => {
      if (pt.is_anomaly === 1) {
        anomalyPts.push([pt.x, pt.y]);
      } else {
        if (!grouped[pt.segment]) grouped[pt.segment] = [];
        grouped[pt.segment].push([pt.x, pt.y]);
      }
    });

    const series: EChartsOption['series'] = Object.entries(grouped).map(([seg, coords]) => ({
      name: seg,
      type: 'scatter',
      symbolSize: 8,
      data: coords,
      itemStyle: { color: SEGMENT_COLORS[seg] || '#6366F1', opacity: 0.78 },
    }));

    if (anomalyPts.length) {
      series.push({
        name: 'Unusual Behavior Alert',
        type: 'scatter',
        symbol: 'diamond',
        symbolSize: 11,
        data: anomalyPts,
        itemStyle: { color: '#F59E0B', borderColor: '#111827', borderWidth: 1.5 },
      });
    }

    return {
      tooltip: { trigger: 'item' },
      legend: { bottom: 0, textStyle: { fontSize: 10 } },
      grid: { left: 42, right: 16, top: 18, bottom: 48 },
      xAxis: { type: 'value', name: 'Behavior Dimension 1', nameLocation: 'middle', nameGap: 22 },
      yAxis: { type: 'value', name: 'Spend Dimension 2' },
      series,
    };
  }, [scatter]);

  const survivalOption: EChartsOption = useMemo(() => {
    const curves = survival?.curves || {};
    const months = (curves['Month-to-month'] || []).map((p) => `${p.month}m`);
    return {
      tooltip: { trigger: 'axis' },
      legend: { bottom: 0, textStyle: { fontSize: 11 } },
      grid: { left: 46, right: 18, top: 18, bottom: 42 },
      xAxis: { type: 'category', data: months },
      yAxis: { type: 'value', min: 0, max: 100, axisLabel: { formatter: '{value}%' } },
      series: [
        {
          name: 'Month-to-month',
          type: 'line',
          smooth: true,
          data: (curves['Month-to-month'] || []).map((p) => p.survival_pct),
          lineStyle: { width: 3, color: '#E11D48' },
          itemStyle: { color: '#E11D48' },
        },
        {
          name: 'One year',
          type: 'line',
          smooth: true,
          data: (curves['One year'] || []).map((p) => p.survival_pct),
          lineStyle: { width: 2.5, color: '#F59E0B' },
          itemStyle: { color: '#F59E0B' },
        },
        {
          name: 'Two year',
          type: 'line',
          smooth: true,
          data: (curves['Two year'] || []).map((p) => p.survival_pct),
          lineStyle: { width: 2.5, color: '#059669' },
          itemStyle: { color: '#059669' },
        },
      ],
    };
  }, [survival]);

  return (
    <div className="space-y-6">
      {/* Unsupervised & Survival KPI strip */}
      <section className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold uppercase text-slate-500">
            <span>Discovered Personas</span>
            <Users className="w-4 h-4 text-indigo-600" />
          </div>
          <div className="text-2xl font-extrabold text-slate-900 mt-2">{segments.length} Segments</div>
          <p className="text-xs text-slate-500 mt-1">
            Automatically grouped via K-Means behavioral clustering
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold uppercase text-slate-500">
            <span>Unusual Behavior Alerts</span>
            <ShieldAlert className="w-4 h-4 text-amber-600" />
          </div>
          <div className="text-2xl font-extrabold text-amber-600 mt-2">
            {anomalies?.total_anomalies || 0} Accounts ({anomalies?.anomaly_rate_pct || 0}%)
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Detected via PyTorch Autoencoder + Isolation Forest ({anomalies?.avg_anomaly_churn_pct || 0}% avg risk)
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold uppercase text-slate-500">
            <span>Typical Monthly Plan Lifespan</span>
            <Compass className="w-4 h-4 text-rose-600" />
          </div>
          <div className="text-2xl font-extrabold text-rose-600 mt-2">
            {survival?.median_retention_months?.['Month-to-month'] ?? 24} Months
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Time until 50% of Month-to-Month customers cancel (Survival Curve)
          </p>
        </div>
      </section>

      {/* Behavioral Segment Personas Table */}
      <section className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm">
        <div className="pb-4 border-b border-slate-100">
          <h3 className="text-base font-bold text-slate-900">Unsupervised Customer Segments &amp; Exposure</h3>
          <p className="text-xs text-slate-500">
            Hidden customer personas discovered automatically from tenure, billing, and add-on usage
          </p>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 mt-4">
          {segments.map((s) => (
            <div key={s.segment} className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 space-y-2">
              <div className="flex items-center justify-between">
                <span
                  className="w-3 h-3 rounded-full"
                  style={{ backgroundColor: SEGMENT_COLORS[s.segment] || '#4F46E5' }}
                />
                {s.anomaly_count > 0 && (
                  <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-amber-700 bg-amber-100 px-2 py-0.5 rounded-full">
                    <AlertTriangle className="w-3 h-3" /> {s.anomaly_count} unusual
                  </span>
                )}
              </div>
              <div className="font-bold text-sm text-slate-900">{s.segment}</div>
              <div className="grid grid-cols-2 gap-2 text-xs pt-1">
                <div>
                  <div className="text-slate-400">Accounts</div>
                  <div className="font-mono font-bold text-slate-900">{s.customers}</div>
                </div>
                <div>
                  <div className="text-slate-400">Leave Risk</div>
                  <div className="font-mono font-bold text-rose-700">{s.avg_churn_risk_pct}%</div>
                </div>
                <div>
                  <div className="text-slate-400">Avg Stay</div>
                  <div className="font-mono font-semibold text-slate-800">{s.avg_tenure_months}m</div>
                </div>
                <div>
                  <div className="text-slate-400">Rev at Risk</div>
                  <div className="font-mono font-bold text-indigo-700">
                    ${Math.round(s.total_revenue_at_risk).toLocaleString()}
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* ECharts: Cluster Scatter + Survival Curve */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
          <h4 className="text-sm font-bold text-slate-900">Customer Behavior Cluster &amp; Anomaly Map</h4>
          <p className="text-[11px] text-slate-500 mb-2">
            2D behavioral projection showing customer personas and flagged unusual accounts
          </p>
          <EChartBox option={clusterOption} height={290} />
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
          <h4 className="text-sm font-bold text-slate-900">Customer Survival Over Time (By Plan Term)</h4>
          <p className="text-[11px] text-slate-500 mb-2">
            Percentage of customers still active month-by-month (Kaplan-Meier retention curve)
          </p>
          <EChartBox option={survivalOption} height={290} />
        </div>
      </section>

      {/* Category Churn Drivers */}
      <section className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-slate-100">
          <div>
            <h4 className="text-sm font-bold text-slate-900">Why Customers Leave (By Category)</h4>
            <p className="text-xs text-slate-500">Compare cancellation rates across plan details</p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {DRIVER_TABS.map((t) => (
              <button
                key={t.key}
                onClick={() => setDriverTab(t.key)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
                  driverTab === t.key
                    ? 'bg-indigo-600 text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-4">
          {activeDrivers.map((seg) => (
            <div key={seg.name} className="text-xs">
              <div className="flex justify-between items-center mb-1">
                <span className="font-semibold text-slate-800">
                  {seg.name} <span className="font-normal text-slate-400">({seg.count} accounts)</span>
                </span>
                <span className="font-mono font-bold text-slate-900">{seg.churn_rate}% leave</span>
              </div>
              <div className="w-full h-2.5 bg-slate-100 rounded-full overflow-hidden">
                <div
                  className={`h-full rounded-full ${
                    seg.churn_rate >= 35 ? 'bg-rose-500' : seg.churn_rate >= 20 ? 'bg-amber-500' : 'bg-emerald-500'
                  }`}
                  style={{ width: `${Math.min(100, seg.churn_rate)}%` }}
                />
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
