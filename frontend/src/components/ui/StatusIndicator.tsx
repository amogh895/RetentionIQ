'use client';

import React from 'react';

export type StatusTone = 'success' | 'warning' | 'critical' | 'info' | 'neutral';

interface StatusIndicatorProps {
  label: string;
  tone?: StatusTone;
  pulse?: boolean;
}

const TONE_CLASSES: Record<StatusTone, { wrap: string; dot: string }> = {
  success: {
    wrap: 'bg-emerald-50 text-emerald-700 border-emerald-200/80 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800/50',
    dot: 'bg-emerald-500',
  },
  warning: {
    wrap: 'bg-amber-50 text-amber-700 border-amber-200/80 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800/50',
    dot: 'bg-amber-500',
  },
  critical: {
    wrap: 'bg-rose-50 text-rose-700 border-rose-200/80 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800/50',
    dot: 'bg-rose-500',
  },
  info: {
    wrap: 'bg-indigo-50 text-indigo-700 border-indigo-200/80 dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-800/50',
    dot: 'bg-indigo-500',
  },
  neutral: {
    wrap: 'bg-slate-100 text-slate-700 border-slate-200/80 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
    dot: 'bg-slate-400',
  },
};

export default function StatusIndicator({ label, tone = 'neutral', pulse = false }: StatusIndicatorProps) {
  const styles = TONE_CLASSES[tone];
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border text-[11px] font-semibold tracking-tight ${styles.wrap}`}
    >
      <span className="relative flex h-1.5 w-1.5">
        {pulse && (
          <span
            className={`animate-ping absolute inline-flex h-full w-full rounded-full opacity-75 ${styles.dot}`}
          />
        )}
        <span className={`relative inline-flex rounded-full h-1.5 w-1.5 ${styles.dot}`} />
      </span>
      {label}
    </span>
  );
}
