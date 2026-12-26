'use client';

import React from 'react';
import { motion, useReducedMotion } from 'motion/react';

interface InteractiveCardProps {
  children: React.ReactNode;
  className?: string;
  selected?: boolean;
  onClick?: () => void;
  hoverable?: boolean;
}

export default function InteractiveCard({
  children,
  className = '',
  selected = false,
  onClick,
  hoverable = true,
}: InteractiveCardProps) {
  const prefersReduced = useReducedMotion();
  const Component = onClick ? motion.button : motion.div;

  return (
    <Component
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      whileHover={hoverable && !prefersReduced ? { y: -2 } : undefined}
      whileTap={onClick && !prefersReduced ? { scale: 0.992 } : undefined}
      transition={{ duration: 0.16, ease: 'easeOut' }}
      className={`text-left rounded-xl border bg-white dark:bg-slate-900 transition-colors ${
        selected
          ? 'border-indigo-500 ring-2 ring-indigo-500/20 dark:border-indigo-400'
          : 'border-slate-200/90 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
      } shadow-xs ${hoverable ? 'hover:shadow-md' : ''} ${
        onClick ? 'cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500' : ''
      } ${className}`}
    >
      {children}
    </Component>
  );
}
