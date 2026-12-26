'use client';

import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Cpu,
  Minimize2,
  RefreshCw,
  ShieldCheck,
  X,
} from 'lucide-react';
import ProcessingStage from './ProcessingStage';

export type ProcessStatus = 'idle' | 'running' | 'success' | 'error';

export interface ProcessSummaryMetric {
  label: string;
  value: string;
}

export interface ProcessingExperienceProps {
  open: boolean;
  minimized: boolean;
  status: ProcessStatus;
  title: string;
  description: string;
  stages: string[];
  currentStageIndex: number;
  progressPct?: number;
  statusNote?: string;
  completionTitle?: string;
  summaryMetrics?: ProcessSummaryMetric[];
  errorMessage?: string;
  actionLabel?: string;
  onMinimize: () => void;
  onRestore: () => void;
  onDismiss: () => void;
  onRetry?: () => void;
}

export default function ProcessingExperience({
  open,
  minimized,
  status,
  title,
  description,
  stages,
  currentStageIndex,
  progressPct,
  statusNote,
  completionTitle,
  summaryMetrics = [],
  errorMessage,
  actionLabel = 'View Results',
  onMinimize,
  onRestore,
  onDismiss,
  onRetry,
}: ProcessingExperienceProps) {
  const prefersReduced = useReducedMotion();
  const [elapsedSec, setElapsedSec] = useState(0);

  useEffect(() => {
    if (!open || status !== 'running') {
      if (status === 'idle') setElapsedSec(0);
      return;
    }
    setElapsedSec(0);
    const id = window.setInterval(() => setElapsedSec((s) => s + 1), 1000);
    return () => window.clearInterval(id);
  }, [open, status]);

  if (!open) return null;

  if (minimized) {
    return (
      <motion.button
        type="button"
        onClick={onRestore}
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        className="fixed bottom-5 left-5 z-[65] flex items-center gap-3 px-4 py-3 rounded-xl bg-slate-950 text-white border border-indigo-500/40 shadow-2xl hover:border-indigo-400 transition cursor-pointer"
      >
        <span className="relative flex h-2.5 w-2.5">
          {status === 'running' && (
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-indigo-400 opacity-75" />
          )}
          <span
            className={`relative inline-flex rounded-full h-2.5 w-2.5 ${
              status === 'success'
                ? 'bg-emerald-400'
                : status === 'error'
                  ? 'bg-rose-400'
                  : 'bg-indigo-400'
            }`}
          />
        </span>
        <div className="text-left">
          <div className="text-xs font-bold leading-tight">{title}</div>
          <div className="text-[11px] text-slate-400">
            {status === 'running'
              ? `${stages[currentStageIndex] || 'Processing'} (${elapsedSec}s)`
              : status === 'success'
                ? 'Completed — Click to view summary'
                : 'Failed — Click to review'}
          </div>
        </div>
      </motion.button>
    );
  }

  return (
    <AnimatePresence>
      <div
        className="fixed inset-0 z-[60] flex items-center justify-center p-4"
        role="dialog"
        aria-modal="true"
        aria-label={title}
      >
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 bg-slate-950/75 backdrop-blur-sm"
        />

        <motion.div
          initial={prefersReduced ? { opacity: 0 } : { opacity: 0, scale: 0.96, y: 10 }}
          animate={prefersReduced ? { opacity: 1 } : { opacity: 1, scale: 1, y: 0 }}
          exit={prefersReduced ? { opacity: 0 } : { opacity: 0, scale: 0.96, y: 8 }}
          transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
          className="relative z-10 w-[94vw] max-w-3xl min-h-[46vh] rounded-2xl border border-slate-800 bg-slate-950 text-slate-100 shadow-2xl overflow-hidden flex flex-col justify-between"
        >
          {/* Subtle animated ambient background */}
          <div className="pointer-events-none absolute inset-0 overflow-hidden">
            <motion.div
              animate={
                prefersReduced
                  ? undefined
                  : {
                      opacity: [0.28, 0.45, 0.28],
                      scale: [1, 1.06, 1],
                    }
              }
              transition={{ duration: 6, repeat: Infinity, ease: 'easeInOut' }}
              className="absolute -top-24 -right-24 w-80 h-80 rounded-full bg-indigo-600/20 blur-3xl"
            />
            <div
              className="absolute inset-0 opacity-[0.04]"
              style={{
                backgroundImage:
                  'linear-gradient(to right, #94a3b8 1px, transparent 1px), linear-gradient(to bottom, #94a3b8 1px, transparent 1px)',
                backgroundSize: '32px 32px',
              }}
            />
          </div>

          {/* Header */}
          <div className="relative z-10 px-6 sm:px-8 pt-6 pb-4 border-b border-slate-800/80 flex items-start justify-between gap-4">
            <div className="flex items-start gap-3.5">
              <div
                className={`p-2.5 rounded-xl border shrink-0 ${
                  status === 'success'
                    ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-400'
                    : status === 'error'
                      ? 'bg-rose-500/15 border-rose-500/40 text-rose-400'
                      : 'bg-indigo-500/15 border-indigo-500/40 text-indigo-400'
                }`}
              >
                {status === 'success' ? (
                  <CheckCircle2 className="w-5 h-5" />
                ) : status === 'error' ? (
                  <AlertTriangle className="w-5 h-5" />
                ) : (
                  <Cpu className="w-5 h-5" />
                )}
              </div>
              <div>
                <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-indigo-300">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  RetentionIQ Live Engine
                  {status === 'running' && (
                    <span className="text-slate-400 font-mono">&bull; {elapsedSec}s elapsed</span>
                  )}
                </div>
                <h2 className="text-lg sm:text-xl font-bold text-white mt-1">
                  {status === 'success' && completionTitle ? completionTitle : title}
                </h2>
                <p className="text-xs sm:text-sm text-slate-400 mt-1 max-w-xl">{description}</p>
              </div>
            </div>

            <div className="flex items-center gap-1.5">
              {status === 'running' && (
                <button
                  type="button"
                  onClick={onMinimize}
                  title="Minimize without cancelling"
                  aria-label="Minimize processing panel"
                  className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800/80 transition cursor-pointer"
                >
                  <Minimize2 className="w-4 h-4" />
                </button>
              )}
              {status !== 'running' && (
                <button
                  type="button"
                  onClick={onDismiss}
                  aria-label="Close"
                  className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800/80 transition cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>

          {/* Body */}
          <div className="relative z-10 px-6 sm:px-8 py-6 flex-1 flex flex-col justify-center gap-5">
            {status === 'running' && (
              <>
                {/* Honest Progress Indicator */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-200">
                      {stages[currentStageIndex] || 'Executing backend operation...'}
                    </span>
                    <span className="font-mono text-slate-400">
                      {progressPct !== undefined
                        ? `${Math.round(progressPct)}%`
                        : `Stage ${Math.min(currentStageIndex + 1, stages.length)} of ${stages.length}`}
                    </span>
                  </div>
                  <div className="h-2 w-full rounded-full bg-slate-800 overflow-hidden">
                    {progressPct !== undefined ? (
                      <motion.div
                        className="h-full bg-indigo-500 rounded-full"
                        initial={{ width: 0 }}
                        animate={{ width: `${Math.min(100, Math.max(4, progressPct))}%` }}
                        transition={{ duration: 0.3, ease: 'easeOut' }}
                      />
                    ) : (
                      <motion.div
                        className="h-full w-1/3 rounded-full bg-gradient-to-r from-indigo-600 via-indigo-400 to-indigo-600"
                        animate={prefersReduced ? undefined : { x: ['-100%', '300%'] }}
                        transition={{ duration: 1.4, repeat: Infinity, ease: 'easeInOut' }}
                      />
                    )}
                  </div>
                </div>

                {/* Stage List */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {stages.map((stageLabel, idx) => {
                    const state =
                      idx < currentStageIndex
                        ? 'completed'
                        : idx === currentStageIndex
                          ? 'active'
                          : 'pending';
                    return (
                      <ProcessingStage key={stageLabel} index={idx} label={stageLabel} state={state} />
                    );
                  })}
                </div>

                <p className="text-xs text-slate-400">
                  {statusNote ||
                    'Connected to live backend execution. You may minimize this window without cancelling the task.'}
                </p>
              </>
            )}

            {status === 'success' && (
              <motion.div
                initial={prefersReduced ? false : { opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                className="space-y-5"
              >
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  {summaryMetrics.map((m) => (
                    <div
                      key={m.label}
                      className="rounded-xl border border-emerald-500/25 bg-emerald-500/5 p-3.5"
                    >
                      <div className="text-[11px] font-medium text-slate-400">{m.label}</div>
                      <div className="text-lg font-bold text-white font-mono mt-1">{m.value}</div>
                    </div>
                  ))}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {stages.map((stageLabel, idx) => (
                    <ProcessingStage
                      key={stageLabel}
                      index={idx}
                      label={stageLabel}
                      state="completed"
                    />
                  ))}
                </div>
              </motion.div>
            )}

            {status === 'error' && (
              <motion.div
                initial={prefersReduced ? false : { opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                className="space-y-4"
              >
                <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-4 text-sm text-rose-200">
                  <div className="font-semibold text-rose-100">Operation did not complete</div>
                  <p className="text-xs mt-1 text-rose-200/90">
                    {errorMessage || 'An unexpected backend error occurred.'}
                  </p>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {stages.map((stageLabel, idx) => (
                    <ProcessingStage
                      key={stageLabel}
                      index={idx}
                      label={stageLabel}
                      state={
                        idx < currentStageIndex
                          ? 'completed'
                          : idx === currentStageIndex
                            ? 'error'
                            : 'pending'
                      }
                    />
                  ))}
                </div>
              </motion.div>
            )}
          </div>

          {/* Footer */}
          <div className="relative z-10 px-6 sm:px-8 py-4 border-t border-slate-800/80 bg-slate-900/60 flex items-center justify-between gap-3">
            <span className="text-[11px] text-slate-400">
              {status === 'running'
                ? 'Waiting for backend confirmation...'
                : status === 'success'
                  ? `Completed in ${elapsedSec}s`
                  : 'No changes were fabricated or simulated.'}
            </span>

            <div className="flex items-center gap-2.5">
              {status === 'running' && (
                <button
                  type="button"
                  onClick={onMinimize}
                  className="px-3.5 py-2 rounded-lg border border-slate-700 text-xs font-semibold text-slate-200 hover:bg-slate-800 transition cursor-pointer"
                >
                  Run in Background
                </button>
              )}
              {status === 'error' && onRetry && (
                <button
                  type="button"
                  onClick={onRetry}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-xs font-semibold text-white transition cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" /> Retry Operation
                </button>
              )}
              {status !== 'running' && (
                <button
                  type="button"
                  onClick={onDismiss}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white transition cursor-pointer"
                >
                  {status === 'success' ? actionLabel : 'Close'}
                  {status === 'success' && <ArrowRight className="w-3.5 h-3.5" />}
                </button>
              )}
            </div>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
}
