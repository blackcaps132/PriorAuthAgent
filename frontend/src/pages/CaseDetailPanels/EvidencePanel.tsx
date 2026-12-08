import { useEffect, useRef, useState } from 'react';
import apiClient, { getApiErrorMessage } from '../../api/client';
import type { DocumentResponse, EvidenceResponse } from '../../types/domain';
import { Upload, AlertCircle, ClipboardCheck, Activity, FileText, CheckCircle, Eye } from 'lucide-react';
import { cn } from '../../components/Layout';
import { StatusBadge } from '../../components/StatusBadge';
import { ToastNotification, type ToastMessage } from '../../components/ConfirmDialog';
import { DocumentViewerModal, type ViewableDocument } from '../../components/DocumentViewerModal';
import { formatEvidenceSource } from '../../utils/evidenceFormatter';
import { formatRequirementLabel } from '../../utils/clinicalLabels';

export function EvidencePanel({ caseId, onUpdate, workflow }: { caseId: string, onUpdate: () => void, workflow?: any }) {
  const [data, setData] = useState<EvidenceResponse | null>(null);
  const [caseDocs, setCaseDocs] = useState<DocumentResponse[]>([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState<string | null>(null);
  const [isSendingToPacket, setIsSendingToPacket] = useState(false);
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const [rejections, setRejections] = useState<Record<string, { filename: string; reason?: string }>>({});
  const [viewerDoc, setViewerDoc] = useState<ViewableDocument | null>(null);
  const autoResumedCaseRef = useRef<string | null>(null);

  const fetchData = (showLoading = true) => {
    if (showLoading) setLoading(true);
    Promise.allSettled([
      apiClient.get(`/cases/${caseId}/evidence`),
      apiClient.get(`/cases/${caseId}/documents`),
    ])
      .then(([evRes, docsRes]) => {
        setData(evRes.status === 'fulfilled' ? evRes.value.data : null);
        setCaseDocs(docsRes.status === 'fulfilled' ? (docsRes.value.data?.data || []) : []);
      })
      .finally(() => {
        if (showLoading) setLoading(false);
      });
  };

  const isComplete = Boolean(
    data &&
    (data.evidence_status === 'COMPLETE' ||
      (data.assessments?.length > 0 && data.assessments.every(a => a.status === 'MET')))
  );
  const canSendToPacket = isComplete && (!workflow?.current_stage || workflow.current_stage === 'human_evidence_gate' || workflow.current_stage === 'evidence_node');

  useEffect(() => {
    if (
      !loading &&
      canSendToPacket &&
      workflow?.current_stage === 'human_evidence_gate' &&
      autoResumedCaseRef.current !== caseId
    ) {
      autoResumedCaseRef.current = caseId;
      setIsSendingToPacket(true);
      apiClient
        .post(`/cases/${caseId}/workflow/resume`, { action: 'RESUME', actor_id: 'HospitalStaff' })
        .then(() => {
          onUpdate();
        })
        .catch(() => {})
        .finally(() => {
          setIsSendingToPacket(false);
        });
    }
  }, [loading, canSendToPacket, workflow?.current_stage, caseId, onUpdate]);

  useEffect(() => {
    fetchData();
  }, [caseId, workflow?.current_stage, workflow?.workflow_status]);

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>, requirementId: string) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploading(requirementId);
    const formData = new FormData();
    formData.append('file', file);
    formData.append('requirement_id', requirementId);
    formData.append('doc_type', 'CLINICAL_NOTE');

    try {
      const res = await apiClient.post(`/cases/${caseId}/evidence/upload-file`, formData, {
        headers: { 'Content-Type': 'multipart/form-data' }
      });
      const resData = res.data;
      if (resData && resData.matched === false) {
        setRejections(prev => ({
          ...prev,
          [requirementId]: {
            filename: file.name,
            reason: resData.reason || resData.message || 'Uploaded file did not meet the required criteria.'
          }
        }));
        setToast({
          type: 'error',
          title: 'Document Did Not Match Criteria',
          description: `"${file.name}" did not satisfy this requirement and was discarded.`
        });
        fetchData(false);
      } else {
        setRejections(prev => {
          const next = { ...prev };
          delete next[requirementId];
          return next;
        });

        const evRes = await apiClient.get(`/cases/${caseId}/evidence`).catch(() => null);
        const evData: EvidenceResponse | null = evRes?.data || null;
        if (evData) setData(evData);

        const allMet = Boolean(
          evData &&
          (evData.evidence_status === 'COMPLETE' ||
            (evData.assessments?.length > 0 && evData.assessments.every(a => a.status === 'MET')))
        );

        if (allMet && (!workflow?.current_stage || workflow.current_stage === 'human_evidence_gate' || workflow.current_stage === 'evidence_node')) {
          await apiClient.post(`/cases/${caseId}/workflow/resume`, { action: 'RESUME', actor_id: 'HospitalStaff' }).catch(() => {});
          setToast({
            type: 'success',
            title: 'All Criteria Met — Generating Draft',
            description: `Verified "${file.name}" and started drafting the Prior Authorization letter.`
          });
        } else {
          setToast({
            type: 'success',
            title: 'Evidence Verified & Saved',
            description: resData?.message || `Verified "${file.name}" for ${requirementId}.`
          });
        }
      }
      onUpdate();
    } catch (err: any) {
      setToast({
        type: 'error',
        title: 'Document Upload Failed',
        description: getApiErrorMessage(err, 'Failed to upload evidence')
      });
    } finally {
      setUploading(null);
      e.target.value = '';
    }
  };

  if (loading) {
    return (
      <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-8 text-center text-sm text-slate-500">
        <div className="animate-spin inline-block w-5 h-5 border-2 border-emerald-500 border-t-transparent rounded-full mb-2" />
        <p>Loading evidence checklist...</p>
      </div>
    );
  }

  if (!data || !data.assessments || data.assessments.length === 0) {
    return (
      <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-10 text-center flex flex-col items-center">
        <ClipboardCheck size={28} className="text-slate-300 mb-2" />
        <h3 className="text-sm font-bold text-slate-800">
          {workflow?.workflow_status === 'POLICY_NOT_FOUND' || workflow?.workflow_status === 'POLICY_UNCERTAIN'
            ? 'Evidence Check Skipped'
            : 'Evidence Not Checked Yet'}
        </h3>
        <p className="text-xs text-slate-500 max-w-sm mt-1">
          {workflow?.workflow_status === 'POLICY_NOT_FOUND' || workflow?.workflow_status === 'POLICY_UNCERTAIN'
            ? 'No prior authorization policy was found for this payer and procedure.'
            : 'Evidence checks will run automatically once policy criteria are loaded.'}
        </p>
      </div>
    );
  }

  const requirementsMet = data.assessments.filter(a => a.status === 'MET').length;
  const totalRequirements = data.assessments.length;

  const docsByName = new Map(caseDocs.map((d) => [d.filename, d]));

  return (
    <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
      <ToastNotification toast={toast} onClose={() => setToast(null)} />
      <DocumentViewerModal document={viewerDoc} onClose={() => setViewerDoc(null)} />

      {/* Slim Header with Summary Count & Inline Advance Action */}
      <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <ClipboardCheck size={18} className="text-emerald-600" />
          <span className="font-bold text-sm text-slate-800">Evidence</span>
          <span className="text-xs font-semibold text-slate-600 bg-white border border-slate-200 px-2 py-0.5 rounded-full">
            {requirementsMet}/{totalRequirements} Met
          </span>
          <StatusBadge status={isComplete ? 'EVIDENCE_VERIFIED' : data.evidence_status} size="sm" />
        </div>

        <div className="flex items-center gap-2">
          {!isComplete && (
            <span className="text-xs font-medium text-amber-700 inline-flex items-center gap-1">
              <AlertCircle size={13} /> Upload missing document(s) below
            </span>
          )}
          {canSendToPacket && (
            <button
              onClick={async () => {
                setIsSendingToPacket(true);
                try {
                  await apiClient.post(`/cases/${caseId}/workflow/resume`, { action: 'RESUME', actor_id: 'HospitalStaff' });
                  setToast({
                    type: 'success',
                    title: 'Generating Draft',
                    description: 'Drafting the Prior Authorization letter and clinical summary.'
                  });
                  onUpdate();
                } catch (e: any) {
                  setToast({
                    type: 'error',
                    title: 'Failed to Generate Draft',
                    description: e.response?.data?.message || e.message
                  });
                } finally {
                  setIsSendingToPacket(false);
                }
              }}
              disabled={isSendingToPacket}
              className={cn(
                'bg-emerald-600 hover:bg-emerald-700 text-white px-3.5 py-1.5 rounded-lg text-xs font-bold shadow-xs inline-flex items-center gap-1.5 cursor-pointer',
                isSendingToPacket && 'opacity-75 cursor-not-allowed'
              )}
            >
              {isSendingToPacket ? (
                <><Activity size={13} className="animate-spin" /> Generating Draft...</>
              ) : (
                <>Generate Draft &rarr;</>
              )}
            </button>
          )}
        </div>
      </div>

      {/* Compact Checklist Table */}
      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-50/70 text-[11px] font-bold uppercase tracking-wider text-slate-500 border-b border-slate-200">
            <tr>
              <th className="px-4 py-2.5 w-52">Requirement</th>
              <th className="px-4 py-2.5 w-28">Status</th>
              <th className="px-4 py-2.5">Policy Criteria</th>
              <th className="px-4 py-2.5">Supporting Files</th>
              <th className="px-4 py-2.5 w-36 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {data.assessments.map((ass) => {
              const isMet = ass.status === 'MET';
              const isUploading = uploading === ass.requirement_id;
              const rejection = rejections[ass.requirement_id] || ass.rejected_upload;
              const reqTitle = formatRequirementLabel(ass.requirement_id, ass.description);

              const fileEvidences = ass.evidence.filter((ev) => {
                const info = formatEvidenceSource(ev.source_document_id, ev.source_type);
                return !info.isEHR;
              });
              const seenKeys = new Set<string>();
              const uniqueFiles = fileEvidences.filter((ev) => {
                const key = ev.document_id || ev.source_document_id;
                if (seenKeys.has(key)) return false;
                seenKeys.add(key);
                return true;
              });

              return (
                <tr
                  key={ass.requirement_id}
                  className={cn(
                    'align-top transition-colors',
                    isMet ? 'hover:bg-slate-50/60' : 'bg-amber-50/35 hover:bg-amber-50/55'
                  )}
                >
                  <td className="px-4 py-3 font-semibold text-slate-900" title={ass.requirement_id}>
                    {reqTitle}
                  </td>
                  <td className="px-4 py-3">
                    <StatusBadge status={ass.status} size="sm" />
                  </td>
                  <td className="px-4 py-3 text-slate-700 leading-relaxed max-w-xs">
                    {ass.description}
                  </td>
                  <td className="px-4 py-3 space-y-2 max-w-md">
                    {isMet ? (
                      uniqueFiles.length > 0 ? (
                        uniqueFiles.map((ev, i) => {
                          const sourceInfo = formatEvidenceSource(ev.source_document_id, ev.source_type);
                          const matchedDoc =
                            (ev.document_id ? caseDocs.find((d) => d.id === ev.document_id) : undefined) ||
                            docsByName.get(ev.source_document_id);
                          const resolvedDocId = ev.document_id || matchedDoc?.id;
                          const displayFilename = matchedDoc?.filename || ev.source_document_id;

                          return (
                            <div key={i} className="flex items-center justify-between gap-3 bg-slate-50/80 border border-slate-200/80 rounded-lg px-2.5 py-1.5">
                              <div className="flex items-center gap-2 min-w-0 text-xs text-slate-700">
                                <FileText size={13} className="text-blue-600 shrink-0" />
                                <span className="truncate font-medium" title={sourceInfo.label}>
                                  {sourceInfo.label}
                                </span>
                              </div>
                              {resolvedDocId && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setViewerDoc({
                                      documentId: resolvedDocId,
                                      filename: displayFilename,
                                      subtitle: reqTitle,
                                    })
                                  }
                                  className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-blue-600 hover:text-blue-700 hover:bg-blue-50 rounded border border-blue-200 bg-white shrink-0 transition-colors cursor-pointer"
                                >
                                  <Eye size={12} /> View
                                </button>
                              )}
                            </div>
                          );
                        })
                      ) : (
                        <span className="text-slate-500">Clinical record on file</span>
                      )
                    ) : (
                      <div className="space-y-1.5">
                        <div className="text-amber-900 font-medium">
                          {ass.missing_evidence || 'Required supporting document not found.'}
                        </div>
                        {rejection && (
                          <div className="text-[11px] text-rose-700 bg-rose-50 border border-rose-200 rounded px-2.5 py-1.5">
                            <strong>Rejected ({rejection.filename}):</strong> {rejection.reason}
                          </div>
                        )}
                      </div>
                    )}
                  </td>
                  <td className="px-4 py-3 text-right">
                    {isMet ? (
                      <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold">
                        <CheckCircle size={13} /> Verified
                      </span>
                    ) : (
                      <label
                        className={cn(
                          'inline-flex items-center justify-center gap-1.5 text-white px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer select-none',
                          uploading ? 'bg-amber-400 cursor-not-allowed opacity-80' : 'bg-amber-600 hover:bg-amber-700'
                        )}
                      >
                        {isUploading ? (
                          <><Activity size={13} className="animate-spin" /> Checking...</>
                        ) : (
                          <><Upload size={13} /> {rejection ? 'Re-upload' : 'Upload'}</>
                        )}
                        <input
                          type="file"
                          disabled={!!uploading}
                          onChange={(e) => handleUpload(e, ass.requirement_id)}
                          className="hidden"
                          accept=".pdf,.doc,.docx,.txt"
                        />
                      </label>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
