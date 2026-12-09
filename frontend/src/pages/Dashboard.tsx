import { useEffect, useState } from 'react';
import apiClient from '../api/client';
import type { CaseSummary } from '../types/domain';
import { FileText, Clock, ArrowRight, XCircle, CheckCheck, Plus } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { StatusBadge } from '../components/StatusBadge';
import { Skeleton, CardSkeleton, TableSkeleton } from '../components/Skeleton';
import { StickyPageHeader } from '../components/StickyPageHeader';
import { NewCaseModal } from '../components/NewCaseModal';
import { ToastNotification, type ToastMessage } from '../components/ConfirmDialog';
import { formatPatientShort, formatPayerLabel, formatStageLabel } from '../utils/clinicalLabels';
import { mapCaseSummary, getCaseOutcome, isPendingReviewCase, isCompletedCase } from '../utils/caseHelpers';

export default function Dashboard() {
  const [cases, setCases] = useState<CaseSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showNewCaseModal, setShowNewCaseModal] = useState(false);
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const navigate = useNavigate();

  useEffect(() => {
    apiClient.get('/cases')
      .then((res) => {
        const raw = res.data.data || [];
        setCases(raw.map(mapCaseSummary).reverse());
      })
      .catch(err => setError(err.message))
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return (
      <div>
        <StickyPageHeader title="Dashboard" subtitle="Prior authorization overview." />
        <div className="max-w-7xl mx-auto px-6 sm:px-8 py-6 space-y-6">
          <CardSkeleton count={4} />
          <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
            <div className="p-4 border-b border-slate-200 bg-slate-50 flex justify-between">
              <Skeleton className="h-5 w-32" />
              <Skeleton className="h-4 w-20" />
            </div>
            <table className="w-full text-left text-sm">
              <TableSkeleton rows={5} cols={5} />
            </table>
          </div>
        </div>
      </div>
    );
  }

  if (error) return <div className="max-w-7xl mx-auto p-8 text-center text-red-500 bg-red-50 rounded-lg mt-6">Error loading dashboard: {error}</div>;

  const total = cases.length;
  const pendingHuman = cases.filter(isPendingReviewCase).length;
  const denied = cases.filter(c => getCaseOutcome(c) === 'DENIED').length;
  const completed = cases.filter(isCompletedCase).length;

  return (
    <div>
      <StickyPageHeader
        title="Dashboard"
        subtitle="Prior authorization overview."
        actions={
          <>
            <button
              onClick={() => setShowNewCaseModal(true)}
              className="bg-blue-600 hover:bg-blue-700 text-white px-3.5 py-1.5 rounded-lg font-semibold text-xs transition-colors shadow-xs inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus size={14} /> New Case
            </button>
            <Link to="/cases" className="bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 px-3.5 py-1.5 rounded-lg font-semibold text-xs transition-colors shadow-xs inline-flex items-center gap-1.5">
              View All Cases <ArrowRight size={14} />
            </Link>
          </>
        }
      />

      <div className="max-w-7xl mx-auto px-6 sm:px-8 py-6 space-y-6">

        {/* KPI Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <Link
            to="/cases"
            className="bg-white p-4 rounded-xl shadow-sm border border-slate-200 flex items-center gap-3.5 hover:shadow-md transition-all cursor-pointer group hover:border-blue-300"
          >
            <div className="p-2.5 bg-blue-50 text-blue-600 rounded-lg border border-blue-100">
              <FileText size={20} />
            </div>
            <div>
              <div className="text-2xl font-black text-slate-900 leading-none">{total}</div>
              <div className="text-[11px] text-slate-500 font-semibold uppercase tracking-wider mt-1">Total Cases</div>
            </div>
          </Link>

          <Link
            to="/cases?view=review"
            className="bg-white p-4 rounded-xl shadow-sm border border-amber-200/80 ring-1 ring-amber-400/20 flex items-center gap-3.5 hover:shadow-md transition-all cursor-pointer group hover:border-amber-300"
          >
            <div className="p-2.5 bg-amber-50 text-amber-600 rounded-lg border border-amber-200 relative">
              <Clock size={20} />
              {pendingHuman > 0 && (
                <span className="absolute -top-1 -right-1 flex h-2.5 w-2.5">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-amber-400 opacity-75" />
                  <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-amber-500" />
                </span>
              )}
            </div>
            <div>
              <div className="text-2xl font-black text-amber-700 leading-none">{pendingHuman}</div>
              <div className="text-[11px] text-amber-800 font-semibold uppercase tracking-wider mt-1">Needs Review</div>
            </div>
          </Link>

          <Link
            to="/cases?view=appeals"
            className="bg-white p-4 rounded-xl shadow-sm border border-rose-200 flex items-center gap-3.5 hover:shadow-md transition-all cursor-pointer group hover:border-rose-300"
          >
            <div className="p-2.5 bg-rose-50 text-rose-600 rounded-lg border border-rose-200">
              <XCircle size={20} />
            </div>
            <div>
              <div className="text-2xl font-black text-rose-700 leading-none">{denied}</div>
              <div className="text-[11px] text-rose-800 font-semibold uppercase tracking-wider mt-1">Denied / Appeals</div>
            </div>
          </Link>

          <Link
            to="/cases?view=completed"
            className="bg-white p-4 rounded-xl shadow-sm border border-indigo-200/90 flex items-center gap-3.5 hover:shadow-md transition-all cursor-pointer group hover:border-indigo-300"
          >
            <div className="p-2.5 bg-indigo-50 text-indigo-600 rounded-lg border border-indigo-200">
              <CheckCheck size={20} />
            </div>
            <div>
              <div className="text-2xl font-black text-indigo-700 leading-none">{completed}</div>
              <div className="text-[11px] text-indigo-800 font-semibold uppercase tracking-wider mt-1">Completed</div>
            </div>
          </Link>
        </div>

        {/* Recent Cases */}
        <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
            <h2 className="font-bold text-slate-800 text-sm tracking-tight">Recent Cases</h2>
            {/* <Link to="/cases" className="text-xs font-semibold text-blue-600 hover:text-blue-800 transition-colors">
            View All ({cases.length}) &rarr;
          </Link> */}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-[11px] font-bold uppercase tracking-wider text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="px-5 py-3">Case &amp; Patient</th>
                  <th className="px-4 py-3">Payer</th>
                  <th className="px-4 py-3">Stage</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-5 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {cases.slice(0, 6).map(c => (
                  <tr
                    key={c.case_id}
                    onClick={() => navigate(`/cases/${c.case_id}`)}
                    className="hover:bg-slate-50/80 transition-colors cursor-pointer group"
                  >
                    <td className="px-5 py-3 whitespace-nowrap">
                      <div className="font-mono font-bold text-slate-900 text-xs group-hover:text-blue-600">{c.case_id}</div>
                      <div className="text-xs text-slate-500 mt-0.5">{formatPatientShort(c.patient?.patient_id)}</div>
                    </td>
                    <td className="px-4 py-3 text-xs font-medium text-slate-700 whitespace-nowrap">
                      {formatPayerLabel(c.request?.payer_id)}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <span className="text-slate-700 font-medium text-xs bg-slate-100 px-2 py-0.5 rounded border border-slate-200">
                        {formatStageLabel(c.workflow?.current_stage || c.status)}
                      </span>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <StatusBadge status={c.workflow?.human_action_required ? 'REVIEW_REQUIRED' : c.workflow?.status} size="sm" />
                    </td>
                    <td className="px-5 py-3 text-right whitespace-nowrap">
                      <span className="text-blue-600 group-hover:text-blue-800 font-bold text-xs uppercase tracking-wider">
                        Open &rarr;
                      </span>
                    </td>
                  </tr>
                ))}
                {cases.length === 0 && (
                  <tr>
                    <td colSpan={5} className="px-6 py-8 text-center text-slate-500 text-xs">No cases found.</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <NewCaseModal
        isOpen={showNewCaseModal}
        onClose={() => setShowNewCaseModal(false)}
        onError={(err) => setToast({ type: 'error', ...err })}
      />
      <ToastNotification toast={toast} onClose={() => setToast(null)} />
    </div>
  );
}
