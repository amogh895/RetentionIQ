'use client';

import React, { useEffect, useState } from 'react';
import { animate, motion, useReducedMotion } from 'motion/react';
import type { LucideIcon } from 'lucide-react';

interface AnimatedKpiProps {
  label: string;
  value: number;
  format?: (val: number) => string;
  subtitle?: string;
  badgeText?: string;
  badgeTone?: 'indigo' | 'emerald' | 'amber' | 'rose' | 'slate';
  icon?: LucideIcon;
  onClick?: () => void;
}

const BADGE_STYLES: Record<NonNullable<AnimatedKpiProps['badgeTone']>, string> = {
  indigo: 'bg-indigo-50 text-indigo-700 border-indigo-200/70 dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-800/50',
  emerald: 'bg-emerald-50 text-emerald-700 border-emerald-200/70 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800/50',
  amber: 'bg-amber-50 text-amber-700 border-amber-200/70 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800/50',
  rose: 'bg-rose-50 text-rose-700 border-rose-200/70 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800/50',
  slate: 'bg-slate-100 text-slate-700 border-slate-200/70 dark:bg-slate-800/70 dark:text-slate-300 dark:border-slate-700',
};

export default function AnimatedKpi({
  label,
  value,
  format = (v) => v.toLocaleString(),
  subtitle,
  badgeText,
  badgeTone = 'slate',
  icon: Icon,
  onClick,
}: AnimatedKpiProps) {
  const prefersReduced = useReducedMotion();
  const [displayValue, setDisplayValue] = useState(value);

  useEffect(() => {
    if (prefersReduced) {
      setDisplayValue(value);
      return;
    }
    const controls = animate(displayValue, value, {
      duration: 0.55,
      ease: [0.22, 1, 0.36, 1],
      onUpdate: (latest) => setDisplayValue(latest),
    });
    return () => controls.stop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, prefersReduced]);

  const Wrapper = onClick ? motion.button : motion.div;

  return (
    <Wrapper
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      whileHover={prefersReduced ? undefined : { y: -2 }}
      whileTap={onClick && !prefersReduced ? { scale: 0.99 } : undefined}
      transition={{ duration: 0.16, ease: 'easeOut' }}
      className={`text-left w-full rounded-xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-xs hover:shadow-md hover:border-indigo-300/80 dark:hover:border-indigo-700/70 transition-colors ${
        onClick ? 'cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500' : ''
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
          {label}
        </span>
        {Icon && (
          <span className="p-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
            <Icon className="w-3.5 h-3.5" />
          </span>
        )}
      </div>

      <div className="mt-2.5 text-2xl sm:text-[26px] font-bold tracking-tight text-slate-900 dark:text-slate-50 tabular-nums">
        {format(displayValue)}
      </div>

      <div className="mt-2 flex items-center justify-between gap-2 flex-wrap">
        {subtitle && (
          <span className="text-xs text-slate-500 dark:text-slate-400 truncate">{subtitle}</span>
        )}
        {badgeText && (
          <span className={`px-2 py-0.5 rounded-md border text-[11px] font-semibold ${BADGE_STYLES[badgeTone]}`}>
            {badgeText}
          </span>
        )}
      </div>
    </Wrapper>
  );
}
