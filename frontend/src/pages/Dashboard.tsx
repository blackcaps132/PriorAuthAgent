import { useEffect, useState } from 'react';
import apiClient from '../api/client';
import type { CaseSummary } from '../types/domain';
import { FileText, Clock, CheckCircle2, ArrowRight, Sparkles, XCircle, Bot, User, CheckCheck } from 'lucide-react';
import { Link } from 'react-router-dom';
import { StatusBadge } from '../components/StatusBadge';
import { Skeleton, CardSkeleton, TableSkeleton } from '../components/Skeleton';
import { formatPatientShort, formatPayerLabel, formatStageLabel } from '../utils/clinicalLabels';

export default function Dashboard() {
  const [cases, setCases] = useState<CaseSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiClient.get('/cases')
      .then(res => {
        const raw = res.data.data || [];
        const mapped = raw.map((c: any) => {
          const workflow = c.workflow || {
            status: c.status || 'DRAFT',
            current_stage: c.status || 'DRAFT',
            human_action_required: false
          };
          return {
            case_id: c.id || c.case_id || '',
            patient: { patient_id: c.patient_id || c.patient?.patient_id || '' },
            request: {
              payer_id: c.payer_id || c.request?.payer_id || '',
              procedure_id: c.procedure_id || c.request?.procedure_id || null
            },
            status: c.status,
            workflow: workflow,
            insurer: c.insurer || { decision: null, authorization_number: null },
            appeal: c.appeal || { status: null },
            cost: c.cost || { status: null }
          };
        });
        setCases(mapped.reverse());
      })
      .catch(err => setError(err.message))
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <Skeleton className="h-8 w-64" />
            <Skeleton className="h-4 w-80 mt-2" />
          </div>
          <Skeleton className="h-10 w-36 rounded-lg" />
        </div>
        
        {/* 5 Stat Cards Skeleton */}
        <CardSkeleton count={5} />

        {/* 2-column split skeleton */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
            <div className="p-4 border-b border-slate-200 bg-slate-50 flex justify-between">
              <Skeleton className="h-5 w-32" />
              <Skeleton className="h-4 w-20" />
            </div>
            <table className="w-full text-left text-sm">
              <TableSkeleton rows={5} cols={5} />
            </table>
          </div>
          <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-6 space-y-6">
            <Skeleton className="h-5 w-40 mb-4" />
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="flex gap-4">
                <Skeleton className="w-9 h-9 rounded-full shrink-0" />
                <div className="space-y-1.5 flex-1">
                  <Skeleton className="h-4 w-28" />
                  <Skeleton className="h-3 w-48" />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (error) return <div className="p-8 text-center text-red-500 bg-red-50 rounded-lg">Error loading dashboard: {error}</div>;

  const getOutcome = (c: any): 'APPROVED' | 'DENIED' | 'AWAITING' => {
    if (c.insurer?.is_reconsideration_pending) return 'AWAITING';
    if (c.insurer?.decision === 'APPROVED') return 'APPROVED';
    if (c.insurer?.decision === 'DENIED') return 'DENIED';
    if (c.status === 'APPROVED') return 'APPROVED';
    if (c.status === 'DENIED') return 'DENIED';
    if (c.workflow?.status === 'APPROVED') return 'APPROVED';
    if (c.workflow?.status === 'DENIED') return 'DENIED';

    const stage = c.workflow?.current_stage || '';
    const wfStatus = c.workflow?.status || '';

    // Cases where policy was not found were never submitted to or approved by an insurer
    if (wfStatus === 'POLICY_NOT_FOUND' || c.status === 'POLICY_NOT_FOUND') {
      return 'AWAITING';
    }

    if (stage === 'human_cost_review_gate' || wfStatus === 'COST_ESTIMATION') return 'APPROVED';
    if (stage === 'COMPLETED' && (c.status === 'APPROVED' || c.insurer?.decision === 'APPROVED' || wfStatus === 'COMPLETED')) {
      return 'APPROVED';
    }
    if (stage === 'human_appeal_review_gate' || wfStatus === 'APPEAL_HUMAN_REVIEW') return 'DENIED';

    return 'AWAITING';
  };

  const total = cases.length;
  const pendingHuman = cases.filter(c => {
    const stage = c.workflow?.current_stage || '';
    const status = c.workflow?.status || '';
    const isHumanReq = c.workflow?.human_action_required;

    if (stage === 'COMPLETED' || status === 'COMPLETED') return false;
    if (stage === 'wait_for_insurer_gate' || status === 'WAITING_FOR_INSURER') return false;

    return isHumanReq || 
      stage === 'human_evidence_gate' ||
      stage === 'human_packet_review_gate' ||
      stage === 'human_cost_review_gate' ||
      stage === 'human_appeal_review_gate' ||
      stage === 'NOT_STARTED' ||
      status === 'WAITING_FOR_EVIDENCE' ||
      status === 'PACKET_HUMAN_REVIEW' ||
      status === 'INTAKE_COMPLETED';
  }).length;
  const approved = cases.filter(c => getOutcome(c) === 'APPROVED').length;
  const denied = cases.filter(c => getOutcome(c) === 'DENIED').length;

  const completed = cases.filter(c => {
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
  }).length;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">Prior Authorization Overview</h1>
          <p className="text-slate-500 text-sm mt-1">High-level metrics and recent agent activity.</p>
        </div>
        <Link to="/cases" className="bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-lg font-medium text-sm transition-colors shadow-sm flex items-center gap-2">
          View All Cases <ArrowRight size={16} />
        </Link>
      </div>
      
      {/* Metrics Cards with Healthcare Tokens & Navigation Links */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        {/* Total */}
        <Link 
          to="/cases" 
          className="bg-white p-5 rounded-xl shadow-sm border border-slate-200 flex items-center gap-4 hover:shadow-md transition-all cursor-pointer group hover:border-blue-300"
        >
          <div className="p-3 bg-blue-50 text-blue-600 rounded-lg border border-blue-100 group-hover:bg-blue-100/70 transition-colors">
            <FileText size={22} />
          </div>
          <div>
            <div className="text-2xl font-black text-slate-900 leading-none">{total}</div>
            <div className="text-xs text-slate-500 font-semibold uppercase tracking-wider mt-1.5">Total Cases</div>
          </div>
        </Link>

        {/* Human Review Gate: Warm Amber with pulsing dot */}
        <Link 
          to="/pending-review" 
          className="bg-white p-5 rounded-xl shadow-sm border border-amber-200/80 ring-1 ring-amber-400/20 flex items-center gap-4 hover:shadow-md transition-all cursor-pointer group hover:border-amber-300"
        >
          <div className="p-3 bg-amber-50 text-amber-600 rounded-lg border border-amber-200 relative group-hover:bg-amber-100/70 transition-colors">
            <Clock size={22} />
            <span className="absolute -top-1 -right-1 flex h-2.5 w-2.5">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-amber-400 opacity-75"></span>
              <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-amber-500"></span>
            </span>
          </div>
          <div>
            <div className="text-2xl font-black text-amber-700 leading-none">{pendingHuman}</div>
            <div className="text-xs text-amber-800 font-semibold uppercase tracking-wider mt-1.5 flex items-center gap-1.5">
              Pending Review Gate
            </div>
          </div>
        </Link>

        {/* Approved: Emerald Green with Subtle Glow */}
        <Link 
          to="/submissions" 
          className="bg-white p-5 rounded-xl shadow-sm border border-emerald-200/90 shadow-[0_0_12px_rgba(16,185,129,0.18)] flex items-center gap-4 hover:shadow-md transition-all cursor-pointer group hover:border-emerald-300"
        >
          <div className="p-3 bg-emerald-50 text-emerald-600 rounded-lg border border-emerald-200 group-hover:bg-emerald-100/70 transition-colors">
            <CheckCircle2 size={22} />
          </div>
          <div>
            <div className="text-2xl font-black text-emerald-700 leading-none">{approved}</div>
            <div className="text-xs text-emerald-800 font-semibold uppercase tracking-wider mt-1.5">Approved by Payer</div>
          </div>
        </Link>

        {/* Denied: Crisp Rose Red */}
        <Link 
          to="/appeals" 
          className="bg-white p-5 rounded-xl shadow-sm border border-rose-200 flex items-center gap-4 hover:shadow-md transition-all cursor-pointer group hover:border-rose-300"
        >
          <div className="p-3 bg-rose-50 text-rose-600 rounded-lg border border-rose-200 group-hover:bg-rose-100/70 transition-colors">
            <XCircle size={22} />
          </div>
          <div>
            <div className="text-2xl font-black text-rose-700 leading-none">{denied}</div>
            <div className="text-xs text-rose-800 font-semibold uppercase tracking-wider mt-1.5">Denied / Appeals</div>
          </div>
        </Link>

        {/* Completed: Indigo / Violet with CheckCheck */}
        <Link 
          to="/completed" 
          className="bg-white p-5 rounded-xl shadow-sm border border-indigo-200/90 shadow-[0_0_12px_rgba(99,102,241,0.12)] flex items-center gap-4 hover:shadow-md transition-all cursor-pointer group hover:border-indigo-300"
        >
          <div className="p-3 bg-indigo-50 text-indigo-600 rounded-lg border border-indigo-200 group-hover:bg-indigo-100/70 transition-colors">
            <CheckCheck size={22} />
          </div>
          <div>
            <div className="text-2xl font-black text-indigo-700 leading-none">{completed}</div>
            <div className="text-xs text-indigo-800 font-semibold uppercase tracking-wider mt-1.5">Completed</div>
          </div>
        </Link>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Recent Cases */}
        <div className="lg:col-span-2 bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden flex flex-col">
          <div className="px-6 py-4 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
            <h2 className="font-bold text-slate-800 text-sm tracking-tight">Recent Cases</h2>
            <Link to="/cases" className="text-xs font-semibold text-blue-600 hover:text-blue-800 transition-colors">
              View All ({cases.length}) &rarr;
            </Link>
          </div>
          
          <div className="overflow-x-auto flex-1">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-[11px] font-bold uppercase tracking-wider text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="px-6 py-3.5">Case ID & Patient</th>
                  <th className="px-6 py-3.5">Payer</th>
                  <th className="px-6 py-3.5">AI Stage</th>
                  <th className="px-6 py-3.5">Review Status</th>
                  <th className="px-6 py-3.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {cases.slice(0, 6).map(c => (
                  <tr key={c.case_id} className="hover:bg-slate-50/80 transition-colors group">
                    <td className="px-6 py-3.5">
                      <div className="font-mono font-bold text-slate-900 text-xs">{c.case_id}</div>
                      <div className="text-xs text-slate-500 mt-0.5">{formatPatientShort(c.patient?.patient_id)}</div>
                    </td>
                    <td className="px-6 py-3.5 text-xs font-medium text-slate-700">
                      {formatPayerLabel(c.request?.payer_id)}
                    </td>
                    <td className="px-6 py-3.5">
                      <span className="text-slate-700 font-medium text-xs bg-slate-100 px-2 py-0.5 rounded border border-slate-200">
                        {formatStageLabel(c.workflow?.current_stage || c.status)}
                      </span>
                    </td>
                    <td className="px-6 py-3.5">
                       <StatusBadge status={c.workflow?.human_action_required ? 'REVIEW_REQUIRED' : c.workflow?.status} size="sm" />
                    </td>
                    <td className="px-6 py-3.5 text-right">
                      <Link to={`/cases/${c.case_id}`} className="text-blue-600 hover:text-blue-800 font-bold text-xs uppercase tracking-wider">
                        Review &rarr;
                      </Link>
                    </td>
                  </tr>
                ))}
                {cases.length === 0 && (
                  <tr>
                    <td colSpan={5} className="px-6 py-8 text-center text-slate-500">No cases found.</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Workflow Activity with AI Autonomous violet styling vs Clinician styling */}
        <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden flex flex-col">
          <div className="px-6 py-4 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
            <h2 className="font-bold text-slate-800 text-sm tracking-tight">Agent & Clinical Activity</h2>
            <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-violet-100 text-violet-800 border border-violet-200">
              Live
            </span>
          </div>
          <div className="p-6 flex-1 flex flex-col gap-5">
            {/* AI Autonomous: Intake */}
            <div className="flex items-start gap-3.5 p-3 rounded-lg bg-violet-50/50 border border-violet-100">
              <div className="w-8 h-8 rounded-lg bg-violet-100 text-violet-700 border border-violet-200 flex items-center justify-center shrink-0 mt-0.5 shadow-2xs">
                <Sparkles size={16} />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="font-bold text-slate-900 text-sm">Intake Agent</span>
                  <span className="text-[10px] font-semibold uppercase tracking-wider px-1.5 py-0.2 rounded bg-violet-100 text-violet-800">AI Autonomous</span>
                </div>
                <div className="text-xs text-slate-500 mt-1">Extracting clinical EHR notes and parsing ICD-10 diagnosis codes.</div>
              </div>
            </div>
            
            {/* AI Autonomous: Policy */}
            <div className="flex items-start gap-3.5 p-3 rounded-lg bg-violet-50/50 border border-violet-100">
              <div className="w-8 h-8 rounded-lg bg-violet-100 text-violet-700 border border-violet-200 flex items-center justify-center shrink-0 mt-0.5 shadow-2xs">
                <Bot size={16} />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="font-bold text-slate-900 text-sm">Policy Agent</span>
                  <span className="text-[10px] font-semibold uppercase tracking-wider px-1.5 py-0.2 rounded bg-violet-100 text-violet-800">AI Autonomous</span>
                </div>
                <div className="text-xs text-slate-500 mt-1">Querying ChromaDB vector index for active payer medical coverage criteria.</div>
              </div>
            </div>

            {/* AI Autonomous: Evidence */}
            <div className="flex items-start gap-3.5 p-3 rounded-lg bg-violet-50/50 border border-violet-100">
              <div className="w-8 h-8 rounded-lg bg-violet-100 text-violet-700 border border-violet-200 flex items-center justify-center shrink-0 mt-0.5 shadow-2xs">
                <Sparkles size={16} />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="font-bold text-slate-900 text-sm">Evidence Agent</span>
                  <span className="text-[10px] font-semibold uppercase tracking-wider px-1.5 py-0.2 rounded bg-violet-100 text-violet-800">AI Autonomous</span>
                </div>
                <div className="text-xs text-slate-500 mt-1">Evaluating clinical criteria checklist and flagging gaps.</div>
              </div>
            </div>
            
            {/* Human Clinician Review Gate */}
            <div className="flex items-start gap-3.5 p-3 rounded-lg bg-amber-50/60 border border-amber-200 ring-1 ring-amber-400/20">
              <div className="w-8 h-8 rounded-lg bg-amber-100 text-amber-700 border border-amber-200 flex items-center justify-center shrink-0 mt-0.5 relative">
                <User size={16} />
                <span className="absolute -top-1 -right-1 flex h-2 w-2">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-amber-400 opacity-75"></span>
                  <span className="relative inline-flex rounded-full h-2 w-2 bg-amber-500"></span>
                </span>
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="font-bold text-slate-900 text-sm">Clinical Review Gate</span>
                  <span className="text-[10px] font-semibold uppercase tracking-wider px-1.5 py-0.2 rounded bg-amber-200 text-amber-900">Clinician Action</span>
                </div>
                <div className="text-xs text-amber-900 mt-1 font-medium">{pendingHuman} cases currently awaiting human sign-off.</div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
