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
import { AlertTriangle, Bot, Download, Eye, Loader2, Search } from 'lucide-react';
import { api } from '@/lib/api';
import type { CustomerRecord } from '@/lib/types';

interface Props {
  activeModel: string;
  segments: string[];
  userRole: string;
  onInspectCustomer: (c: CustomerRecord) => void;
  onTriggerAgent: (customerId: string) => void;
}

export default function CustomerIntelligenceModule({
  activeModel,
  segments,
  userRole,
  onInspectCustomer,
  onTriggerAgent,
}: Props) {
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

  const columns = useMemo<ColumnDef<CustomerRecord>[]>(
    () => [
      {
        accessorKey: 'customerID',
        header: 'Customer ID',
        cell: (info) => <span className="font-mono font-bold text-slate-900">{String(info.getValue())}</span>,
      },
      {
        accessorKey: 'churn_probability',
        header: 'Leave Risk',
        cell: (info) => {
          const v = Number(info.getValue()) * 100;
          const color = v >= 45 ? 'text-rose-700' : v >= 25 ? 'text-amber-700' : 'text-emerald-700';
          return <span className={`font-mono font-bold ${color}`}>{v.toFixed(1)}%</span>;
        },
      },
      {
        accessorKey: 'segment_name',
        header: 'Customer Segment',
        cell: (info) => (
          <span className="text-xs font-medium text-slate-700">{String(info.getValue())}</span>
        ),
      },
      {
        accessorKey: 'revenue_at_risk',
        header: 'Revenue at Risk',
        cell: (info) => <span className="font-mono font-semibold">${Number(info.getValue()).toFixed(0)}</span>,
      },
      {
        accessorKey: 'Contract',
        header: 'Plan Term',
      },
      {
        accessorKey: 'tenure',
        header: 'Stay',
        cell: (info) => <span className="font-mono">{String(info.getValue())}m</span>,
      },
      {
        accessorKey: 'is_anomaly',
        header: 'Pattern Alert',
        cell: (info) =>
          Number(info.getValue()) === 1 ? (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-100 text-amber-800">
              <AlertTriangle className="w-3 h-3" /> Unusual
            </span>
          ) : (
            <span className="text-[11px] text-slate-400">Normal</span>
          ),
      },
      {
        id: 'actions',
        header: 'Actions',
        cell: ({ row }) => {
          const c = row.original;
          const busy = triggeringId === c.customerID;
          return (
            <div className="flex justify-end gap-1.5">
              <button
                onClick={() => onInspectCustomer(c)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-indigo-50 text-slate-700 hover:text-indigo-700 font-semibold transition cursor-pointer"
              >
                <Eye className="w-3.5 h-3.5" /> Drivers
              </button>
              {userRole !== 'viewer' && (
                <button
                  disabled={busy}
                  onClick={() => handleAgentClick(c.customerID)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white font-semibold transition cursor-pointer"
                >
                  {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Bot className="w-3.5 h-3.5" />}
                  Draft AI Save
                </button>
              )}
            </div>
          );
        },
      },
    ],
    [triggeringId, onInspectCustomer]
  );

  const table = useReactTable({
    data: items,
    columns,
    state: { sorting },
    onSortingChange: setSorting,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
  });

  return (
    <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm space-y-5">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-slate-100 pb-4">
        <div>
          <h2 className="text-lg font-bold text-slate-900">
            Customer Intelligence Directory ({total.toLocaleString()} Accounts)
          </h2>
          <p className="text-xs text-slate-500">
            Interactive TanStack customer directory showing churn probability, behavioral segment, CLV exposure, and instant AI agent workflow creation.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {loading && <Loader2 className="w-4 h-4 text-indigo-600 animate-spin" />}
          <button
            type="button"
            disabled={items.length === 0}
            onClick={() => {
              const header = 'customerID,churn_probability,segment_name,revenue_at_risk,Contract,tenure,is_anomaly';
              const rows = items.map(
                (r) =>
                  `${r.customerID},${r.churn_probability},"${r.segment_name}",${r.revenue_at_risk},"${r.Contract}",${r.tenure},${r.is_anomaly}`
              );
              const blob = new Blob([[header, ...rows].join('\n')], { type: 'text/csv' });
              const url = URL.createObjectURL(blob);
              const a = document.createElement('a');
              a.href = url;
              a.download = 'retentioniq_customer_directory.csv';
              a.click();
              URL.revokeObjectURL(url);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 hover:bg-slate-50 disabled:opacity-40 text-xs font-semibold text-slate-700 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" /> Export View CSV
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="text"
            placeholder="Search Customer ID..."
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-300 bg-slate-50"
          />
        </div>

        <select
          value={riskTier}
          onChange={(e) => {
            setRiskTier(e.target.value);
            setPage(1);
          }}
          className="rounded-lg border border-slate-300 p-2 bg-white"
        >
          <option value="all">All Risk Levels</option>
          <option value="high">High Risk (45%+)</option>
          <option value="moderate">Moderate Risk (25% – 45%)</option>
          <option value="low">Low Risk (Under 25%)</option>
        </select>

        <select
          value={segment}
          onChange={(e) => {
            setSegment(e.target.value);
            setPage(1);
          }}
          className="rounded-lg border border-slate-300 p-2 bg-white"
        >
          <option value="all">All Behavioral Segments</option>
          {segments.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>

        <label className="flex items-center gap-2 px-3 py-2 rounded-lg border border-slate-300 bg-slate-50 cursor-pointer font-medium text-slate-700">
          <input
            type="checkbox"
            checked={anomalyOnly}
            onChange={(e) => {
              setAnomalyOnly(e.target.checked);
              setPage(1);
            }}
            className="accent-indigo-600"
          />
          Show Unusual Behavior Alerts Only
        </label>
      </div>

      {/* TanStack Table */}
      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead>
            {table.getHeaderGroups().map((hg) => (
              <tr key={hg.id} className="bg-slate-900 text-white">
                {hg.headers.map((header) => (
                  <th
                    key={header.id}
                    onClick={header.column.getToggleSortingHandler()}
                    className="p-3 first:rounded-tl-lg last:rounded-tr-lg cursor-pointer select-none whitespace-nowrap"
                  >
                    {flexRender(header.column.columnDef.header, header.getContext())}
                  </th>
                ))}
              </tr>
            ))}
          </thead>
          <tbody className="divide-y divide-slate-100">
            {table.getRowModel().rows.map((row) => (
              <tr key={row.id} className="hover:bg-slate-50">
                {row.getVisibleCells().map((cell) => (
                  <td key={cell.id} className="p-3 whitespace-nowrap">
                    {flexRender(cell.column.columnDef.cell, cell.getContext())}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="flex items-center justify-between text-xs text-slate-600 pt-2">
        <span>
          Page {page} of {totalPages}
        </span>
        <div className="flex gap-2">
          <button
            disabled={page <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            className="px-3 py-1.5 rounded-lg border border-slate-300 disabled:opacity-40 cursor-pointer"
          >
            Previous
          </button>
          <button
            disabled={page >= totalPages}
            onClick={() => setPage((p) => p + 1)}
            className="px-3 py-1.5 rounded-lg border border-slate-300 disabled:opacity-40 cursor-pointer"
          >
            Next
          </button>
        </div>
      </div>
    </div>
  );
}
