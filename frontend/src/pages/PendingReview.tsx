import { useEffect, useState } from 'react';
import apiClient from '../api/client';
import type { CaseSummary } from '../types/domain';
import { useNavigate } from 'react-router-dom';
import { 
  CheckSquare, AlertCircle, FileText, ArrowRight, ShieldAlert, 
  DollarSign, Clock, RefreshCw, Filter
} from 'lucide-react';
import { StatusBadge } from '../components/StatusBadge';
import { ListCardSkeleton } from '../components/Skeleton';
import { cn } from '../components/Layout';
import { formatPatientShort, formatPayerLabel, formatProcedureLabel } from '../utils/clinicalLabels';

type FilterCategory = 'ALL' | 'EVIDENCE' | 'PACKET' | 'COST' | 'APPEAL' | 'INTAKE';

export default function PendingReview() {
  const [cases, setCases] = useState<CaseSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedFilter, setSelectedFilter] = useState<FilterCategory>('ALL');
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
          insurer: c.insurer || { decision: null, authorization_number: null },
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

  // Filter cases that require human action
  const pendingCases = cases.filter(c => {
    const stage = c.workflow?.current_stage || '';
    const status = c.workflow?.status || '';
    const isHumanReq = c.workflow?.human_action_required;

    // Completed cases or cases waiting on insurer do not require human hospital staff review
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
  });

  const getActionDetails = (c: CaseSummary) => {
    const stage = c.workflow?.current_stage || '';
    const status = c.workflow?.status || '';

    if (stage === 'human_evidence_gate' || status === 'WAITING_FOR_EVIDENCE') {
      return {
        category: 'EVIDENCE' as FilterCategory,
        title: 'Evidence Review / Document Upload',
        desc: 'Review policy criteria or upload missing clinical report to unlock packet drafting.',
        tab: 'evidence',
        icon: AlertCircle,
        badgeBg: 'bg-amber-100 text-amber-800 border-amber-200',
        actionLabel: 'Review Evidence'
      };
    }
    if (stage === 'human_packet_review_gate' || status === 'PACKET_HUMAN_REVIEW') {
      return {
        category: 'PACKET' as FilterCategory,
        title: 'Prior Auth Packet Approval',
        desc: 'AI drafted the Medical Necessity Letter. Review and approve before transmitting to insurer.',
        tab: 'packet',
        icon: FileText,
        badgeBg: 'bg-blue-100 text-blue-800 border-blue-200',
        actionLabel: 'Review Packet'
      };
    }
    if (stage === 'human_cost_review_gate') {
      return {
        category: 'COST' as FilterCategory,
        title: 'Good Faith Estimate Clearance',
        desc: 'Payer approved prior auth. Finalize patient responsibility calculation & dispatch notice.',
        tab: 'cost',
        icon: DollarSign,
        badgeBg: 'bg-teal-100 text-teal-800 border-teal-200',
        actionLabel: 'Finalize Cost'
      };
    }
    if (stage === 'human_appeal_review_gate' || c.insurer?.decision === 'DENIED') {
      return {
        category: 'APPEAL' as FilterCategory,
        title: 'Denial Appeal Reconsideration',
        desc: 'Insurer denied prior auth. Review clinical appeal argument & attach supplemental documents.',
        tab: 'appeal',
        icon: ShieldAlert,
        badgeBg: 'bg-rose-100 text-rose-800 border-rose-200',
        actionLabel: 'Review Appeal'
      };
    }
    return {
      category: 'INTAKE' as FilterCategory,
      title: 'Intake Verification',
      desc: 'Clinical note extraction completed. Confirm patient identifiers and start prior auth workflow.',
      tab: 'intake',
      icon: Clock,
      badgeBg: 'bg-indigo-100 text-indigo-800 border-indigo-200',
      actionLabel: 'Verify Intake'
    };
  };

  const filteredCases = pendingCases.filter(c => {
    const details = getActionDetails(c);
    const matchesFilter = selectedFilter === 'ALL' || details.category === selectedFilter;
    const matchesSearch = 
      c.case_id.toLowerCase().includes(search.toLowerCase()) ||
      c.patient.patient_id.toLowerCase().includes(search.toLowerCase()) ||
      c.request.payer_id.toLowerCase().includes(search.toLowerCase()) ||
      (c.request.procedure_id || '').toLowerCase().includes(search.toLowerCase());
    return matchesFilter && matchesSearch;
  });

  const countFor = (cat: FilterCategory) => {
    if (cat === 'ALL') return pendingCases.length;
    return pendingCases.filter(c => getActionDetails(c).category === cat).length;
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 flex items-center gap-2.5">
            <CheckSquare className="text-blue-600" size={26} />
            Pending Review Queue
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Actionable clinical and administrative tasks waiting for human intervention or approval.
          </p>
        </div>
        <button
          onClick={fetchCases}
          className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 shadow-2xs transition-colors self-start sm:self-auto cursor-pointer"
        >
          <RefreshCw size={14} className={loading ? "animate-spin" : ""} /> Refresh Queue
        </button>
      </div>

      {/* Metrics Bar */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3.5">
        <button
          onClick={() => setSelectedFilter('ALL')}
          className={`p-4 rounded-xl border text-left transition-all ${
            selectedFilter === 'ALL' ? 'bg-blue-50/50 border-blue-500 ring-2 ring-blue-500/20' : 'bg-white border-slate-200 hover:border-slate-300'
          }`}
        >
          <div className="text-[11px] font-bold text-slate-500 uppercase">Total Action Items</div>
          <div className="text-2xl font-black text-slate-800 mt-1">{countFor('ALL')}</div>
        </button>

        <button
          onClick={() => setSelectedFilter(selectedFilter === 'INTAKE' ? 'ALL' : 'INTAKE')}
          className={`p-4 rounded-xl border text-left transition-all ${
            selectedFilter === 'INTAKE' ? 'bg-indigo-50/70 border-indigo-500 ring-2 ring-indigo-500/20' : 'bg-white border-slate-200 hover:border-slate-300'
          }`}
        >
          <div className="text-[11px] font-bold text-indigo-700 uppercase">Intake Verification</div>
          <div className="text-2xl font-black text-indigo-800 mt-1">{countFor('INTAKE')}</div>
        </button>

        <button
          onClick={() => setSelectedFilter(selectedFilter === 'EVIDENCE' ? 'ALL' : 'EVIDENCE')}
          className={`p-4 rounded-xl border text-left transition-all ${
            selectedFilter === 'EVIDENCE' ? 'bg-amber-50/70 border-amber-500 ring-2 ring-amber-500/20' : 'bg-white border-slate-200 hover:border-slate-300'
          }`}
        >
          <div className="text-[11px] font-bold text-amber-800 uppercase flex items-center gap-1.5">
            <span className="relative flex h-2 w-2 shrink-0">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-amber-400 opacity-75"></span>
              <span className="relative inline-flex rounded-full h-2 w-2 bg-amber-500"></span>
            </span>
            Evidence Gate
          </div>
          <div className="text-2xl font-black text-amber-800 mt-1">{countFor('EVIDENCE')}</div>
        </button>

        <button
          onClick={() => setSelectedFilter(selectedFilter === 'PACKET' ? 'ALL' : 'PACKET')}
          className={`p-4 rounded-xl border text-left transition-all ${
            selectedFilter === 'PACKET' ? 'bg-blue-50/50 border-blue-500 ring-2 ring-blue-500/20' : 'bg-white border-slate-200 hover:border-slate-300'
          }`}
        >
          <div className="text-[11px] font-bold text-blue-700 uppercase">Packet Approvals</div>
          <div className="text-2xl font-black text-blue-800 mt-1">{countFor('PACKET')}</div>
        </button>

        <button
          onClick={() => setSelectedFilter(selectedFilter === 'COST' ? 'ALL' : 'COST')}
          className={`p-4 rounded-xl border text-left transition-all ${
            selectedFilter === 'COST' ? 'bg-teal-50/50 border-teal-500 ring-2 ring-teal-500/20' : 'bg-white border-slate-200 hover:border-slate-300'
          }`}
        >
          <div className="text-[11px] font-bold text-teal-700 uppercase">Cost & Patient Notice</div>
          <div className="text-2xl font-black text-teal-800 mt-1">{countFor('COST')}</div>
        </button>

        <button
          onClick={() => setSelectedFilter(selectedFilter === 'APPEAL' ? 'ALL' : 'APPEAL')}
          className={`p-4 rounded-xl border text-left transition-all ${
            selectedFilter === 'APPEAL' ? 'bg-rose-50/70 border-rose-500 ring-2 ring-rose-500/20' : 'bg-white border-slate-200 hover:border-slate-300'
          }`}
        >
          <div className="text-[11px] font-bold text-rose-700 uppercase">Denial Appeals</div>
          <div className="text-2xl font-black text-rose-800 mt-1">{countFor('APPEAL')}</div>
        </button>
      </div>

      {/* Search & List */}
      <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
        <div className="p-4 border-b border-slate-200 bg-slate-50 flex items-center justify-between gap-4">
          <div className="relative flex-1 max-w-md">
            <input 
              type="text" 
              placeholder="Search pending tasks by Case ID, Patient, or Procedure..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-9 pr-4 py-2 border border-slate-200 rounded-lg text-sm bg-white focus:outline-hidden focus:border-blue-500"
            />
            <Filter size={14} className="absolute left-3 top-3 text-slate-400" />
          </div>
          <div className="flex items-center gap-2">
            {selectedFilter !== 'ALL' && (
              <button 
                onClick={() => setSelectedFilter('ALL')}
                className="text-xs text-blue-600 hover:text-blue-800 font-semibold cursor-pointer underline mr-1"
              >
                Clear filter
              </button>
            )}
            <div className="text-xs font-semibold text-slate-500">
              Showing {filteredCases.length} of {pendingCases.length} pending items
            </div>
          </div>
        </div>

        {loading ? (
          <ListCardSkeleton count={4} />
        ) : filteredCases.length === 0 ? (
          <div className="p-16 text-center text-slate-400 flex flex-col items-center">
            <CheckSquare size={36} className="text-slate-300 mb-2" />
            <div className="text-base font-semibold text-slate-700">No Action Required</div>
            <p className="text-xs text-slate-400 max-w-sm mt-1">
              {pendingCases.length === 0 
                ? "All active cases have completed their automated workflow without blocking human gates." 
                : "No pending tasks match the selected filter category."}
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-200">
            {filteredCases.map(c => {
              const details = getActionDetails(c);
              const Icon = details.icon;
              const isAppeal = details.category === 'APPEAL';
              const isEvidence = details.category === 'EVIDENCE';

              return (
                <div key={c.case_id} className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-slate-50/70 transition-colors">
                  <div className="flex items-start gap-4">
                    <div className={`p-3 rounded-xl border ${details.badgeBg} shrink-0 mt-0.5`}>
                      <Icon size={20} />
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
                        <StatusBadge status={c.workflow?.status || 'PENDING'} size="sm" />
                      </div>
                      <div className="mt-1.5 font-bold text-slate-800 text-sm">{details.title}</div>
                      <p className="text-xs text-slate-500 mt-0.5 leading-relaxed max-w-2xl">{details.desc}</p>
                    </div>
                  </div>

                  <button
                    onClick={() => navigate(`/cases/${c.case_id}`)}
                    className={cn(
                      "inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg text-xs font-bold transition-all shadow-xs shrink-0 cursor-pointer",
                      isAppeal ? "bg-rose-600 hover:bg-rose-700 text-white" :
                      isEvidence ? "bg-amber-600 hover:bg-amber-700 text-white" :
                      details.category === 'INTAKE' ? "bg-indigo-600 hover:bg-indigo-700 text-white" :
                      details.category === 'COST' ? "bg-teal-600 hover:bg-teal-700 text-white" :
                      "bg-blue-600 hover:bg-blue-700 text-white"
                    )}
                  >
                    {details.actionLabel} <ArrowRight size={14} />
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
