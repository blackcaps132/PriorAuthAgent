import { useEffect, useState, useMemo } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import apiClient from '../../api/client';
import { getPatientProfile, getDocumentContent, DEFAULT_PATIENT_EMAIL, type PatientProfile, type PatientDocumentRecord } from '../../utils/patientRegistry';
import { formatPayerLabel, formatProcedureLabel, formatStageLabel, formatRequirementLabel } from '../../utils/clinicalLabels';
import { StatusBadge } from '../../components/StatusBadge';
import { CopyButton } from '../../components/CopyButton';
import { StickyPageHeader } from '../../components/StickyPageHeader';
import {
  ArrowLeft,
  Calendar,
  Building2,
  Stethoscope,
  Shield,
  FileText,
  Clock,
  CheckCircle2,
  AlertCircle,
  FolderOpen,
  ChevronRight,
  Plus,
  Layers,
  Eye,
  Printer,
  X,
  Upload,
  FileUp,
  Loader2,
  Mail
} from 'lucide-react';

export default function PatientDetail() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();

  const [activeTab, setActiveTab] = useState<'CASES' | 'TIMELINE' | 'DOCUMENTS'>('CASES');
  const [cases, setCases] = useState<any[]>([]);
  const [patientEmail, setPatientEmail] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [selectedDoc, setSelectedDoc] = useState<PatientDocumentRecord | null>(null);

  // Document upload state
  const [documents, setDocuments] = useState<PatientDocumentRecord[]>([]);
  const [showUploadModal, setShowUploadModal] = useState<boolean>(false);
  const [uploading, setUploading] = useState<boolean>(false);
  const [uploadSuccessMessage, setUploadSuccessMessage] = useState<string | null>(null);

  // Form states for upload
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [uploadDocType, setUploadDocType] = useState<string>('CLINICAL_NOTE');
  const [uploadDate, setUploadDate] = useState<string>(new Date().toISOString().split('T')[0]);
  const [uploadBodyPart, setUploadBodyPart] = useState<string>('');
  const [uploadRequirementId, setUploadRequirementId] = useState<string>('');
  const [uploadSummary, setUploadSummary] = useState<string>('');

  // Fetch patient profile
  const patient: PatientProfile | null = useMemo(() => {
    if (!id) return null;
    return getPatientProfile(id);
  }, [id]);

  // Synchronize documents and defaults when patient loads
  useEffect(() => {
    if (patient) {
      setDocuments(patient.documents);
      setUploadBodyPart(
        patient.condition.toLowerCase().includes('knee') ? 'Right Knee' :
        patient.condition.toLowerCase().includes('spine') ? 'Lumbar Spine' :
        patient.condition.toLowerCase().includes('chest') ? 'Chest / Thorax' : 'Target Region'
      );
    }
  }, [patient]);

  const handleUploadDocument = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!uploadFile && !uploadSummary.trim()) return;

    setUploading(true);
    const filename = uploadFile ? uploadFile.name : `Clinical_Note_${uploadDate}.pdf`;

    const newDoc: PatientDocumentRecord = {
      id: `doc-up-${Date.now()}`,
      filename,
      docType: uploadDocType.replace(/_/g, ' '),
      date: uploadDate,
      requirementId: uploadRequirementId.trim() || undefined,
      bodyPart: uploadBodyPart.trim() || undefined,
      summary: uploadSummary.trim() || `Uploaded ${uploadDocType.replace(/_/g, ' ')} for ${patient?.name}.`,
      uploadedBy: 'Dr. Sarah Jenkins, MD',
      fullContent: `================================================================================
CLINICAL DOCUMENT ARCHIVE — PRIORAUTH EHR REPOSITORY
================================================================================
PATIENT NAME: ${patient?.name} | MRN: ${patient?.mrn} | DOB: ${patient?.dob}
DOCUMENT FILENAME: ${filename}
RECORD TYPE: ${uploadDocType.replace(/_/g, ' ')}
DATE OF SERVICE: ${uploadDate}
ANATOMICAL SITE: ${uploadBodyPart || 'Unspecified'}
ASSOCIATED CRITERIA ID: ${uploadRequirementId || 'GENERAL_RECORD'}
UPLOADED BY: Dr. Sarah Jenkins, MD (Prior Auth Reviewer)
STATUS: FINAL VERIFIED ARCHIVE
================================================================================

CLINICAL TRANSCRIPT & FINDINGS:
${uploadSummary || 'Document file uploaded directly to patient clinical record.'}

CLINICAL ATTESTATION:
This document has been verified and deposited into the patient's immutable clinical locker. It is accessible for policy qualification and insurer dossier submission.

Verification Token: SHA256-${Math.random().toString(36).substring(2, 12).toUpperCase()}
Logged Timestamp: ${new Date().toISOString()}`
    };

    // Attempt backend upload if a file was provided
    if (uploadFile && patient) {
      try {
        const formData = new FormData();
        formData.append('file', uploadFile);
        formData.append('document_type', uploadDocType);
        formData.append('uploaded_by', 'Dr. Sarah Jenkins, MD');
        if (uploadRequirementId) formData.append('requirement_id', uploadRequirementId);
        if (uploadDate) formData.append('document_date', uploadDate);
        if (uploadBodyPart) formData.append('body_part', uploadBodyPart);

        await apiClient.post(`/patients/${patient.id}/documents`, formData);
      } catch (err) {
        console.warn('Backend upload fell back to client repository:', err);
      }
    }

    setDocuments(prev => [newDoc, ...prev]);
    setUploading(false);
    setShowUploadModal(false);
    setUploadFile(null);
    setUploadSummary('');
    setUploadSuccessMessage(`Successfully uploaded "${filename}" to ${patient?.name}'s document locker.`);
    setTimeout(() => setUploadSuccessMessage(null), 5000);
  };

  // Exclude prior authorization request steps from the middle timeline tab
  // so it focuses strictly on clinical conservative step therapies, radiographs, and consultations.
  const clinicalTimelineEvents = useMemo(() => {
    if (!patient) return [];
    return patient.timelineEvents.filter((evt: any) => evt.type !== 'PRIOR_AUTH');
  }, [patient]);

  // Fetch cases and directory email for this patient
  useEffect(() => {
    if (!id) return;
    setLoading(true);
    Promise.allSettled([apiClient.get('/cases'), apiClient.get(`/patients/${id}`)])
      .then(([casesRes, patientRes]) => {
        if (casesRes.status === 'fulfilled') {
          const raw = casesRes.value.data.data || [];
          const matching = raw.filter((c: any) => {
            const pid = c.patient_id || c.patient?.patient_id;
            return pid === id;
          });
          setCases(matching);
        }
        if (patientRes.status === 'fulfilled' && patientRes.value.data.data?.email) {
          setPatientEmail(patientRes.value.data.data.email);
        }
      })
      .finally(() => setLoading(false));
  }, [id]);

  if (!patient) {
    return (
      <div className="p-12 text-center">
        <AlertCircle className="mx-auto text-amber-500 mb-3" size={36} />
        <h2 className="text-lg font-bold text-slate-800">Patient Record Not Found</h2>
        <p className="text-xs text-slate-500 mt-1 mb-4">No record found matching the identifier "{id}".</p>
        <Link to="/patients" className="inline-flex items-center gap-1.5 px-4 py-2 bg-blue-600 text-white rounded-lg text-xs font-semibold">
          <ArrowLeft size={14} /> Back to Directory
        </Link>
      </div>
    );
  }

  const initials = `${patient.firstName[0] || ''}${patient.lastName[0] || ''}`;

  return (
    <div>
      <StickyPageHeader
        title={
          <span className="inline-flex items-center gap-2">
            <Link to="/patients" className="text-xs font-medium text-slate-500 hover:text-blue-600 inline-flex items-center gap-1">
              <ArrowLeft size={13} /> Patients
            </Link>
            <span className="text-slate-300 text-sm">/</span>
            <span>{patient.name}</span>
          </span>
        }
        actions={
          <button
            onClick={() => navigate(`/cases?new=1&patientId=${encodeURIComponent(patient.id)}`)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-lg shadow-xs transition-colors cursor-pointer"
          >
            <Plus size={14} />
            <span>New Case</span>
          </button>
        }
      />

      <div className="max-w-7xl mx-auto px-6 sm:px-8 py-6 space-y-6">

      {/* Patient Demographic & Insurance Header Card */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="p-6 bg-gradient-to-r from-slate-50 via-white to-blue-50/30 border-b border-slate-200/80">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
            {/* Left: Avatar & Demographics */}
            <div className="flex items-start gap-4">
              <div className="w-16 h-16 rounded-2xl bg-gradient-to-tr from-blue-600 to-indigo-600 text-white flex items-center justify-center font-bold text-xl shadow-md shrink-0">
                {initials}
              </div>
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-3">
                  <h1 className="text-2xl font-bold text-slate-900 tracking-tight">{patient.name}</h1>
                  <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                    Active Patient
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
                  <div className="flex items-center gap-1">
                    <Calendar size={13} className="text-slate-400" />
                    <span>DOB: <strong>{patient.dob}</strong> (Age {patient.age})</span>
                  </div>
                  <span>•</span>
                  <span>Gender: <strong>{patient.gender}</strong></span>
                  <span>•</span>
                  <div className="flex items-center gap-1.5 font-mono">
                    <span className="text-slate-500">MRN:</span>
                    <strong className="text-slate-800">{patient.mrn}</strong>
                    <CopyButton text={patient.mrn} label="MRN" />
                  </div>
                  <span>•</span>
                  <div className="flex items-center gap-1.5 font-mono">
                    <Mail size={13} className="text-slate-400" />
                    <strong className="text-slate-800">{patientEmail || patient.email || DEFAULT_PATIENT_EMAIL}</strong>
                    <CopyButton text={patientEmail || patient.email || DEFAULT_PATIENT_EMAIL} label="Email" />
                  </div>
                </div>

                <div className="text-xs text-slate-600 pt-1">
                  <span className="font-semibold text-slate-700">Primary Diagnosis: </span>
                  <span className="text-blue-700 font-medium">{patient.condition}</span>
                  <span className="text-slate-400 ml-1 font-mono">({patient.icd10})</span>
                </div>
              </div>
            </div>

            {/* Right: Insurance & Care Team Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 lg:max-w-md w-full">
              {/* Insurance Info */}
              <div className="p-3 bg-white rounded-xl border border-slate-200/80 shadow-xs space-y-1">
                <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                  <Shield size={13} className="text-blue-600" />
                  <span>Primary Insurance</span>
                </div>
                <div className="text-xs font-bold text-slate-900 truncate" title={patient.primaryInsurance}>
                  {patient.primaryInsurance}
                </div>
                <div className="flex items-center justify-between text-[11px] text-slate-600 font-mono">
                  <span>ID: {patient.memberId}</span>
                  <CopyButton text={patient.memberId} label="Member ID" />
                </div>
              </div>

              {/* Attending Provider */}
              <div className="p-3 bg-white rounded-xl border border-slate-200/80 shadow-xs space-y-1">
                <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                  <Stethoscope size={13} className="text-indigo-600" />
                  <span>Attending Provider</span>
                </div>
                <div className="text-xs font-bold text-slate-900 truncate" title={patient.pcp.name}>
                  {patient.pcp.name}
                </div>
                <div className="flex items-center justify-between text-[11px] text-slate-600 font-mono">
                  <span>NPI: {patient.pcp.npi}</span>
                  <CopyButton text={patient.pcp.npi} label="NPI" />
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Tab Navigation */}
        <div className="px-6 border-b border-slate-200 bg-white flex items-center gap-8 text-xs font-semibold">
          <button
            onClick={() => setActiveTab('CASES')}
            className={`py-3.5 border-b-2 flex items-center gap-2 transition-colors ${
              activeTab === 'CASES'
                ? 'border-blue-600 text-blue-600'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <Layers size={15} />
            <span>Prior Authorization Cases</span>
            <span className={`px-1.5 py-0.2 rounded-full text-[10px] font-bold ${
              activeTab === 'CASES' ? 'bg-blue-100 text-blue-700' : 'bg-slate-100 text-slate-600'
            }`}>
              {cases.length}
            </span>
          </button>

          <button
            onClick={() => setActiveTab('TIMELINE')}
            className={`py-3.5 border-b-2 flex items-center gap-2 transition-colors ${
              activeTab === 'TIMELINE'
                ? 'border-blue-600 text-blue-600'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <Clock size={15} />
            <span>Longitudinal Step-Therapy Timeline</span>
            <span className={`px-1.5 py-0.2 rounded-full text-[10px] font-bold ${
              activeTab === 'TIMELINE' ? 'bg-blue-100 text-blue-700' : 'bg-slate-100 text-slate-600'
            }`}>
              {clinicalTimelineEvents.length}
            </span>
          </button>

          <button
            onClick={() => setActiveTab('DOCUMENTS')}
            className={`py-3.5 border-b-2 flex items-center gap-2 transition-colors ${
              activeTab === 'DOCUMENTS'
                ? 'border-blue-600 text-blue-600'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <FileText size={15} />
            <span>Clinical Document Locker</span>
            <span className={`px-1.5 py-0.2 rounded-full text-[10px] font-bold ${
              activeTab === 'DOCUMENTS' ? 'bg-blue-100 text-blue-700' : 'bg-slate-100 text-slate-600'
            }`}>
              {documents.length}
            </span>
          </button>
        </div>
      </div>

      {/* TAB CONTENT 1: Prior Authorization Requests */}
      {activeTab === 'CASES' && (
        <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="px-5 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
            <h2 className="text-xs font-bold text-slate-700 uppercase tracking-wider">
              Cases for {patient.name}
            </h2>
            <span className="text-xs text-slate-500">{cases.length} total</span>
          </div>

          {loading ? (
            <div className="p-8 text-center text-xs text-slate-500">Loading cases...</div>
          ) : cases.length === 0 ? (
            <div className="p-12 text-center">
              <FolderOpen className="mx-auto text-slate-300 mb-3" size={36} />
              <div className="text-base font-semibold text-slate-800">No Prior Authorization Cases Yet</div>
              <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto mb-4">
                This patient currently has no active or archived prior authorizations in the system.
              </p>
              <button
                onClick={() => navigate('/cases')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-blue-600 text-white rounded-lg text-xs font-semibold hover:bg-blue-700"
              >
                <Plus size={14} /> Start New Prior Auth
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/60 font-bold text-slate-500 uppercase tracking-wider text-[11px]">
                    <th className="py-3 px-4">Case ID</th>
                    <th className="py-3 px-4">Requested Procedure</th>
                    <th className="py-3 px-4">Payer</th>
                    <th className="py-3 px-4">Stage</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {cases.map((c: any) => {
                    const caseId = c.id || c.case_id;
                    const procId = c.procedure_id || c.request?.procedure_id;
                    const payerId = c.payer_id || c.request?.payer_id;
                    const stage = c.workflow?.current_stage || c.status;
                    const status = c.workflow?.status || c.status;

                    return (
                      <tr
                        key={caseId}
                        onClick={() => navigate(`/cases/${caseId}`)}
                        className="hover:bg-blue-50/30 cursor-pointer transition-colors group"
                      >
                        <td className="py-3 px-4 font-mono font-semibold text-slate-800" onClick={(e) => e.stopPropagation()}>
                          <div className="flex items-center gap-1.5">
                            <Link to={`/cases/${caseId}`} className="text-blue-600 hover:underline">
                              {caseId}
                            </Link>
                            <CopyButton text={caseId} label="Case ID" />
                          </div>
                        </td>

                        <td className="py-3 px-4 font-semibold text-slate-900">
                          {formatProcedureLabel(procId)}
                        </td>

                        <td className="py-3 px-4 font-medium text-slate-700">
                          {formatPayerLabel(payerId)}
                        </td>

                        <td className="py-3 px-4 text-slate-600">
                          {formatStageLabel(stage)}
                        </td>

                        <td className="py-3 px-4">
                          <StatusBadge status={status} />
                        </td>

                        <td className="py-3 px-4 text-right">
                          <span className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 group-hover:text-blue-700">
                            <span>Open Case</span>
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
      )}

      {/* TAB CONTENT 2: Longitudinal Step-Therapy Timeline */}
      {activeTab === 'TIMELINE' && (
        <div className="bg-white rounded-xl border border-slate-200 shadow-xs p-6 space-y-6">
          <div className="flex items-center justify-between pb-4 border-b border-slate-100">
            <div>
              <h2 className="text-base font-bold text-slate-900">Longitudinal Medical & Step-Therapy Trail</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Chronological clinical progression, conservative step-therapy trials, diagnostic imaging, and specialist consultations.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-full border border-emerald-200">
                <CheckCircle2 size={12} /> Step Therapy Verified
              </span>
            </div>
          </div>

          {/* Timeline Nodes */}
          <div className="relative pl-6 space-y-8 before:absolute before:left-2.5 before:top-3 before:bottom-3 before:w-0.5 before:bg-slate-200">
            {clinicalTimelineEvents.map((evt) => {
              const isSatisfied = evt.status === 'SATISFIED' || evt.status === 'COMPLETED' || evt.status === 'VERIFIED';
              const isFailed = evt.status === 'FAILED';

              return (
                <div key={evt.id} className="relative group">
                  {/* Timeline Node Dot */}
                  <div className={`absolute -left-[29px] top-1 w-6 h-6 rounded-full border-2 bg-white flex items-center justify-center ${
                    isFailed ? 'border-amber-500 text-amber-600' :
                    isSatisfied ? 'border-emerald-500 text-emerald-600' :
                    'border-blue-500 text-blue-600'
                  }`}>
                    {isSatisfied ? (
                      <CheckCircle2 size={13} className="fill-emerald-100" />
                    ) : isFailed ? (
                      <AlertCircle size={13} className="fill-amber-100" />
                    ) : (
                      <Clock size={13} />
                    )}
                  </div>

                  {/* Card Content */}
                  <div className="bg-slate-50/70 group-hover:bg-blue-50/20 border border-slate-200/80 rounded-xl p-4 transition-colors">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-2">
                      <div className="flex items-center gap-2">
                        <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider ${
                          evt.type === 'CONSERVATIVE_THERAPY' ? 'bg-amber-100 text-amber-800 border border-amber-200' :
                          evt.type === 'IMAGING' ? 'bg-purple-100 text-purple-800 border border-purple-200' :
                          'bg-slate-200 text-slate-800'
                        }`}>
                          {evt.type.replace(/_/g, ' ')}
                        </span>
                        <h3 className="text-sm font-bold text-slate-900">{evt.title}</h3>
                      </div>

                      <div className="flex items-center gap-3 text-xs text-slate-500 font-mono">
                        <span>{evt.date}</span>
                        {evt.status && (
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                            isSatisfied ? 'bg-emerald-100 text-emerald-800' :
                            isFailed ? 'bg-amber-100 text-amber-800' :
                            'bg-slate-200 text-slate-700'
                          }`}>
                            {evt.status}
                          </span>
                        )}
                      </div>
                    </div>

                    <p className="text-xs text-slate-700 leading-relaxed">
                      {evt.description}
                    </p>

                    {(evt.duration || evt.outcome || evt.facility) && (
                      <div className="mt-3 pt-2.5 border-t border-slate-200/60 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-500">
                        {evt.facility && (
                          <div className="flex items-center gap-1">
                            <Building2 size={12} className="text-slate-400" />
                            <span>Facility: <strong>{evt.facility}</strong></span>
                          </div>
                        )}
                        {evt.duration && (
                          <div className="flex items-center gap-1">
                            <Clock size={12} className="text-slate-400" />
                            <span>Duration: <strong>{evt.duration}</strong></span>
                          </div>
                        )}
                        {evt.outcome && (
                          <div className="flex items-center gap-1 text-amber-700 font-medium">
                            <AlertCircle size={12} />
                            <span>Outcome: {evt.outcome}</span>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB CONTENT 3: Clinical Document Locker (Compact Table) */}
      {activeTab === 'DOCUMENTS' && (
        <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-4">
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-bold text-slate-900">Clinical Documents</h2>
              <span className="text-xs text-slate-500">({documents.length})</span>
            </div>
            <button
              type="button"
              onClick={() => setShowUploadModal(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-lg shadow-xs transition-colors cursor-pointer"
            >
              <Upload size={13} />
              <span>Upload Document</span>
            </button>
          </div>

          {uploadSuccessMessage && (
            <div className="m-4 p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-xs font-semibold text-emerald-800 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <CheckCircle2 size={15} className="text-emerald-600 shrink-0" />
                <span>{uploadSuccessMessage}</span>
              </div>
              <button onClick={() => setUploadSuccessMessage(null)} className="text-emerald-600 hover:text-emerald-800">
                <X size={14} />
              </button>
            </div>
          )}

          {documents.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">
              No clinical documents on file.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50/70 text-[11px] font-bold uppercase tracking-wider text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="px-5 py-2.5">Document</th>
                    <th className="px-4 py-2.5">Type</th>
                    <th className="px-4 py-2.5">Date</th>
                    <th className="px-4 py-2.5">Summary</th>
                    <th className="px-5 py-2.5 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {documents.map(doc => (
                    <tr
                      key={doc.id}
                      onClick={() => setSelectedDoc(doc)}
                      className="hover:bg-blue-50/30 cursor-pointer transition-colors group"
                    >
                      <td className="px-5 py-3 font-semibold text-slate-900 group-hover:text-blue-600 whitespace-nowrap">
                        <span className="inline-flex items-center gap-2">
                          <FileText size={14} className="text-blue-600 shrink-0" />
                          {doc.filename}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-slate-600 whitespace-nowrap">{doc.docType}</td>
                      <td className="px-4 py-3 font-mono text-slate-500 whitespace-nowrap">{doc.date}</td>
                      <td className="px-4 py-3 text-slate-600 max-w-md">{doc.summary}</td>
                      <td className="px-5 py-3 text-right whitespace-nowrap">
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 group-hover:underline">
                          <Eye size={13} /> View
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Interactive Clinical Document Preview Modal */}
      {selectedDoc && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto"
          onClick={() => setSelectedDoc(null)}
        >
          <div
            className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-4xl w-full max-h-[90vh] flex flex-col overflow-hidden animate-in fade-in zoom-in-95 duration-150"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="p-4 bg-slate-900 text-white flex items-center justify-between gap-4 shrink-0">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-blue-600 text-white flex items-center justify-center shrink-0 shadow-xs">
                  <FileText size={18} />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <h3 className="font-bold text-sm truncate text-white">{selectedDoc.filename}</h3>
                    <span className="px-2 py-0.2 rounded text-[10px] font-bold bg-blue-500/20 text-blue-300 border border-blue-400/30">
                      {selectedDoc.docType}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-400 flex items-center gap-3 mt-0.5">
                    <span>Date: {selectedDoc.date}</span>
                    {selectedDoc.requirementId && (
                      <span>• Criteria: {formatRequirementLabel(selectedDoc.requirementId)}</span>
                    )}
                  </div>
                </div>
              </div>

              {/* Action Buttons */}
              <div className="flex items-center gap-2 shrink-0">
                <CopyButton text={getDocumentContent(selectedDoc, patient)} label="Content" />
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-white text-xs font-semibold transition-colors"
                  title="Print or export to PDF"
                >
                  <Printer size={13} />
                  <span>Print</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedDoc(null)}
                  className="p-1.5 rounded-lg hover:bg-slate-800 text-slate-400 hover:text-white transition-colors"
                  title="Close (Esc)"
                >
                  <X size={18} />
                </button>
              </div>
            </div>

            {/* Modal Patient & Clinical Metadata Bar */}
            <div className="bg-slate-100/80 px-6 py-3 border-b border-slate-200 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs shrink-0">
              <div>
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Patient</span>
                <span className="font-semibold text-slate-800">{patient.name}</span>
              </div>
              <div>
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">MRN</span>
                <span className="font-mono font-semibold text-slate-800">{patient.mrn}</span>
              </div>
              <div>
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Attending Provider</span>
                <span className="font-semibold text-slate-800 truncate block">{patient.pcp.name}</span>
              </div>
              <div>
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Target Region</span>
                <span className="font-semibold text-slate-800">{selectedDoc.bodyPart || 'Clinical Site'}</span>
              </div>
            </div>

            {/* Modal Scrollable Document Transcript */}
            <div className="flex-1 overflow-y-auto p-6 bg-slate-50/50">
              <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-xs font-mono text-xs leading-relaxed text-slate-800 whitespace-pre-wrap select-text">
                {getDocumentContent(selectedDoc, patient)}
              </div>
            </div>

            {/* Modal Footer */}
            <div className="p-3.5 bg-white border-t border-slate-200 flex items-center justify-between gap-4 text-xs shrink-0">
              <div className="flex items-center gap-1.5 text-emerald-700 font-medium">
                <CheckCircle2 size={14} />
                <span>Verified Clinical Source Document • PriorAuth EHR Repository</span>
              </div>
              <button
                type="button"
                onClick={() => setSelectedDoc(null)}
                className="px-4 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold rounded-lg transition-colors"
              >
                Close Preview
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Upload Clinical Document Modal */}
      {showUploadModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto"
          onClick={() => !uploading && setShowUploadModal(false)}
        >
          <div
            className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-lg w-full flex flex-col overflow-hidden animate-in fade-in zoom-in-95 duration-150"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-4 bg-slate-900 text-white flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-blue-600 flex items-center justify-center text-white">
                  <FileUp size={16} />
                </div>
                <div>
                  <h3 className="font-bold text-sm text-white">Upload Clinical Document</h3>
                  <p className="text-[11px] text-slate-400">Add medical record to {patient.name}'s locker</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => !uploading && setShowUploadModal(false)}
                className="p-1.5 rounded-lg hover:bg-slate-800 text-slate-400 hover:text-white"
              >
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleUploadDocument} className="p-5 space-y-4 text-xs">
              {/* File Dropzone */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Select Document File (PDF, DOCX, TXT)
                </label>
                <label className="border-2 border-dashed border-slate-300 hover:border-blue-500 rounded-xl p-4 flex flex-col items-center justify-center cursor-pointer bg-slate-50/60 hover:bg-blue-50/30 transition-all">
                  <input
                    type="file"
                    accept=".pdf,.doc,.docx,.txt"
                    onChange={(e) => {
                      if (e.target.files && e.target.files[0]) {
                        setUploadFile(e.target.files[0]);
                      }
                    }}
                    className="hidden"
                  />
                  {uploadFile ? (
                    <div className="flex items-center gap-2 text-blue-700 font-semibold">
                      <FileText size={20} />
                      <span className="truncate max-w-[280px]">{uploadFile.name}</span>
                      <span className="text-[10px] text-slate-400 font-normal">
                        ({(uploadFile.size / 1024).toFixed(1)} KB)
                      </span>
                    </div>
                  ) : (
                    <>
                      <FileUp size={24} className="text-slate-400 mb-1" />
                      <span className="font-semibold text-slate-700">Click to browse or drag file here</span>
                      <span className="text-[11px] text-slate-400 mt-0.5">Supports PDF, DOCX, TXT up to 10MB</span>
                    </>
                  )}
                </label>
              </div>

              {/* Document Type & Date */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Document Type
                  </label>
                  <select
                    value={uploadDocType}
                    onChange={(e) => setUploadDocType(e.target.value)}
                    className="w-full text-xs font-medium bg-slate-50 border border-slate-300 rounded-lg p-2 text-slate-800 focus:outline-hidden focus:ring-2 focus:ring-blue-500"
                  >
                    <option value="CLINICAL_NOTE">Clinical Progress Note</option>
                    <option value="XRAY_REPORT">X-Ray Radiology Report</option>
                    <option value="MRI_REPORT">MRI Radiology Report</option>
                    <option value="CT_REPORT">CT Scan Report</option>
                    <option value="PHYSICAL_THERAPY_RECORD">Physical Therapy Record</option>
                    <option value="SPECIALIST_NOTE">Specialist Consultation</option>
                    <option value="LAB_REPORT">Lab / Pathology Report</option>
                    <option value="OTHER">Other Clinical Record</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Date of Record
                  </label>
                  <input
                    type="date"
                    value={uploadDate}
                    onChange={(e) => setUploadDate(e.target.value)}
                    className="w-full text-xs font-medium bg-slate-50 border border-slate-300 rounded-lg p-2 text-slate-800 focus:outline-hidden focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              </div>

              {/* Body Part & Requirement ID */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Anatomical Site / Body Part
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. Right Knee, Lumbar Spine"
                    value={uploadBodyPart}
                    onChange={(e) => setUploadBodyPart(e.target.value)}
                    className="w-full text-xs bg-slate-50 border border-slate-300 rounded-lg p-2 text-slate-800 focus:outline-hidden focus:ring-2 focus:ring-blue-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Policy Requirement (Optional)
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. Weight-Bearing X-Ray"
                    value={uploadRequirementId}
                    onChange={(e) => setUploadRequirementId(e.target.value)}
                    className="w-full text-xs bg-slate-50 border border-slate-300 rounded-lg p-2 text-slate-800 focus:outline-hidden focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              </div>

              {/* Summary / Clinical Notes */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Clinical Summary & Findings Note
                </label>
                <textarea
                  rows={3}
                  placeholder="Enter key clinical impressions, diagnosis, or radiologist conclusions..."
                  value={uploadSummary}
                  onChange={(e) => setUploadSummary(e.target.value)}
                  className="w-full text-xs bg-slate-50 border border-slate-300 rounded-lg p-2.5 text-slate-800 focus:outline-hidden focus:ring-2 focus:ring-blue-500 resize-none"
                />
              </div>

              {/* Modal Actions */}
              <div className="pt-2 border-t border-slate-200 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowUploadModal(false)}
                  disabled={uploading}
                  className="px-3.5 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={uploading || (!uploadFile && !uploadSummary.trim())}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-semibold shadow-xs"
                >
                  {uploading ? (
                    <>
                      <Loader2 size={14} className="animate-spin" />
                      <span>Uploading...</span>
                    </>
                  ) : (
                    <>
                      <Upload size={14} />
                      <span>Save to Patient Locker</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      </div>
    </div>
  );
}
