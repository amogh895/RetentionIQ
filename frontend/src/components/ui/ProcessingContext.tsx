'use client';

import React, { createContext, useCallback, useContext, useRef, useState } from 'react';
import ProcessingExperience, {
  type ProcessStatus,
  type ProcessSummaryMetric,
} from './ProcessingExperience';

export interface ProcessConfig<T> {
  title: string;
  description: string;
  completionTitle?: string;
  actionLabel?: string;
  stages: string[];
  statusNote?: string;
  task: (controls: {
    setStage: (index: number, note?: string) => void;
    setProgress: (pct: number | undefined) => void;
  }) => Promise<{
    result: T;
    summaryMetrics?: ProcessSummaryMetric[];
  }>;
  onSuccess?: (result: T) => void;
}

interface ProcessingContextValue {
  isRunning: boolean;
  runProcess: <T>(config: ProcessConfig<T>) => Promise<T | null>;
}

const ProcessingContext = createContext<ProcessingContextValue>({
  isRunning: false,
  runProcess: async () => null,
});

export function ProcessingProvider({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const [minimized, setMinimized] = useState(false);
  const [status, setStatus] = useState<ProcessStatus>('idle');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [completionTitle, setCompletionTitle] = useState<string | undefined>(undefined);
  const [actionLabel, setActionLabel] = useState('View Results');
  const [stages, setStages] = useState<string[]>([]);
  const [currentStageIndex, setCurrentStageIndex] = useState(0);
  const [progressPct, setProgressPct] = useState<number | undefined>(undefined);
  const [statusNote, setStatusNote] = useState<string | undefined>(undefined);
  const [summaryMetrics, setSummaryMetrics] = useState<ProcessSummaryMetric[]>([]);
  const [errorMessage, setErrorMessage] = useState<string | undefined>(undefined);

  const runningRef = useRef(false);
  const lastConfigRef = useRef<ProcessConfig<unknown> | null>(null);

  const runProcess = useCallback(async <T,>(config: ProcessConfig<T>): Promise<T | null> => {
    if (runningRef.current) return null;
    runningRef.current = true;
    lastConfigRef.current = config as ProcessConfig<unknown>;

    setTitle(config.title);
    setDescription(config.description);
    setCompletionTitle(config.completionTitle);
    setActionLabel(config.actionLabel || 'View Results');
    setStages(config.stages);
    setCurrentStageIndex(0);
    setProgressPct(undefined);
    setStatusNote(config.statusNote);
    setSummaryMetrics([]);
    setErrorMessage(undefined);
    setMinimized(false);
    setStatus('running');
    setOpen(true);

    try {
      const output = await config.task({
        setStage: (idx, note) => {
          setCurrentStageIndex(idx);
          if (note !== undefined) setStatusNote(note);
        },
        setProgress: (pct) => setProgressPct(pct),
      });
      setCurrentStageIndex(config.stages.length);
      setProgressPct(100);
      setSummaryMetrics(output.summaryMetrics || []);
      setStatus('success');
      if (config.onSuccess) config.onSuccess(output.result);
      return output.result;
    } catch (err) {
      setStatus('error');
      setErrorMessage(err instanceof Error ? err.message : 'Operation failed.');
      return null;
    } finally {
      runningRef.current = false;
    }
  }, []);

  const handleRetry = useCallback(() => {
    if (lastConfigRef.current) {
      void runProcess(lastConfigRef.current);
    }
  }, [runProcess]);

  const handleDismiss = useCallback(() => {
    if (runningRef.current) return;
    setOpen(false);
    setStatus('idle');
    setMinimized(false);
  }, []);

  return (
    <ProcessingContext.Provider value={{ isRunning: status === 'running', runProcess }}>
      {children}
      <ProcessingExperience
        open={open}
        minimized={minimized}
        status={status}
        title={title}
        description={description}
        completionTitle={completionTitle}
        actionLabel={actionLabel}
        stages={stages}
        currentStageIndex={currentStageIndex}
        progressPct={progressPct}
        statusNote={statusNote}
        summaryMetrics={summaryMetrics}
        errorMessage={errorMessage}
        onMinimize={() => setMinimized(true)}
        onRestore={() => setMinimized(false)}
        onDismiss={handleDismiss}
        onRetry={handleRetry}
      />
    </ProcessingContext.Provider>
  );
}

export function useProcessing() {
  return useContext(ProcessingContext);
}
