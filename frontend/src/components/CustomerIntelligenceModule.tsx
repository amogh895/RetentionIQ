'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  flexRender,
  getCoreRowModel,
  getSortedRowModel,
  useReactTable,
  type ColumnDef,
  type SortingState,
} from '@tanstack/react-table';
import { AlertTriangle, Bot, Download, Eye, Loader2, Search, SlidersHorizontal } from 'lucide-react';
import { api } from '@/lib/api';
import type { CustomerRecord, DatasetProfile } from '@/lib/types';
import InteractiveCard from './ui/InteractiveCard';
import StatusIndicator from './ui/StatusIndicator';
import ContextualDrawer from './ui/ContextualDrawer';
import { useCurrency } from './ui/CurrencyContext';
import { SkeletonBlock } from './ui/SkeletonLoader';

interface Props {
  activeModel: string;
  segments: string[];
  datasetProfile?: DatasetProfile | null;
  hasGroundTruth?: boolean;
  userRole: string;
  onInspectCustomer: (c: CustomerRecord) => void;
  onTriggerAgent: (customerId: string) => void;
}

export default function CustomerIntelligenceModule({
  activeModel,
  segments,
  datasetProfile,
  hasGroundTruth = true,
  userRole,
  onInspectCustomer,
  onTriggerAgent,
}: Props) {
  const { formatMoney } = useCurrency();
  const [items, setItems] = useState<CustomerRecord[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [riskTier, setRiskTier] = useState('all');
  const [segment, setSegment] = useState('all');
  const [anomalyOnly, setAnomalyOnly] = useState(false);
  const [loading, setLoading] = useState(false);
  const [sorting, setSorting] = useState<SortingState>([]);
  const [triggeringId, setTriggeringId] = useState<string | null>(null);
  const [drawerCustomer, setDrawerCustomer] = useState<CustomerRecord | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      try {
        const res = await api.customers({
          model_name: activeModel,
          search,
          risk_tier: riskTier,
          segment,
          anomaly_only: anomalyOnly,
          page,
          page_size: 12,
        });
        if (!cancelled) {
          setItems(res.items);
          setTotal(res.total);
          setTotalPages(res.total_pages);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    const t = setTimeout(load, 140);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [activeModel, search, riskTier, segment, anomalyOnly, page]);

  const handleAgentClick = async (cid: string) => {
    setTriggeringId(cid);
    try {
      await onTriggerAgent(cid);
    } finally {
      setTriggeringId(null);
    }
  };

  const handleExportCsv = () => {
    if (!items.length) return;
    const rawKeys = items[0]?.raw_attributes ? Object.keys(items[0].raw_attributes) : [];
    const headers = [...rawKeys, 'segment_name', 'churn_probability', 'revenue_at_risk', 'estimated_clv', 'is_anomaly'];
    const rows = items.map((r) =>
      headers
        .map((h) => {
          const val =
            r.raw_attributes && h in r.raw_attributes
              ? r.raw_attributes[h]
              : (r as unknown as Record<string, unknown>)[h];
          return JSON.stringify(val ?? '');
        })
        .join(',')
    );
    const csv = [headers.join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `retentioniq_customers_page${page}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const columns = useMemo<ColumnDef<CustomerRecord>[]>(() => {
    const dynamicCols: ColumnDef<CustomerRecord>[] = [];
    const displayCols = (datasetProfile?.display_columns || []).slice(0, 4);

    if (displayCols.length > 0) {
      displayCols.forEach((dc, idx) => {
        dynamicCols.push({
          id: `raw_${dc.key}`,
          header: dc.label,
          accessorFn: (row) => {
            if (row.raw_attributes && dc.key in row.raw_attributes) return row.raw_attributes[dc.key];
            return idx === 0 ? row.customerID : '—';
          },
          cell: (info) => {
            const val = info.getValue();
            if (val === null || val === undefined || val === '') return <span className="text-slate-400">—</span>;
            if (dc.type === 'identifier') {
              return <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">{String(val)}</span>;
            }
            if (dc.type === 'monetary' && typeof val === 'number') {
              return <span className="font-mono font-medium">{formatMoney(val)}</span>;
            }
            return <span className="text-xs text-slate-700 dark:text-slate-300">{String(val)}</span>;
          },
        });
      });
    } else {
      dynamicCols.push({
        accessorKey: 'customerID',
        header: 'Customer ID',
        cell: (info) => (
          <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
            {String(info.getValue())}
          </span>
        ),
      });
    }

    dynamicCols.push(
      {
        accessorKey: 'churn_probability',
        header: hasGroundTruth ? 'Leave Risk' : 'Behavioral Index',
        cell: (info) => {
          const v = Number(info.getValue()) * 100;
          const bar = v >= 65 ? 'bg-rose-500' : v >= 40 ? 'bg-amber-500' : 'bg-emerald-500';
          const text =
            v >= 65
              ? 'text-rose-700 dark:text-rose-400'
              : v >= 40
                ? 'text-amber-700 dark:text-amber-400'
                : 'text-emerald-700 dark:text-emerald-400';
          return (
            <div className="flex items-center gap-2.5 min-w-[110px]">
              <div className="w-14 h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                <div className={`h-full rounded-full ${bar}`} style={{ width: `${Math.min(100, v)}%` }} />
              </div>
              <span className={`font-mono font-bold text-xs ${text}`}>
                {hasGroundTruth ? `${v.toFixed(1)}%` : `${v.toFixed(0)}/100`}
              </span>
            </div>
          );
        },
      },
      {
        accessorKey: 'segment_name',
        header: 'Segment',
        cell: (info) => (
          <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
            {String(info.getValue())}
          </span>
        ),
      },
      {
        accessorKey: hasGroundTruth ? 'revenue_at_risk' : 'estimated_clv',
        header: hasGroundTruth ? 'Revenue Exposure' : 'Historical Spend',
        cell: (info) => (
          <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
            {formatMoney(Number(info.getValue()))}
          </span>
        ),
      },
      {
        accessorKey: 'is_anomaly',
        header: 'Signal',
        cell: (info) =>
          Number(info.getValue()) === 1 ? (
            <StatusIndicator label="Anomaly" tone="warning" />
          ) : (
            <StatusIndicator label="Normal" tone="neutral" />
          ),
      },
      {
        id: 'actions',
        header: 'Actions',
        cell: ({ row }) => {
          const rec = row.original;
          const busy = triggeringId === rec.customerID;
          return (
            <div
              className="flex items-center gap-1.5 opacity-85 group-hover:opacity-100 transition-opacity"
              onClick={(e) => e.stopPropagation()}
            >
              <button
                type="button"
                onClick={() => setDrawerCustomer(rec)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-[11px] font-semibold cursor-pointer"
              >
                <Eye className="w-3 h-3" /> Profile
              </button>
              {userRole !== 'viewer' && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleAgentClick(rec.customerID)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-[11px] font-semibold disabled:opacity-60 cursor-pointer"
                >
                  {busy ? <Loader2 className="w-3 h-3 animate-spin" /> : <Bot className="w-3 h-3" />}
                  AI Save
                </button>
              )}
            </div>
          );
        },
      }
    );

    return dynamicCols;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [datasetProfile, hasGroundTruth, triggeringId, userRole, formatMoney]);

  const table = useReactTable({
    data: items,
    columns,
    state: { sorting },
    onSortingChange: setSorting,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
  });

  const drawerRawEntries = useMemo(() => {
    if (!drawerCustomer?.raw_attributes) return [];
    return Object.entries(drawerCustomer.raw_attributes).filter(
      ([, v]) => v !== null && v !== undefined && v !== ''
    );
  }, [drawerCustomer]);

  const canSimulate = datasetProfile?.available_capabilities?.includes('risk_simulator') ?? true;

  return (
    <div className="space-y-5">
      <InteractiveCard className="p-5" hoverable={false}>
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 mb-4">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-50">
              Customer Intelligence Directory
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {total.toLocaleString()} accounts ({datasetProfile?.industry || 'Active Dataset'} &bull; {activeModel}). Click any row for full profile.
            </p>
          </div>
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={!items.length}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-xs font-semibold disabled:opacity-50 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" /> Export View CSV
          </button>
        </div>

        {/* Filter Bar */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 mb-4 text-xs">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setPage(1);
                setSearch(e.target.value);
              }}
              placeholder="Search ID, name, or city..."
              className="w-full pl-8 pr-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <select
            value={riskTier}
            onChange={(e) => {
              setPage(1);
              setRiskTier(e.target.value);
            }}
            aria-label="Filter by risk tier"
            className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2"
          >
            <option value="all">All Risk Tiers</option>
            <option value="high">High (&ge;45%)</option>
            <option value="moderate">Moderate (25–44%)</option>
            <option value="low">Low (&lt;25%)</option>
          </select>

          <select
            value={segment}
            onChange={(e) => {
              setPage(1);
              setSegment(e.target.value);
            }}
            aria-label="Filter by customer segment"
            className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2"
          >
            <option value="all">All Segments</option>
            {segments.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => {
              setPage(1);
              setAnomalyOnly((v) => !v);
            }}
            className={`inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border font-semibold transition cursor-pointer ${
              anomalyOnly
                ? 'bg-amber-50 dark:bg-amber-950/50 border-amber-400 text-amber-800 dark:text-amber-300'
                : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-600 dark:text-slate-300'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            {anomalyOnly ? 'Anomalies Only (Active)' : 'Anomalies Only'}
          </button>
        </div>

        {/* Table */}
        {loading ? (
          <div className="space-y-2.5 py-2">
            {[0, 1, 2, 3, 4, 5].map((i) => (
              <SkeletonBlock key={i} className="h-10 w-full" />
            ))}
          </div>
        ) : items.length === 0 ? (
          <div className="py-12 text-center text-xs text-slate-500 dark:text-slate-400">
            No customers match the selected filters.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                {table.getHeaderGroups().map((hg) => (
                  <tr key={hg.id}>
                    {hg.headers.map((header) => (
                      <th
                        key={header.id}
                        onClick={header.column.getToggleSortingHandler()}
                        className="py-2.5 px-3 cursor-pointer select-none hover:text-slate-900 dark:hover:text-white"
                      >
                        {flexRender(header.column.columnDef.header, header.getContext())}
                      </th>
                    ))}
                  </tr>
                ))}
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {table.getRowModel().rows.map((row) => (
                  <tr
                    key={row.id}
                    onClick={() => setDrawerCustomer(row.original)}
                    className="group hover:bg-indigo-50/60 dark:hover:bg-indigo-950/30 transition-colors cursor-pointer"
                  >
                    {row.getVisibleCells().map((cell) => (
                      <td key={cell.id} className="py-2.5 px-3">
                        {flexRender(cell.column.columnDef.cell, cell.getContext())}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination */}
        <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs text-slate-500">
          <span>
            Page {page} of {totalPages}
          </span>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 disabled:opacity-40 cursor-pointer"
            >
              Previous
            </button>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 disabled:opacity-40 cursor-pointer"
            >
              Next
            </button>
          </div>
        </div>
      </InteractiveCard>

      {/* Dynamic Dataset-Driven Customer Profile Drawer */}
      <ContextualDrawer
        open={Boolean(drawerCustomer)}
        onClose={() => setDrawerCustomer(null)}
        title={
          drawerCustomer
            ? String(drawerCustomer.raw_attributes?.customer_name || drawerCustomer.customerID)
            : ''
        }
        subtitle={
          drawerCustomer
            ? `${drawerCustomer.customerID} • ${drawerCustomer.segment_name} • ${datasetProfile?.industry || ''}`
            : ''
        }
        footer={
          drawerCustomer && (
            <div className="flex items-center justify-between gap-2">
              {canSimulate ? (
                <button
                  type="button"
                  onClick={() => {
                    const target = drawerCustomer;
                    setDrawerCustomer(null);
                    onInspectCustomer(target);
                  }}
                  className="px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  Open in Risk Simulator
                </button>
              ) : (
                <span className="text-[11px] text-slate-400">
                  Behavioral profile grounded in uploaded CSV
                </span>
              )}
              {userRole !== 'viewer' && (
                <button
                  type="button"
                  onClick={() => {
                    const cid = drawerCustomer.customerID;
                    setDrawerCustomer(null);
                    void handleAgentClick(cid);
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-xs font-semibold text-white cursor-pointer"
                >
                  <Bot className="w-3.5 h-3.5" /> Launch AI Save Workflow
                </button>
              )}
            </div>
          )
        }
      >
        {drawerCustomer && (
          <div className="space-y-4 text-xs">
            {/* Derived Intelligence */}
            <div>
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-2">
                Derived Intelligence
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5">
                  <div className="text-slate-500 dark:text-slate-400">
                    {hasGroundTruth ? 'Churn Probability' : 'Behavioral Risk Index'}
                  </div>
                  <div className="text-xl font-bold font-mono text-rose-600 dark:text-rose-400 mt-1">
                    {(drawerCustomer.churn_probability * 100).toFixed(1)}%
                  </div>
                </div>
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5">
                  <div className="text-slate-500 dark:text-slate-400">Revenue Exposure</div>
                  <div className="text-xl font-bold font-mono text-slate-900 dark:text-slate-100 mt-1">
                    {formatMoney(drawerCustomer.revenue_at_risk)}
                  </div>
                </div>
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5">
                  <div className="text-slate-500 dark:text-slate-400">Estimated CLV</div>
                  <div className="text-lg font-bold font-mono mt-1">
                    {formatMoney(drawerCustomer.estimated_clv)}
                  </div>
                </div>
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5">
                  <div className="text-slate-500 dark:text-slate-400">Segment</div>
                  <div className="text-xs font-bold mt-1.5 text-indigo-600 dark:text-indigo-400">
                    {drawerCustomer.segment_name}
                  </div>
                </div>
              </div>
            </div>

            {drawerCustomer.is_anomaly === 1 && (
              <div className="rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 p-3.5 flex items-start gap-2 text-amber-900 dark:text-amber-200">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <div>
                  <div className="font-semibold">Behavioral Anomaly Flagged</div>
                  <p className="mt-0.5 opacity-90">
                    Isolation Forest &amp; Autoencoder detected unusual activity compared to peer records.
                  </p>
                </div>
              </div>
            )}

            {/* Raw Uploaded Customer Attributes */}
            <div>
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-2">
                Source Record Attributes ({drawerRawEntries.length} fields from CSV)
              </div>
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
                {drawerRawEntries.map(([key, val]) => (
                  <div key={key} className="px-3.5 py-2.5 flex justify-between gap-4">
                    <span className="text-slate-500 dark:text-slate-400">
                      {key.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())}
                    </span>
                    <span className="font-semibold text-slate-900 dark:text-slate-100 text-right break-all">
                      {String(val)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </ContextualDrawer>
    </div>
  );
}
