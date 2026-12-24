'use client';

import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Award,
  BarChart2,
  Bot,
  Compass,
  Database,
  DollarSign,
  Layers,
  Loader2,
  Megaphone,
  ServerCrash,
  Sparkles,
  Users,
} from 'lucide-react';
import { api } from '@/lib/api';
import type { CustomerRecord, OverviewResponse } from '@/lib/types';
import BusinessOverviewModule from '@/components/BusinessOverviewModule';
import CustomerIntelligenceModule from '@/components/CustomerIntelligenceModule';
import RetentionAnalyticsModule from '@/components/RetentionAnalyticsModule';
import PredictiveIntelligenceModule from '@/components/PredictiveIntelligenceModule';
import RevenueClvModule from '@/components/RevenueClvModule';
import CampaignsModule from '@/components/CampaignsModule';
import AiAutomationModule from '@/components/AiAutomationModule';
import DataSourcesModule from '@/components/DataSourcesModule';

const MODULES = [
  { id: 'overview', label: 'Business Overview', icon: BarChart2 },
  { id: 'customers', label: 'Customer Intelligence', icon: Users },
  { id: 'analytics', label: 'Retention Analytics', icon: Compass },
  { id: 'predict', label: 'Predictive Intelligence', icon: Sparkles },
  { id: 'revenue', label: 'Revenue & CLV', icon: DollarSign },
  { id: 'campaigns', label: 'Retention Campaigns', icon: Megaphone },
  { id: 'automation', label: 'AI Automation', icon: Bot },
  { id: 'data', label: 'Data Sources', icon: Database },
] as const;

export default function RetentionIQApp() {
  const [activeTab, setActiveTab] = useState<string>('overview');
  const [overview, setOverview] = useState<OverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [seededCustomer, setSeededCustomer] = useState<CustomerRecord | null>(null);
  const [toast, setToast] = useState('');

  useEffect(() => {
    async function init() {
      try {
        const ov = await api.overview();
        setOverview(ov);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to connect to RetentionIQ backend.');
      } finally {
        setLoading(false);
      }
    }
    init();
  }, []);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(''), 4000);
  };

  const handleInspectCustomer = (cust: CustomerRecord) => {
    setSeededCustomer(cust);
    setActiveTab('predict');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleTriggerAgent = async (customerId: string) => {
    await api.generateWorkflow(customerId);
    showToast(`AI agents generated a retention workflow for ${customerId}. Review it in AI Automation.`);
    setActiveTab('automation');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const activeModel = overview?.best_model || 'Deep Learning (PyTorch)';
  const segmentNames = (overview?.analytics?.segments || []).map((s) => s.segment);

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      {/* Header */}
      <header className="bg-gradient-to-r from-slate-950 via-indigo-950 to-slate-900 text-white border-b border-indigo-500/20 shadow-lg">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md text-[11px] font-bold uppercase tracking-wider bg-indigo-500/20 text-indigo-300 border border-indigo-400/30">
                <Layers className="w-3.5 h-3.5" /> RetentionIQ Enterprise
              </span>
              {overview && (
                <>
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-emerald-500/15 text-emerald-300 border border-emerald-400/30">
                    <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                    Live &bull; {overview.sample_size_total.toLocaleString()} Customers
                  </span>
                  <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-white/10 text-indigo-200 border border-white/15">
                    Industry: {overview.industry}
                  </span>
                </>
              )}
            </div>
            <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight mt-1.5">
              Enterprise AI Customer Retention &amp; Intelligence Platform
            </h1>
          </div>

          {overview && (
            <div className="flex items-center gap-2.5 bg-white/5 border border-white/15 rounded-xl px-3.5 py-2">
              <Award className="w-4 h-4 text-amber-400 shrink-0" />
              <div className="text-left leading-tight">
                <div className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold">
                  Auto-Selected Champion Engine
                </div>
                <div className="text-xs font-bold text-indigo-200">
                  {activeModel} ({overview.best_model_accuracy_pct}%)
                </div>
              </div>
            </div>
          )}
        </div>

        {/* 8 Enterprise Modules Nav */}
        <div className="max-w-7xl mx-auto px-4 sm:px-6 flex overflow-x-auto gap-1 pt-1">
          {MODULES.map((mod) => {
            const Icon = mod.icon;
            const active = activeTab === mod.id;
            return (
              <button
                key={mod.id}
                onClick={() => setActiveTab(mod.id)}
                className={`flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-semibold rounded-t-xl border-b-2 whitespace-nowrap transition cursor-pointer ${
                  active
                    ? 'bg-slate-50 text-indigo-700 border-indigo-600'
                    : 'text-slate-300 hover:text-white border-transparent hover:bg-white/5'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {mod.label}
              </button>
            );
          })}
        </div>
      </header>

      {/* Main Content */}
      <main className="max-w-7xl w-full mx-auto px-4 sm:px-6 py-7 flex-1">
        {toast && (
          <div className="mb-5 p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold">
            {toast}
          </div>
        )}

        {loading ? (
          <div className="flex flex-col items-center justify-center py-24 text-slate-500 gap-3">
            <Loader2 className="w-8 h-8 animate-spin text-indigo-600" />
            <p className="text-sm font-medium">
              Initializing Supervised ML, PyTorch Deep Learning, Segmentation &amp; LangGraph Agents...
            </p>
          </div>
        ) : error ? (
          <div className="bg-rose-50 border border-rose-200 rounded-2xl p-6 text-rose-900 flex items-start gap-3">
            <ServerCrash className="w-6 h-6 text-rose-600 shrink-0 mt-0.5" />
            <div>
              <h3 className="font-bold text-sm">Connection Error</h3>
              <p className="text-xs mt-1">{error}</p>
              <p className="text-xs text-rose-700 mt-2 font-mono">Run: python run_app.py</p>
            </div>
          </div>
        ) : overview ? (
          <AnimatePresence mode="wait">
            <motion.div
              key={activeTab}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.18 }}
            >
              {activeTab === 'overview' && (
                <BusinessOverviewModule
                  overview={overview}
                  activeModel={activeModel}
                  onNavigate={setActiveTab}
                />
              )}
              {activeTab === 'customers' && (
                <CustomerIntelligenceModule
                  activeModel={activeModel}
                  segments={segmentNames}
                  onInspectCustomer={handleInspectCustomer}
                  onTriggerAgent={handleTriggerAgent}
                />
              )}
              {activeTab === 'analytics' && <RetentionAnalyticsModule overview={overview} />}
              {activeTab === 'predict' && (
                <PredictiveIntelligenceModule
                  activeModel={activeModel}
                  seededCustomer={seededCustomer}
                  onTriggerAgent={handleTriggerAgent}
                />
              )}
              {activeTab === 'revenue' && (
                <RevenueClvModule overview={overview} activeModel={activeModel} />
              )}
              {activeTab === 'campaigns' && <CampaignsModule segments={segmentNames} />}
              {activeTab === 'automation' && <AiAutomationModule />}
              {activeTab === 'data' && (
                <DataSourcesModule
                  overview={overview}
                  onOverviewUpdate={(ov) => {
                    setOverview(ov);
                    showToast(`Loaded ${ov.industry} dataset (${ov.sample_size_total.toLocaleString()} records).`);
                  }}
                />
              )}
            </motion.div>
          </AnimatePresence>
        ) : null}
      </main>

      <footer className="border-t border-slate-200 bg-white py-5 text-center text-xs text-slate-500">
        RetentionIQ Enterprise AI &bull; Industry: <strong>{overview?.industry || 'Telecom'}</strong> &bull; Champion Engine: <strong>{activeModel}</strong>
      </footer>
    </div>
  );
}
