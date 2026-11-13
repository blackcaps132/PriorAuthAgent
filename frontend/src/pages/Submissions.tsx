import { useEffect, useState } from 'react';
import apiClient from '../api/client';
import type { CaseSummary } from '../types/domain';
import { useNavigate } from 'react-router-dom';
import { Send, Clock, CheckCircle, XCircle, RefreshCw, Mail, ArrowUpRight, Search } from 'lucide-react';
import { formatPatientShort, formatPayerLabel, formatProcedureLabel } from '../utils/clinicalLabels';
import { TableSkeleton } from '../components/Skeleton';

type SubmissionFilter = 'ALL' | 'AWAITING' | 'APPROVED' | 'DENIED';

export default function Submissions() {
  const [cases, setCases] = useState<CaseSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedFilter, setSelectedFilter] = useState<SubmissionFilter>('ALL');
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
          cost: c.cost || { status: null },
          created_at: c.created_at || '',
          updated_at: c.updated_at || '',
        }));
        setCases(mapped);
      })
      .catch(console.error)
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    fetchCases();
  }, []);

  const getOutcome = (c: any): 'APPROVED' | 'DENIED' | 'AWAITING' => {
    // If active appeal is waiting for payer reconsideration
    if (c.insurer?.is_reconsideration_pending) return 'AWAITING';

    // Explicit insurer decision
    if (c.insurer?.decision === 'APPROVED') return 'APPROVED';
    if (c.insurer?.decision === 'DENIED') return 'DENIED';

    // Top-level status on case
    if (c.status === 'APPROVED') return 'APPROVED';
    if (c.status === 'DENIED') return 'DENIED';

    // Workflow status
    if (c.workflow?.status === 'APPROVED') return 'APPROVED';
    if (c.workflow?.status === 'DENIED') return 'DENIED';

    // Post-approval or post-denial stages
    const stage = c.workflow?.current_stage || '';
    const wfStatus = c.workflow?.status || '';

    // Cases where policy was not found were never submitted to or approved by an insurer
    if (wfStatus === 'POLICY_NOT_FOUND' || c.status === 'POLICY_NOT_FOUND') {
      return 'AWAITING';
    }

    if (stage === 'human_cost_review_gate' || wfStatus === 'COST_ESTIMATION') {
      return 'APPROVED';
    }
    if (stage === 'COMPLETED' && (c.status === 'APPROVED' || c.insurer?.decision === 'APPROVED' || wfStatus === 'COMPLETED')) {
      return 'APPROVED';
    }
    if (stage === 'human_appeal_review_gate' || wfStatus === 'APPEAL_HUMAN_REVIEW') {
      return 'DENIED';
    }

    return 'AWAITING';
  };

  // Filter cases that reached submission stage or beyond
  const submittedCases = cases.filter(c => {
    const stage = c.workflow?.current_stage || '';
    const status = c.workflow?.status || '';
    const caseStatus = c.status || '';

    // Cases where policy was not found never reached packet submission
    if (status === 'POLICY_NOT_FOUND' || caseStatus === 'POLICY_NOT_FOUND') {
      return false;
    }

    if (c.insurer?.decision || caseStatus === 'APPROVED' || caseStatus === 'DENIED') {
      return true;
    }

    return stage === 'wait_for_insurer_gate' ||
      stage === 'human_appeal_review_gate' ||
      stage === 'human_cost_review_gate' ||
      (stage === 'COMPLETED' && (status === 'COMPLETED' || c.insurer?.decision)) ||
      status === 'WAITING_FOR_INSURER' ||
      status === 'SUBMITTED' ||
      status === 'APPROVED' ||
      status === 'DENIED';
  });

  const awaitingCount = submittedCases.filter(c => getOutcome(c) === 'AWAITING').length;
  const approvedCount = submittedCases.filter(c => getOutcome(c) === 'APPROVED').length;
  const deniedCount = submittedCases.filter(c => getOutcome(c) === 'DENIED').length;

  const filtered = submittedCases.filter(c => {
    const outcome = getOutcome(c);
    const matchesFilter = selectedFilter === 'ALL' || outcome === selectedFilter;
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
            <Send className="text-blue-600" size={26} />
            Insurer Submissions & Transmission Outbox
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Tracking electronic prior auth packets transmitted to payers via automated SMTP email and monitored by the IMAP listener.
          </p>
        </div>
        <button
          onClick={fetchCases}
          className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 shadow-2xs transition-colors self-start sm:self-auto cursor-pointer"
        >
          <RefreshCw size={14} className={loading ? "animate-spin" : ""} /> Refresh Outbox
        </button>
      </div>

      {/* Metrics Filter Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
        <button
          type="button"
          onClick={() => setSelectedFilter('ALL')}
          className={`p-5 rounded-xl border text-left transition-all cursor-pointer ${
            selectedFilter === 'ALL'
              ? 'bg-blue-50/50 border-blue-500 ring-2 ring-blue-500/20 shadow-xs'
              : 'bg-white border-slate-200 hover:border-slate-300 shadow-2xs'
          }`}
        >
          <div className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Total Submissions</div>
          <div className="text-2xl font-black text-slate-800 mt-1">{submittedCases.length}</div>
        </button>

        <button
          type="button"
          onClick={() => setSelectedFilter(selectedFilter === 'AWAITING' ? 'ALL' : 'AWAITING')}
          className={`p-5 rounded-xl border text-left transition-all cursor-pointer ${
            selectedFilter === 'AWAITING'
              ? 'bg-amber-50/70 border-amber-500 ring-2 ring-amber-500/20 shadow-xs'
              : 'bg-white border-slate-200 hover:border-slate-300 shadow-2xs'
          }`}
        >
          <div className="text-[11px] font-bold text-amber-600 uppercase tracking-wider flex items-center gap-1.5">
            <Clock size={14} /> Awaiting Payer Reply
          </div>
          <div className="text-2xl font-black text-amber-700 mt-1">{awaitingCount}</div>
        </button>

        <button
          type="button"
          onClick={() => setSelectedFilter(selectedFilter === 'APPROVED' ? 'ALL' : 'APPROVED')}
          className={`p-5 rounded-xl border text-left transition-all cursor-pointer ${
            selectedFilter === 'APPROVED'
              ? 'bg-emerald-50/70 border-emerald-500 ring-2 ring-emerald-500/20 shadow-xs'
              : 'bg-white border-slate-200 hover:border-slate-300 shadow-2xs'
          }`}
        >
          <div className="text-[11px] font-bold text-emerald-600 uppercase tracking-wider flex items-center gap-1.5">
            <CheckCircle size={14} /> Approved by Payer
          </div>
          <div className="text-2xl font-black text-emerald-700 mt-1">{approvedCount}</div>
        </button>

        <button
          type="button"
          onClick={() => setSelectedFilter(selectedFilter === 'DENIED' ? 'ALL' : 'DENIED')}
          className={`p-5 rounded-xl border text-left transition-all cursor-pointer ${
            selectedFilter === 'DENIED'
              ? 'bg-rose-50/70 border-rose-500 ring-2 ring-rose-500/20 shadow-xs'
              : 'bg-white border-slate-200 hover:border-slate-300 shadow-2xs'
          }`}
        >
          <div className="text-[11px] font-bold text-rose-600 uppercase tracking-wider flex items-center gap-1.5">
            <XCircle size={14} /> Denied by Payer
          </div>
          <div className="text-2xl font-black text-rose-700 mt-1">{deniedCount}</div>
        </button>
      </div>

      {/* Table */}
      <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
        <div className="p-4 border-b border-slate-200 bg-slate-50 flex items-center justify-between gap-4">
          <div className="relative flex-1 max-w-md">
            <input 
              type="text"
              placeholder="Search submissions by Case ID, Patient, or Payer..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-9 pr-4 py-2 border border-slate-200 rounded-lg text-sm bg-white focus:outline-hidden focus:border-blue-500"
            />
            <Search size={14} className="absolute left-3 top-3 text-slate-400" />
          </div>
          <div className="text-xs font-semibold text-slate-500">
            {selectedFilter !== 'ALL' 
              ? `Showing ${filtered.length} of ${submittedCases.length} transmitted cases`
              : `${filtered.length} transmitted cases`}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm text-slate-600">
            <thead className="bg-slate-50 text-[11px] font-bold uppercase tracking-wider text-slate-500 border-b border-slate-200">
              <tr>
                <th className="px-6 py-3.5">Case ID</th>
                <th className="px-6 py-3.5">Patient</th>
                <th className="px-6 py-3.5">Payer & Procedure</th>
                <th className="px-6 py-3.5">Channel</th>
                <th className="px-6 py-3.5">Payer Outcome</th>
                <th className="px-6 py-3.5 text-right">Action</th>
              </tr>
            </thead>
            {loading ? (
              <TableSkeleton rows={5} cols={6} />
            ) : filtered.length === 0 ? (
              <tbody>
                <tr>
                  <td colSpan={6} className="p-16 text-center text-slate-400">
                    <div className="flex flex-col items-center">
                      <Send size={36} className="text-slate-300 mb-2" />
                      <div className="text-base font-semibold text-slate-700">
                        {selectedFilter !== 'ALL' ? 'No Matching Submissions Found' : 'No Submissions Recorded Yet'}
                      </div>
                      <p className="text-xs text-slate-400 max-w-sm mt-1">
                        {selectedFilter !== 'ALL'
                          ? `No submissions found with outcome "${selectedFilter === 'AWAITING' ? 'Awaiting Payer Reply' : selectedFilter === 'APPROVED' ? 'Approved by Payer' : 'Denied by Payer'}".`
                          : 'Once cases complete their packet draft and are approved by clinical staff, they are transmitted to insurers and logged here.'}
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
                  </td>
                </tr>
              </tbody>
            ) : (
              <tbody className="divide-y divide-slate-200">
                {filtered.map(c => {
                  const outcome = getOutcome(c);
                  return (
                    <tr key={c.case_id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="px-6 py-4 font-mono font-bold text-slate-900 text-xs">
                        {c.case_id}
                      </td>
                      <td className="px-6 py-4">
                        <div className="font-semibold text-slate-900 text-sm">{formatPatientShort(c.patient?.patient_id)}</div>
                        <div className="text-[11px] font-mono text-slate-400 mt-0.5">{c.patient?.patient_id}</div>
                      </td>
                      <td className="px-6 py-4">
                        <div className="font-medium text-slate-800 text-xs">{formatProcedureLabel(c.request?.procedure_id)}</div>
                        <div className="text-[11px] text-slate-500 mt-0.5">{formatPayerLabel(c.request?.payer_id)}</div>
                      </td>
                      <td className="px-6 py-4">
                        <div className="inline-flex items-center gap-1.5 text-xs text-slate-600 bg-slate-100 px-2.5 py-1 rounded-md">
                          <Mail size={12} className="text-blue-500" /> SMTP Email Packet
                        </div>
                      </td>
                      <td className="px-6 py-4">
                        {outcome === 'AWAITING' ? (
                          <span className="inline-flex items-center gap-1.5 text-xs font-bold text-amber-800 bg-amber-50 px-2.5 py-1 rounded-full border border-amber-300 ring-1 ring-amber-400/20">
                            <span className="relative flex h-2 w-2">
                              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-amber-400 opacity-75"></span>
                              <span className="relative inline-flex rounded-full h-2 w-2 bg-amber-500"></span>
                            </span>
                            Awaiting Insurer
                          </span>
                        ) : outcome === 'APPROVED' ? (
                          <div className="flex flex-col">
                            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-800 bg-emerald-50 px-2.5 py-1 rounded-full border border-emerald-300/80 shadow-[0_0_8px_rgba(16,185,129,0.2)] w-fit">
                              <CheckCircle size={12} className="text-emerald-600" /> Approved
                            </span>
                            {c.insurer?.authorization_number && (
                              <span className="text-[11px] font-mono text-slate-500 mt-0.5 ml-1">
                                {c.insurer.authorization_number}
                              </span>
                            )}
                          </div>
                        ) : (
                          <div className="flex flex-col">
                            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-rose-800 bg-rose-50 px-2.5 py-1 rounded-full border border-rose-300 shadow-xs w-fit">
                              <XCircle size={12} className="text-rose-600" /> Denied
                            </span>
                            {(c.insurer?.denial_code || c.insurer?.denial_reason) && (
                              <span className="text-[11px] text-slate-500 mt-0.5 ml-1 line-clamp-1 max-w-[200px]" title={c.insurer?.denial_reason || ''}>
                                {c.insurer?.denial_code ? `[${c.insurer.denial_code}] ` : ''}{c.insurer?.denial_reason || ''}
                              </span>
                            )}
                          </div>
                        )}
                      </td>
                      <td className="px-6 py-4 text-right">
                        <button
                          onClick={() => navigate(`/cases/${c.case_id}`)}
                          className="inline-flex items-center gap-1 text-xs font-bold text-blue-600 hover:text-blue-800 transition-colors cursor-pointer"
                        >
                          View Case <ArrowUpRight size={14} />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            )}
          </table>
        </div>
      </div>
    </div>
  );
}
