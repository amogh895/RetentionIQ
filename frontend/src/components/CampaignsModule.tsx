'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Megaphone, PlusCircle, Sparkles } from 'lucide-react';
import type { EChartsOption } from 'echarts';
import EChartBox from './EChartBox';
import InteractiveCard from './ui/InteractiveCard';
import StatusIndicator from './ui/StatusIndicator';
import { useProcessing } from './ui/ProcessingContext';
import { useToast } from './ui/ToastContext';
import { useCurrency } from './ui/CurrencyContext';
import { api } from '@/lib/api';
import type { CampaignItem } from '@/lib/types';

const OFFER_PRESETS: Record<string, string[]> = {
  'E-commerce': [
    'Purchase Win-Back Voucher',
    'Cart Recovery Free Shipping',
    'VIP Loyalty Reward',
    'New Collection Early Access',
    'Repeat-Purchase Bundle Incentive',
  ],
  EdTech: [
    'Course Completion Incentive',
    '1-on-1 Mentor Check-In',
    'Flexible Study Pause Option',
    'Certification Voucher',
  ],
  Banking: [
    'Relationship Manager Portfolio Review',
    'Loyalty Fee Waiver Benefit',
    'Cashback Tier Upgrade Offer',
  ],
  SaaS: [
    'Customer Success Adoption Review',
    'Annual Seat-Lock Discount',
    'Priority Onboarding Session',
  ],
  Telecom: [
    '15% Annual Plan Upgrade Discount',
    'Autopay Loyalty Credit',
    '3-Month Priority Support Trial',
  ],
};

export default function CampaignsModule({
  segments,
  industry = 'Unknown',
}: {
  segments: string[];
  industry?: string;
}) {
  const { runProcess } = useProcessing();
  const { notify } = useToast();
  const { symbol, formatMoney } = useCurrency();
  const [campaigns, setCampaigns] = useState<CampaignItem[]>([]);
  const [loading, setLoading] = useState(true);

  const presets = OFFER_PRESETS[industry] || OFFER_PRESETS['E-commerce'];
  const [name, setName] = useState('');
  const [targetSegment, setTargetSegment] = useState('All High Risk');
  const [offerType, setOfferType] = useState(presets[0]);
  const [budget, setBudget] = useState(2500);

  useEffect(() => {
    setOfferType((prev) => (presets.includes(prev) ? prev : presets[0]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [industry]);

  const loadCampaigns = async () => {
    setLoading(true);
    try {
      const list = await api.campaigns();
      setCampaigns(list);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadCampaigns();
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    const trimmed = name.trim();
    await runProcess({
      title: `Preparing Retention Campaign: ${trimmed}`,
      description:
        'Scoring eligible accounts in the target segment and estimating projected ROI.',
      completionTitle: 'Retention Campaign Ready',
      actionLabel: 'View Campaign',
      stages: [
        'Selecting eligible segment cohort',
        'Estimating projected saves & ROI',
        'Persisting campaign record',
      ],
      task: async ({ setStage }) => {
        setStage(0, `Filtering accounts for ${targetSegment}...`);
        const created = await api.createCampaign({
          name: trimmed,
          target_segment: targetSegment,
          offer_type: offerType,
          budget,
        });
        setStage(2, 'Refreshing campaign portfolio...');
        await loadCampaigns();
        setName('');
        return {
          result: created,
          summaryMetrics: [
            { label: 'Target Size', value: created.target_count.toLocaleString() },
            { label: 'Projected Savings', value: formatMoney(Math.round(created.projected_savings)) },
            { label: 'Budget', value: formatMoney(created.budget) },
            { label: 'Projected ROI', value: `${created.roi_pct.toFixed(0)}%` },
          ],
        };
      },
      onSuccess: () => {
        notify(`Campaign "${trimmed}" launched`, 'success');
      },
    });
  };

  const roiOption: EChartsOption = useMemo(() => {
    return {
      tooltip: { trigger: 'axis' },
      grid: { left: 48, right: 18, top: 20, bottom: 42 },
      xAxis: {
        type: 'category',
        data: campaigns.map((c) => c.name),
        axisLabel: { fontSize: 10 },
      },
      yAxis: {
        type: 'value',
        axisLabel: { formatter: '{value}%' },
      },
      series: [
        {
          name: 'Projected ROI %',
          type: 'bar',
          barWidth: '42%',
          data: campaigns.map((c) => Math.round(c.roi_pct)),
          itemStyle: { color: '#059669', borderRadius: [6, 6, 0, 0] },
        },
      ],
    };
  }, [campaigns]);

  const segmentOptions = ['All High Risk', ...segments];

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Campaign Builder */}
        <InteractiveCard className="lg:col-span-7 p-5 sm:p-6" hoverable={false}>
          <div className="pb-4 border-b border-slate-100 dark:border-slate-800">
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-50 flex items-center gap-2">
              <Megaphone className="w-4 h-4 text-indigo-600" />
              Campaign Builder
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Select a target segment, configure an incentive, and calculate projected ROI from live customer scores.
            </p>
          </div>

          <form onSubmit={handleCreate} className="space-y-4 mt-4 text-xs">
            <div>
              <label className="font-semibold text-slate-700 dark:text-slate-300 block mb-1.5">
                Target Segment
              </label>
              <div className="flex flex-wrap gap-2">
                {segmentOptions.map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => setTargetSegment(s)}
                    className={`px-3 py-1.5 rounded-lg border font-semibold transition cursor-pointer ${
                      targetSegment === s
                        ? 'bg-indigo-600 text-white border-indigo-600'
                        : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-300 hover:border-indigo-400'
                    }`}
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="font-semibold text-slate-700 dark:text-slate-300 block mb-1">
                  Campaign Name
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g., Q4 Renewal Boost"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2"
                />
              </div>
              <div>
                <label className="font-semibold text-slate-700 dark:text-slate-300 block mb-1">
                  Budget ({symbol})
                </label>
                <input
                  type="number"
                  min={100}
                  step={100}
                  value={budget}
                  onChange={(e) => setBudget(Number(e.target.value))}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 font-mono"
                />
              </div>
            </div>

            <div>
              <label className="font-semibold text-slate-700 dark:text-slate-300 block mb-1.5">
                Offer Incentive ({industry} Templates)
              </label>
              <div className="flex flex-wrap gap-1.5 mb-2">
                {presets.map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setOfferType(p)}
                    className={`px-2.5 py-1 rounded-lg border text-[11px] font-medium transition cursor-pointer ${
                      offerType === p
                        ? 'bg-indigo-50 dark:bg-indigo-950/60 border-indigo-400 text-indigo-700 dark:text-indigo-300'
                        : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:border-slate-400'
                    }`}
                  >
                    {p}
                  </button>
                ))}
              </div>
              <input
                type="text"
                required
                value={offerType}
                onChange={(e) => setOfferType(e.target.value)}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2"
              />
            </div>

            <button
              type="submit"
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-semibold transition cursor-pointer"
            >
              <PlusCircle className="w-4 h-4" /> Launch Retention Campaign
            </button>
          </form>
        </InteractiveCard>

        {/* Live Campaign Preview */}
        <InteractiveCard className="lg:col-span-5 p-5 sm:p-6 flex flex-col justify-between" hoverable={false}>
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Campaign Preview
              </span>
              <StatusIndicator label="Ready to Launch" tone="info" />
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-4 space-y-2.5 text-xs">
              <div className="font-bold text-sm text-slate-900 dark:text-white">
                {name.trim() || 'Untitled Retention Campaign'}
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Audience</span>
                <span className="font-semibold">{targetSegment}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Incentive</span>
                <span className="font-semibold text-right max-w-[60%]">{offerType}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Allocated Budget</span>
                <span className="font-mono font-bold">{formatMoney(budget)}</span>
              </div>
            </div>
          </div>

          <div className="mt-4 pt-4 border-t border-slate-100 dark:border-slate-800 text-xs text-slate-500 flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-indigo-500 shrink-0" />
            <span>ROI and target size are calculated from live organization customer scores upon launch.</span>
          </div>
        </InteractiveCard>
      </div>

      {/* ROI Visualization + Portfolio Table */}
      {campaigns.length > 0 && (
        <InteractiveCard className="p-5 sm:p-6" hoverable={false}>
          <h3 className="text-sm font-bold text-slate-900 dark:text-slate-50 mb-3">
            Campaign ROI Comparison
          </h3>
          <EChartBox option={roiOption} height={220} />
        </InteractiveCard>
      )}

      <InteractiveCard className="p-5 sm:p-6" hoverable={false}>
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-sm font-bold text-slate-900 dark:text-slate-50">
            Active &amp; Planned Campaigns ({campaigns.length})
          </h3>
          {loading && <span className="text-xs text-slate-400">Refreshing...</span>}
        </div>
        {campaigns.length === 0 ? (
          <div className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
            No campaigns created yet. Use the builder above to launch your first retention campaign.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {campaigns.map((c) => (
              <InteractiveCard key={c.id} className="p-4 space-y-2.5 text-xs">
                <div className="flex items-start justify-between gap-2">
                  <div className="font-bold text-sm text-slate-900 dark:text-white">{c.name}</div>
                  <StatusIndicator label={c.status} tone="success" />
                </div>
                <div className="text-slate-500 dark:text-slate-400">{c.target_segment}</div>
                <div className="text-slate-700 dark:text-slate-300 font-medium">{c.offer_type}</div>
                <div className="pt-2 border-t border-slate-100 dark:border-slate-800 grid grid-cols-3 gap-2 font-mono">
                  <div>
                    <div className="text-[10px] text-slate-400">Target</div>
                    <div className="font-bold">{c.target_count}</div>
                  </div>
                  <div>
                    <div className="text-[10px] text-slate-400">Savings</div>
                    <div className="font-bold text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
                      <CheckCircle2 className="w-3 h-3" /> {formatMoney(Math.round(c.projected_savings))}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] text-slate-400">ROI</div>
                    <div className="font-bold text-indigo-600 dark:text-indigo-400">
                      {c.roi_pct.toFixed(0)}%
                    </div>
                  </div>
                </div>
              </InteractiveCard>
            ))}
          </div>
        )}
      </InteractiveCard>
    </div>
  );
}
