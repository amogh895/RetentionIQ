import React, { useEffect, useState } from 'react';
import { Loader2, RotateCcw, Sliders } from 'lucide-react';
import { api } from '../api';

const DEFAULT_ECON = {
  threshold: 0.21,
  outreach_cost: 25,
  lost_ltv: 650,
  tp_adjustment_cost: 60,
  recovery_rate: 0.45,
  capacity_pct: 0.30,
  overflow_penalty: 30,
};

export default function SimulatorTab({ activeModel }) {
  const [params, setParams] = useState(DEFAULT_ECON);
  const [sim, setSim] = useState(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let cancelled = false;
    async function runSim() {
      setLoading(true);
      try {
        const res = await api.simulate({ ...params, model_name: activeModel });
        if (!cancelled) setSim(res);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    const t = setTimeout(runSim, 100);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [params, activeModel]);

  const selected = sim?.selected;
  const optimal = sim?.optimal;
  const naive = sim?.naive_default;

  const renderFrontierChart = () => {
    if (!sim?.curve?.length) return null;
    const width = 680;
    const height = 252;
    const padL = 56;
    const padR = 20;
    const padT = 32;
    const padB = 34;

    const savingsVals = sim.curve.map((p) => p.net_savings);
    const minY = Math.min(0, ...savingsVals);
    const maxY = Math.max(1000, ...savingsVals);

    const xPos = (th) => padL + ((th - 0.05) / 0.90) * (width - padL - padR);
    const yPos = (val) =>
      height - padB - ((val - minY) / (maxY - minY || 1)) * (height - padT - padB);

    const pathD = sim.curve
      .map((p, i) => `${i === 0 ? 'M' : 'L'} ${xPos(p.threshold).toFixed(1)} ${yPos(p.net_savings).toFixed(1)}`)
      .join(' ');

    const selX = xPos(selected.threshold);
    const selY = yPos(selected.net_savings);
    const optX = xPos(optimal.threshold);
    const naiveX = xPos(0.5);

    return (
      <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-auto">
        <line x1={padL} y1={yPos(0)} x2={width - padR} y2={yPos(0)} stroke="#CBD5E1" strokeDasharray="4 4" />
        <line x1={optX} y1={padT} x2={optX} y2={height - padB} stroke="#059669" strokeDasharray="5 3" strokeWidth="1.5" />
        <line x1={naiveX} y1={padT} x2={naiveX} y2={height - padB} stroke="#DC2626" strokeDasharray="3 3" strokeWidth="1.5" />

        <path d={pathD} fill="none" stroke="#4F46E5" strokeWidth="2.8" strokeLinejoin="round" />
        <circle cx={selX} cy={selY} r="6" fill="#4F46E5" stroke="#FFFFFF" strokeWidth="2" />

        <text x={padL} y={padT + 10} fontSize="10" fill="#64748B">
          ${Math.round(maxY / 1000)}k
        </text>
        <text x={padL} y={height - padB - 4} fontSize="10" fill="#64748B">
          ${Math.round(minY / 1000)}k
        </text>
        <text x={optX + 4} y={16} fontSize="10" fontWeight="bold" fill="#059669">
          Best Cutoff ({Math.round(optimal.threshold * 100)}%)
        </text>
        <text x={naiveX + 4} y={16} fontSize="10" fontWeight="bold" fill="#DC2626">
          Standard 50% Cutoff
        </text>
        <text x={width / 2} y={height - 6} fontSize="11" textAnchor="middle" fill="#475569">
          Risk Cutoff to Trigger a Retention Call (Lower = Call More Customers)
        </text>
      </svg>
    );
  };

  return (
    <div className="space-y-6">
      <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-slate-900">Outreach Budget &amp; Savings Planner</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Find the sweet spot between calling too many happy customers and missing people who are about to cancel.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => setParams((p) => ({ ...p, threshold: 0.5 }))}
            className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-300 hover:bg-slate-50 text-slate-700 cursor-pointer"
          >
            Standard 50% Cutoff
          </button>
          {optimal && (
            <button
              onClick={() => setParams((p) => ({ ...p, threshold: optimal.threshold }))}
              className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white cursor-pointer"
            >
              Use Recommended Cutoff ({Math.round(optimal.threshold * 100)}%)
            </button>
          )}
          <button
            onClick={() => setParams(DEFAULT_ECON)}
            className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 flex items-center gap-1 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" /> Reset
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-4 bg-white rounded-2xl border border-slate-200 p-6 shadow-sm space-y-5">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <h3 className="text-sm font-bold text-slate-800 flex items-center gap-1.5">
              <Sliders className="w-4 h-4 text-indigo-600" /> Your Business Assumptions
            </h3>
            {loading && <Loader2 className="w-4 h-4 text-indigo-600 animate-spin" />}
          </div>

          <div className="bg-indigo-50/70 p-4 rounded-xl border border-indigo-200">
            <div className="flex justify-between items-center mb-1">
              <span className="text-xs font-bold text-indigo-900">Call Customers Above Risk</span>
              <span className="text-lg font-extrabold font-mono text-indigo-700">
                {Math.round(params.threshold * 100)}%
              </span>
            </div>
            <input
              type="range"
              min={0.05}
              max={0.95}
              step={0.01}
              value={params.threshold}
              onChange={(e) => setParams((p) => ({ ...p, threshold: Number(e.target.value) }))}
              className="w-full accent-indigo-600"
            />
          </div>

          <div className="space-y-3 text-xs">
            <div>
              <div className="flex justify-between font-medium text-slate-700 mb-1">
                <span>Cost per Retention Call</span>
                <span className="font-mono font-bold">${params.outreach_cost}</span>
              </div>
              <input
                type="range"
                min={5}
                max={100}
                step={5}
                value={params.outreach_cost}
                onChange={(e) => setParams((p) => ({ ...p, outreach_cost: Number(e.target.value) }))}
                className="w-full accent-slate-700"
              />
            </div>

            <div>
              <div className="flex justify-between font-medium text-slate-700 mb-1">
                <span>Annual Value of One Customer</span>
                <span className="font-mono font-bold">${params.lost_ltv}</span>
              </div>
              <input
                type="range"
                min={200}
                max={1500}
                step={25}
                value={params.lost_ltv}
                onChange={(e) => setParams((p) => ({ ...p, lost_ltv: Number(e.target.value) }))}
                className="w-full accent-slate-700"
              />
            </div>

            <div>
              <div className="flex justify-between font-medium text-slate-700 mb-1">
                <span>Offer Save Rate (% who stay)</span>
                <span className="font-mono font-bold">{Math.round(params.recovery_rate * 100)}%</span>
              </div>
              <input
                type="range"
                min={0.15}
                max={0.85}
                step={0.05}
                value={params.recovery_rate}
                onChange={(e) => setParams((p) => ({ ...p, recovery_rate: Number(e.target.value) }))}
                className="w-full accent-slate-700"
              />
            </div>

            <div>
              <div className="flex justify-between font-medium text-slate-700 mb-1">
                <span>Team Call Capacity</span>
                <span className="font-mono font-bold">
                  {Math.round(params.capacity_pct * 100)}% ({sim?.capacity_limit || 422} calls)
                </span>
              </div>
              <input
                type="range"
                min={0.10}
                max={0.70}
                step={0.05}
                value={params.capacity_pct}
                onChange={(e) => setParams((p) => ({ ...p, capacity_pct: Number(e.target.value) }))}
                className="w-full accent-slate-700"
              />
            </div>
          </div>
        </div>

        <div className="lg:col-span-8 space-y-5">
          {selected && (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
                  <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                    Net Revenue Saved
                  </div>
                  <div className="text-2xl font-extrabold font-mono text-indigo-700 mt-1">
                    ${Math.round(selected.net_savings).toLocaleString()}
                  </div>
                  <div
                    className={`text-xs mt-2 font-medium ${
                      sim.savings_delta_vs_naive >= 0 ? 'text-emerald-600' : 'text-rose-600'
                    }`}
                  >
                    {sim.savings_delta_vs_naive >= 0 ? '+' : '-'}$
                    {Math.abs(Math.round(sim.savings_delta_vs_naive)).toLocaleString()} vs 50% rule
                  </div>
                </div>

                <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
                  <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                    At-Risk Customers Caught
                  </div>
                  <div className="text-2xl font-extrabold font-mono text-purple-700 mt-1">
                    {(selected.recall * 100).toFixed(1)}%
                  </div>
                  <div className="text-xs text-slate-500 mt-2">
                    {selected.tp} of {sim.total_churners} leavers reached
                  </div>
                </div>

                <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
                  <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                    Total Calls Scheduled
                  </div>
                  <div className="text-2xl font-extrabold font-mono text-slate-900 mt-1">
                    {selected.total_flagged}
                  </div>
                  <div className="text-xs text-slate-500 mt-2">
                    Hit rate: {(selected.precision * 100).toFixed(0)}% | Extra overflow: {selected.overflow}
                  </div>
                </div>
              </div>

              <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm">
                <div className="flex justify-between items-center mb-3">
                  <h3 className="text-sm font-bold text-slate-900">Net Revenue Saved Across Risk Cutoffs</h3>
                  {naive && (
                    <span className="text-xs text-slate-500 font-mono">
                      Standard 50% Cutoff: ${Math.round(naive.net_savings).toLocaleString()}
                    </span>
                  )}
                </div>
                {renderFrontierChart()}
              </div>

              <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm">
                <div className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-3">
                  Customer Outreach Breakdown ({sim.cohort_size.toLocaleString()} Customers)
                </div>
                <div className="h-7 w-full rounded-full overflow-hidden flex bg-slate-100">
                  <div
                    className="bg-emerald-500 text-[10px] text-white font-bold flex items-center justify-center transition-all"
                    style={{ width: `${(selected.tp / sim.cohort_size) * 100}%` }}
                  >
                    {selected.tp}
                  </div>
                  <div
                    className="bg-amber-400 text-[10px] text-slate-900 font-bold flex items-center justify-center transition-all"
                    style={{ width: `${(selected.fp / sim.cohort_size) * 100}%` }}
                  >
                    {selected.fp}
                  </div>
                  <div
                    className="bg-rose-500 text-[10px] text-white font-bold flex items-center justify-center transition-all"
                    style={{ width: `${(selected.fn / sim.cohort_size) * 100}%` }}
                  >
                    {selected.fn}
                  </div>
                  <div
                    className="bg-slate-300 text-[10px] text-slate-800 font-bold flex items-center justify-center transition-all"
                    style={{ width: `${(selected.tn / sim.cohort_size) * 100}%` }}
                  >
                    {selected.tn}
                  </div>
                </div>
                <div className="flex flex-wrap gap-4 mt-3 text-xs text-slate-600">
                  <span className="flex items-center gap-1.5">
                    <span className="w-3 h-3 rounded-xs bg-emerald-500" /> Right Call (Would Have Left): {selected.tp}
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="w-3 h-3 rounded-xs bg-amber-400" /> Courtesy Check-in (Would Stay): {selected.fp}
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="w-3 h-3 rounded-xs bg-rose-500" /> Missed Departure: {selected.fn}
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="w-3 h-3 rounded-xs bg-slate-300" /> Loyal (No Call Needed): {selected.tn}
                  </span>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
