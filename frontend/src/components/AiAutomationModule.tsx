'use client';

import React, { useEffect, useState } from 'react';
import { Bot, CheckCircle2, Loader2, Send, ThumbsDown, ThumbsUp, Webhook, XCircle } from 'lucide-react';
import { api } from '@/lib/api';
import type { IntegrationEventItem, WorkflowItem } from '@/lib/types';
import AnimatedKpi from './ui/AnimatedKpi';
import InteractiveCard from './ui/InteractiveCard';
import StatusIndicator from './ui/StatusIndicator';
import { useProcessing } from './ui/ProcessingContext';
import { useToast } from './ui/ToastContext';

export default function AiAutomationModule({ userRole = 'admin' }: { userRole?: string }) {
  const { runProcess } = useProcessing();
  const { notify } = useToast();

  const [stats, setStats] = useState({
    total: 0,
    pending_approval: 0,
    approved_executed: 0,
    approved_real_dispatched: 0,
    approved_mock_simulated: 0,
    retained_outcomes: 0,
    churned_outcomes: 0,
    retention_success_rate_pct: 0,
  });
  const [archivedCount, setArchivedCount] = useState(0);
  const [showArchived, setShowArchived] = useState(false);
  const [evidenceDrafts, setEvidenceDrafts] = useState<Record<number, { evidence: string; source: string }>>({});
  const [workflows, setWorkflows] = useState<WorkflowItem[]>([]);
  const [integrationEvents, setIntegrationEvents] = useState<IntegrationEventItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [edits, setEdits] = useState<Record<number, { subject: string; message: string }>>({});

  const canApprove = userRole === 'admin' || userRole === 'manager';

  const loadWorkflows = async (includeArchived = showArchived) => {
    setLoading(true);
    try {
      const [res, evs] = await Promise.all([api.workflows(includeArchived), api.integrationEvents()]);
      setStats({
        total: res.stats.total,
        pending_approval: res.stats.pending_approval,
        approved_executed: res.stats.approved_executed,
        approved_real_dispatched: res.stats.approved_real_dispatched || 0,
        approved_mock_simulated: res.stats.approved_mock_simulated || 0,
        retained_outcomes: res.stats.retained_outcomes,
        churned_outcomes: res.stats.churned_outcomes,
        retention_success_rate_pct: res.stats.retention_success_rate_pct,
      });
      setArchivedCount(res.archived_count || 0);
      setWorkflows(res.items);
      setIntegrationEvents(evs);
      const map: Record<number, { subject: string; message: string }> = {};
      res.items.forEach((w) => {
        map[w.id] = { subject: w.draft_subject, message: w.draft_message };
      });
      setEdits(map);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadWorkflows(showArchived);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showArchived]);

  const handleDecision = async (w: WorkflowItem, decision: 'approve' | 'reject') => {
    const ed = edits[w.id];
    if (decision === 'approve') {
      await runProcess({
        title: `Executing Approved Retention Workflow (${w.customer_id})`,
        description:
          'Dispatching signed webhooks to CRM, Email, and n8n automation connectors.',
        completionTitle: `Workflow Executed for ${w.customer_id}`,
        actionLabel: 'Back to Automation Queue',
        stages: [
          'Validating manager approval & idempotency key',
          'Dispatching CRM task & customer record update',
          'Dispatching Email & n8n automation webhook',
          'Recording integration audit trail',
        ],
        task: async ({ setStage }) => {
          setStage(0, 'Recording manager decision...');
          const updated = await api.decideWorkflow(w.id, 'approve', ed?.subject, ed?.message);
          setStage(3, 'Refreshing workflow & integration history...');
          await loadWorkflows();
          return {
            result: updated,
            summaryMetrics: [
              { label: 'Customer', value: w.customer_id },
              { label: 'Status', value: updated.status },
              { label: 'Delivery', value: updated.n8n_delivery || 'dispatched' },
              { label: 'Risk Score', value: `${w.risk_score_pct.toFixed(1)}%` },
            ],
          };
        },
        onSuccess: () => notify(`Workflow approved & executed for ${w.customer_id}`, 'success'),
      });
      return;
    }

    setBusyId(w.id);
    try {
      await api.decideWorkflow(w.id, 'reject', ed?.subject, ed?.message);
      await loadWorkflows();
      notify(`Workflow rejected for ${w.customer_id}`, 'info');
    } finally {
      setBusyId(null);
    }
  };

  const handleOutcome = async (id: number, outcome: 'retained' | 'churned') => {
    const draft = evidenceDrafts[id] || { evidence: '', source: '' };
    if (!draft.evidence.trim()) {
      notify('Please enter brief outcome evidence before marking retained/churned.', 'info');
      return;
    }
    setBusyId(id);
    try {
      await api.updateWorkflowOutcome(
        id,
        outcome,
        draft.evidence.trim(),
        draft.source.trim() || 'manual_manager_verification'
      );
      await loadWorkflows();
      notify(`Outcome recorded as ${outcome} with evidence`, outcome === 'retained' ? 'success' : 'info');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <AnimatedKpi
          label="Awaiting Approval"
          value={stats.pending_approval}
          subtitle="Human-in-the-Loop queue"
          badgeText="Review"
          badgeTone="amber"
          icon={Bot}
        />
        <AnimatedKpi
          label="Approved Workflows"
          value={stats.approved_executed}
          subtitle={`${stats.approved_real_dispatched} real • ${stats.approved_mock_simulated} simulated (mock)`}
          badgeText={stats.approved_real_dispatched > 0 ? 'Dispatched' : 'Mock Only'}
          badgeTone={stats.approved_real_dispatched > 0 ? 'indigo' : 'amber'}
          icon={Send}
        />
        <AnimatedKpi
          label="Verified Saves"
          value={stats.retained_outcomes}
          subtitle="Customers retained post-outreach"
          badgeText="Retained"
          badgeTone="emerald"
          icon={CheckCircle2}
        />
        <AnimatedKpi
          label="Save Success Rate"
          value={stats.retention_success_rate_pct}
          format={(v) => `${v.toFixed(1)}%`}
          subtitle="Closed-loop outcome tracking"
          badgeText="ROI"
          badgeTone="slate"
          icon={Webhook}
        />
      </section>

      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-50 flex items-center gap-2">
              <Bot className="w-4 h-4 text-indigo-600" />
              LangGraph AI Retention Workflows &amp; Human Approval Queue
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Review agent reasoning, edit outreach copy, and approve before any external action runs.
            </p>
          </div>
          <div className="flex items-center gap-3">
            {archivedCount > 0 && (
              <button
                type="button"
                onClick={() => setShowArchived((v) => !v)}
                className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-slate-600 dark:text-slate-300 cursor-pointer"
              >
                {showArchived ? 'Hide' : 'Show'} {archivedCount} from previous dataset(s)
              </button>
            )}
            {loading && <Loader2 className="w-4 h-4 text-indigo-600 animate-spin" />}
          </div>
        </div>

        {workflows.map((w) => {
          const isPending = w.status === 'pending_approval';
          const isApproved = w.status === 'approved_executed' || w.status === 'approved_simulated';
          const isSimulated = w.status === 'approved_simulated' || w.is_mock_execution;
          const isHeuristic = w.score_type === 'behavioral_priority_index_heuristic';
          const busy = busyId === w.id;
          const ed = edits[w.id] || { subject: w.draft_subject, message: w.draft_message };
          const evDraft = evidenceDrafts[w.id] || { evidence: '', source: '' };

          return (
            <InteractiveCard key={w.id} className="p-5 sm:p-6 space-y-4" hoverable={false}>
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-3">
                <div className="flex flex-wrap items-center gap-2.5">
                  <span className="font-mono font-bold text-sm text-slate-900 dark:text-white">
                    {w.customer_id}
                  </span>
                  <StatusIndicator
                    label={w.segment_name}
                    tone={w.risk_score_pct >= 65 ? 'critical' : 'warning'}
                  />
                  <span className="text-xs font-mono text-slate-500">
                    {isHeuristic
                      ? `Behavioral Risk: ${w.risk_score_pct.toFixed(0)}/100 (heuristic)`
                      : `${w.risk_score_pct.toFixed(1)}% churn risk (ML)`}
                  </span>
                  {w.dataset_id && (
                    <span className="text-[10px] font-mono text-slate-400">
                      ds:{w.dataset_id.slice(0, 8)}
                    </span>
                  )}
                </div>

                <StatusIndicator
                  label={
                    isPending
                      ? 'awaiting approval'
                      : isSimulated
                        ? 'approved (mock simulated)'
                        : isApproved
                          ? 'approved & dispatched'
                          : w.status.replace('_', ' ')
                  }
                  tone={isPending ? 'warning' : isSimulated ? 'info' : isApproved ? 'success' : 'neutral'}
                  pulse={isPending}
                />
              </div>

              {/* 5-Node Agent Trace */}
              <div className="flex flex-wrap gap-2 text-[11px]">
                {(w.agent_trace || []).map((step, i) => (
                  <div
                    key={`${w.id}-${i}`}
                    className="px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700/70 flex items-center gap-1.5"
                  >
                    <CheckCircle2 className="w-3 h-3 text-emerald-500 shrink-0" />
                    <span className="text-slate-600 dark:text-slate-300">{step}</span>
                  </div>
                ))}
              </div>

              {/* Strategy & Editable Communication Preview */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 text-xs">
                <div className="lg:col-span-4 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 p-3.5 space-y-2">
                  <div className="font-bold text-slate-800 dark:text-slate-200">
                    Recommended Strategy
                  </div>
                  <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                    {w.recommended_strategy}
                  </p>
                  <div className="pt-2 border-t border-slate-200 dark:border-slate-800 text-[11px] text-slate-500">
                    Risk summary: {w.risk_summary}
                  </div>
                </div>

                <div className="lg:col-span-8 space-y-2.5">
                  <div>
                    <label className="font-semibold text-slate-600 dark:text-slate-300 block mb-1">
                      Outreach Subject
                    </label>
                    <input
                      type="text"
                      disabled={!isPending || !canApprove}
                      value={ed.subject}
                      onChange={(e) =>
                        setEdits((p) => ({ ...p, [w.id]: { ...ed, subject: e.target.value } }))
                      }
                      className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 disabled:opacity-70"
                    />
                  </div>
                  <div>
                    <label className="font-semibold text-slate-600 dark:text-slate-300 block mb-1">
                      Personalized Message Body
                    </label>
                    <textarea
                      rows={3}
                      disabled={!isPending || !canApprove}
                      value={ed.message}
                      onChange={(e) =>
                        setEdits((p) => ({ ...p, [w.id]: { ...ed, message: e.target.value } }))
                      }
                      className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 disabled:opacity-70"
                    />
                  </div>
                </div>
              </div>

              {/* Actions */}
              <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
                <div className="text-[11px] text-slate-500 space-y-0.5">
                  <div>
                    Outcome:{' '}
                    <strong className="text-slate-800 dark:text-slate-200">
                      {w.outcome || 'pending'}
                    </strong>
                    {isSimulated && (
                      <span className="ml-2 text-amber-600 dark:text-amber-400">
                        (No real external message was sent — mock connector only)
                      </span>
                    )}
                  </div>
                  {w.outcome_evidence && (
                    <div className="text-[10px] text-slate-400">
                      Evidence: {w.outcome_evidence} • Source: {w.outcome_source || 'manual'}
                      {w.outcome_date ? ` • ${w.outcome_date.slice(0, 10)}` : ''}
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {isPending && canApprove && (
                    <>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleDecision(w, 'reject')}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/40 text-xs font-semibold cursor-pointer"
                      >
                        <XCircle className="w-3.5 h-3.5" /> Reject
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleDecision(w, 'approve')}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold cursor-pointer"
                      >
                        <Send className="w-3.5 h-3.5" /> Approve &amp; Execute
                      </button>
                    </>
                  )}
                  {isApproved && canApprove && (
                    <>
                      <input
                        type="text"
                        placeholder="Outcome evidence (e.g., renewal invoice / order ID)"
                        value={evDraft.evidence}
                        onChange={(e) =>
                          setEvidenceDrafts((p) => ({
                            ...p,
                            [w.id]: { ...evDraft, evidence: e.target.value },
                          }))
                        }
                        className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1 text-[11px] w-60"
                      />
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleOutcome(w.id, 'retained')}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-emerald-300 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 text-xs font-semibold cursor-pointer"
                      >
                        <ThumbsUp className="w-3.5 h-3.5" /> Mark Retained
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleOutcome(w.id, 'churned')}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold cursor-pointer"
                      >
                        <ThumbsDown className="w-3.5 h-3.5" /> Mark Churned
                      </button>
                    </>
                  )}
                </div>
              </div>
            </InteractiveCard>
          );
        })}
      </section>

      {/* Integration Dispatch Log */}
      {integrationEvents.length > 0 && (
        <InteractiveCard className="p-5 sm:p-6" hoverable={false}>
          <h3 className="text-sm font-bold text-slate-900 dark:text-slate-50 mb-3 flex items-center gap-2">
            <Webhook className="w-4 h-4 text-indigo-500" />
            Integration Dispatch Audit Log
          </h3>
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="text-[11px] uppercase text-slate-500 border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="py-2 pr-3">Provider</th>
                  <th className="py-2 px-3">Event</th>
                  <th className="py-2 px-3">Status</th>
                  <th className="py-2 px-3">Attempts</th>
                  <th className="py-2 pl-3">Idempotency Key</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {integrationEvents.slice(0, 12).map((ev) => (
                  <tr key={ev.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="py-2 pr-3 font-semibold">{ev.provider}</td>
                    <td className="py-2 px-3 font-mono">{ev.event_type}</td>
                    <td className="py-2 px-3">
                      <StatusIndicator
                        label={
                          ev.status === 'mock_executed'
                            ? 'simulated (mock — not delivered)'
                            : ev.status
                        }
                        tone={
                          ev.status === 'failed'
                            ? 'critical'
                            : ev.status === 'mock_executed'
                              ? 'warning'
                              : 'success'
                        }
                      />
                    </td>
                    <td className="py-2 px-3 font-mono">{ev.attempts}</td>
                    <td className="py-2 pl-3 font-mono text-slate-500">{ev.idempotency_key}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </InteractiveCard>
      )}
    </div>
  );
}
