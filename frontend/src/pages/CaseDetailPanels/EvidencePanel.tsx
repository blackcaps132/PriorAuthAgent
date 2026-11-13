import { useEffect, useState } from 'react';
import apiClient, { getApiErrorMessage } from '../../api/client';
import type { EvidenceResponse } from '../../types/domain';
import { Upload, AlertCircle, Bot, ShieldAlert, Activity, FileText, CheckCircle, Database } from 'lucide-react';
import { cn } from '../../components/Layout';
import { StatusBadge } from '../../components/StatusBadge';
import { ToastNotification, type ToastMessage } from '../../components/ConfirmDialog';
import { formatEvidenceSource } from '../../utils/evidenceFormatter';

export function EvidencePanel({ caseId, onUpdate, workflow }: { caseId: string, onUpdate: () => void, workflow?: any }) {
  const [data, setData] = useState<EvidenceResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState<string | null>(null);
  const [isSendingToPacket, setIsSendingToPacket] = useState(false);
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const [rejections, setRejections] = useState<Record<string, { filename: string; reason?: string }>>({});

  useEffect(() => {
    fetchData();
  }, [caseId, workflow?.current_stage, workflow?.workflow_status]);

  const fetchData = (showLoading = true) => {
    if (showLoading) setLoading(true);
    apiClient.get(`/cases/${caseId}/evidence`)
      .then(res => setData(res.data))
      .catch(() => setData(null))
      .finally(() => {
        if (showLoading) setLoading(false);
      });
  };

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
            reason: resData.reason || resData.message || "Uploaded file did not meet the required criteria."
          }
        }));
        setToast({
          type: 'error',
          title: 'Document Did Not Match Criteria',
          description: `"${file.name}" did not satisfy this requirement and was discarded.`
        });
      } else {
        setRejections(prev => {
          const next = { ...prev };
          delete next[requirementId];
          return next;
        });
        setToast({
          type: 'success',
          title: 'Evidence Verified & Saved',
          description: resData?.message || `Successfully verified "${file.name}" for requirement ${requirementId}.`
        });
      }
      fetchData(false);
      onUpdate();
    } catch (err: any) {
      setToast({
        type: 'error',
        title: 'Document Upload Failed',
        description: getApiErrorMessage(err, "Failed to upload evidence")
      });
    } finally {
      setUploading(null);
      e.target.value = '';
    }
  };

  if (loading) return (
    <div className="bg-white rounded-xl shadow-sm border border-slate-200 mt-6 p-12 text-center text-slate-500">
      <div className="animate-spin inline-block w-6 h-6 border-2 border-emerald-500 border-t-transparent rounded-full mb-3" />
      <p>Loading Evidence Assessment...</p>
    </div>
  );
  
  if (!data || !data.assessments || data.assessments.length === 0) return (
    <div className="bg-white rounded-xl shadow-sm border border-slate-200 mt-6 p-12 text-center flex flex-col items-center justify-center">
      <div className="w-16 h-16 bg-slate-100 rounded-full flex items-center justify-center mb-4">
        <Bot size={32} className="text-slate-400" />
      </div>
      <h3 className="text-lg font-bold text-slate-800 mb-2">
        {workflow?.workflow_status === 'POLICY_NOT_FOUND' || workflow?.workflow_status === 'POLICY_UNCERTAIN'
          ? "Evidence Assessment Halted"
          : "Evidence Not Assessed"}
      </h3>
      <p className="text-sm text-slate-500 max-w-sm">
        {workflow?.workflow_status === 'POLICY_NOT_FOUND' || workflow?.workflow_status === 'POLICY_UNCERTAIN'
          ? "No clinical policy guidelines were found for this payer and procedure. Evidence evaluation cannot proceed without clinical criteria to verify against."
          : "The Evidence Agent has not yet run for this case. It will run automatically after the Policy Agent extracts the requirements."}
      </p>
    </div>
  );

  const requirementsMet = data.assessments.filter(a => a.status === 'MET').length;
  const totalRequirements = data.assessments.length;
  const allRequirementsMet = totalRequirements > 0 && requirementsMet === totalRequirements;
  const isComplete = data.evidence_status === 'COMPLETE' || allRequirementsMet;
  const canSendToPacket = isComplete && (!workflow?.current_stage || workflow.current_stage === 'human_evidence_gate' || workflow.current_stage === 'evidence_node');

  return (
    <div className="bg-white rounded-xl shadow-sm border border-slate-200 mt-6 overflow-hidden">
      <ToastNotification toast={toast} onClose={() => setToast(null)} />
      <div className="p-5 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
        <div className="flex items-center gap-3 text-slate-800 font-bold tracking-tight">
          <Bot size={20} className="text-emerald-600" />
          EVIDENCE AGENT
        </div>
        <StatusBadge status={data.evidence_status} size="sm" />
      </div>

      <div className="p-6">
        <div className="mb-8">
          <h3 className="text-[11px] font-bold text-slate-400 uppercase tracking-wider mb-4 border-b border-slate-200 pb-2">Assessment Summary</h3>
          <div className="flex items-center gap-4">
            <div className="w-16 h-16 rounded-full flex items-center justify-center border-4 border-slate-200 bg-white shadow-xs shrink-0">
              <span className="text-xl font-bold text-slate-700">{requirementsMet}<span className="text-sm text-slate-400">/{totalRequirements}</span></span>
            </div>
            <div>
              <h4 className="font-semibold text-slate-900 text-lg">Requirements Evaluated</h4>
              <p className="text-sm text-slate-500">The Evidence Agent cross-referenced {totalRequirements} policy criteria against the clinical note.</p>
            </div>
          </div>
        </div>

        <div>
          <h3 className="text-[11px] font-bold text-slate-400 uppercase tracking-wider mb-4 border-b border-slate-200 pb-2">Side-by-Side Analysis</h3>
          <div className="space-y-6">
            {data.assessments.map(ass => {
              const isMet = ass.status === 'MET';
              const isUploading = uploading === ass.requirement_id;
              const rejection = rejections[ass.requirement_id] || ass.rejected_upload;
              
              return (
                <div key={ass.requirement_id} className={cn(
                  "border rounded-xl overflow-hidden shadow-xs transition-colors",
                  isMet ? "border-emerald-200 bg-emerald-50/10" : "border-amber-200 bg-amber-50/30"
                )}>
                  <div className={cn(
                    "p-4 border-b flex items-center justify-between",
                    isMet ? "border-emerald-200 bg-emerald-50/60" : "border-amber-200 bg-amber-100/60"
                  )}>
                    <div className="font-bold text-slate-800">{ass.requirement_id.replace(/_/g, ' ')}</div>
                    <StatusBadge status={ass.status} size="sm" />
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-slate-200">
                    <div className="p-5">
                      <div className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-3">Policy Requirement</div>
                      <p className="text-sm font-medium text-slate-700 leading-relaxed bg-white border border-slate-200 p-4 rounded-xl shadow-xs">
                        {ass.description}
                      </p>
                    </div>

                    <div className="p-5">
                      <div className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-3">Patient Evidence</div>
                      
                      {isMet ? (
                        <div className="space-y-3">
                          {ass.evidence.map((ev, i) => (
                            <div key={i} className="bg-white border border-emerald-100 rounded-lg p-4 shadow-sm">
                              <blockquote className="border-l-2 border-emerald-400 pl-3 italic text-slate-700 text-sm mb-3">
                                "{ev.quote}"
                              </blockquote>
                              {(() => {
                                const sourceInfo = formatEvidenceSource(ev.source_document_id, ev.source_type);
                                return (
                                  <div className="text-[11px] font-medium text-slate-500 flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200">
                                    <div className="flex items-center gap-1.5 min-w-0">
                                      {sourceInfo.isEHR ? (
                                        <Database size={13} className="text-indigo-600 shrink-0" />
                                      ) : (
                                        <FileText size={13} className="text-blue-600 shrink-0" />
                                      )}
                                      <span className="text-slate-400 font-semibold shrink-0">Source:</span>
                                      <span className="font-semibold text-slate-700 truncate" title={sourceInfo.label}>
                                        {sourceInfo.label}
                                      </span>
                                    </div>
                                    <span className={cn(
                                      "px-2 py-0.5 rounded text-[10px] font-bold tracking-wide uppercase shrink-0",
                                      sourceInfo.isEHR 
                                        ? "bg-indigo-50 text-indigo-700 border border-indigo-200" 
                                        : "bg-blue-50 text-blue-700 border border-blue-200"
                                    )}>
                                      {sourceInfo.badge}
                                    </span>
                                  </div>
                                );
                              })()}
                            </div>
                          ))}
                        </div>
                      ) : (
                        <div className="bg-white border border-amber-200 border-dashed rounded-lg p-5 flex flex-col items-center justify-center text-center h-full min-h-[120px]">
                          {rejection ? (
                            <div className="w-full bg-rose-50 border border-rose-200 rounded-lg p-3.5 text-left mb-3.5 shadow-xs">
                              <div className="flex items-center gap-1.5 text-rose-700 font-bold text-xs">
                                <AlertCircle size={14} className="text-rose-600 shrink-0" />
                                <span>Document Rejected: <span className="font-semibold text-rose-950">"{rejection.filename}"</span></span>
                              </div>
                              <p className="text-xs text-rose-700 mt-1 leading-snug">
                                {rejection.reason}
                              </p>
                              <div className="text-[11px] text-rose-500 font-medium mt-1.5">
                                File discarded. Please upload the matching document below.
                              </div>
                            </div>
                          ) : (
                            <>
                              <ShieldAlert className="text-amber-400 mb-2" size={24} />
                              <div className="text-sm font-bold text-amber-900 mb-1">Evidence Not Found</div>
                              <p className="text-xs text-amber-700 mb-4">{ass.missing_evidence}</p>
                            </>
                          )}
                          
                          <label 
                            className={cn(
                              "text-white px-4 py-2 rounded-lg text-sm font-medium transition-colors shadow-sm flex items-center justify-center gap-2 cursor-pointer select-none",
                              uploading ? "bg-amber-400 cursor-not-allowed opacity-80" : "bg-amber-600 hover:bg-amber-700"
                            )}
                          >
                            {isUploading ? (
                              <><Activity size={16} className="animate-spin" /> Uploading & Evaluating...</>
                            ) : (
                              <><Upload size={16} /> {rejection ? 'Upload Correct Document' : 'Upload Document'}</>
                            )}
                            <input 
                              type="file" 
                              disabled={!!uploading}
                              onChange={(e) => handleUpload(e, ass.requirement_id)} 
                              className="hidden" 
                              accept=".pdf,.doc,.docx,.txt" 
                            />
                          </label>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {!isComplete ? (
          <div className="mt-8 border border-amber-200 bg-amber-50 rounded-xl p-6 shadow-sm flex items-start gap-4">
            <div className="bg-white p-2 rounded-full border border-amber-200 shadow-sm shrink-0">
              <AlertCircle className="text-amber-500" size={24} />
            </div>
            <div>
              <h4 className="font-bold text-amber-900 text-lg">Action Required</h4>
              <p className="text-sm text-amber-700 mt-1">The workflow is blocked because {totalRequirements - requirementsMet} policy requirement(s) are missing clinical evidence. Please upload the required documentation for each missing item above.</p>
            </div>
          </div>
        ) : (
          <div className="mt-8 border border-emerald-200 bg-emerald-50 rounded-xl p-6 shadow-sm flex items-start justify-between gap-4">
            <div className="flex gap-4 items-start">
              <div className="bg-white p-2 rounded-full border border-emerald-200 shadow-sm shrink-0">
                <CheckCircle className="text-emerald-500" size={24} />
              </div>
              <div>
                <h4 className="font-bold text-emerald-900 text-lg">All Requirements Met</h4>
                <p className="text-sm text-emerald-700 mt-1">The Evidence Agent has successfully verified all required criteria against the clinical documentation. You may now send this case to the Packet Agent to draft the Prior Authorization request.</p>
              </div>
            </div>
            {canSendToPacket && (
              <button 
                onClick={async () => {
                  setIsSendingToPacket(true);
                  try {
                    await apiClient.post(`/cases/${caseId}/workflow/resume`, { action: "RESUME", actor_id: "HospitalStaff" });
                    setToast({
                      type: 'success',
                      title: 'Sent to Packet Agent',
                      description: 'Workflow resumed and Packet Agent is drafting the Prior Authorization request.'
                    });
                    onUpdate();
                  } catch (e: any) {
                    setToast({
                      type: 'error',
                      title: 'Failed to Resume Workflow',
                      description: e.response?.data?.message || e.message
                    });
                  } finally {
                    setIsSendingToPacket(false);
                  }
                }}
                disabled={isSendingToPacket}
                className={cn(
                  "bg-emerald-600 hover:bg-emerald-700 text-white px-6 py-3 rounded-lg text-sm font-bold shadow flex items-center justify-center gap-2 whitespace-nowrap shrink-0 transition-all",
                  isSendingToPacket && "opacity-75 cursor-not-allowed"
                )}
              >
                {isSendingToPacket ? (
                  <><Activity size={16} className="animate-spin" /> Calling Packet Agent...</>
                ) : (
                  <>Send to Packet Agent &rarr;</>
                )}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
