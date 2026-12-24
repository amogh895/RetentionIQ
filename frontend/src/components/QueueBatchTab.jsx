import React, { useEffect, useState } from 'react';
import { Download, Eye, FileSpreadsheet, Loader2, Search, UploadCloud } from 'lucide-react';
import { api } from '../api';

export default function QueueBatchTab({ activeModel, onInspectCustomer }) {
  const [customers, setCustomers] = useState({ items: [], total: 0, page: 1, total_pages: 1 });
  const [search, setSearch] = useState('');
  const [riskTier, setRiskTier] = useState('all');
  const [contract, setContract] = useState('all');
  const [decile, setDecile] = useState('all');
  const [page, setPage] = useState(1);
  const [loadingQueue, setLoadingQueue] = useState(false);

  // Batch scoring state
  const [batchFile, setBatchFile] = useState(null);
  const [batchThreshold, setBatchThreshold] = useState(0.21);
  const [batchResult, setBatchResult] = useState(null);
  const [batchLoading, setBatchLoading] = useState(false);
  const [batchError, setBatchError] = useState('');

  useEffect(() => {
    let cancelled = false;
    async function loadQueue() {
      setLoadingQueue(true);
      try {
        const res = await api.customers({
          model_name: activeModel,
          search,
          risk_tier: riskTier,
          contract,
          decile,
          page,
          page_size: 12,
        });
        if (!cancelled) setCustomers(res);
      } finally {
        if (!cancelled) setLoadingQueue(false);
      }
    }
    const timer = setTimeout(loadQueue, 150);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [activeModel, search, riskTier, contract, decile, page]);

  const handleBatchSubmit = async (e) => {
    e.preventDefault();
    if (!batchFile) return;
    setBatchLoading(true);
    setBatchError('');
    try {
      const res = await api.batchPredict(batchFile, activeModel, batchThreshold);
      setBatchResult(res);
    } catch (err) {
      setBatchError(err.message);
    } finally {
      setBatchLoading(false);
    }
  };

  const downloadSampleCsv = () => {
    const headers =
      'customerID,gender,SeniorCitizen,Partner,Dependents,tenure,PhoneService,MultipleLines,InternetService,OnlineSecurity,OnlineBackup,DeviceProtection,TechSupport,StreamingTV,StreamingMovies,Contract,PaperlessBilling,PaymentMethod,MonthlyCharges,TotalCharges';
    const rows = [
      'DEMO-1001,Female,0,No,No,2,Yes,No,Fiber optic,No,No,No,No,Yes,No,Month-to-month,Yes,Electronic check,84.50,169.00',
      'DEMO-1002,Male,1,Yes,No,11,Yes,Yes,Fiber optic,No,Yes,No,No,Yes,Yes,Month-to-month,Yes,Electronic check,99.20,1091.20',
      'DEMO-1003,Female,0,Yes,Yes,54,Yes,Yes,DSL,Yes,Yes,Yes,Yes,No,No,Two year,No,Credit card (automatic),68.40,3693.60',
      'DEMO-1004,Male,0,No,No,1,No,No phone service,DSL,No,No,No,No,No,No,Month-to-month,Yes,Mailed check,25.20,25.20',
    ];
    const blob = new Blob([`${headers}\n${rows.join('\n')}`], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'retentioniq_sample_batch.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const downloadScoredCsv = () => {
    if (!batchResult?.csv_content) return;
    const blob = new Blob([batchResult.csv_content], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `retentioniq_scored_${activeModel.toLowerCase().replace(/\s+/g, '_')}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const tierPill = (lvl) => {
    if (lvl === 'high') return 'bg-rose-100 text-rose-800 border-rose-200';
    if (lvl === 'moderate') return 'bg-amber-100 text-amber-800 border-amber-200';
    return 'bg-emerald-100 text-emerald-800 border-emerald-200';
  };

  return (
    <div className="space-y-8">
      {/* Live Retention Priority Queue */}
      <section className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm space-y-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              Live Holdout Priority Queue ({customers.total} Accounts)
            </h2>
            <p className="text-xs text-slate-500">
              Real IBM Telco holdout customers ranked by {activeModel} churn probability. Click Inspect to open SHAP drivers.
            </p>
          </div>
          {loadingQueue && <Loader2 className="w-4 h-4 text-indigo-600 animate-spin" />}
        </div>

        {/* Filters */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              placeholder="Search customerID..."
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
            <option value="all">All Risk Tiers</option>
            <option value="high">Tier 3: Priority At-Risk (&ge; 45%)</option>
            <option value="moderate">Tier 2: Moderate (25% – 45%)</option>
            <option value="low">Tier 1: Low Risk (&lt; 25%)</option>
          </select>

          <select
            value={contract}
            onChange={(e) => {
              setContract(e.target.value);
              setPage(1);
            }}
            className="rounded-lg border border-slate-300 p-2 bg-white"
          >
            <option value="all">All Contracts</option>
            <option value="Month-to-month">Month-to-month</option>
            <option value="One year">One year</option>
            <option value="Two year">Two year</option>
          </select>

          <select
            value={decile}
            onChange={(e) => {
              setDecile(e.target.value);
              setPage(1);
            }}
            className="rounded-lg border border-slate-300 p-2 bg-white"
          >
            <option value="all">All Deciles (D1 – D10)</option>
            {Array.from({ length: 10 }, (_, i) => `D${i + 1}`).map((d) => (
              <option key={d} value={d}>
                Decile {d}
              </option>
            ))}
          </select>
        </div>

        {/* Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="bg-slate-900 text-white">
                <th className="p-3 rounded-tl-lg">Customer ID</th>
                <th className="p-3">Decile</th>
                <th className="p-3">Churn Risk</th>
                <th className="p-3">Tier</th>
                <th className="p-3">Contract</th>
                <th className="p-3">Tenure</th>
                <th className="p-3">Monthly</th>
                <th className="p-3">Payment Method</th>
                <th className="p-3">Observed</th>
                <th className="p-3 rounded-tr-lg text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {customers.items.map((c) => (
                <tr key={c.customerID} className="hover:bg-slate-50">
                  <td className="p-3 font-mono font-bold text-slate-900">{c.customerID}</td>
                  <td className="p-3 font-mono font-semibold text-purple-700">{c.decile}</td>
                  <td className="p-3 font-mono font-bold text-slate-900">
                    {(c.churn_probability * 100).toFixed(1)}%
                  </td>
                  <td className="p-3">
                    <span className={`px-2 py-0.5 rounded-full border text-[10px] font-semibold uppercase ${tierPill(c.risk_level)}`}>
                      {c.risk_level}
                    </span>
                  </td>
                  <td className="p-3">{c.Contract}</td>
                  <td className="p-3 font-mono">{c.tenure}m</td>
                  <td className="p-3 font-mono">${c.MonthlyCharges.toFixed(2)}</td>
                  <td className="p-3 text-slate-600">{c.PaymentMethod}</td>
                  <td className="p-3">
                    {c.actual_churn === 1 ? (
                      <span className="text-rose-600 font-semibold">Churned</span>
                    ) : (
                      <span className="text-slate-500">Retained</span>
                    )}
                  </td>
                  <td className="p-3 text-right">
                    <button
                      onClick={() => onInspectCustomer(c)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 font-semibold transition cursor-pointer"
                    >
                      <Eye className="w-3.5 h-3.5" /> Inspect SHAP
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        <div className="flex items-center justify-between text-xs text-slate-600 pt-2">
          <span>
            Page {customers.page} of {customers.total_pages}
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
              disabled={page >= customers.total_pages}
              onClick={() => setPage((p) => p + 1)}
              className="px-3 py-1.5 rounded-lg border border-slate-300 disabled:opacity-40 cursor-pointer"
            >
              Next
            </button>
          </div>
        </div>
      </section>

      {/* Batch CSV Scoring Section */}
      <section className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div>
            <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
              <FileSpreadsheet className="w-5 h-5 text-indigo-600" />
              Batch Customer CSV Scoring Pipeline
            </h2>
            <p className="text-xs text-slate-500">
              Upload any Telco-formatted CSV file to run automated cleaning, feature engineering, and {activeModel} scoring via <code className="text-indigo-600 font-semibold">POST /api/batch-predict</code>.
            </p>
          </div>
          <button
            onClick={downloadSampleCsv}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-300 hover:bg-slate-50 text-slate-700 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" /> Download Sample CSV
          </button>
        </div>

        <form onSubmit={handleBatchSubmit} className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
          <div className="md:col-span-6">
            <label className="text-xs font-semibold text-slate-700 block mb-1.5">
              Select Customer CSV File
            </label>
            <label className="flex items-center gap-3 px-4 py-2.5 rounded-xl border border-dashed border-slate-300 bg-slate-50 hover:bg-indigo-50/40 cursor-pointer text-xs text-slate-600">
              <UploadCloud className="w-4 h-4 text-indigo-600 shrink-0" />
              <span className="truncate">{batchFile ? batchFile.name : 'Choose .csv file...'}</span>
              <input
                type="file"
                accept=".csv"
                onChange={(e) => setBatchFile(e.target.files?.[0] || null)}
                className="hidden"
              />
            </label>
          </div>

          <div className="md:col-span-3">
            <label className="text-xs font-semibold text-slate-700 block mb-1.5">
              Outreach Threshold: <span className="font-mono text-indigo-700">{batchThreshold.toFixed(2)}</span>
            </label>
            <input
              type="range"
              min={0.05}
              max={0.80}
              step={0.01}
              value={batchThreshold}
              onChange={(e) => setBatchThreshold(Number(e.target.value))}
              className="w-full accent-indigo-600"
            />
          </div>

          <div className="md:col-span-3">
            <button
              type="submit"
              disabled={!batchFile || batchLoading}
              className="w-full py-2.5 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-semibold flex items-center justify-center gap-2 transition cursor-pointer"
            >
              {batchLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <UploadCloud className="w-4 h-4" />}
              Score Batch CSV
            </button>
          </div>
        </form>

        {batchError && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs">
            {batchError}
          </div>
        )}

        {batchResult && (
          <div className="space-y-4 pt-2">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                <div className="text-slate-500">Rows Scored</div>
                <div className="text-xl font-bold font-mono text-slate-900 mt-0.5">
                  {batchResult.summary.total_scored}
                </div>
              </div>
              <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200">
                <div className="text-rose-700">Flagged for Retention</div>
                <div className="text-xl font-bold font-mono text-rose-900 mt-0.5">
                  {batchResult.summary.flagged_count}
                </div>
              </div>
              <div className="p-3.5 rounded-xl bg-indigo-50 border border-indigo-200">
                <div className="text-indigo-700">Avg Churn Risk</div>
                <div className="text-xl font-bold font-mono text-indigo-900 mt-0.5">
                  {(batchResult.summary.avg_churn_probability * 100).toFixed(1)}%
                </div>
              </div>
              <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-between">
                <div>
                  <div className="text-emerald-700">LTV at Risk</div>
                  <div className="text-lg font-bold font-mono text-emerald-900 mt-0.5">
                    ${Math.round(batchResult.summary.total_expected_ltv_at_risk).toLocaleString()}
                  </div>
                </div>
                <button
                  onClick={downloadScoredCsv}
                  className="p-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer"
                  title="Download Scored CSV"
                >
                  <Download className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="bg-slate-100 text-slate-700">
                    <th className="p-2.5">customerID</th>
                    <th className="p-2.5">Contract</th>
                    <th className="p-2.5">Tenure</th>
                    <th className="p-2.5">Monthly</th>
                    <th className="p-2.5">Churn Prob</th>
                    <th className="p-2.5">Risk Tier</th>
                    <th className="p-2.5">Flagged</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {batchResult.top_at_risk.slice(0, 15).map((r) => (
                    <tr key={r.customerID}>
                      <td className="p-2.5 font-mono font-semibold">{r.customerID}</td>
                      <td className="p-2.5">{r.Contract}</td>
                      <td className="p-2.5 font-mono">{r.tenure}m</td>
                      <td className="p-2.5 font-mono">${r.MonthlyCharges}</td>
                      <td className="p-2.5 font-mono font-bold">{(r.churn_probability * 100).toFixed(1)}%</td>
                      <td className="p-2.5">{r.risk_level}</td>
                      <td className="p-2.5 font-semibold">
                        {r.flagged_for_retention ? 'YES' : 'NO'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
