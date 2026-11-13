import { useEffect, useState } from 'react';
import apiClient from '../api/client';
import type { CaseSummary } from '../types/domain';
import { useNavigate } from 'react-router-dom';
import { ShieldAlert, ArrowRight, RefreshCw, Search, FileText, CheckCircle2, Clock } from 'lucide-react';
import { formatPatientShort, formatPayerLabel, formatProcedureLabel } from '../utils/clinicalLabels';
import { ListCardSkeleton } from '../components/Skeleton';

type AppealFilter = 'ALL' | 'IN_PROGRESS' | 'SUBMITTED';

export default function Appeals() {
  const [cases, setCases] = useState<CaseSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedFilter, setSelectedFilter] = useState<AppealFilter>('ALL');
  const [search, setSearch] = useState('');
  const navigate = useNavigate();

  const fetchCases = () => {
    setLoading(true);
    apiClient.get('/cases')
      .then(res => {
        const raw = res.data.data || [];
        const mapped = raw.map((c: any) => ({
          case_id: c.id || c.case_id || '',
          patient: { patient_id: c.patient_id || c.patient?.patient_id || '' },
          request: {
            payer_id: c.payer_id || c.request?.payer_id || '',
            procedure_id: c.procedure_id || c.request?.procedure_id || null
          },
          status: c.status,
          workflow: c.workflow || {
            status: c.status || 'DRAFT',
            current_stage: c.status || 'DRAFT',
            human_action_required: false
          },
          insurer: c.insurer || { decision: null, authorization_number: null, denial_code: null, denial_reason: null },
          appeal: c.appeal || { status: null },
          cost: c.cost || { status: null }
        }));
        setCases(mapped);
      })
      .catch(console.error)
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    fetchCases();
  }, []);

  // Filter cases with active denial or appeal in progress
  const deniedCases = cases.filter(c => {
    if (c.insurer?.decision === 'APPROVED' || c.status === 'APPROVED') return false;
    return c.insurer?.decision === 'DENIED' ||
      c.status === 'DENIED' ||
      c.workflow?.status === 'DENIED' ||
      c.workflow?.current_stage === 'human_appeal_review_gate' ||
      Boolean(c.appeal?.status);
  });

  const inProgressCount = deniedCases.filter(c => c.appeal?.status !== 'SUBMITTED').length;
  const submittedCount = deniedCases.filter(c => c.appeal?.status === 'SUBMITTED').length;

  const filtered = deniedCases.filter(c => {
    const isSubmitted = c.appeal?.status === 'SUBMITTED';
    const matchesFilter = 
      selectedFilter === 'ALL' ||
      (selectedFilter === 'IN_PROGRESS' && !isSubmitted) ||
      (selectedFilter === 'SUBMITTED' && isSubmitted);

    const matchesSearch = 
      c.case_id.toLowerCase().includes(search.toLowerCase()) ||
      c.patient.patient_id.toLowerCase().includes(search.toLowerCase()) ||
      c.request.payer_id.toLowerCase().includes(search.toLowerCase());

    return matchesFilter && matchesSearch;
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 flex items-center gap-2.5">
            <ShieldAlert className="text-rose-600" size={26} />
            Prior Authorization Denial & Appeals Center
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Tracking insurer-denied requests, AI-drafted reconsideration letters, and submitted appeal packages.
          </p>
        </div>
        <button
          onClick={fetchCases}
          className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 shadow-2xs transition-colors self-start sm:self-auto cursor-pointer"
        >
          <RefreshCw size={14} className={loading ? "animate-spin" : ""} /> Refresh Appeals
        </button>
      </div>

      {/* Metrics Filter Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <button
          type="button"
          onClick={() => setSelectedFilter('ALL')}
          className={`p-5 rounded-xl border text-left transition-all cursor-pointer ${
            selectedFilter === 'ALL'
              ? 'bg-rose-50/50 border-rose-500 ring-2 ring-rose-500/20 shadow-xs'
              : 'bg-white border-slate-200 hover:border-slate-300 shadow-2xs'
          }`}
        >
          <div className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Total Denials Logged</div>
          <div className="text-2xl font-black text-slate-800 mt-1">{deniedCases.length}</div>
        </button>

        <button
          type="button"
          onClick={() => setSelectedFilter(selectedFilter === 'IN_PROGRESS' ? 'ALL' : 'IN_PROGRESS')}
          className={`p-5 rounded-xl border text-left transition-all cursor-pointer ${
            selectedFilter === 'IN_PROGRESS'
              ? 'bg-amber-50/70 border-amber-500 ring-2 ring-amber-500/20 shadow-xs'
              : 'bg-white border-slate-200 hover:border-slate-300 shadow-2xs'
          }`}
        >
          <div className="text-[11px] font-bold text-amber-600 uppercase tracking-wider flex items-center gap-1.5">
            <Clock size={14} /> Reconsideration in Progress
          </div>
          <div className="text-2xl font-black text-amber-700 mt-1">{inProgressCount}</div>
        </button>

        <button
          type="button"
          onClick={() => setSelectedFilter(selectedFilter === 'SUBMITTED' ? 'ALL' : 'SUBMITTED')}
          className={`p-5 rounded-xl border text-left transition-all cursor-pointer ${
            selectedFilter === 'SUBMITTED'
              ? 'bg-emerald-50/70 border-emerald-500 ring-2 ring-emerald-500/20 shadow-xs'
              : 'bg-white border-slate-200 hover:border-slate-300 shadow-2xs'
          }`}
        >
          <div className="text-[11px] font-bold text-emerald-600 uppercase tracking-wider flex items-center gap-1.5">
            <CheckCircle2 size={14} /> Appeals Transmitted to Payer
          </div>
          <div className="text-2xl font-black text-emerald-700 mt-1">{submittedCount}</div>
        </button>
      </div>

      {/* Case List */}
      <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
        <div className="p-4 border-b border-slate-200 bg-slate-50 flex items-center justify-between gap-4">
          <div className="relative flex-1 max-w-md">
            <input 
              type="text"
              placeholder="Search denials by Case ID, Patient, or Payer..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-9 pr-4 py-2 border border-slate-200 rounded-lg text-sm bg-white focus:outline-hidden focus:border-blue-500"
            />
            <Search size={14} className="absolute left-3 top-3 text-slate-400" />
          </div>
          <div className="text-xs font-semibold text-slate-500">
            {selectedFilter !== 'ALL'
              ? `Showing ${filtered.length} of ${deniedCases.length} denied cases`
              : `${filtered.length} denied cases`}
          </div>
        </div>

        {loading ? (
          <ListCardSkeleton count={3} />
        ) : filtered.length === 0 ? (
          <div className="p-16 text-center text-slate-400 flex flex-col items-center">
            <ShieldAlert size={36} className="text-slate-300 mb-2" />
            <div className="text-base font-semibold text-slate-700">
              {selectedFilter !== 'ALL' ? 'No Matching Appeals Found' : 'No Denials on File'}
            </div>
            <p className="text-xs text-slate-400 max-w-sm mt-1">
              {selectedFilter !== 'ALL'
                ? `No appeal cases found matching the "${selectedFilter === 'IN_PROGRESS' ? 'Reconsideration in Progress' : 'Appeals Transmitted to Payer'}" filter.`
                : 'When an insurer returns a denial (e.g. D-409), the Appeal Agent automatically ingests the determination and lists it here for staff review.'}
            </p>
            {selectedFilter !== 'ALL' && (
              <button
                type="button"
                onClick={() => setSelectedFilter('ALL')}
                className="mt-3 px-3 py-1.5 text-xs font-semibold bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 rounded-lg cursor-pointer"
              >
                Clear Filter
              </button>
            )}
          </div>
        ) : (
          <div className="divide-y divide-slate-200">
            {filtered.map(c => (
              <div key={c.case_id} className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-slate-50/70 transition-colors">
                <div className="flex items-start gap-4">
                  <div className="p-3 rounded-xl border bg-rose-50 border-rose-200 text-rose-700 shrink-0 mt-0.5">
                    <FileText size={20} />
                  </div>
                  <div>
                    <div className="flex items-center gap-2.5 flex-wrap">
                      <span className="font-mono font-bold text-slate-900 text-sm hover:underline cursor-pointer" onClick={() => navigate(`/cases/${c.case_id}`)}>
                        {c.case_id}
                      </span>
                      <span className="text-slate-300">•</span>
                      <span className="text-sm font-semibold text-slate-800">{formatPatientShort(c.patient?.patient_id)}</span>
                      <span className="text-slate-300">•</span>
                      <span className="text-xs font-medium bg-slate-100 text-slate-700 px-2 py-0.5 rounded border border-slate-200">{formatPayerLabel(c.request?.payer_id)}</span>
                      {c.request?.procedure_id && (
                        <span className="text-xs font-medium bg-blue-50 text-blue-700 px-2 py-0.5 rounded border border-blue-100">
                          {formatProcedureLabel(c.request.procedure_id)}
                        </span>
                      )}
                      <span className="inline-flex items-center gap-1 text-xs font-bold text-rose-700 bg-rose-100/60 px-2 py-0.5 rounded-full border border-rose-200">
                        {c.insurer?.denial_code ? `DENIED (${c.insurer.denial_code})` : 'DENIED BY PAYER'}
                      </span>
                    </div>

                    <div className="mt-2 text-xs text-slate-700 bg-rose-50/70 border border-rose-100 p-2.5 rounded-lg max-w-2xl">
                      <span className="font-bold text-rose-900">Insurer Determination:</span> {c.insurer?.denial_reason || `Case denied by ${c.request.payer_id}. The AI Status & Appeal Agent has formulated clinical reconsideration arguments and matched contested requirements.`}
                    </div>
                  </div>
                </div>

                <button
                  onClick={() => navigate(`/cases/${c.case_id}`)}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-lg text-xs font-bold transition-all shadow-xs shrink-0 cursor-pointer"
                >
                  Review Appeal <ArrowRight size={14} />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
