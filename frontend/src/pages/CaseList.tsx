import { useEffect, useState } from 'react';
import apiClient from '../api/client';
import type { CaseSummary } from '../types/domain';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Search, X, Plus, FileText } from 'lucide-react';
import { StatusBadge } from '../components/StatusBadge';
import { TableSkeleton } from '../components/Skeleton';
import { ToastNotification, type ToastMessage } from '../components/ConfirmDialog';
import { CopyButton } from '../components/CopyButton';
import { StickyPageHeader } from '../components/StickyPageHeader';
import { NewCaseModal } from '../components/NewCaseModal';
import { cn } from '../components/Layout';
import { formatPatientShort, formatPatientLabel, formatPayerLabel, formatProcedureLabel, formatStageLabel } from '../utils/clinicalLabels';
import { mapCaseSummary, isPendingReviewCase, isSubmittedCase, isAppealCase, isCompletedCase } from '../utils/caseHelpers';

type CaseViewFilter = 'all' | 'review' | 'submitted' | 'appeals' | 'completed';

const VALID_VIEWS = new Set<CaseViewFilter>(['all', 'review', 'submitted', 'appeals', 'completed']);

export default function CaseList() {
  const [searchParams, setSearchParams] = useSearchParams();
  const rawView = (searchParams.get('view') || 'all') as CaseViewFilter;
  const activeView: CaseViewFilter = VALID_VIEWS.has(rawView) ? rawView : 'all';

  const [cases, setCases] = useState<CaseSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const initialSearch = searchParams.get('search') || searchParams.get('patient') || '';
  const [search, setSearch] = useState(initialSearch);
  const [showModal, setShowModal] = useState(false);
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const navigate = useNavigate();

  useEffect(() => {
    const q = searchParams.get('search') || searchParams.get('patient') || '';
    setSearch(q);
  }, [searchParams]);

  const updateParams = (next: { view?: CaseViewFilter; search?: string }) => {
    const params: Record<string, string> = {};
    const viewVal = next.view ?? activeView;
    const searchVal = (next.search ?? search).trim();
    if (viewVal && viewVal !== 'all') params.view = viewVal;
    if (searchVal) params.search = searchVal;
    setSearchParams(params);
  };

  useEffect(() => {
    apiClient.get('/cases')
      .then(res => {
        const raw = res.data.data || [];
        setCases(raw.map(mapCaseSummary));
      })
      .catch(console.error)
      .finally(() => setLoading(false));
  }, []);

  // Open pre-filled modal if launched from PatientDetail (?new=1&patientId=...)
  useEffect(() => {
    if (searchParams.get('new') === '1') {
      setShowModal(true);
    }
  }, [searchParams]);

  const viewTabs: { id: CaseViewFilter; label: string; count: number }[] = [
    { id: 'all', label: 'All', count: cases.length },
    { id: 'review', label: 'Needs Review', count: cases.filter(isPendingReviewCase).length },
    { id: 'submitted', label: 'Submitted', count: cases.filter(isSubmittedCase).length },
    { id: 'appeals', label: 'Appeals', count: cases.filter(isAppealCase).length },
    { id: 'completed', label: 'Completed', count: cases.filter(isCompletedCase).length },
  ];

  const filtered = cases.filter(c => {
    if (activeView === 'review' && !isPendingReviewCase(c)) return false;
    if (activeView === 'submitted' && !isSubmittedCase(c)) return false;
    if (activeView === 'appeals' && !isAppealCase(c)) return false;
    if (activeView === 'completed' && !isCompletedCase(c)) return false;

    const q = search.trim().toLowerCase();
    if (!q) return true;

    return (
      (c.case_id || '').toLowerCase().includes(q) ||
      (c.patient?.patient_id || '').toLowerCase().includes(q) ||
      formatPatientShort(c.patient?.patient_id).toLowerCase().includes(q) ||
      formatPatientLabel(c.patient?.patient_id).toLowerCase().includes(q) ||
      formatPayerLabel(c.request?.payer_id).toLowerCase().includes(q) ||
      (c.request?.payer_id || '').toLowerCase().includes(q) ||
      formatProcedureLabel(c.request?.procedure_id).toLowerCase().includes(q) ||
      (c.request?.procedure_id || '').toLowerCase().includes(q)
    );
  });

  return (
    <div>
      <ToastNotification toast={toast} onClose={() => setToast(null)} />

      <StickyPageHeader
        title="Cases"
        subtitle="Manage prior authorization requests across every stage."
        actions={
          <button
            className="bg-blue-600 hover:bg-blue-700 text-white px-3.5 py-1.5 rounded-lg font-semibold text-xs transition-colors shadow-xs inline-flex items-center gap-1.5 cursor-pointer"
            onClick={() => setShowModal(true)}
          >
            <Plus size={14} /> New Case
          </button>
        }
        bottomContent={
          <div className="flex flex-wrap items-center gap-1.5">
            {viewTabs.map(tab => {
              const isActive = activeView === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => updateParams({ view: tab.id })}
                  className={cn(
                    'px-3 py-1 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer',
                    isActive
                      ? 'bg-blue-600 text-white shadow-2xs'
                      : 'bg-slate-50 text-slate-600 border border-slate-200 hover:bg-slate-100'
                  )}
                >
                  <span>{tab.label}</span>
                  <span
                    className={cn(
                      'px-1.5 py-0.2 rounded-full text-[10px] font-bold',
                      isActive ? 'bg-blue-500 text-white' : 'bg-white text-slate-600 border border-slate-200'
                    )}
                  >
                    {tab.count}
                  </span>
                </button>
              );
            })}
          </div>
        }
      />

      <div className="max-w-7xl mx-auto px-6 sm:px-8 py-6 space-y-5">

      <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
        <div className="p-3.5 border-b border-slate-200 bg-slate-50 flex flex-wrap gap-3 items-center justify-between">
          <div className="relative max-w-md w-full">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
            <input
              type="text"
              placeholder="Search by case ID, patient, payer, or procedure..."
              className="w-full pl-9 pr-8 py-1.5 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white"
              value={search}
              onChange={e => {
                setSearch(e.target.value);
                updateParams({ search: e.target.value });
              }}
            />
            {search && (
              <button
                type="button"
                onClick={() => {
                  setSearch('');
                  updateParams({ search: '' });
                }}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-1 cursor-pointer"
                title="Clear filter"
              >
                <X size={14} />
              </button>
            )}
          </div>
          <div className="text-xs font-medium text-slate-500">
            Showing {filtered.length} {activeView === 'all' ? `of ${cases.length}` : ''} cases
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-[11px] font-bold uppercase tracking-wider text-slate-500 border-b border-slate-200">
              <tr>
                <th className="px-5 py-3">Case ID</th>
                <th className="px-5 py-3">Patient</th>
                <th className="px-5 py-3">Procedure &amp; Payer</th>
                <th className="px-5 py-3">Stage</th>
                <th className="px-5 py-3">Status</th>
              </tr>
            </thead>
            {loading ? (
              <TableSkeleton rows={7} cols={5} />
            ) : (
              <tbody className="divide-y divide-slate-100">
                {filtered.map(c => (
                  <tr
                    key={c.case_id}
                    className="hover:bg-slate-50/80 transition-colors group cursor-pointer"
                    onClick={() => navigate(`/cases/${c.case_id}`)}
                  >
                    <td className="px-5 py-3.5 whitespace-nowrap">
                      <div className="flex items-center gap-1.5 text-slate-900 font-mono font-bold text-xs group-hover:text-blue-600">
                        <span>{c.case_id}</span>
                        <CopyButton text={c.case_id} size="xs" variant="ghost" title="Copy Case ID" />
                      </div>
                    </td>
                    <td className="px-5 py-3.5 font-semibold text-slate-900 text-xs whitespace-nowrap">
                      {formatPatientShort(c.patient?.patient_id)}
                    </td>
                    <td className="px-5 py-3.5">
                      <div className="font-medium text-slate-800 text-xs">{formatProcedureLabel(c.request?.procedure_id)}</div>
                      <div className="text-[11px] text-slate-500">{formatPayerLabel(c.request?.payer_id)}</div>
                    </td>
                    <td className="px-5 py-3.5 whitespace-nowrap">
                      <span className="text-slate-700 font-medium text-xs bg-slate-100 px-2 py-0.5 rounded">
                        {formatStageLabel(c.workflow?.current_stage || c.status)}
                      </span>
                    </td>
                    <td className="px-5 py-3.5 whitespace-nowrap">
                      <StatusBadge status={c.workflow?.human_action_required ? 'REVIEW_REQUIRED' : (c.workflow?.status || 'DRAFT')} size="sm" />
                    </td>
                  </tr>
                ))}
                {filtered.length === 0 && (
                  <tr>
                    <td colSpan={5} className="px-6 py-12 text-center">
                      <FileText size={36} className="mx-auto text-slate-200 mb-2" />
                      <div className="text-slate-600 font-semibold text-sm">No matching cases found</div>
                      <div className="text-slate-400 text-xs mt-1">Try switching filters, adjusting your search, or creating a new case.</div>
                    </td>
                  </tr>
                )}
              </tbody>
            )}
          </table>
        </div>
      </div>

      <NewCaseModal
        isOpen={showModal}
        onClose={() => setShowModal(false)}
        initialPatientId={searchParams.get('patientId') || ''}
        onError={(err) => setToast({ type: 'error', ...err })}
      />
      </div>
    </div>
  );
}
