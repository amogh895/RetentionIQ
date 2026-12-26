'use client';

import React, { useMemo, useState } from 'react';
import { motion } from 'motion/react';
import { AlertTriangle, Compass, ShieldAlert, Users } from 'lucide-react';
import type { EChartsOption } from 'echarts';
import EChartBox from './EChartBox';
import AnimatedKpi from './ui/AnimatedKpi';
import InteractiveCard from './ui/InteractiveCard';
import StatusIndicator from './ui/StatusIndicator';
import { useCurrency } from './ui/CurrencyContext';
import type { OverviewResponse } from '@/lib/types';

const SEGMENT_COLORS: Record<string, string> = {
  'New & Vulnerable': '#E11D48',
  'Price-Sensitive High Spenders': '#D97706',
  'Core Value Subscribers': '#4F46E5',
  'High-Value Loyalists': '#059669',
};

export default function RetentionAnalyticsModule({ overview }: { overview: OverviewResponse }) {
  const { formatMoney } = useCurrency();
  const { analytics, segment_drivers, dynamic_drivers } = overview;

  const driverTabs = useMemo(() => {
    if (dynamic_drivers && dynamic_drivers.length > 0) {
      return dynamic_drivers.map((g) => ({ key: g.column, label: g.label, items: g.items }));
    }
    return [
      { key: 'contract', label: 'Contract', items: segment_drivers?.contract || [] },
      { key: 'payment', label: 'Payment', items: segment_drivers?.payment || [] },
      { key: 'internet', label: 'Service', items: segment_drivers?.internet || [] },
      { key: 'security', label: 'Add-ons', items: segment_drivers?.security || [] },
    ].filter((t) => t.items.length > 0);
  }, [dynamic_drivers, segment_drivers]);

  const [driverTab, setDriverTab] = useState<string>('');
  const [selectedSegment, setSelectedSegment] = useState<string | null>(null);

  const activeTabKey = driverTabs.some((t) => t.key === driverTab) ? driverTab : driverTabs[0]?.key || '';
  const activeDrivers = driverTabs.find((t) => t.key === activeTabKey)?.items || [];

  const segments = analytics?.segments || [];
  const scatter = analytics?.cluster_scatter || [];
  const survival = analytics?.survival_curves;
  const anomalies = analytics?.anomaly_summary;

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

    const series: EChartsOption['series'] = Object.entries(grouped).map(([seg, coords]) => {
      const dimmed = selectedSegment !== null && selectedSegment !== seg;
      return {
        name: seg,
        type: 'scatter',
        symbolSize: dimmed ? 6 : 9,
        data: coords,
        itemStyle: {
          color: SEGMENT_COLORS[seg] || '#6366F1',
          opacity: dimmed ? 0.18 : 0.85,
        },
      };
    });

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
  }, [scatter, selectedSegment]);

  const survivalOption: EChartsOption = useMemo(() => {
    const curves = survival?.curves || {};
    const keys = Object.keys(curves);
    const months = keys.length ? (curves[keys[0]] || []).map((p) => `${p.month}m`) : [];
    const palette = ['#E11D48', '#F59E0B', '#059669', '#4F46E5'];
    return {
      tooltip: { trigger: 'axis' },
      legend: { bottom: 0, textStyle: { fontSize: 11 } },
      grid: { left: 46, right: 18, top: 18, bottom: 42 },
      xAxis: { type: 'category', data: months },
      yAxis: { type: 'value', min: 0, max: 100, axisLabel: { formatter: '{value}%' } },
      series: keys.map((k, idx) => ({
        name: k,
        type: 'line',
        smooth: true,
        data: (curves[k] || []).map((p) => p.survival_pct),
        lineStyle: { width: 2.5, color: palette[idx % palette.length] },
        itemStyle: { color: palette[idx % palette.length] },
      })),
    };
  }, [survival]);

  return (
    <div className="space-y-6">
      <section className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <AnimatedKpi
          label="Discovered Personas"
          value={segments.length}
          format={(v) => `${Math.round(v)} Segments`}
          subtitle="K-Means behavioral clustering"
          badgeText={
            analytics?.cluster_quality?.silhouette_score !== undefined
              ? `Silhouette ${analytics.cluster_quality.silhouette_score.toFixed(2)}`
              : 'Validated'
          }
          badgeTone="indigo"
          icon={Users}
        />
        <AnimatedKpi
          label="Behavior Anomalies"
          value={anomalies?.total_anomalies || 0}
          format={(v) => `${Math.round(v)} Accounts`}
          subtitle={`${anomalies?.anomaly_rate_pct?.toFixed(1) || 0}% flagged by Isolation Forest + AE`}
          badgeText="Watchlist"
          badgeTone="amber"
          icon={ShieldAlert}
        />
        <AnimatedKpi
          label="Median M2M Survival"
          value={survival?.median_retention_months?.['Month-to-month'] || 0}
          format={(v) => `${v.toFixed(0)} mo`}
          subtitle={
            survival?.censoring_rate_pct !== undefined
              ? `Censoring rate: ${survival.censoring_rate_pct.toFixed(1)}%`
              : 'Kaplan-Meier survival'
          }
          badgeText="Kaplan-Meier"
          badgeTone="emerald"
          icon={Compass}
        />
      </section>

      {/* Interactive Segment Selector Cards */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        {segments.map((seg) => {
          const isSelected = selectedSegment === seg.segment;
          return (
            <InteractiveCard
              key={seg.segment}
              selected={isSelected}
              onClick={() => setSelectedSegment((prev) => (prev === seg.segment ? null : seg.segment))}
              className="p-4"
            >
              <div className="flex items-center justify-between gap-2">
                <span
                  className="w-2.5 h-2.5 rounded-full shrink-0"
                  style={{ backgroundColor: SEGMENT_COLORS[seg.segment] || '#6366F1' }}
                />
                <StatusIndicator
                  label={
                    overview.has_ground_truth
                      ? `${seg.avg_churn_risk_pct.toFixed(1)}% Churn`
                      : `Index ${seg.avg_churn_risk_pct.toFixed(0)}/100`
                  }
                  tone={
                    seg.avg_churn_risk_pct >= 65
                      ? 'critical'
                      : seg.avg_churn_risk_pct >= 40
                        ? 'warning'
                        : 'success'
                  }
                />
              </div>
              <div className="text-xs font-bold text-slate-900 dark:text-slate-100 mt-2.5">
                {seg.segment}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 flex justify-between font-mono">
                <span>{seg.customers.toLocaleString()} accts</span>
                <span>
                  {overview.has_ground_truth
                    ? `${formatMoney(seg.avg_monthly_bill)}/mo`
                    : formatMoney(Math.round(seg.avg_total_spend || seg.avg_monthly_bill))}
                </span>
              </div>
            </InteractiveCard>
          );
        })}
      </section>

      {/* PCA Cluster Map & Survival Curves */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <InteractiveCard className="p-5 sm:p-6">
          <div className="flex items-center justify-between mb-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-50">
                PCA Behavioral Segment Map
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {selectedSegment
                  ? `Highlighting: ${selectedSegment} (click card again to reset)`
                  : 'Click a segment card above to isolate its cluster'}
              </p>
            </div>
            {anomalies && anomalies.total_anomalies > 0 && (
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-600 dark:text-amber-400">
                <AlertTriangle className="w-3.5 h-3.5" /> {anomalies.total_anomalies} outliers
              </span>
            )}
          </div>
          <EChartBox option={clusterOption} height={290} />
        </InteractiveCard>

        <InteractiveCard className="p-5 sm:p-6">
          <div className="mb-3">
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-50">
              Kaplan-Meier Retention Survival Curves
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Estimated share of customers remaining active over tenure months
            </p>
          </div>
          {survival?.available === false || Object.keys(survival?.curves || {}).length === 0 ? (
            <div className="h-[260px] flex items-center justify-center text-center px-6 text-xs text-slate-500 dark:text-slate-400 border border-dashed border-slate-200 dark:border-slate-800 rounded-xl">
              {overview.dataset_profile?.unavailable_capabilities?.survival_analysis ||
                'Survival curves require both a tenure/duration column and a labeled churn target.'}
            </div>
          ) : (
            <EChartBox option={survivalOption} height={290} />
          )}
        </InteractiveCard>
      </div>

      {/* Segment Drivers */}
      <InteractiveCard className="p-5 sm:p-6" hoverable={false}>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-50">
              Customer Attribute Distribution &amp; Behaviour Analysis
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {overview.has_ground_truth
                ? 'Churn concentration and share of customers across attributes'
                : 'Share of customers (totals ~100%) and average historical spend per attribute'}
            </p>
          </div>
          <div className="flex flex-wrap gap-1 bg-slate-100 dark:bg-slate-800 p-1 rounded-xl">
            {driverTabs.map((t) => {
              const active = activeTabKey === t.key;
              return (
                <button
                  key={t.key}
                  type="button"
                  onClick={() => setDriverTab(t.key)}
                  className={`relative px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
                    active ? 'text-slate-900 dark:text-white' : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="driverSubTab"
                      className="absolute inset-0 rounded-lg bg-white dark:bg-slate-900 shadow-xs"
                    />
                  )}
                  <span className="relative z-10">{t.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {activeDrivers.map((d) => {
            const pct = overview.has_ground_truth
              ? (d.churn_rate > 1 ? d.churn_rate : d.churn_rate * 100)
              : (d.share_pct ?? 0);
            return (
              <div
                key={d.name}
                className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 bg-slate-50/70 dark:bg-slate-950/40"
              >
                <div className="flex justify-between items-center text-xs font-semibold">
                  <span className="text-slate-800 dark:text-slate-200">{d.name}</span>
                  <span
                    className={`font-mono ${
                      overview.has_ground_truth
                        ? 'text-rose-600 dark:text-rose-400'
                        : 'text-indigo-600 dark:text-indigo-400'
                    }`}
                  >
                    {pct.toFixed(1)}%{overview.has_ground_truth ? '' : ' share'}
                  </span>
                </div>
                <div className="h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 mt-2 overflow-hidden">
                  <motion.div
                    initial={{ width: 0 }}
                    animate={{ width: `${Math.min(100, Math.max(0, pct))}%` }}
                    className="h-full rounded-full bg-indigo-600"
                  />
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1.5 flex justify-between gap-2">
                  <span>{d.count.toLocaleString()} accounts</span>
                  {!overview.has_ground_truth && (d.avg_spend ?? 0) > 0 && (
                    <span className="font-mono">Avg {formatMoney(Math.round(d.avg_spend || 0))}</span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </InteractiveCard>
    </div>
  );
}
