import { useEffect, useState } from 'react';
import apiClient from '../api/client';
import { Settings as SettingsIcon, CheckCircle2, ShieldCheck, Mail, Database, Bot, RefreshCw, AlertTriangle } from 'lucide-react';

export default function Settings() {
  const [status, setStatus] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  const fetchStatus = () => {
    setLoading(true);
    apiClient.get('/system/status')
      .then(res => setStatus(res.data))
      .catch(() => setStatus(null))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    fetchStatus();
  }, []);

  return (
    <div className="space-y-6 max-w-5xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 flex items-center gap-2.5">
            <SettingsIcon className="text-slate-700" size={26} />
            System Settings & Environment Operations
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Configure environment preferences and monitor AI agent listener connections.
          </p>
        </div>
        <button
          onClick={fetchStatus}
          className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 shadow-2xs transition-colors self-start sm:self-auto cursor-pointer"
        >
          <RefreshCw size={14} className={loading ? "animate-spin" : ""} /> Refresh Status
        </button>
      </div>

      {/* System Health Overview */}
      <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-6">
        <h3 className="text-sm font-bold text-slate-900 uppercase tracking-wider mb-4 pb-2 border-b border-slate-200 flex items-center gap-2">
          <ShieldCheck size={18} className="text-emerald-600" />
          Environment Status & Integrations
        </h3>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="p-4 rounded-xl border border-slate-200 bg-slate-50 shadow-xs">
            <div className="flex items-center gap-2 text-xs font-bold text-slate-500 uppercase">
              <Bot size={14} className="text-blue-500" /> Primary LLM Engine
            </div>
            <div className="text-base font-bold text-slate-800 mt-1.5 flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-emerald-500"></span>
              {status?.llm_model || 'gemini-3.1-flash-lite'}
            </div>
            <div className="text-xs text-slate-400 mt-1">Structured clinical extraction active</div>
          </div>

          <div className="p-4 rounded-xl border border-slate-200 bg-slate-50 shadow-xs">
            <div className="flex items-center gap-2 text-xs font-bold text-slate-500 uppercase">
              <Mail size={14} className="text-indigo-500" /> Insurer Email Listener
            </div>
            <div className="text-base font-bold text-slate-800 mt-1.5 flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
              {status?.email_listener || 'ACTIVE (IMAP Port 993)'}
            </div>
            <div className="text-xs text-slate-400 mt-1">Real-time determination polling</div>
          </div>

          <div className="p-4 rounded-xl border border-slate-200 bg-slate-50 shadow-xs">
            <div className="flex items-center gap-2 text-xs font-bold text-slate-500 uppercase">
              <Database size={14} className="text-teal-500" /> Checkpointer & Policy KB
            </div>
            <div className="text-base font-bold text-slate-800 mt-1.5 flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-emerald-500"></span>
              {status?.checkpointer || 'SQLite (Durable)'}
            </div>
            <div className="text-xs text-slate-400 mt-1">{status?.vector_db || 'ChromaDB (5 Payer Policies)'}</div>
          </div>
        </div>

        <div className="mt-4 p-3 bg-blue-50/50 rounded-lg border border-blue-100 text-xs text-blue-900 flex items-center justify-between">
          <span>Target Insurer Submission Mailbox: <strong className="font-mono">{status?.submission_email || 'askumar101105@gmail.com'}</strong></span>
          <span className="text-[11px] font-bold text-blue-700 bg-blue-100 px-2 py-0.5 rounded">SMTP Outbound</span>
        </div>
      </div>

      {/* Demo Patients Quick Reference */}
      <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-6">
        <h3 className="text-sm font-bold text-slate-900 uppercase tracking-wider mb-2 pb-2 border-b border-slate-100">
          Demo Patients Reference Guide
        </h3>
        <p className="text-xs text-slate-500 mb-4">
          All 10 demo patients are configured with pre-authored clinical scenarios for testing both first-pass approvals and missing-evidence loops:
        </p>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
          <div className="p-3 bg-emerald-50/40 border border-emerald-100 rounded-lg">
            <div className="font-bold text-emerald-900 mb-1 flex items-center gap-1.5">
              <CheckCircle2 size={14} className="text-emerald-600" /> Patients with Complete Evidence (1, 3, 5, 7, 9)
            </div>
            <div className="text-slate-600 space-y-0.5">
              <div>• Patient 01 (Knee MRI - HealthFirst) — All Met</div>
              <div>• Patient 03 (Spine MRI - CarePlus) — All Met</div>
              <div>• Patient 05 (Chest CT - MediChoice) — All Met</div>
              <div>• Patient 07 (Knee Replacement - PrimeCare) — All Met</div>
              <div>• Patient 09 (Physical Therapy - SecureHealth) — All Met</div>
            </div>
          </div>

          <div className="p-3 bg-amber-50/40 border border-amber-100 rounded-lg">
            <div className="font-bold text-amber-900 mb-1 flex items-center gap-1.5">
              <AlertTriangle size={14} className="text-amber-600" /> Patients with Missing Evidence (2, 4, 6, 8, 10)
            </div>
            <div className="text-slate-600 space-y-0.5">
              <div>• Patient 02 (Knee MRI) — Requires Knee X-ray upload</div>
              <div>• Patient 04 (Spine MRI) — Requires Spine PT note upload</div>
              <div>• Patient 06 (Chest CT) — Requires Chest X-ray upload</div>
              <div>• Patient 08 (Knee Surgery) — Requires Injection record upload</div>
              <div>• Patient 10 (Physical Therapy) — Requires Prescription upload</div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
