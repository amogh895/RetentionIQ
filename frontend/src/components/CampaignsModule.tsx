'use client';

import React, { useEffect, useState } from 'react';
import { CheckCircle2, Loader2, Megaphone, PlusCircle } from 'lucide-react';
import { api } from '@/lib/api';
import type { CampaignItem } from '@/lib/types';

export default function CampaignsModule({ segments }: { segments: string[] }) {
  const [campaigns, setCampaigns] = useState<CampaignItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);

  const [name, setName] = useState('');
  const [targetSegment, setTargetSegment] = useState('All High Risk');
  const [offerType, setOfferType] = useState('15% Annual Plan Upgrade Discount');
  const [budget, setBudget] = useState(2500);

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
    setCreating(true);
    try {
      await api.createCampaign({ name: name.trim(), target_segment: targetSegment, offer_type: offerType, budget });
      setName('');
      await loadCampaigns();
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Create Campaign Form */}
      <section className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm">
        <div className="pb-4 border-b border-slate-100">
          <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
            <Megaphone className="w-5 h-5 text-indigo-600" />
            Plan a Retention Campaign
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Target a customer segment, assign an incentive offer, and calculate projected ROI automatically from current customer risk scores.
          </p>
        </div>

        <form onSubmit={handleCreate} className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end mt-4 text-xs">
          <div className="md:col-span-3">
            <label className="font-semibold text-slate-700 block mb-1">Campaign Name</label>
            <input
              type="text"
              required
              placeholder="e.g., Q4 Renewal Boost"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 bg-slate-50"
            />
          </div>

          <div className="md:col-span-3">
            <label className="font-semibold text-slate-700 block mb-1">Target Segment</label>
            <select
              value={targetSegment}
              onChange={(e) => setTargetSegment(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 bg-white"
            >
              <option value="All High Risk">All High Risk (45%+)</option>
              {segments.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-3">
            <label className="font-semibold text-slate-700 block mb-1">Offer Incentive</label>
            <input
              type="text"
              required
              value={offerType}
              onChange={(e) => setOfferType(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 bg-slate-50"
            />
          </div>

          <div className="md:col-span-1">
            <label className="font-semibold text-slate-700 block mb-1">Budget ($)</label>
            <input
              type="number"
              min={100}
              step={100}
              value={budget}
              onChange={(e) => setBudget(Number(e.target.value))}
              className="w-full rounded-xl border border-slate-300 px-2.5 py-2 font-mono bg-slate-50"
            />
          </div>

          <div className="md:col-span-2">
            <button
              type="submit"
              disabled={creating}
              className="w-full py-2.5 px-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-semibold flex items-center justify-center gap-1.5 transition cursor-pointer"
            >
              {creating ? <Loader2 className="w-4 h-4 animate-spin" /> : <PlusCircle className="w-4 h-4" />}
              Launch Campaign
            </button>
          </div>
        </form>
      </section>

      {/* Campaign List */}
      <section className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm">
        <div className="flex items-center justify-between pb-4 border-b border-slate-100">
          <h3 className="text-base font-bold text-slate-900">Active &amp; Planned Retention Campaigns</h3>
          {loading && <Loader2 className="w-4 h-4 text-indigo-600 animate-spin" />}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-4">
          {campaigns.map((c) => (
            <div key={c.id} className="p-5 rounded-2xl border border-slate-200 bg-slate-50/70 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h4 className="font-bold text-sm text-slate-900">{c.name}</h4>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Target: <strong>{c.target_segment}</strong> &bull; Offer: {c.offer_type}
                  </p>
                </div>
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800">
                  <CheckCircle2 className="w-3 h-3" /> {c.status}
                </span>
              </div>

              <div className="grid grid-cols-4 gap-2 pt-2 border-t border-slate-200 text-xs">
                <div>
                  <div className="text-slate-400">Customers</div>
                  <div className="font-mono font-bold text-slate-900">{c.target_count}</div>
                </div>
                <div>
                  <div className="text-slate-400">Budget</div>
                  <div className="font-mono font-bold text-slate-800">${c.budget.toLocaleString()}</div>
                </div>
                <div>
                  <div className="text-slate-400">Est. Saved</div>
                  <div className="font-mono font-bold text-emerald-700">
                    ${Math.round(c.projected_savings).toLocaleString()}
                  </div>
                </div>
                <div>
                  <div className="text-slate-400">Proj. ROI</div>
                  <div className="font-mono font-bold text-indigo-700">+{c.roi_pct}%</div>
                </div>
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
