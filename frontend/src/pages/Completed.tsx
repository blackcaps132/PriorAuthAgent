import { useEffect, useState } from 'react';
import apiClient from '../api/client';
import type { CaseSummary } from '../types/domain';
import { useNavigate } from 'react-router-dom';
import { CheckCheck, ArrowRight, RefreshCw, Search, FileText, CheckCircle2, ShieldCheck } from 'lucide-react';
import { formatPatientShort, formatPayerLabel, formatProcedureLabel } from '../utils/clinicalLabels';
import { ListCardSkeleton } from '../components/Skeleton';
import { StatusBadge } from '../components/StatusBadge';

type CompletedFilter = 'ALL' | 'PATIENT_READY' | 'NO_POLICY_REQUIRED';

export default function Completed() {
  const [cases, setCases] = useState<CaseSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedFilter, setSelectedFilter] = useState<CompletedFilter>('ALL');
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

  // Filter cases that reached terminal completion
  const completedCases = cases.filter(c => {
    const stage = c.workflow?.current_stage || '';
    const wfStatus = c.workflow?.status || '';
    const status = c.status || '';

    // 1. Genuine end-to-end completed (prior auth approved -> cost estimate ready / completed notice)
    const isGenuineCompleted = stage === 'COMPLETED' && (
      status === 'COMPLETED' || 
      wfStatus === 'COMPLETED' || 
      c.cost?.status === 'ESTIMATE_READY' ||
      (status === 'APPROVED' && c.insurer?.decision === 'APPROVED' && !c.workflow?.human_action_required)
    );

    // 2. Policy Not Found completed (AI evaluation concluded no matching policy exists)
    const isPolicyNotFoundCompleted = stage === 'COMPLETED' && (
      wfStatus === 'POLICY_NOT_FOUND' || 
      status === 'POLICY_NOT_FOUND'
    );

    return isGenuineCompleted || isPolicyNotFoundCompleted;
  });

  const getCompletionType = (c: CaseSummary): 'PATIENT_READY' | 'NO_POLICY_REQUIRED' => {
    const wfStatus = c.workflow?.status || '';
    const status = c.status || '';
    if (wfStatus === 'POLICY_NOT_FOUND' || status === 'POLICY_NOT_FOUND') {
      return 'NO_POLICY_REQUIRED';
    }
    return 'PATIENT_READY';
  };

  const patientReadyCount = completedCases.filter(c => getCompletionType(c) === 'PATIENT_READY').length;
  const noPolicyCount = completedCases.filter(c => getCompletionType(c) === 'NO_POLICY_REQUIRED').length;

  const filtered = completedCases.filter(c => {
    const compType = getCompletionType(c);
    const matchesFilter = selectedFilter === 'ALL' || compType === selectedFilter;
    const q = search.toLowerCase();
    const matchesSearch = 
      c.case_id.toLowerCase().includes(q) ||
      (c.patient?.patient_id || '').toLowerCase().includes(q) ||
      formatPatientShort(c.patient?.patient_id).toLowerCase().includes(q) ||
      formatPayerLabel(c.request?.payer_id).toLowerCase().includes(q) ||
      (c.request?.procedure_id || '').toLowerCase().includes(q);
    return matchesFilter && matchesSearch;
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 flex items-center gap-2.5">
            <CheckCheck className="text-indigo-600" size={26} />
            Completed Cases & Archives
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Tracking finalized cases that completed their full AI prior authorization lifecycle or required no prior auth.
          </p>
        </div>
        <button
          onClick={fetchCases}
          className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 shadow-2xs transition-colors self-start sm:self-auto cursor-pointer"
        >
          <RefreshCw size={14} className={loading ? "animate-spin" : ""} /> Refresh Completed
        </button>
      </div>

      {/* Metrics Filter Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <button
          onClick={() => setSelectedFilter('ALL')}
          className={`p-5 rounded-xl border text-left transition-all cursor-pointer ${
            selectedFilter === 'ALL' 
              ? 'bg-indigo-50/60 border-indigo-500 ring-2 ring-indigo-500/20' 
              : 'bg-white border-slate-200 hover:border-slate-300'
          }`}
        >
          <div className="text-xs font-bold text-slate-500 uppercase tracking-wider">Total Completed</div>
          <div className="text-3xl font-black text-slate-900 mt-1.5">{completedCases.length}</div>
          <p className="text-[11px] text-slate-500 mt-1">
            All cases that have finalized their automation lifecycle
          </p>
        </button>

        <button
          onClick={() => setSelectedFilter(selectedFilter === 'PATIENT_READY' ? 'ALL' : 'PATIENT_READY')}
          className={`p-5 rounded-xl border text-left transition-all cursor-pointer ${
            selectedFilter === 'PATIENT_READY' 
              ? 'bg-emerald-50/70 border-emerald-500 ring-2 ring-emerald-500/20' 
              : 'bg-white border-slate-200 hover:border-slate-300'
          }`}
        >
          <div className="text-xs font-bold text-emerald-700 uppercase tracking-wider flex items-center gap-1.5">
            <CheckCircle2 size={14} /> Approved & Notice Ready
          </div>
          <div className="text-3xl font-black text-emerald-800 mt-1.5">{patientReadyCount}</div>
          <p className="text-[11px] text-emerald-600/80 mt-1">
            Payer approved, prior auth issued & patient notice cleared
          </p>
        </button>

        <button
          onClick={() => setSelectedFilter(selectedFilter === 'NO_POLICY_REQUIRED' ? 'ALL' : 'NO_POLICY_REQUIRED')}
          className={`p-5 rounded-xl border text-left transition-all cursor-pointer ${
            selectedFilter === 'NO_POLICY_REQUIRED' 
              ? 'bg-indigo-50/70 border-indigo-500 ring-2 ring-indigo-500/20' 
              : 'bg-white border-slate-200 hover:border-slate-300'
          }`}
        >
          <div className="text-xs font-bold text-indigo-700 uppercase tracking-wider flex items-center gap-1.5">
            <ShieldCheck size={14} /> No Prior Auth Required
          </div>
          <div className="text-3xl font-black text-indigo-800 mt-1.5">{noPolicyCount}</div>
          <p className="text-[11px] text-indigo-600/80 mt-1">
            Clinical evaluation concluded no payer prior auth required
          </p>
        </button>
      </div>

      {/* Search Bar & Counter */}
      <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
        <div className="p-4 border-b border-slate-200 bg-slate-50 flex items-center justify-between gap-4 flex-wrap">
          <div className="relative flex-1 max-w-md">
            <input 
              type="text" 
              placeholder="Search completed cases by ID, patient, or payer..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-9 pr-4 py-2 border border-slate-200 rounded-lg text-sm bg-white focus:outline-hidden focus:border-indigo-500"
            />
            <Search size={14} className="absolute left-3 top-3 text-slate-400" />
          </div>

          <div className="flex items-center gap-2">
            {selectedFilter !== 'ALL' && (
              <button 
                onClick={() => setSelectedFilter('ALL')}
                className="text-xs text-indigo-600 hover:text-indigo-800 font-semibold cursor-pointer underline mr-1"
              >
                Clear filter
              </button>
            )}
            <div className="text-xs font-semibold text-slate-500">
              Showing {filtered.length} of {completedCases.length} completed cases
            </div>
          </div>
        </div>

        {loading ? (
          <ListCardSkeleton count={3} />
        ) : filtered.length === 0 ? (
          <div className="p-16 text-center text-slate-400 flex flex-col items-center">
            <FileText size={36} className="text-slate-300 mb-2" />
            <div className="text-base font-semibold text-slate-700">No Completed Cases Found</div>
            <p className="text-xs text-slate-400 max-w-sm mt-1">
              {completedCases.length === 0 
                ? "Cases will appear here once they complete their full workflow or are determined exempt from prior auth." 
                : "No completed cases match the active filter criteria."}
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-200">
            {filtered.map(c => {
              const compType = getCompletionType(c);
              const isPatientReady = compType === 'PATIENT_READY';
              const authNum = c.insurer?.authorization_number;

              return (
                <div key={c.case_id} className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-slate-50/70 transition-colors">
                  <div className="flex items-start gap-4">
                    <div className={`p-3 rounded-xl border shrink-0 mt-0.5 ${
                      isPatientReady ? 'bg-emerald-100 text-emerald-800 border-emerald-200' : 'bg-indigo-100 text-indigo-800 border-indigo-200'
                    }`}>
                      {isPatientReady ? <CheckCircle2 size={20} /> : <ShieldCheck size={20} />}
                    </div>

                    <div>
                      <div className="flex items-center gap-2.5 flex-wrap">
                        <span 
                          className="font-mono font-bold text-slate-900 text-sm hover:underline cursor-pointer hover:text-indigo-600" 
                          onClick={() => navigate(`/cases/${c.case_id}`)}
                        >
                          {c.case_id}
                        </span>
                        <span className="text-slate-300">•</span>
                        <span className="text-sm font-semibold text-slate-800">{formatPatientShort(c.patient?.patient_id)}</span>
                        <span className="text-slate-300">•</span>
                        <span className="text-xs font-medium bg-slate-100 text-slate-700 px-2 py-0.5 rounded border border-slate-200">
                          {formatPayerLabel(c.request?.payer_id)}
                        </span>
                        {c.request?.procedure_id && (
                          <span className="text-xs font-medium bg-blue-50 text-blue-700 px-2 py-0.5 rounded border border-blue-100">
                            {formatProcedureLabel(c.request.procedure_id)}
                          </span>
                        )}
                        <StatusBadge status="COMPLETED" size="sm" />
                      </div>

                      <div className="mt-1.5 font-bold text-slate-800 text-sm flex items-center gap-2">
                        {isPatientReady ? (
                          <>
                            <span className="text-emerald-700">Prior Auth Approved & Notice Ready</span>
                            {authNum && (
                              <span className="text-xs font-mono font-normal bg-emerald-50 text-emerald-800 px-2 py-0.5 rounded border border-emerald-200">
                                Auth: {authNum}
                              </span>
                            )}
                          </>
                        ) : (
                          <span className="text-indigo-700">No Prior Auth Policy Required</span>
                        )}
                      </div>

                      <p className="text-xs text-slate-500 mt-0.5 leading-relaxed max-w-2xl">
                        {isPatientReady
                          ? 'Prior authorization approved by payer. Good Faith Estimate calculated and patient financial clearance notice prepared.'
                          : 'Clinical note evaluation determined procedure does not require prior authorization under payer guidelines.'}
                      </p>
                    </div>
                  </div>

                  <button
                    onClick={() => navigate(`/cases/${c.case_id}`)}
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg text-xs font-bold transition-all shadow-xs shrink-0 cursor-pointer bg-indigo-600 hover:bg-indigo-700 text-white"
                  >
                    View Case <ArrowRight size={14} />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
