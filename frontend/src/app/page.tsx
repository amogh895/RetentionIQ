'use client';

import React, { useEffect, useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import {
  Award,
  BarChart2,
  Bot,
  Compass,
  Database,
  DollarSign,
  Layers,
  Loader2,
  LogOut,
  Megaphone,
  Moon,
  ServerCrash,
  Sparkles,
  Sun,
  Users,
} from 'lucide-react';
import { api, getStoredToken, setSessionExpiredHandler, setStoredToken } from '@/lib/api';
import type { AuthUser, CustomerRecord, OverviewResponse } from '@/lib/types';
import ErrorBoundary from '@/components/ErrorBoundary';
import AuthGate from '@/components/AuthGate';
import { ThemeProvider, useTheme } from '@/components/ui/ThemeContext';
import { CurrencyProvider } from '@/components/ui/CurrencyContext';
import { ToastProvider, useToast } from '@/components/ui/ToastContext';
import { ProcessingProvider, useProcessing } from '@/components/ui/ProcessingContext';
import { DashboardSkeleton } from '@/components/ui/SkeletonLoader';
import StatusIndicator from '@/components/ui/StatusIndicator';
import BusinessOverviewModule from '@/components/BusinessOverviewModule';
import CustomerIntelligenceModule from '@/components/CustomerIntelligenceModule';
import RetentionAnalyticsModule from '@/components/RetentionAnalyticsModule';
import PredictiveIntelligenceModule from '@/components/PredictiveIntelligenceModule';
import RevenueClvModule from '@/components/RevenueClvModule';
import CampaignsModule from '@/components/CampaignsModule';
import AiAutomationModule from '@/components/AiAutomationModule';
import DataSourcesModule from '@/components/DataSourcesModule';

const MODULES = [
  { id: 'overview', label: 'Business Overview', icon: BarChart2, roles: ['admin', 'manager', 'analyst', 'viewer'] },
  { id: 'customers', label: 'Customer Intelligence', icon: Users, roles: ['admin', 'manager', 'analyst', 'viewer'] },
  { id: 'analytics', label: 'Retention Analytics', icon: Compass, roles: ['admin', 'manager', 'analyst', 'viewer'] },
  { id: 'predict', label: 'Predictive Intelligence', icon: Sparkles, roles: ['admin', 'manager', 'analyst', 'viewer'] },
  { id: 'revenue', label: 'Revenue & CLV', icon: DollarSign, roles: ['admin', 'manager', 'analyst', 'viewer'] },
  { id: 'campaigns', label: 'Retention Campaigns', icon: Megaphone, roles: ['admin', 'manager', 'analyst'] },
  { id: 'automation', label: 'AI Automation', icon: Bot, roles: ['admin', 'manager', 'analyst'] },
  { id: 'data', label: 'Data Sources & MLOps', icon: Database, roles: ['admin', 'manager', 'analyst'] },
] as const;

function RetentionIQWorkspace() {
  const { isDark, toggleTheme } = useTheme();
  const { notify } = useToast();
  const { runProcess } = useProcessing();

  const [user, setUser] = useState<AuthUser | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [sessionMessage, setSessionMessage] = useState('');

  const [activeTab, setActiveTab] = useState<string>('overview');
  const [overview, setOverview] = useState<OverviewResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [seededCustomer, setSeededCustomer] = useState<CustomerRecord | null>(null);

  useEffect(() => {
    setSessionExpiredHandler(() => {
      setUser(null);
      setOverview(null);
      setSessionMessage('Your session expired. Please sign in again.');
    });

    async function checkSession() {
      const tok = getStoredToken();
      if (!tok) {
        setAuthChecked(true);
        return;
      }
      try {
        const me = await api.me();
        setUser(me.user);
      } catch {
        setStoredToken(null);
      } finally {
        setAuthChecked(true);
      }
    }
    checkSession();
  }, []);

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    async function loadData() {
      setLoading(true);
      setError('');
      try {
        const ov = await api.overview();
        if (!cancelled) setOverview(ov);
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Unable to load organization workspace.');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    loadData();
    return () => {
      cancelled = true;
    };
  }, [user]);

  const handleLogout = () => {
    setStoredToken(null);
    setUser(null);
    setOverview(null);
    setSessionMessage('');
  };

  if (!authChecked) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950 text-slate-500 gap-2 text-sm">
        <Loader2 className="w-5 h-5 animate-spin text-indigo-600" /> Checking workspace session...
      </div>
    );
  }

  if (!user) {
    return (
      <AuthGate
        sessionMessage={sessionMessage}
        onAuthenticated={(u) => {
          setSessionMessage('');
          setUser(u);
          setActiveTab('overview');
        }}
      />
    );
  }

  const handleInspectCustomer = (cust: CustomerRecord) => {
    setSeededCustomer(cust);
    setActiveTab('predict');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleTriggerAgent = async (customerId: string) => {
    await runProcess({
      title: `Generating AI Retention Strategy (${customerId})`,
      description:
        'RetentionIQ LangGraph agents are analysing customer risk drivers, recommending an offer, and drafting a human-approved retention message.',
      completionTitle: `AI Retention Workflow Ready for ${customerId}`,
      actionLabel: 'Review & Approve Workflow',
      stages: [
        'Loading customer risk & SHAP drivers',
        'Evaluating retention intervention strategy',
        'Drafting personalized outreach message',
        'Queuing human-in-the-loop approval',
      ],
      task: async ({ setStage }) => {
        setStage(0, 'Sending customer context to LangGraph agent pipeline...');
        const wf = await api.generateWorkflow(customerId);
        setStage(3, 'Workflow persisted for manager review.');
        return {
          result: wf,
          summaryMetrics: [
            { label: 'Customer ID', value: wf.customer_id },
            { label: 'Segment', value: wf.segment_name },
            { label: 'Risk Score', value: `${wf.risk_score_pct.toFixed(1)}%` },
            { label: 'Status', value: 'Pending Approval' },
          ],
        };
      },
      onSuccess: () => {
        notify(`AI workflow queued for ${customerId}`, 'success');
        setActiveTab('automation');
        window.scrollTo({ top: 0, behavior: 'smooth' });
      },
    });
  };

  const visibleModules = MODULES.filter((m) => (m.roles as readonly string[]).includes(user.role));
  const hasData = Boolean(overview && overview.has_data !== false && overview.sample_size_total > 0);
  const activeModel = hasData ? overview?.best_model || 'Deep Learning (PyTorch)' : 'Awaiting Dataset';
  const segmentNames = (overview?.analytics?.segments || []).map((s) => s.segment);

  return (
    <CurrencyProvider currency={overview?.currency}>
    <div className="min-h-screen flex flex-col bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      <header className="sticky top-0 z-30 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-b border-slate-200 dark:border-slate-800">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-center gap-3 flex-wrap">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-lg bg-indigo-600 text-white flex items-center justify-center shadow-xs">
                <Layers className="w-4 h-4" />
              </div>
              <div>
                <div className="text-sm font-bold tracking-tight leading-none">RetentionIQ</div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  {user.org_name} &bull; {user.role.toUpperCase()}
                </div>
              </div>
            </div>

            {overview && (
              <div className="flex items-center gap-2 flex-wrap">
                <StatusIndicator
                  label={
                    hasData
                      ? `${overview.industry} • ${overview.sample_size_total.toLocaleString()} Accounts`
                      : `${overview.industry} • Awaiting Dataset`
                  }
                  tone={hasData ? 'success' : 'warning'}
                  pulse={hasData}
                />
                {(user.role === 'admin' || user.role === 'manager') ? (
                  <select
                    aria-label="Organization currency"
                    value={overview.currency?.code || 'USD'}
                    onChange={async (e) => {
                      const code = e.target.value;
                      try {
                        const updated = await api.updateOrgCurrency(code);
                        setOverview((prev) => (prev ? { ...prev, currency: updated } : prev));
                        notify(`Workspace currency set to ${updated.code} (${updated.symbol})`, 'success');
                      } catch (err) {
                        notify(err instanceof Error ? err.message : 'Could not update currency', 'error');
                      }
                    }}
                    className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1 text-[11px] font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                  >
                    {['INR', 'USD', 'EUR', 'GBP', 'AUD', 'CAD', 'SGD', 'AED', 'JPY'].map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                ) : (
                  <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    {overview.currency?.code || 'USD'}
                  </span>
                )}
              </div>
            )}
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {overview && (
              <div className="flex items-center gap-2 bg-slate-100 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700/80 rounded-lg px-3 py-1.5">
                <Award className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                  {activeModel} ({overview.best_model_accuracy_pct}%)
                </span>
              </div>
            )}

            <button
              type="button"
              onClick={toggleTheme}
              aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
              className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 transition cursor-pointer"
            >
              {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 transition cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" /> Sign Out
            </button>
          </div>
        </div>

        <nav aria-label="Primary modules" className="max-w-7xl mx-auto px-4 sm:px-6 flex overflow-x-auto gap-1">
          {visibleModules.map((mod) => {
            const Icon = mod.icon;
            const active = activeTab === mod.id;
            return (
              <button
                key={mod.id}
                type="button"
                onClick={() => setActiveTab(mod.id)}
                className={`relative flex items-center gap-1.5 px-3 py-2.5 text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                  active
                    ? 'text-indigo-600 dark:text-indigo-400'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {mod.label}
                {active && (
                  <motion.div
                    layoutId="activeModuleTab"
                    transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                    className="absolute bottom-0 left-1 right-1 h-0.5 rounded-full bg-indigo-600 dark:bg-indigo-400"
                  />
                )}
              </button>
            );
          })}
        </nav>
      </header>

      <main className="max-w-7xl w-full mx-auto px-4 sm:px-6 py-7 flex-1">
        {loading ? (
          <DashboardSkeleton />
        ) : error ? (
          <div className="bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 rounded-2xl p-6 text-rose-900 dark:text-rose-200 flex items-start gap-3">
            <ServerCrash className="w-6 h-6 text-rose-600 shrink-0 mt-0.5" />
            <div>
              <h3 className="font-bold text-sm">Connection Error</h3>
              <p className="text-xs mt-1">{error}</p>
            </div>
          </div>
        ) : overview ? (
          <AnimatePresence mode="wait">
            <motion.div
              key={!hasData && activeTab !== 'data' ? 'empty-onboarding' : activeTab}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.16 }}
            >
              {!hasData && activeTab !== 'data' ? (
                <div className="max-w-2xl mx-auto my-10 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center shadow-sm space-y-4">
                  <div className="w-12 h-12 rounded-2xl bg-indigo-50 dark:bg-indigo-950/70 text-indigo-600 dark:text-indigo-400 flex items-center justify-center mx-auto">
                    <Database className="w-6 h-6" />
                  </div>
                  <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                    No Customer Data Uploaded Yet for {user.org_name}
                  </h2>
                  <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 leading-relaxed">
                    RetentionIQ does not display fabricated numbers for new organizations. Upload your{' '}
                    <strong>{overview.industry}</strong> customer CSV in{' '}
                    <strong>Data Sources &amp; MLOps</strong> to generate real churn predictions,
                    behavioral segments, CLV exposure, and AI retention workflows.
                  </p>
                  <div className="pt-2 flex flex-wrap justify-center gap-3">
                    {user.role !== 'viewer' && (
                      <button
                        type="button"
                        onClick={() => setActiveTab('data')}
                        className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-xs font-semibold text-white transition cursor-pointer"
                      >
                        Upload Customer CSV
                      </button>
                    )}
                  </div>
                </div>
              ) : (
                <>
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
                  datasetProfile={overview.dataset_profile}
                  hasGroundTruth={overview.has_ground_truth}
                  userRole={user.role}
                  onInspectCustomer={handleInspectCustomer}
                  onTriggerAgent={handleTriggerAgent}
                />
              )}
              {activeTab === 'analytics' && <RetentionAnalyticsModule overview={overview} />}
              {activeTab === 'predict' && (
                <PredictiveIntelligenceModule
                  overview={overview}
                  activeModel={activeModel}
                  seededCustomer={seededCustomer}
                  onTriggerAgent={user.role !== 'viewer' ? handleTriggerAgent : undefined}
                />
              )}
              {activeTab === 'revenue' && (
                <RevenueClvModule overview={overview} activeModel={activeModel} />
              )}
              {activeTab === 'campaigns' && (
                <CampaignsModule segments={segmentNames} industry={overview.industry} />
              )}
              {activeTab === 'automation' && <AiAutomationModule userRole={user.role} />}
              {activeTab === 'data' && (
                <DataSourcesModule
                  overview={overview}
                  userRole={user.role}
                  onOverviewUpdate={(ov) => {
                    setOverview(ov);
                    notify(
                      `Updated ${ov.industry} workspace`,
                      'success',
                      `${ov.sample_size_total.toLocaleString()} customer records loaded.`
                    );
                  }}
                />
              )}
                </>
              )}
            </motion.div>
          </AnimatePresence>
        ) : null}
      </main>

      <footer className="border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 py-4 text-center text-xs text-slate-500 dark:text-slate-400">
        RetentionIQ Enterprise AI &bull; Workspace: <strong className="text-slate-700 dark:text-slate-200">{user.org_name}</strong> &bull; Champion: <strong className="text-slate-700 dark:text-slate-200">{activeModel}</strong>
      </footer>
    </div>
    </CurrencyProvider>
  );
}

export default function RetentionIQApp() {
  return (
    <ErrorBoundary>
      <MotionConfig reducedMotion="user">
        <ThemeProvider>
          <ToastProvider>
            <ProcessingProvider>
              <RetentionIQWorkspace />
            </ProcessingProvider>
          </ToastProvider>
        </ThemeProvider>
      </MotionConfig>
    </ErrorBoundary>
  );
}
