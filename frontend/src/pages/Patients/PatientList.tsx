import { useEffect, useState, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import apiClient from '../../api/client';
import { PATIENT_PROFILES, DEFAULT_PATIENT_EMAIL, type PatientProfile } from '../../utils/patientRegistry';
import { formatPayerLabel } from '../../utils/clinicalLabels';
import { CopyButton } from '../../components/CopyButton';
import { TableSkeleton } from '../../components/Skeleton';
import {
  Users,
  Search,
  ChevronRight,
  ShieldCheck,
  Activity,
  Plus,
  Mail
} from 'lucide-react';

export default function PatientList() {
  const navigate = useNavigate();
  const [cases, setCases] = useState<any[]>([]);
  const [patientEmails, setPatientEmails] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState<boolean>(true);
  const [search, setSearch] = useState<string>('');
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');

  useEffect(() => {
    Promise.allSettled([apiClient.get('/cases'), apiClient.get('/patients')])
      .then(([casesRes, patientsRes]) => {
        if (casesRes.status === 'fulfilled') {
          setCases(casesRes.value.data.data || []);
        }
        if (patientsRes.status === 'fulfilled') {
          const map: Record<string, string> = {};
          (patientsRes.value.data.data || []).forEach((p: any) => {
            if (p.id && p.email) {
              map[p.id] = p.email;
            }
          });
          setPatientEmails(map);
        }
      })
      .finally(() => setLoading(false));
  }, []);

  // Aggregate live cases by patient ID
  const patientCaseStats = useMemo(() => {
    const stats: Record<string, { total: number; approved: number; pendingReview: number; latestCaseId?: string }> = {};
    
    cases.forEach(c => {
      const pid = c.patient_id || c.patient?.patient_id;
      if (!pid) return;
      if (!stats[pid]) {
        stats[pid] = { total: 0, approved: 0, pendingReview: 0 };
      }
      stats[pid].total += 1;
      
      const isApproved = c.insurer?.decision === 'APPROVED' || c.status === 'COMPLETED';
      const isReviewRequired = c.workflow?.human_action_required || c.status === 'REVIEW_REQUIRED';
      
      if (isApproved) {
        stats[pid].approved += 1;
      }
      if (isReviewRequired) {
        stats[pid].pendingReview += 1;
      }
      if (!stats[pid].latestCaseId) {
        stats[pid].latestCaseId = c.id || c.case_id;
      }
    });

    return stats;
  }, [cases]);

  // Filtered patients list
  const patientsList: PatientProfile[] = useMemo(() => {
    return Object.values(PATIENT_PROFILES);
  }, []);

  const filteredPatients = useMemo(() => {
    const q = search.trim().toLowerCase();
    return patientsList.filter(p => {
      // Category filter
      if (selectedCategory !== 'ALL') {
        if (selectedCategory === 'KNEE' && !p.condition.toLowerCase().includes('knee')) return false;
        if (selectedCategory === 'SPINE' && !p.condition.toLowerCase().includes('spine')) return false;
        if (selectedCategory === 'CHEST' && !p.condition.toLowerCase().includes('pulmonary') && !p.condition.toLowerCase().includes('pneumonia')) return false;
        if (selectedCategory === 'SURGERY' && !p.condition.toLowerCase().includes('osteoarthritis') && !p.registeredProcedureName.toLowerCase().includes('replacement')) return false;
        if (selectedCategory === 'PT' && !p.condition.toLowerCase().includes('impairment') && !p.condition.toLowerCase().includes('deficit') && !p.registeredProcedureName.toLowerCase().includes('therapy')) return false;
      }

      if (!q) return true;
      const resolvedEmail = (patientEmails[p.id] || p.email || DEFAULT_PATIENT_EMAIL).toLowerCase();
      return (
        p.name.toLowerCase().includes(q) ||
        p.id.toLowerCase().includes(q) ||
        p.mrn.toLowerCase().includes(q) ||
        resolvedEmail.includes(q) ||
        p.condition.toLowerCase().includes(q) ||
        p.memberId.toLowerCase().includes(q) ||
        p.cptCode.includes(q) ||
        p.primaryInsurance.toLowerCase().includes(q)
      );
    });
  }, [patientsList, patientEmails, search, selectedCategory]);

  // Aggregate high-level stats
  const totalPatientsCount = patientsList.length;
  const activeCasesCount = cases.filter(c => c.status !== 'COMPLETED').length;
  const approvedCasesCount = cases.filter(c => c.insurer?.decision === 'APPROVED' || c.status === 'COMPLETED').length;

  return (
    <div className="space-y-6">
      {/* Top Banner / Title */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-2 border-b border-slate-200">
        <div>
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center border border-blue-200">
              <Users size={18} />
            </div>
            <h1 className="text-2xl font-bold text-slate-900 tracking-tight">Patient 360 Directory</h1>
          </div>
          <p className="text-sm text-slate-500 mt-1">
            Access longitudinal clinical records, step-therapy timelines, prior auth histories, and documents.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => navigate('/cases')}
            className="inline-flex items-center gap-1.5 px-3 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-lg shadow-xs transition-colors"
          >
            <Plus size={14} />
            <span>Create Prior Auth</span>
          </button>
        </div>
      </div>

      {/* KPI Cards Row */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
            <Users size={20} />
          </div>
          <div>
            <div className="text-2xl font-bold text-slate-900">{totalPatientsCount}</div>
            <div className="text-xs font-medium text-slate-500">Registered Patients</div>
          </div>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
            <Activity size={20} />
          </div>
          <div>
            <div className="text-2xl font-bold text-slate-900">{activeCasesCount}</div>
            <div className="text-xs font-medium text-slate-500">In-Flight Prior Auths</div>
          </div>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
            <ShieldCheck size={20} />
          </div>
          <div>
            <div className="text-2xl font-bold text-slate-900">{approvedCasesCount}</div>
            <div className="text-xs font-medium text-slate-500">Approved Authorizations</div>
          </div>
        </div>
      </div>

      {/* Search and Category Filters */}
      <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs space-y-3">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
          <input
            type="text"
            placeholder="Search by patient name, email, MRN ID, condition, CPT code, or payer..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-9 pr-4 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-blue-500 focus:bg-white transition-all text-slate-800 placeholder-slate-400"
          />
        </div>

        {/* Category Pills */}
        <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-slate-100">
          <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider mr-1">Condition Filter:</span>
          {[
            { id: 'ALL', label: 'All Patients' },
            { id: 'KNEE', label: 'Knee Derangement (CPT 73221)' },
            { id: 'SPINE', label: 'Lumbar Spine (CPT 72148)' },
            { id: 'CHEST', label: 'Thoracic / Chest (CPT 71250)' },
            { id: 'SURGERY', label: 'Total Knee Arthroplasty (CPT 27447)' },
            { id: 'PT', label: 'Physical Therapy (CPT 97110)' }
          ].map(cat => (
            <button
              key={cat.id}
              onClick={() => setSelectedCategory(cat.id)}
              className={`px-2.5 py-1 text-xs font-medium rounded-full transition-colors ${
                selectedCategory === cat.id
                  ? 'bg-blue-600 text-white shadow-xs'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200 hover:text-slate-900'
              }`}
            >
              {cat.label}
            </button>
          ))}
        </div>
      </div>

      {/* Patient Directory Table */}
      <div className="bg-white border border-slate-200 rounded-xl shadow-xs overflow-hidden">
        {loading ? (
          <div className="p-6">
            <TableSkeleton rows={8} />
          </div>
        ) : filteredPatients.length === 0 ? (
          <div className="p-12 text-center">
            <Users className="mx-auto text-slate-300 mb-3" size={36} />
            <div className="text-base font-semibold text-slate-800">No patients found</div>
            <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto">
              No matching patient records matched your search query. Try searching by last name or CPT code.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/75 text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                  <th className="py-3 px-3">Patient Name</th>
                  <th className="py-3 px-3">Age / Sex</th>
                  <th className="py-3 px-3">Email</th>
                  <th className="py-3 px-3">MRN</th>
                  <th className="py-3 px-3">Payer Member ID</th>
                  <th className="py-3 px-3">Policy</th>
                  <th className="py-3 px-3">Primary Payer</th>
                  <th className="py-3 px-3">Prior Auth Status</th>
                  <th className="py-3 px-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filteredPatients.map(patient => {
                  const stats = patientCaseStats[patient.id] || { total: 0, approved: 0, pendingReview: 0 };
                  const initials = `${patient.firstName[0] || ''}${patient.lastName[0] || ''}`;
                  const email = patientEmails[patient.id] || patient.email || DEFAULT_PATIENT_EMAIL;

                  return (
                    <tr
                      key={patient.id}
                      onClick={() => navigate(`/patients/${patient.id}`)}
                      className="hover:bg-blue-50/40 cursor-pointer transition-colors group"
                    >
                      {/* Patient Name & DOB */}
                      <td className="py-3.5 px-3">
                        <div className="flex items-center gap-3">
                          <div className="w-9 h-9 rounded-full bg-slate-100 border border-slate-200 flex items-center justify-center font-bold text-xs text-slate-700 shrink-0 group-hover:border-blue-300 group-hover:bg-blue-50 group-hover:text-blue-700 transition-colors">
                            {initials}
                          </div>
                          <div>
                            <div className="font-semibold text-slate-900 group-hover:text-blue-600 transition-colors">
                              {patient.name}
                            </div>
                            <div className="text-xs text-slate-500 mt-0.5">
                              DOB: {patient.dob}
                            </div>
                          </div>
                        </div>
                      </td>

                      {/* Age & Sex */}
                      <td className="py-3.5 px-3 whitespace-nowrap">
                        <div className="text-xs font-semibold text-slate-800">
                          {patient.age} yrs
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5">
                          {patient.gender}
                        </div>
                      </td>

                      {/* Email (non-editable) */}
                      <td className="py-3.5 px-3 whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                        <div className="flex items-center gap-1.5">
                          <Mail size={13} className="text-slate-400 shrink-0" />
                          <span className="font-mono text-xs text-slate-700 select-all">
                            {email}
                          </span>
                          <CopyButton text={email} title="Copy Email" />
                        </div>
                      </td>

                      {/* MRN */}
                      <td className="py-3.5 px-3 whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                        <div className="flex items-center gap-1">
                          <span className="font-mono text-xs text-slate-700 bg-slate-100 px-2 py-0.5 rounded border border-slate-200">
                            {patient.mrn}
                          </span>
                          <CopyButton text={patient.mrn} title="Copy MRN" />
                        </div>
                      </td>

                      {/* Payer Member ID */}
                      <td className="py-3.5 px-3 whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                        <div className="flex items-center gap-1">
                          <span className="font-mono text-xs text-slate-700 bg-slate-100 px-2 py-0.5 rounded border border-slate-200">
                            {patient.memberId}
                          </span>
                          <CopyButton text={patient.memberId} title="Copy Member ID" />
                        </div>
                      </td>

                      {/* Policy */}
                      <td className="py-3.5 px-3 whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                        <div className="flex items-center gap-1">
                          <span className="font-mono text-xs text-slate-700">
                            {patient.policyNumber}
                          </span>
                          <CopyButton text={patient.policyNumber} title="Copy Policy Number" />
                        </div>
                      </td>

                      {/* Primary Payer */}
                      <td className="py-3.5 px-3 text-xs font-medium text-slate-800 whitespace-nowrap">
                        {formatPayerLabel(patient.insurancePayerId).replace(/\s*\([^)]*\)$/, '')}
                      </td>

                      {/* Prior Auth Status */}
                      <td className="py-3.5 px-3">
                        {stats.total === 0 ? (
                          <span className="inline-flex items-center gap-1 text-xs text-slate-400 font-medium">
                            <span className="w-1.5 h-1.5 rounded-full bg-slate-300"></span>
                            No Active Cases
                          </span>
                        ) : (
                          <div className="space-y-1">
                            <div className="flex items-center gap-1.5">
                              <span className="text-xs font-semibold text-slate-800">
                                {stats.total} {stats.total === 1 ? 'Case' : 'Cases'}
                              </span>
                              {stats.approved > 0 && (
                                <span className="px-1.5 py-0.2 bg-emerald-50 text-emerald-700 text-[10px] font-semibold rounded border border-emerald-200">
                                  {stats.approved} Approved
                                </span>
                              )}
                              {stats.pendingReview > 0 && (
                                <span className="px-1.5 py-0.2 bg-amber-50 text-amber-700 text-[10px] font-semibold rounded border border-amber-200">
                                  {stats.pendingReview} In Review
                                </span>
                              )}
                            </div>
                            {stats.latestCaseId && (
                              <div className="text-[11px] text-slate-500 font-mono">
                                Latest: {stats.latestCaseId}
                              </div>
                            )}
                          </div>
                        )}
                      </td>

                      {/* Action */}
                      <td className="py-3.5 px-3 text-right">
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 group-hover:text-blue-700 transition-colors">
                          <span>View Chart</span>
                          <ChevronRight size={14} className="group-hover:translate-x-0.5 transition-transform" />
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
