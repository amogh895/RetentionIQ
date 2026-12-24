import React, { useEffect, useRef, useState } from 'react';
import {
  BarChart2,
  BrainCircuit,
  Layers,
  ListChecks,
  Loader2,
  RotateCcw,
  ServerCrash,
  Sliders,
  Upload,
} from 'lucide-react';
import { api } from './api';
import OverviewTab from './components/OverviewTab';
import PredictTab from './components/PredictTab';
import SimulatorTab from './components/SimulatorTab';
import QueueBatchTab from './components/QueueBatchTab';

const TABS = [
  { id: 'overview', label: 'Overview & Benchmarks', icon: BarChart2 },
  { id: 'predict', label: 'Live SHAP Predictor', icon: BrainCircuit },
  { id: 'simulator', label: 'Policy Simulator', icon: Sliders },
  { id: 'queue', label: 'Priority Queue & Batch CSV', icon: ListChecks },
];

export default function App() {
  const [activeTab, setActiveTab] = useState('overview');
  const [activeModel, setActiveModel] = useState('LightGBM');
  const [overview, setOverview] = useState(null);
  const [health, setHealth] = useState(null);
  const [loading, setLoading] = useState(true);
  const [uploadingDataset, setUploadingDataset] = useState(false);
  const [datasetError, setDatasetError] = useState('');
  const [error, setError] = useState('');
  const [seededCustomer, setSeededCustomer] = useState(null);
  const [datasetVersion, setDatasetVersion] = useState(0);
  const fileInputRef = useRef(null);

  useEffect(() => {
    async function init() {
      try {
        const [h, ov] = await Promise.all([api.health(), api.overview(activeModel)]);
        setHealth(h);
        setOverview(ov);
      } catch (err) {
        setError(err.message || 'Unable to connect to RetentionIQ FastAPI backend.');
      } finally {
        setLoading(false);
      }
    }
    init();
  }, []);

  const handleModelChange = async (newModel) => {
    setActiveModel(newModel);
    try {
      const ov = await api.overview(newModel);
      setOverview(ov);
    } catch {
      // keep current overview if transient error
    }
  };

  const handleDatasetUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingDataset(true);
    setDatasetError('');
    try {
      const ov = await api.uploadDataset(file, activeModel);
      setOverview(ov);
      setHealth((prev) =>
        prev
          ? {
              ...prev,
              dataset_records: ov.sample_size_total,
              holdout_records: ov.test_samples,
              dataset_name: ov.dataset,
              is_custom_dataset: ov.is_custom_dataset,
              has_ground_truth: ov.has_ground_truth,
            }
          : prev
      );
      setDatasetVersion((v) => v + 1);
    } catch (err) {
      setDatasetError(err.message || 'Failed to load uploaded CSV.');
    } finally {
      setUploadingDataset(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleResetDataset = async () => {
    setUploadingDataset(true);
    setDatasetError('');
    try {
      const ov = await api.resetDataset(activeModel);
      setOverview(ov);
      setHealth((prev) =>
        prev
          ? {
              ...prev,
              dataset_records: ov.sample_size_total,
              holdout_records: ov.test_samples,
              dataset_name: ov.dataset,
              is_custom_dataset: ov.is_custom_dataset,
              has_ground_truth: ov.has_ground_truth,
            }
          : prev
      );
      setDatasetVersion((v) => v + 1);
    } catch (err) {
      setDatasetError(err.message || 'Failed to reset dataset.');
    } finally {
      setUploadingDataset(false);
    }
  };

  const handleInspectCustomer = (cust) => {
    setSeededCustomer({
      customerID: cust.customerID,
      gender: cust.gender,
      SeniorCitizen: cust.SeniorCitizen,
      Partner: cust.Partner,
      Dependents: cust.Dependents,
      tenure: cust.tenure,
      PhoneService: cust.PhoneService,
      MultipleLines: cust.MultipleLines,
      InternetService: cust.InternetService,
      OnlineSecurity: cust.OnlineSecurity,
      OnlineBackup: cust.OnlineBackup,
      DeviceProtection: cust.DeviceProtection,
      TechSupport: cust.TechSupport,
      StreamingTV: cust.StreamingTV,
      StreamingMovies: cust.StreamingMovies,
      Contract: cust.Contract,
      PaperlessBilling: cust.PaperlessBilling,
      PaymentMethod: cust.PaymentMethod,
      MonthlyCharges: cust.MonthlyCharges,
      TotalCharges: cust.TotalCharges,
    });
    setActiveTab('predict');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      {/* Header */}
      <header className="bg-gradient-to-r from-slate-950 via-indigo-950 to-slate-900 text-white border-b border-indigo-500/20 shadow-lg">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md text-[11px] font-bold uppercase tracking-wider bg-indigo-500/20 text-indigo-300 border border-indigo-400/30">
                <Layers className="w-3.5 h-3.5" /> RetentionIQ Platform
              </span>
              {health ? (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-emerald-500/15 text-emerald-300 border border-emerald-400/30">
                  <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                  Backend Live &bull; {health.dataset_records.toLocaleString()} Records
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-amber-500/15 text-amber-300">
                  Connecting to API...
                </span>
              )}
              {overview?.is_custom_dataset && (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-amber-500/20 text-amber-200 border border-amber-400/40">
                  Custom CSV Active
                </span>
              )}
            </div>
            <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight mt-1.5">
              Customer Churn Prediction &amp; Retention Prioritization System
            </h1>
          </div>

          {/* Dataset Upload + Model Switcher */}
          <div className="flex flex-wrap items-center gap-2.5">
            <input
              ref={fileInputRef}
              type="file"
              accept=".csv"
              onChange={handleDatasetUpload}
              className="hidden"
            />
            <button
              type="button"
              disabled={uploadingDataset}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-xs font-semibold transition cursor-pointer"
            >
              {uploadingDataset ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
              {uploadingDataset ? 'Recomputing Models...' : 'Upload CSV Dataset'}
            </button>

            {overview?.is_custom_dataset && (
              <button
                type="button"
                disabled={uploadingDataset}
                onClick={handleResetDataset}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-slate-200 text-xs font-semibold border border-white/15 transition cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" /> Reset Default
              </button>
            )}

            <div className="flex items-center gap-2.5 bg-white/5 border border-white/10 rounded-xl px-3 py-1.5">
              <span className="text-xs text-slate-300 font-medium">Model:</span>
              <select
                value={activeModel}
                onChange={(e) => handleModelChange(e.target.value)}
                className="bg-slate-900 text-indigo-200 text-xs font-semibold rounded-lg border border-indigo-400/30 px-2.5 py-1 focus:outline-none"
              >
                {(overview?.available_models || ['LightGBM', 'XGBoost', 'Random Forest', 'Logistic Regression']).map(
                  (m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  )
                )}
              </select>
            </div>
          </div>
        </div>

        {/* Nav Tabs */}
        <div className="max-w-7xl mx-auto px-4 sm:px-6 flex overflow-x-auto gap-1 pt-1">
          {TABS.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`flex items-center gap-2 px-4 py-2.5 text-xs font-semibold rounded-t-xl border-b-2 whitespace-nowrap transition cursor-pointer ${
                  active
                    ? 'bg-slate-50 text-indigo-700 border-indigo-600'
                    : 'text-slate-300 hover:text-white border-transparent hover:bg-white/5'
                }`}
              >
                <Icon className="w-4 h-4" />
                {tab.label}
              </button>
            );
          })}
        </div>
      </header>

      {/* Body */}
      <main className="max-w-7xl w-full mx-auto px-4 sm:px-6 py-7 flex-1">
        {datasetError && (
          <div className="mb-5 p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex justify-between items-center">
            <span>{datasetError}</span>
            <button onClick={() => setDatasetError('')} className="font-bold underline cursor-pointer">
              Dismiss
            </button>
          </div>
        )}

        {loading ? (
          <div className="flex flex-col items-center justify-center py-24 text-slate-500 gap-3">
            <Loader2 className="w-8 h-8 animate-spin text-indigo-600" />
            <p className="text-sm font-medium">Initializing ML models and SHAP explainers...</p>
          </div>
        ) : error ? (
          <div className="bg-rose-50 border border-rose-200 rounded-2xl p-6 text-rose-900 flex items-start gap-3">
            <ServerCrash className="w-6 h-6 text-rose-600 shrink-0 mt-0.5" />
            <div>
              <h3 className="font-bold text-sm">Backend Connection Error</h3>
              <p className="text-xs mt-1">{error}</p>
              <p className="text-xs text-rose-700 mt-2 font-mono">
                Start backend with: uvicorn backend.main:app --host 127.0.0.1 --port 8000
              </p>
            </div>
          </div>
        ) : (
          <>
            {activeTab === 'overview' && (
              <OverviewTab overview={overview} activeModel={activeModel} onNavigate={setActiveTab} />
            )}
            {activeTab === 'predict' && (
              <PredictTab
                key={`predict-${datasetVersion}`}
                activeModel={activeModel}
                seededCustomer={seededCustomer}
              />
            )}
            {activeTab === 'simulator' && (
              <SimulatorTab key={`sim-${datasetVersion}`} activeModel={activeModel} />
            )}
            {activeTab === 'queue' && (
              <QueueBatchTab
                key={`queue-${datasetVersion}`}
                activeModel={activeModel}
                onInspectCustomer={handleInspectCustomer}
              />
            )}
          </>
        )}
      </main>

      <footer className="border-t border-slate-200 bg-white py-5 text-center text-xs text-slate-500">
        RetentionIQ &bull; Active Dataset: <strong>{overview?.dataset || 'IBM Telco'}</strong> &bull; Live FastAPI + React + SHAP Workbench
      </footer>
    </div>
  );
}
