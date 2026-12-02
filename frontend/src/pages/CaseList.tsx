import { useEffect, useState, useRef } from 'react';
import apiClient, { getApiErrorMessage } from '../api/client';
import type { CaseSummary } from '../types/domain';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Search, X, Plus, FileText, ChevronRight, ChevronDown, Check, User, Building2, Stethoscope } from 'lucide-react';
import { StatusBadge } from '../components/StatusBadge';
import { TableSkeleton } from '../components/Skeleton';
import { ToastNotification, type ToastMessage } from '../components/ConfirmDialog';
import { CopyButton } from '../components/CopyButton';
import { formatPatientShort, formatPatientLabel, formatPayerLabel, formatProcedureLabel, formatStageLabel } from '../utils/clinicalLabels';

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

export default function CaseList() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [cases, setCases] = useState<CaseSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const initialSearch = searchParams.get('search') || searchParams.get('patient') || '';
  const [search, setSearch] = useState(initialSearch);
  const [showModal, setShowModal] = useState(false);
  const [toast, setToast] = useState<ToastMessage | null>(null);

  // Synchronize search term whenever URL search parameters change
  useEffect(() => {
    const q = searchParams.get('search') || searchParams.get('patient') || '';
    setSearch(q);
  }, [searchParams]);

  const handleSearchChange = (val: string) => {
    setSearch(val);
    if (val.trim()) {
      setSearchParams({ search: val.trim() });
    } else {
      setSearchParams({});
    }
  };

  const [patients, setPatients] = useState<PatientOption[]>([]);
  const [payers, setPayers] = useState<PayerOption[]>([]);
  const [procedures, setProcedures] = useState<ProcedureOption[]>([]);

  const [formData, setFormData] = useState({
    patient_id: '',
    payer_id: '',
    procedure_id: ''
  });

  // Search query & open state for the 3 searchable dropdowns
  const [patientQuery, setPatientQuery] = useState('');
  const [payerQuery, setPayerQuery] = useState('');
  const [procedureQuery, setProcedureQuery] = useState('');
  const [openDropdown, setOpenDropdown] = useState<null | 'patient' | 'payer' | 'procedure'>(null);

  const dropdownContainerRef = useRef<HTMLFormElement>(null);
  const navigate = useNavigate();

  useEffect(() => {
    apiClient.get('/cases')
      .then(res => {
        const raw = res.data.data || [];
        // Map flat backend response into the shape our UI expects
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
            workflow: workflow,
            insurer: c.insurer || { decision: null, authorization_number: null },
            appeal: c.appeal || { status: null },
            cost: c.cost || { status: null }
          };
        });
        setCases(mapped);
      })
      .catch(console.error)
      .finally(() => setLoading(false));

    loadFormOptions();
  }, []);

  const loadFormOptions = () => {
    apiClient.get('/cases/form-options')
      .then(res => {
        const opts = res.data?.data || {};
        setPatients(opts.patients || []);
        setPayers(opts.payers || []);
        setProcedures(opts.procedures || []);
      })
      .catch(console.error);
  };

  // Close dropdowns when clicking outside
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

  // Filter procedures to only those registered for the selected patient (if a patient with registered procedures is selected)
  const availableProcedures = selectedPatient && selectedPatient.registered_procedure_ids.length > 0
    ? procedures.filter(pr => selectedPatient.registered_procedure_ids.includes(pr.id))
    : procedures;

  const filteredPatients = patients.filter(pt => {
    const q = patientQuery.toLowerCase().trim();
    if (!q || q === formData.patient_id.toLowerCase()) return true;
    return (
      pt.id.toLowerCase().includes(q) ||
      pt.name.toLowerCase().includes(q) ||
      (pt.dob || '').toLowerCase().includes(q)
    );
  });

  const filteredPayers = payers.filter(py => {
    const q = payerQuery.toLowerCase().trim();
    if (!q || q === formData.payer_id.toLowerCase()) return true;
    return (
      py.id.toLowerCase().includes(q) ||
      py.name.toLowerCase().includes(q) ||
      (py.type || '').toLowerCase().includes(q) ||
      (py.region || '').toLowerCase().includes(q)
    );
  });

  const filteredProcedures = availableProcedures.filter(pr => {
    const q = procedureQuery.toLowerCase().trim();
    if (!q || q === formData.procedure_id.toLowerCase()) return true;
    return (
      pr.id.toLowerCase().includes(q) ||
      pr.name.toLowerCase().includes(q) ||
      (pr.code || '').toLowerCase().includes(q)
    );
  });

  const handleSelectPatient = (pt: PatientOption) => {
    const autoProcId = pt.registered_procedure_ids[0] || '';
    const autoProc = procedures.find(p => p.id === autoProcId);
    setFormData(prev => ({
      ...prev,
      patient_id: pt.id,
      procedure_id: autoProcId,
    }));
    setPatientQuery(pt.id);
    setProcedureQuery(autoProc ? autoProc.id : autoProcId);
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
    try {
      const payload = Object.fromEntries(
        Object.entries(formData).filter(([, value]) => value !== '')
      );
      const res = await apiClient.post('/cases/', payload);
      const newCase = res.data.data;
      navigate(`/cases/${newCase.id}`, { state: { initialTab: 'intake' } });
    } catch (err: any) {
      setToast({
        type: 'error',
        title: 'Failed to Create Case',
        description: getApiErrorMessage(err, 'Failed to create case')
      });
    }
  };

  const filtered = cases.filter(c => {
    const q = search.trim().toLowerCase();
    if (!q) return true;

    const caseId = (c.case_id || '').toLowerCase();
    const patientId = (c.patient?.patient_id || '').toLowerCase();
    const patientShort = formatPatientShort(c.patient?.patient_id).toLowerCase();
    const patientFull = formatPatientLabel(c.patient?.patient_id).toLowerCase();
    const payerName = formatPayerLabel(c.request?.payer_id).toLowerCase();
    const payerId = (c.request?.payer_id || '').toLowerCase();
    const procName = formatProcedureLabel(c.request?.procedure_id).toLowerCase();
    const procId = (c.request?.procedure_id || '').toLowerCase();

    return caseId.includes(q) ||
      patientId.includes(q) ||
      patientShort.includes(q) ||
      patientFull.includes(q) ||
      payerName.includes(q) ||
      payerId.includes(q) ||
      procName.includes(q) ||
      procId.includes(q);
  });

  return (
    <div className="space-y-6">
      <ToastNotification toast={toast} onClose={() => setToast(null)} />
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">Case Management</h1>
          <p className="text-slate-500 text-sm mt-1">Manage prior authorization requests and track AI workflow progress.</p>
        </div>
        
        <button 
          className="bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-md font-medium text-sm transition-colors shadow-sm flex items-center gap-2 cursor-pointer"
          onClick={() => {
            loadFormOptions();
            setFormData({ patient_id: '', payer_id: '', procedure_id: '' });
            setPatientQuery('');
            setPayerQuery('');
            setProcedureQuery('');
            setOpenDropdown(null);
            setShowModal(true);
          }}
        >
          <Plus size={16} /> New Case
        </button>
      </div>

      <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
        <div className="p-4 border-b border-slate-200 bg-slate-50 flex flex-wrap gap-4 items-center justify-between">
          <div className="relative max-w-md w-full">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={18} />
            <input 
              type="text"
              placeholder="Search by case ID, patient, or procedure..."
              className="w-full pl-10 pr-9 py-2 border border-slate-300 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 transition-shadow bg-white"
              value={search}
              onChange={e => handleSearchChange(e.target.value)}
            />
            {search && (
              <button
                type="button"
                onClick={() => handleSearchChange('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-1 cursor-pointer"
                title="Clear filter"
              >
                <X size={15} />
              </button>
            )}
          </div>
          <div className="flex items-center gap-2 text-sm text-slate-500">
            {search ? (
              <span className="flex items-center gap-1.5 font-medium text-blue-700 bg-blue-50 border border-blue-200 px-2.5 py-1 rounded-md text-xs">
                <span>Filtered by &ldquo;{search}&rdquo;</span>
                <span className="text-slate-400">&bull;</span>
                <span>{filtered.length} of {cases.length} cases</span>
                <button
                  type="button"
                  onClick={() => handleSearchChange('')}
                  className="ml-1 text-blue-500 hover:text-blue-800 cursor-pointer"
                  title="Clear filter"
                >
                  <X size={12} />
                </button>
              </span>
            ) : (
              <span>Showing {filtered.length} of {cases.length} cases</span>
            )}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-[11px] font-bold uppercase tracking-wider text-slate-500 border-b border-slate-200">
              <tr>
                <th className="px-6 py-4">Case ID</th>
                <th className="px-6 py-4">Patient</th>
                <th className="px-6 py-4">Procedure</th>
                <th className="px-6 py-4">AI Stage</th>
                <th className="px-6 py-4">Status</th>
                <th className="px-6 py-4">Payer Decision</th>
              </tr>
            </thead>
            {loading ? (
              <TableSkeleton rows={7} cols={6} />
            ) : (
              <tbody className="divide-y divide-slate-200">
                {filtered.map(c => (
                  <tr key={c.case_id} className="hover:bg-slate-50/80 transition-colors group cursor-pointer" onClick={() => navigate(`/cases/${c.case_id}`)}>
                    <td className="px-6 py-4">
                      <div className="flex items-center gap-1.5 text-slate-900 font-mono font-bold text-xs group-hover:text-blue-600">
                        <span>{c.case_id}</span>
                        <CopyButton text={c.case_id} size="xs" variant="ghost" title="Copy Case ID" />
                      </div>
                    </td>
                    <td className="px-6 py-4">
                      <div className="font-semibold text-slate-900">{formatPatientShort(c.patient?.patient_id)}</div>
                      <div className="text-[11px] font-mono text-slate-400 mt-0.5">{c.patient?.patient_id}</div>
                    </td>
                    <td className="px-6 py-4">
                      <div className="font-medium text-slate-800">{formatProcedureLabel(c.request?.procedure_id)}</div>
                      <div className="text-xs text-slate-500 mt-0.5">{formatPayerLabel(c.request?.payer_id)}</div>
                    </td>
                    <td className="px-6 py-4">
                      <span className="text-slate-700 font-medium text-xs bg-slate-100 px-2.5 py-1 rounded-md">
                        {formatStageLabel(c.workflow?.current_stage || c.status)}
                      </span>
                    </td>
                    <td className="px-6 py-4">
                      <StatusBadge status={c.workflow?.human_action_required ? 'REVIEW_REQUIRED' : (c.workflow?.status || 'DRAFT')} size="sm" />
                    </td>
                    <td className="px-6 py-4">
                      {c.insurer?.decision ? (
                         <StatusBadge status={c.insurer.decision} size="sm" />
                      ) : (
                        <span className="text-slate-400 font-medium text-xs tracking-wider uppercase">Pending</span>
                      )}
                    </td>
                  </tr>
                ))}
                {filtered.length === 0 && (
                  <tr>
                    <td colSpan={6} className="px-6 py-16 text-center">
                      <FileText size={48} className="mx-auto text-slate-200 mb-3" />
                      <div className="text-slate-500 font-medium text-lg">No cases found</div>
                      <div className="text-slate-400 text-sm mt-1">Try adjusting your search or create a new case.</div>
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
              <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
                <FileText size={18} className="text-blue-600" /> Create Prior Authorization Case
              </h2>
              <button onClick={() => setShowModal(false)} className="text-slate-400 hover:text-slate-600 transition-colors bg-white rounded-full p-1 border border-slate-200 cursor-pointer">
                <X size={16} />
              </button>
            </div>
            
            <div className="p-6">
              <div className="flex items-center mb-6">
                <div className="w-8 h-8 rounded-full bg-blue-600 text-white font-bold flex items-center justify-center text-sm shadow-sm ring-4 ring-blue-50">1</div>
                <div className="flex-1 h-0.5 bg-slate-100 mx-2"></div>
                <div className="w-8 h-8 rounded-full bg-slate-100 text-slate-400 font-bold flex items-center justify-center text-sm">2</div>
              </div>
              
              <div className="mb-6">
                <h3 className="font-semibold text-slate-800 mb-1">Step 1: Case Identification</h3>
                <p className="text-sm text-slate-500">Select a patient and insurance payer. The procedure dropdown automatically filters to the selected patient's registered order.</p>
              </div>

              <form ref={dropdownContainerRef} onSubmit={handleCreateCase} className="space-y-4">
                {/* 1. Patient ID Searchable Dropdown */}
                <div className="relative">
                  <label className="block text-sm font-semibold text-slate-700 mb-1.5">
                    Patient ID
                  </label>
                  <div className="relative">
                    <User size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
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
                      className="w-full border border-slate-300 rounded-lg pl-10 pr-10 py-2.5 text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition-shadow bg-slate-50 focus:bg-white"
                      placeholder="Search or select patient (e.g. PATIENT_03...)"
                      autoComplete="off"
                    />
                    <button
                      type="button"
                      onClick={() => setOpenDropdown(openDropdown === 'patient' ? null : 'patient')}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                    >
                      <ChevronDown size={16} />
                    </button>
                  </div>
                  {selectedPatient && (
                    <div className="mt-1 text-xs text-blue-700 font-medium flex items-center justify-between px-1">
                      <span>Selected: <strong>{selectedPatient.name}</strong> (DOB: {selectedPatient.dob})</span>
                    </div>
                  )}

                  {openDropdown === 'patient' && (
                    <div className="absolute z-50 mt-1 w-full bg-white border border-slate-200 rounded-xl shadow-xl max-h-60 overflow-y-auto divide-y divide-slate-100">
                      {filteredPatients.length > 0 ? (
                        filteredPatients.map(pt => {
                          const isSelected = formData.patient_id === pt.id;
                          return (
                            <button
                              type="button"
                              key={pt.id}
                              onClick={() => handleSelectPatient(pt)}
                              className={`w-full text-left px-4 py-2.5 text-sm hover:bg-blue-50/70 transition-colors flex items-center justify-between gap-2 cursor-pointer ${isSelected ? 'bg-blue-50/90' : ''}`}
                            >
                              <div>
                                <div className="font-bold text-slate-800 font-mono text-xs">{pt.id}</div>
                                <div className="text-xs text-slate-500 mt-0.5">
                                  {pt.name} • DOB: {pt.dob}
                                  {pt.registered_procedure_ids.length > 0 && (
                                    <span className="ml-2 inline-flex items-center px-1.5 py-0.2 rounded bg-slate-100 text-slate-600 font-mono text-[10px] font-semibold">
                                      Order: {pt.registered_procedure_ids.join(', ')}
                                    </span>
                                  )}
                                </div>
                              </div>
                              {isSelected && <Check size={16} className="text-blue-600 shrink-0" />}
                            </button>
                          );
                        })
                      ) : (
                        <div className="px-4 py-3 text-xs text-slate-400 text-center">
                          No matching patients found
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* 2. Payer ID Searchable Dropdown */}
                <div className="relative">
                  <label className="block text-sm font-semibold text-slate-700 mb-1.5">
                    Payer ID <span className="text-xs font-normal text-slate-400">(Any payer can be selected)</span>
                  </label>
                  <div className="relative">
                    <Building2 size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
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
                      className="w-full border border-slate-300 rounded-lg pl-10 pr-10 py-2.5 text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition-shadow bg-slate-50 focus:bg-white"
                      placeholder="Search or select payer (e.g. PAYER_001...)"
                      autoComplete="off"
                    />
                    <button
                      type="button"
                      onClick={() => setOpenDropdown(openDropdown === 'payer' ? null : 'payer')}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                    >
                      <ChevronDown size={16} />
                    </button>
                  </div>

                  {openDropdown === 'payer' && (
                    <div className="absolute z-50 mt-1 w-full bg-white border border-slate-200 rounded-xl shadow-xl max-h-56 overflow-y-auto divide-y divide-slate-100">
                      {filteredPayers.length > 0 ? (
                        filteredPayers.map(py => {
                          const isSelected = formData.payer_id === py.id;
                          return (
                            <button
                              type="button"
                              key={py.id}
                              onClick={() => handleSelectPayer(py)}
                              className={`w-full text-left px-4 py-2.5 text-sm hover:bg-blue-50/70 transition-colors flex items-center justify-between gap-2 cursor-pointer ${isSelected ? 'bg-blue-50/90' : ''}`}
                            >
                              <div>
                                <div className="font-bold text-slate-800">
                                  <span className="font-mono text-xs">{py.id}</span> — {py.name}
                                </div>
                                <div className="text-xs text-slate-500 mt-0.5">
                                  {py.type} • Region: {py.region}
                                </div>
                              </div>
                              {isSelected && <Check size={16} className="text-blue-600 shrink-0" />}
                            </button>
                          );
                        })
                      ) : (
                        <div className="px-4 py-3 text-xs text-slate-400 text-center">
                          No matching payers found
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* 3. Procedure ID Searchable Dropdown (Filtered by Selected Patient) */}
                <div className="relative">
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="block text-sm font-semibold text-slate-700">
                      Procedure ID
                    </label>
                    {selectedPatient && selectedPatient.registered_procedure_ids.length > 0 && (
                      <span className="text-[11px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full">
                        Filtered to Patient's Registered Procedure
                      </span>
                    )}
                  </div>
                  <div className="relative">
                    <Stethoscope size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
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
                      className="w-full border border-slate-300 rounded-lg pl-10 pr-10 py-2.5 text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition-shadow bg-slate-50 focus:bg-white"
                      placeholder={selectedPatient ? "Select registered procedure..." : "Select a patient first or search procedure..."}
                      autoComplete="off"
                    />
                    <button
                      type="button"
                      onClick={() => setOpenDropdown(openDropdown === 'procedure' ? null : 'procedure')}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                    >
                      <ChevronDown size={16} />
                    </button>
                  </div>
                  {formData.procedure_id && procedures.find(p => p.id === formData.procedure_id) && (
                    <div className="mt-1 text-xs text-emerald-700 font-medium px-1">
                      Registered Order: <strong>{procedures.find(p => p.id === formData.procedure_id)?.name}</strong> (CPT {procedures.find(p => p.id === formData.procedure_id)?.code})
                    </div>
                  )}

                  {openDropdown === 'procedure' && (
                    <div className="absolute z-50 mt-1 w-full bg-white border border-slate-200 rounded-xl shadow-xl max-h-56 overflow-y-auto divide-y divide-slate-100">
                      {filteredProcedures.length > 0 ? (
                        filteredProcedures.map(pr => {
                          const isSelected = formData.procedure_id === pr.id;
                          return (
                            <button
                              type="button"
                              key={pr.id}
                              onClick={() => handleSelectProcedure(pr)}
                              className={`w-full text-left px-4 py-2.5 text-sm hover:bg-blue-50/70 transition-colors flex items-center justify-between gap-2 cursor-pointer ${isSelected ? 'bg-blue-50/90' : ''}`}
                            >
                              <div>
                                <div className="font-bold text-slate-800">
                                  <span className="font-mono text-xs">{pr.id}</span> — {pr.name} <span className="text-xs font-normal text-slate-500">(CPT {pr.code})</span>
                                </div>
                                <div className="text-xs text-slate-500 mt-0.5 line-clamp-1">
                                  {pr.description}
                                </div>
                              </div>
                              {isSelected && <Check size={16} className="text-blue-600 shrink-0" />}
                            </button>
                          );
                        })
                      ) : (
                        <div className="px-4 py-3 text-xs text-slate-400 text-center">
                          No matching procedure for this patient
                        </div>
                      )}
                    </div>
                  )}
                </div>
                
                <div className="pt-6 mt-2 border-t border-slate-100 flex justify-end gap-3">
                  <button 
                    type="button" 
                    onClick={() => setShowModal(false)}
                    className="px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button 
                    type="submit"
                    className="px-5 py-2 text-sm font-medium bg-blue-600 text-white hover:bg-blue-700 rounded-lg transition-colors shadow-sm flex items-center gap-2 cursor-pointer"
                  >
                    Continue to Document Upload <ChevronRight size={16} />
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
