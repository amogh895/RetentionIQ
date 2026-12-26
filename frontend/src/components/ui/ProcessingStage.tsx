'use client';

import React from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { Check, Loader2 } from 'lucide-react';

export interface ProcessingStageProps {
  index: number;
  label: string;
  state: 'completed' | 'active' | 'pending' | 'error';
}

export default function ProcessingStage({ index, label, state }: ProcessingStageProps) {
  const prefersReduced = useReducedMotion();

  return (
    <motion.div
      initial={prefersReduced ? false : { opacity: 0, x: -6 }}
      animate={{ opacity: 1, x: 0 }}
      transition={{ duration: 0.18, delay: prefersReduced ? 0 : index * 0.03 }}
      className={`flex items-center gap-3 px-3.5 py-2.5 rounded-xl border transition-colors ${
        state === 'active'
          ? 'bg-indigo-500/15 border-indigo-400/50 text-white shadow-sm'
          : state === 'completed'
            ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-200'
            : state === 'error'
              ? 'bg-rose-500/15 border-rose-500/40 text-rose-200'
              : 'bg-slate-900/50 border-slate-800/80 text-slate-500'
      }`}
    >
      <div
        className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 text-[11px] font-bold ${
          state === 'completed'
            ? 'bg-emerald-500 text-slate-950'
            : state === 'active'
              ? 'bg-indigo-500 text-white'
              : state === 'error'
                ? 'bg-rose-500 text-white'
                : 'bg-slate-800 text-slate-400'
        }`}
      >
        {state === 'completed' ? (
          <Check className="w-3.5 h-3.5 stroke-[2.75]" />
        ) : state === 'active' ? (
          <Loader2 className="w-3.5 h-3.5 animate-spin" />
        ) : (
          index + 1
        )}
      </div>

      <span className="text-xs sm:text-[13px] font-medium flex-1 truncate">{label}</span>

      {state === 'active' && (
        <span className="text-[10px] font-semibold uppercase tracking-wider text-indigo-300">
          Running
        </span>
      )}
      {state === 'completed' && (
        <span className="text-[10px] font-semibold uppercase tracking-wider text-emerald-400">
          Done
        </span>
      )}
    </motion.div>
  );
}
