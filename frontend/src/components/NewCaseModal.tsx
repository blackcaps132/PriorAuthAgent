import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Activity,
  Building2,
  Check,
  ChevronDown,
  ChevronRight,
  FileText,
  Stethoscope,
  User,
  X,
} from 'lucide-react';
import apiClient, { getApiErrorMessage } from '../api/client';

export interface PatientOption {
  id: string;
  name: string;
  dob: string;
  registered_procedure_ids: string[];
}

export interface PayerOption {
  id: string;
  name: string;
  region: string;
  type: string;
}

export interface ProcedureOption {
  id: string;
  code: string;
  name: string;
  description: string;
}

interface NewCaseModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialPatientId?: string;
  onError?: (err: { title: string; description: string }) => void;
}

export function NewCaseModal({ isOpen, onClose, initialPatientId = '', onError }: NewCaseModalProps) {
  const navigate = useNavigate();
  const dropdownContainerRef = useRef<HTMLFormElement>(null);

  const [patients, setPatients] = useState<PatientOption[]>([]);
  const [payers, setPayers] = useState<PayerOption[]>([]);
  const [procedures, setProcedures] = useState<ProcedureOption[]>([]);
  const [creating, setCreating] = useState(false);

  const [formData, setFormData] = useState({
    patient_id: '',
    payer_id: '',
    procedure_id: '',
  });
  const [patientQuery, setPatientQuery] = useState('');
  const [payerQuery, setPayerQuery] = useState('');
  const [procedureQuery, setProcedureQuery] = useState('');
  const [openDropdown, setOpenDropdown] = useState<null | 'patient' | 'payer' | 'procedure'>(null);

  useEffect(() => {
    apiClient
      .get('/cases/form-options')
      .then((res) => {
        const opts = res.data?.data || {};
        setPatients(opts.patients || []);
        setPayers(opts.payers || []);
        setProcedures(opts.procedures || []);
      })
      .catch(console.error);
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    if (initialPatientId && patients.length > 0) {
      const pt = patients.find((p) => p.id === initialPatientId);
      const autoProcId = pt?.registered_procedure_ids?.[0] || '';
      setFormData({ patient_id: initialPatientId, payer_id: '', procedure_id: autoProcId });
      setPatientQuery(initialPatientId);
      setPayerQuery('');
      setProcedureQuery(autoProcId);
    } else if (!initialPatientId) {
      setFormData({ patient_id: '', payer_id: '', procedure_id: '' });
      setPatientQuery('');
      setPayerQuery('');
      setProcedureQuery('');
    }
    setOpenDropdown(null);
  }, [isOpen, initialPatientId, patients]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (dropdownContainerRef.current && !dropdownContainerRef.current.contains(e.target as Node)) {
        setOpenDropdown(null);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  if (!isOpen) return null;

  const selectedPatient = patients.find((p) => p.id === formData.patient_id);

  const availableProcedures =
    selectedPatient && selectedPatient.registered_procedure_ids.length > 0
      ? procedures.filter((pr) => selectedPatient.registered_procedure_ids.includes(pr.id))
      : procedures;

  const filteredPatients = patients.filter((pt) => {
    const q = patientQuery.toLowerCase().trim();
    if (!q || q === formData.patient_id.toLowerCase()) return true;
    return (
      pt.id.toLowerCase().includes(q) ||
      pt.name.toLowerCase().includes(q) ||
      (pt.dob || '').toLowerCase().includes(q)
    );
  });

  const filteredPayers = payers.filter((py) => {
    const q = payerQuery.toLowerCase().trim();
    if (!q || q === formData.payer_id.toLowerCase()) return true;
    return (
      py.id.toLowerCase().includes(q) ||
      py.name.toLowerCase().includes(q) ||
      (py.type || '').toLowerCase().includes(q)
    );
  });

  const filteredProcedures = availableProcedures.filter((pr) => {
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
    setFormData((prev) => ({ ...prev, patient_id: pt.id, procedure_id: autoProcId }));
    setPatientQuery(pt.id);
    setProcedureQuery(autoProcId);
    setOpenDropdown(null);
  };

  const handleSelectPayer = (py: PayerOption) => {
    setFormData((prev) => ({ ...prev, payer_id: py.id }));
    setPayerQuery(py.id);
    setOpenDropdown(null);
  };

  const handleSelectProcedure = (pr: ProcedureOption) => {
    setFormData((prev) => ({ ...prev, procedure_id: pr.id }));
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
      onClose();
      if (autoRes?.data?.auto_started) {
        navigate(`/cases/${newCase.id}`);
      } else {
        navigate(`/cases/${newCase.id}`, { state: { initialTab: 'intake' } });
      }
    } catch (err: any) {
      onError?.({
        title: 'Failed to Create Case',
        description: getApiErrorMessage(err, 'Failed to create case'),
      });
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-sm p-4">
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-lg overflow-visible flex flex-col">
        <div className="px-6 py-4 border-b border-slate-100 flex justify-between items-center bg-slate-50/50 rounded-t-xl">
          <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
            <FileText size={17} className="text-blue-600" /> New Prior Authorization Case
          </h2>
          <button
            onClick={() => !creating && onClose()}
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
                  onChange={(e) => {
                    const val = e.target.value;
                    setPatientQuery(val);
                    setFormData((prev) => ({ ...prev, patient_id: val, procedure_id: '' }));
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
                  {filteredPatients.length > 0 ? (
                    filteredPatients.map((pt) => {
                      const isSelected = formData.patient_id === pt.id;
                      return (
                        <button
                          type="button"
                          key={pt.id}
                          onClick={() => handleSelectPatient(pt)}
                          className={`w-full text-left px-4 py-2 text-xs hover:bg-blue-50/70 flex items-center justify-between gap-2 cursor-pointer ${
                            isSelected ? 'bg-blue-50/90' : ''
                          }`}
                        >
                          <div>
                            <div className="font-bold text-slate-800">{pt.name}</div>
                            <div className="text-slate-500 mt-0.5 font-mono">
                              {pt.id} &bull; DOB: {pt.dob}
                            </div>
                          </div>
                          {isSelected && <Check size={14} className="text-blue-600 shrink-0" />}
                        </button>
                      );
                    })
                  ) : (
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
                  onChange={(e) => {
                    const val = e.target.value;
                    setPayerQuery(val);
                    setFormData((prev) => ({ ...prev, payer_id: val }));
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
                  {filteredPayers.length > 0 ? (
                    filteredPayers.map((py) => {
                      const isSelected = formData.payer_id === py.id;
                      return (
                        <button
                          type="button"
                          key={py.id}
                          onClick={() => handleSelectPayer(py)}
                          className={`w-full text-left px-4 py-2 text-xs hover:bg-blue-50/70 flex items-center justify-between gap-2 cursor-pointer ${
                            isSelected ? 'bg-blue-50/90' : ''
                          }`}
                        >
                          <div>
                            <div className="font-bold text-slate-800">{py.name}</div>
                            <div className="text-slate-500 mt-0.5">
                              {py.type} &bull; {py.region}
                            </div>
                          </div>
                          {isSelected && <Check size={14} className="text-blue-600 shrink-0" />}
                        </button>
                      );
                    })
                  ) : (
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
                  onChange={(e) => {
                    const val = e.target.value;
                    setProcedureQuery(val);
                    setFormData((prev) => ({ ...prev, procedure_id: val }));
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
              {formData.procedure_id && procedures.find((p) => p.id === formData.procedure_id) && (
                <div className="mt-1 text-xs text-emerald-700 font-medium px-1">
                  {procedures.find((p) => p.id === formData.procedure_id)?.name} (CPT{' '}
                  {procedures.find((p) => p.id === formData.procedure_id)?.code})
                </div>
              )}

              {openDropdown === 'procedure' && (
                <div className="absolute z-50 mt-1 w-full bg-white border border-slate-200 rounded-xl shadow-xl max-h-56 overflow-y-auto divide-y divide-slate-100">
                  {filteredProcedures.length > 0 ? (
                    filteredProcedures.map((pr) => {
                      const isSelected = formData.procedure_id === pr.id;
                      return (
                        <button
                          type="button"
                          key={pr.id}
                          onClick={() => handleSelectProcedure(pr)}
                          className={`w-full text-left px-4 py-2 text-xs hover:bg-blue-50/70 flex items-center justify-between gap-2 cursor-pointer ${
                            isSelected ? 'bg-blue-50/90' : ''
                          }`}
                        >
                          <div>
                            <div className="font-bold text-slate-800">
                              {pr.name} (CPT {pr.code})
                            </div>
                            <div className="text-slate-500 mt-0.5 line-clamp-1">{pr.description}</div>
                          </div>
                          {isSelected && <Check size={14} className="text-blue-600 shrink-0" />}
                        </button>
                      );
                    })
                  ) : (
                    <div className="px-4 py-3 text-xs text-slate-400 text-center">No matching procedure</div>
                  )}
                </div>
              )}
            </div>

            <div className="pt-4 border-t border-slate-100 flex justify-end gap-2">
              <button
                type="button"
                disabled={creating}
                onClick={onClose}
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
                  <>
                    <Activity size={14} className="animate-spin" /> Extracting Note &amp; Starting...
                  </>
                ) : (
                  <>
                    Create &amp; Start Case <ChevronRight size={14} />
                  </>
                )}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
