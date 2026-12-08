import { useEffect, useState, useRef } from 'react';
import apiClient, { getApiErrorMessage } from '../api/client';
import type { CaseSummary } from '../types/domain';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Search, X, Plus, FileText, ChevronRight, ChevronDown, Check, User, Building2, Stethoscope, Activity } from 'lucide-react';
import { StatusBadge } from '../components/StatusBadge';
import { TableSkeleton } from '../components/Skeleton';
import { ToastNotification, type ToastMessage } from '../components/ConfirmDialog';
import { CopyButton } from '../components/CopyButton';
import { StickyPageHeader } from '../components/StickyPageHeader';
import { cn } from '../components/Layout';
import { formatPatientShort, formatPatientLabel, formatPayerLabel, formatProcedureLabel, formatStageLabel } from '../utils/clinicalLabels';
import { mapCaseSummary, isPendingReviewCase, isSubmittedCase, isAppealCase, isCompletedCase } from '../utils/caseHelpers';

interface PatientOption {
  id: string;
  name: string;
  dob: string;
  registered_procedure_ids: string[];
}

interface PayerOption {
  id: string;
  name: string;
  region: string;
  type: string;
}

interface ProcedureOption {
  id: string;
  code: string;
  name: string;
  description: string;
}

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
  const [creating, setCreating] = useState(false);
  const [toast, setToast] = useState<ToastMessage | null>(null);

  const [patients, setPatients] = useState<PatientOption[]>([]);
  const [payers, setPayers] = useState<PayerOption[]>([]);
  const [procedures, setProcedures] = useState<ProcedureOption[]>([]);

  const [formData, setFormData] = useState({
    patient_id: '',
    payer_id: '',
    procedure_id: ''
  });

  const [patientQuery, setPatientQuery] = useState('');
  const [payerQuery, setPayerQuery] = useState('');
  const [procedureQuery, setProcedureQuery] = useState('');
  const [openDropdown, setOpenDropdown] = useState<null | 'patient' | 'payer' | 'procedure'>(null);

  const dropdownContainerRef = useRef<HTMLFormElement>(null);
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

    apiClient.get('/cases/form-options')
      .then(res => {
        const opts = res.data?.data || {};
        setPatients(opts.patients || []);
        setPayers(opts.payers || []);
        setProcedures(opts.procedures || []);
      })
      .catch(console.error);
  }, []);

  // Open pre-filled modal if launched from PatientDetail (?new=1&patientId=...)
  useEffect(() => {
    const shouldOpenNew = searchParams.get('new') === '1';
    const prefillPatientId = searchParams.get('patientId') || '';
    if (!shouldOpenNew) return;

    if (prefillPatientId && patients.length > 0) {
      const pt = patients.find(p => p.id === prefillPatientId);
      const autoProcId = pt?.registered_procedure_ids?.[0] || '';
      setFormData({ patient_id: prefillPatientId, payer_id: '', procedure_id: autoProcId });
      setPatientQuery(prefillPatientId);
      setPayerQuery('');
      setProcedureQuery(autoProcId);
      setShowModal(true);
    } else if (!prefillPatientId) {
      setShowModal(true);
    }
  }, [searchParams, patients]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (dropdownContainerRef.current && !dropdownContainerRef.current.contains(e.target as Node)) {
        setOpenDropdown(null);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const selectedPatient = patients.find(p => p.id === formData.patient_id);

  const availableProcedures = selectedPatient && selectedPatient.registered_procedure_ids.length > 0
    ? procedures.filter(pr => selectedPatient.registered_procedure_ids.includes(pr.id))
    : procedures;

  const filteredPatients = patients.filter(pt => {
    const q = patientQuery.toLowerCase().trim();
    if (!q || q === formData.patient_id.toLowerCase()) return true;
    return pt.id.toLowerCase().includes(q) || pt.name.toLowerCase().includes(q) || (pt.dob || '').toLowerCase().includes(q);
  });

  const filteredPayers = payers.filter(py => {
    const q = payerQuery.toLowerCase().trim();
    if (!q || q === formData.payer_id.toLowerCase()) return true;
    return py.id.toLowerCase().includes(q) || py.name.toLowerCase().includes(q) || (py.type || '').toLowerCase().includes(q);
  });

  const filteredProcedures = availableProcedures.filter(pr => {
    const q = procedureQuery.toLowerCase().trim();
    if (!q || q === formData.procedure_id.toLowerCase()) return true;
    return pr.id.toLowerCase().includes(q) || pr.name.toLowerCase().includes(q) || (pr.code || '').toLowerCase().includes(q);
  });

  const handleSelectPatient = (pt: PatientOption) => {
    const autoProcId = pt.registered_procedure_ids[0] || '';
    setFormData(prev => ({ ...prev, patient_id: pt.id, procedure_id: autoProcId }));
    setPatientQuery(pt.id);
    setProcedureQuery(autoProcId);
    setOpenDropdown(null);
  };

  const handleSelectPayer = (py: PayerOption) => {
    setFormData(prev => ({ ...prev, payer_id: py.id }));
    setPayerQuery(py.id);
    setOpenDropdown(null);
  };

  const handleSelectProcedure = (pr: ProcedureOption) => {
    setFormData(prev => ({ ...prev, procedure_id: pr.id }));
    setProcedureQuery(pr.id);
    setOpenDropdown(null);
  };

  const handleCreateCase = async (e: React.FormEvent) => {
    e.preventDefault();
    if (creating) return;
    setCreating(true);
    try {
      const payload = Object.fromEntries(Object.entries(formData).filter(([, value]) => value !== ''));
      const res = await apiClient.post('/cases/', payload);
      const newCase = res.data.data;

      const autoRes = await apiClient.post(`/cases/${newCase.id}/intake/auto`).catch(() => null);
      if (autoRes?.data?.auto_started) {
        navigate(`/cases/${newCase.id}`);
      } else {
        navigate(`/cases/${newCase.id}`, { state: { initialTab: 'intake' } });
      }
    } catch (err: any) {
      setToast({
        type: 'error',
        title: 'Failed to Create Case',
        description: getApiErrorMessage(err, 'Failed to create case')
      });
    } finally {
      setCreating(false);
    }
  };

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
            onClick={() => {
              setFormData({ patient_id: '', payer_id: '', procedure_id: '' });
              setPatientQuery('');
              setPayerQuery('');
              setProcedureQuery('');
              setOpenDropdown(null);
              setShowModal(true);
            }}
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

      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-sm p-4">
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-lg overflow-visible flex flex-col">
            <div className="px-6 py-4 border-b border-slate-100 flex justify-between items-center bg-slate-50/50 rounded-t-xl">
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <FileText size={17} className="text-blue-600" /> New Prior Authorization Case
              </h2>
              <button
                onClick={() => !creating && setShowModal(false)}
                disabled={creating}
                className="text-slate-400 hover:text-slate-600 transition-colors bg-white rounded-full p-1 border border-slate-200 cursor-pointer disabled:opacity-40"
              >
                <X size={16} />
              </button>
            </div>

            <div className="p-6">
              <form ref={dropdownContainerRef} onSubmit={handleCreateCase} className="space-y-4">
                {/* 1. Patient */}
                <div className="relative">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Patient</label>
                  <div className="relative">
                    <User size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                    <input
                      required
                      type="text"
                      value={patientQuery}
                      onFocus={() => setOpenDropdown('patient')}
                      onChange={e => {
                        const val = e.target.value;
                        setPatientQuery(val);
                        setFormData(prev => ({ ...prev, patient_id: val, procedure_id: '' }));
                        setProcedureQuery('');
                        setOpenDropdown('patient');
                      }}
                      className="w-full border border-slate-300 rounded-lg pl-9 pr-9 py-2 text-sm focus:ring-2 focus:ring-blue-500 outline-none bg-slate-50 focus:bg-white"
                      placeholder="Select patient..."
                      autoComplete="off"
                    />
                    <button
                      type="button"
                      onClick={() => setOpenDropdown(openDropdown === 'patient' ? null : 'patient')}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                    >
                      <ChevronDown size={15} />
                    </button>
                  </div>
                  {selectedPatient && (
                    <div className="mt-1 text-xs text-blue-700 font-medium px-1">
                      {selectedPatient.name} (DOB: {selectedPatient.dob})
                    </div>
                  )}

                  {openDropdown === 'patient' && (
                    <div className="absolute z-50 mt-1 w-full bg-white border border-slate-200 rounded-xl shadow-xl max-h-56 overflow-y-auto divide-y divide-slate-100">
                      {filteredPatients.length > 0 ? filteredPatients.map(pt => {
                        const isSelected = formData.patient_id === pt.id;
                        return (
                          <button
                            type="button"
                            key={pt.id}
                            onClick={() => handleSelectPatient(pt)}
                            className={`w-full text-left px-4 py-2 text-xs hover:bg-blue-50/70 flex items-center justify-between gap-2 cursor-pointer ${isSelected ? 'bg-blue-50/90' : ''}`}
                          >
                            <div>
                              <div className="font-bold text-slate-800">{pt.name}</div>
                              <div className="text-slate-500 mt-0.5 font-mono">{pt.id} &bull; DOB: {pt.dob}</div>
                            </div>
                            {isSelected && <Check size={14} className="text-blue-600 shrink-0" />}
                          </button>
                        );
                      }) : (
                        <div className="px-4 py-3 text-xs text-slate-400 text-center">No matching patients</div>
                      )}
                    </div>
                  )}
                </div>

                {/* 2. Payer */}
                <div className="relative">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Payer</label>
                  <div className="relative">
                    <Building2 size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                    <input
                      required
                      type="text"
                      value={payerQuery}
                      onFocus={() => setOpenDropdown('payer')}
                      onChange={e => {
                        const val = e.target.value;
                        setPayerQuery(val);
                        setFormData(prev => ({ ...prev, payer_id: val }));
                        setOpenDropdown('payer');
                      }}
                      className="w-full border border-slate-300 rounded-lg pl-9 pr-9 py-2 text-sm focus:ring-2 focus:ring-blue-500 outline-none bg-slate-50 focus:bg-white"
                      placeholder="Select payer..."
                      autoComplete="off"
                    />
                    <button
                      type="button"
                      onClick={() => setOpenDropdown(openDropdown === 'payer' ? null : 'payer')}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                    >
                      <ChevronDown size={15} />
                    </button>
                  </div>

                  {openDropdown === 'payer' && (
                    <div className="absolute z-50 mt-1 w-full bg-white border border-slate-200 rounded-xl shadow-xl max-h-56 overflow-y-auto divide-y divide-slate-100">
                      {filteredPayers.length > 0 ? filteredPayers.map(py => {
                        const isSelected = formData.payer_id === py.id;
                        return (
                          <button
                            type="button"
                            key={py.id}
                            onClick={() => handleSelectPayer(py)}
                            className={`w-full text-left px-4 py-2 text-xs hover:bg-blue-50/70 flex items-center justify-between gap-2 cursor-pointer ${isSelected ? 'bg-blue-50/90' : ''}`}
                          >
                            <div>
                              <div className="font-bold text-slate-800">{py.name}</div>
                              <div className="text-slate-500 mt-0.5">{py.type} &bull; {py.region}</div>
                            </div>
                            {isSelected && <Check size={14} className="text-blue-600 shrink-0" />}
                          </button>
                        );
                      }) : (
                        <div className="px-4 py-3 text-xs text-slate-400 text-center">No matching payers</div>
                      )}
                    </div>
                  )}
                </div>

                {/* 3. Procedure */}
                <div className="relative">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Procedure</label>
                  <div className="relative">
                    <Stethoscope size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                    <input
                      required
                      type="text"
                      value={procedureQuery}
                      onFocus={() => setOpenDropdown('procedure')}
                      onChange={e => {
                        const val = e.target.value;
                        setProcedureQuery(val);
                        setFormData(prev => ({ ...prev, procedure_id: val }));
                        setOpenDropdown('procedure');
                      }}
                      className="w-full border border-slate-300 rounded-lg pl-9 pr-9 py-2 text-sm focus:ring-2 focus:ring-blue-500 outline-none bg-slate-50 focus:bg-white"
                      placeholder={selectedPatient ? 'Select procedure...' : 'Select patient first or search...'}
                      autoComplete="off"
                    />
                    <button
                      type="button"
                      onClick={() => setOpenDropdown(openDropdown === 'procedure' ? null : 'procedure')}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                    >
                      <ChevronDown size={15} />
                    </button>
                  </div>
                  {formData.procedure_id && procedures.find(p => p.id === formData.procedure_id) && (
                    <div className="mt-1 text-xs text-emerald-700 font-medium px-1">
                      {procedures.find(p => p.id === formData.procedure_id)?.name} (CPT {procedures.find(p => p.id === formData.procedure_id)?.code})
                    </div>
                  )}

                  {openDropdown === 'procedure' && (
                    <div className="absolute z-50 mt-1 w-full bg-white border border-slate-200 rounded-xl shadow-xl max-h-56 overflow-y-auto divide-y divide-slate-100">
                      {filteredProcedures.length > 0 ? filteredProcedures.map(pr => {
                        const isSelected = formData.procedure_id === pr.id;
                        return (
                          <button
                            type="button"
                            key={pr.id}
                            onClick={() => handleSelectProcedure(pr)}
                            className={`w-full text-left px-4 py-2 text-xs hover:bg-blue-50/70 flex items-center justify-between gap-2 cursor-pointer ${isSelected ? 'bg-blue-50/90' : ''}`}
                          >
                            <div>
                              <div className="font-bold text-slate-800">{pr.name} (CPT {pr.code})</div>
                              <div className="text-slate-500 mt-0.5 line-clamp-1">{pr.description}</div>
                            </div>
                            {isSelected && <Check size={14} className="text-blue-600 shrink-0" />}
                          </button>
                        );
                      }) : (
                        <div className="px-4 py-3 text-xs text-slate-400 text-center">No matching procedure</div>
                      )}
                    </div>
                  )}
                </div>

                <div className="pt-4 border-t border-slate-100 flex justify-end gap-2">
                  <button
                    type="button"
                    disabled={creating}
                    onClick={() => setShowModal(false)}
                    className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-lg cursor-pointer disabled:opacity-40"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={creating}
                    className="px-4 py-2 text-xs font-bold bg-blue-600 text-white hover:bg-blue-700 disabled:bg-blue-400 rounded-lg shadow-sm inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    {creating ? (
                      <><Activity size={14} className="animate-spin" /> Extracting Note &amp; Starting...</>
                    ) : (
                      <>Create &amp; Start Case <ChevronRight size={14} /></>
                    )}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}
      </div>
    </div>
  );
}
