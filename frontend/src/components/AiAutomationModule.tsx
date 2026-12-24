'use client';

import React, { useEffect, useState } from 'react';
import { Bot, CheckCircle2, Loader2, Send, ThumbsDown, ThumbsUp, Webhook, XCircle } from 'lucide-react';
import { api } from '@/lib/api';
import type { IntegrationEventItem, WorkflowItem } from '@/lib/types';

export default function AiAutomationModule({ userRole = 'admin' }: { userRole?: string }) {
  const [stats, setStats] = useState({
    total: 0,
    pending_approval: 0,
    approved_executed: 0,
    retained_outcomes: 0,
    churned_outcomes: 0,
    retention_success_rate_pct: 0,
  });
  const [workflows, setWorkflows] = useState<WorkflowItem[]>([]);
  const [integrationEvents, setIntegrationEvents] = useState<IntegrationEventItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [edits, setEdits] = useState<Record<number, { subject: string; message: string }>>({});

  const canApprove = userRole === 'admin' || userRole === 'manager';

  const loadWorkflows = async () => {
    setLoading(true);
    try {
      const [res, evs] = await Promise.all([api.workflows(), api.integrationEvents()]);
      setStats(res.stats);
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
    loadWorkflows();
  }, []);

  const handleDecision = async (id: number, decision: 'approve' | 'reject') => {
    setBusyId(id);
    try {
      const ed = edits[id];
      await api.decideWorkflow(id, decision, ed?.subject, ed?.message);
      await loadWorkflows();
    } finally {
      setBusyId(null);
    }
  };

  const handleOutcome = async (id: number, outcome: 'retained' | 'churned') => {
    setBusyId(id);
    try {
      await api.updateWorkflowOutcome(id, outcome);
      await loadWorkflows();
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & Outcome KPI Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
          <div className="text-xs font-semibold uppercase text-slate-500">Awaiting Manager Approval</div>
          <div className="text-2xl font-extrabold text-amber-600 mt-1.5">{stats.pending_approval}</div>
          <p className="text-xs text-slate-500 mt-1">Human-in-the-Loop review queue</p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
          <div className="text-xs font-semibold uppercase text-slate-500">Approved &amp; Sent to n8n</div>
          <div className="text-2xl font-extrabold text-indigo-600 mt-1.5">{stats.approved_executed}</div>
          <p className="text-xs text-slate-500 mt-1">CRM tasks &amp; emails triggered</p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
          <div className="text-xs font-semibold uppercase text-slate-500">Verified Saves</div>
          <div className="text-2xl font-extrabold text-emerald-600 mt-1.5">{stats.retained_outcomes}</div>
          <p className="text-xs text-slate-500 mt-1">Customers retained after outreach</p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
          <div className="text-xs font-semibold uppercase text-slate-500">Save Success Rate</div>
          <div className="text-2xl font-extrabold text-slate-900 mt-1.5">{stats.retention_success_rate_pct}%</div>
          <p className="text-xs text-slate-500 mt-1">Tracked closed-loop outcomes</p>
        </div>
      </section>

      {/* LangGraph Multi-Agent Approval Cards */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
              <Bot className="w-5 h-5 text-indigo-600" />
              LangGraph AI Retention Workflows &amp; Human Approval Queue
            </h2>
            <p className="text-xs text-slate-500">
              AI agents analyze risk, select a save strategy, and draft customer outreach — nothing is sent without manager approval.
            </p>
          </div>
          {loading && <Loader2 className="w-5 h-5 text-indigo-600 animate-spin" />}
        </div>

        {workflows.map((w) => {
          const isPending = w.status === 'pending_approval';
          const isApproved = w.status === 'approved_executed';
          const busy = busyId === w.id;
          const ed = edits[w.id] || { subject: w.draft_subject, message: w.draft_message };

          return (
            <div key={w.id} className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
                <div className="flex flex-wrap items-center gap-2.5">
                  <span className="font-mono font-bold text-sm text-slate-900">{w.customer_id}</span>
                  <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-rose-100 text-rose-800">
                    {w.risk_score_pct}% Leave Risk
                  </span>
                  <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-indigo-50 text-indigo-800">
                    ${w.clv_at_risk.toLocaleString()} Revenue at Risk
                  </span>
                  <span className="text-xs text-slate-500">{w.segment_name}</span>
                </div>

                <div>
                  {isPending && (
                    <span className="px-3 py-1 rounded-full text-xs font-bold bg-amber-100 text-amber-800">
                      Needs Approval
                    </span>
                  )}
                  {isApproved && (
                    <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-bold bg-emerald-100 text-emerald-800">
                      <CheckCircle2 className="w-3.5 h-3.5" /> Approved &amp; Dispatched
                    </span>
                  )}
                  {w.status === 'rejected' && (
                    <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-bold bg-slate-200 text-slate-700">
                      <XCircle className="w-3.5 h-3.5" /> Declined
                    </span>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 text-xs">
                <div className="lg:col-span-5 space-y-3">
                  <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                    <div className="font-bold text-slate-800 mb-1">Risk Analysis Agent Summary</div>
                    <p className="text-slate-600 leading-relaxed">{w.risk_summary}</p>
                  </div>

                  <div className="p-3.5 rounded-xl bg-indigo-50/70 border border-indigo-200">
                    <div className="font-bold text-indigo-900 mb-1">Retention Strategy Agent Plan</div>
                    <p className="text-indigo-800 leading-relaxed">{w.recommended_strategy}</p>
                  </div>

                  <details className="p-3 rounded-xl bg-slate-900 text-slate-200">
                    <summary className="font-semibold cursor-pointer flex items-center gap-1.5 text-[11px]">
                      <Webhook className="w-3.5 h-3.5 text-emerald-400" /> n8n Automation Payload
                    </summary>
                    <pre className="mt-2 text-[10px] overflow-x-auto text-emerald-300">
                      {JSON.stringify(w.n8n_payload, null, 2)}
                    </pre>
                  </details>
                </div>

                <div className="lg:col-span-7 space-y-3">
                  <div>
                    <label className="font-bold text-slate-700 block mb-1">
                      Communication Agent Draft Subject
                    </label>
                    <input
                      type="text"
                      disabled={!isPending}
                      value={ed.subject}
                      onChange={(e) =>
                        setEdits((prev) => ({ ...prev, [w.id]: { ...ed, subject: e.target.value } }))
                      }
                      className="w-full rounded-xl border border-slate-300 px-3 py-2 bg-white disabled:bg-slate-50"
                    />
                  </div>

                  <div>
                    <label className="font-bold text-slate-700 block mb-1">Personalized Message</label>
                    <textarea
                      rows={5}
                      disabled={!isPending}
                      value={ed.message}
                      onChange={(e) =>
                        setEdits((prev) => ({ ...prev, [w.id]: { ...ed, message: e.target.value } }))
                      }
                      className="w-full rounded-xl border border-slate-300 px-3 py-2 bg-white disabled:bg-slate-50"
                    />
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                    {isPending ? (
                      canApprove ? (
                        <div className="flex gap-2.5">
                          <button
                            disabled={busy}
                            onClick={() => handleDecision(w.id, 'approve')}
                            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold transition cursor-pointer"
                          >
                            {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                            Approve &amp; Trigger Workflow
                          </button>
                          <button
                            disabled={busy}
                            onClick={() => handleDecision(w.id, 'reject')}
                            className="px-4 py-2 rounded-xl border border-slate-300 hover:bg-slate-100 text-slate-700 font-semibold transition cursor-pointer"
                          >
                            Decline
                          </button>
                        </div>
                      ) : (
                        <span className="text-xs font-semibold text-amber-700 bg-amber-50 px-3 py-1.5 rounded-lg border border-amber-200">
                          Manager or Admin role required to approve external execution
                        </span>
                      )
                    ) : isApproved ? (
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-slate-500 font-semibold">Record Customer Outcome:</span>
                        <button
                          disabled={busy}
                          onClick={() => handleOutcome(w.id, 'retained')}
                          className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border font-semibold cursor-pointer ${
                            w.outcome === 'retained'
                              ? 'bg-emerald-600 text-white border-emerald-600'
                              : 'bg-white text-emerald-700 border-emerald-300 hover:bg-emerald-50'
                          }`}
                        >
                          <ThumbsUp className="w-3.5 h-3.5" /> Stayed (Retained)
                        </button>
                        <button
                          disabled={busy}
                          onClick={() => handleOutcome(w.id, 'churned')}
                          className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border font-semibold cursor-pointer ${
                            w.outcome === 'churned'
                              ? 'bg-rose-600 text-white border-rose-600'
                              : 'bg-white text-rose-700 border-rose-300 hover:bg-rose-50'
                          }`}
                        >
                          <ThumbsDown className="w-3.5 h-3.5" /> Left (Churned)
                        </button>
                      </div>
                    ) : null}
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </section>

      {/* CRM, Email & n8n Integration Execution Log */}
      <section className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm">
        <h3 className="text-sm font-bold text-slate-900 mb-3">
          CRM, Email &amp; n8n Execution Log (Idempotent Audit Trail)
        </h3>
        {integrationEvents.length === 0 ? (
          <p className="text-xs text-slate-500">No external workflow dispatches recorded yet. Approve a workflow above to execute.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="bg-slate-100 text-slate-700">
                  <th className="p-2.5">Provider</th>
                  <th className="p-2.5">Event</th>
                  <th className="p-2.5">Customer</th>
                  <th className="p-2.5">Status</th>
                  <th className="p-2.5">Attempts</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {integrationEvents.map((ev) => (
                  <tr key={ev.id}>
                    <td className="p-2.5 font-semibold text-slate-900">{ev.provider}</td>
                    <td className="p-2.5 font-mono text-[11px]">{ev.event_type}</td>
                    <td className="p-2.5 font-mono">{ev.customer_id}</td>
                    <td className="p-2.5">
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-50 text-indigo-700">
                        {ev.status}
                      </span>
                    </td>
                    <td className="p-2.5 font-mono">{ev.attempts}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
