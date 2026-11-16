import { useEffect, useState, useRef } from 'react';
import apiClient, { getApiErrorMessage } from '../../api/client';
import type { PacketResponse, DocumentResponse } from '../../types/domain';
import { CheckCircle, XCircle, Edit, Bot, AlertCircle, Paperclip, FileText, Send, Plus, Printer } from 'lucide-react';
import { StatusBadge } from '../../components/StatusBadge';
import { ConfirmModal, ToastNotification, type ToastMessage } from '../../components/ConfirmDialog';
import { CopyButton } from '../../components/CopyButton';
import { formatEvidenceSource } from '../../utils/evidenceFormatter';

export function PacketPanel({ caseId, onUpdate, currentStage }: { caseId: string, onUpdate: () => void, currentStage: string }) {
  const [data, setData] = useState<PacketResponse | null>(null);
  const [caseDocs, setCaseDocs] = useState<DocumentResponse[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [uploadingDoc, setUploadingDoc] = useState(false);
  const [comment, setComment] = useState("");
  const [validationError, setValidationError] = useState<string | null>(null);
  const [isEditing, setIsEditing] = useState(false);
  const [editSections, setEditSections] = useState<Record<string, string>>({});
  const [confirmAction, setConfirmAction] = useState<null | 'APPROVE' | 'SUBMIT'>(null);
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const [lastSubmissionId, setLastSubmissionId] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const fetchPacket = () => {
    apiClient.get('/cases/' + caseId + '/packet')
      .then(res => {
        setData(res.data);
        setEditSections(res.data.medical_necessity_letter_sections || {});
      })
      .catch(() => setData(null))
      .finally(() => setLoading(false));
  };

  const fetchDocs = () => {
    apiClient.get('/cases/' + caseId + '/documents')
      .then(res => setCaseDocs(res.data.data || []))
      .catch(() => setCaseDocs([]));
  };

  useEffect(() => {
    fetchPacket();
    fetchDocs();
  }, [caseId, currentStage]);

  const handleUploadAdditionalDoc = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploadingDoc(true);
    const formData = new FormData();
    formData.append('file', file);
    formData.append('document_type', 'CLINICAL_NOTE');
    formData.append('uploaded_by', 'PacketReviewer');

    try {
      await apiClient.post(`/cases/${caseId}/documents`, formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      setToast({
        type: 'success',
        title: 'Document Attached to Packet',
        subtitle: `${file.name} has been attached and will be transmitted to the insurer.`,
      });
      fetchDocs();
      fetchPacket();
    } catch (err: any) {
      setToast({
        type: 'error',
        title: 'Upload Failed',
        subtitle: getApiErrorMessage(err, "Could not upload document."),
      });
    } finally {
      setUploadingDoc(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const executeReview = async (action: 'APPROVE' | 'REJECT' | 'EDIT') => {
    setSubmitting(true);
    setValidationError(null);
    try {
      const payload: any = { action, reviewer_id: "USER-001", comment: comment || undefined };
      if (action === 'EDIT') {
        payload.edited_data = { medical_necessity_letter: editSections };
      }
      await apiClient.post('/cases/' + caseId + '/review', payload);

      if (action === 'EDIT') {
        setIsEditing(false);
        setToast({
          type: 'success',
          title: 'Packet Draft Updated',
          subtitle: 'Your edits to the Medical Necessity Letter have been saved.',
        });
      } else if (action === 'APPROVE') {
        setToast({
          type: 'success',
          title: 'Packet Approved for Submission',
          subtitle: 'The Medical Necessity Letter is locked and ready to submit to the payer.',
          badge: `CASE: ${caseId}`,
        });
      } else if (action === 'REJECT') {
        setToast({
          type: 'info',
          title: 'Packet Returned to AI Agent',
          subtitle: 'The Packet Agent is regenerating the draft based on your feedback.',
        });
      }
      setConfirmAction(null);
      fetchPacket();
      onUpdate();
    } catch (err: any) {
      setConfirmAction(null);
      setToast({
        type: 'error',
        title: 'Review Action Failed',
        subtitle: getApiErrorMessage(err),
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleReviewClick = (action: 'APPROVE' | 'REJECT' | 'EDIT') => {
    if (action === 'REJECT' && !comment.trim()) {
      setValidationError("Please enter feedback for the AI agent before rejecting this packet.");
      return;
    }
    setValidationError(null);

    if (action === 'APPROVE') {
      setConfirmAction('APPROVE');
      return;
    }

    executeReview(action);
  };

  const executeSubmitToPayer = async () => {
    setSubmitting(true);
    try {
      const res = await apiClient.post('/cases/' + caseId + '/submit');
      const subId = res.data?.data?.submission_id || `SUB-${caseId}`;
      setLastSubmissionId(subId);
      setConfirmAction(null);
      setToast({
        type: 'success',
        title: 'Packet Dispatched to Payer',
        subtitle: 'The approved Prior Authorization packet and supporting documents have been transmitted.',
        badge: `Submission ID: ${subId}`,
      });
      fetchPacket();
      onUpdate();
    } catch (err: any) {
      setConfirmAction(null);
      setToast({
        type: 'error',
        title: 'Submission Failed',
        subtitle: getApiErrorMessage(err),
      });
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) return <div className="p-8 text-center text-slate-500 animate-pulse">Loading packet details...</div>;
  if (!data) return <div className="p-8 text-center text-rose-500">Failed to load packet details.</div>;

  const isApproved = data.packet_status === "APPROVED" || data.human_review_status === "APPROVED";
  const rawLetter = data.medical_necessity_letter || "";
  const cleanLetterBody = isApproved
    ? rawLetter.replace(/^\s*DRAFT\s*—\s*REQUIRES HUMAN REVIEW\s*\n*/i, "").trim()
    : rawLetter;

  return (
    <div className="bg-white rounded-xl shadow-sm border border-slate-200 mt-6 overflow-hidden print:mt-0 print:p-0 print:border-none print:shadow-none print:bg-white">
      <ToastNotification toast={toast} onClose={() => setToast(null)} />

      <ConfirmModal
        open={confirmAction === 'APPROVE'}
        title="Confirm Packet Approval"
        description={`You are about to approve the Medical Necessity Letter and clinical attachments for case ${caseId}. Once approved, the packet will be locked for payer submission.`}
        highlightBadge={`Case Reference: ${caseId}`}
        confirmLabel="Yes, Approve Packet"
        variant="emerald"
        loading={submitting}
        onConfirm={() => executeReview('APPROVE')}
        onCancel={() => setConfirmAction(null)}
      />

      <ConfirmModal
        open={confirmAction === 'SUBMIT'}
        title="Submit Approved Packet to Payer"
        description="This will transmit the signed Medical Necessity Letter and bundled clinical evidence to the insurance payer for determination."
        highlightBadge={`Channel: EDI / Payer Gateway (${caseId})`}
        confirmLabel="Transmit to Payer"
        variant="emerald"
        loading={submitting}
        onConfirm={executeSubmitToPayer}
        onCancel={() => setConfirmAction(null)}
      />

      <div className="p-5 border-b border-slate-200 bg-slate-50 flex items-center justify-between no-print">
        <div className="flex items-center gap-3 text-slate-800 font-bold tracking-tight">
          <Bot size={20} className="text-blue-600" />
          <span>PACKET AGENT</span>
          <CopyButton text={caseId} size="xs" variant="badge" label={caseId} title="Copy Case ID" />
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => window.print()}
            className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 hover:text-slate-900 bg-white hover:bg-slate-100 border border-slate-200 px-3 py-1.5 rounded-lg shadow-2xs transition-all cursor-pointer"
            title="Print or Export PDF of Prior Auth Packet"
          >
            <Printer size={14} className="text-slate-500" />
            <span>Print / PDF</span>
          </button>
          <StatusBadge status={data.packet_status} size="sm" />
        </div>
      </div>

      <div className="p-6 print:p-0">
        <div className="mb-6 print:mb-0">
          <div className="flex items-center justify-between mb-4 border-b border-slate-200 pb-2 no-print">
            <h3 className="text-xs font-bold text-slate-500 uppercase tracking-wider">Medical Necessity Letter</h3>
          </div>

          {isEditing ? (
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-6 max-w-4xl mx-auto mb-8 space-y-4 shadow-sm no-print">
              <div className="text-sm font-bold text-slate-700 mb-2 border-b border-slate-200 pb-2">Edit Draft Content</div>
              {Object.keys(editSections).filter(k => k !== "warning_label").map(key => (
                <div key={key}>
                  <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">{key.replace(/_/g, " ")}</label>
                  <textarea
                    className="w-full bg-white border border-slate-200 rounded p-3 text-sm focus:border-blue-500 focus:ring-1 focus:ring-blue-500 min-h-[100px]"
                    value={editSections[key]}
                    onChange={e => setEditSections(prev => ({ ...prev, [key]: e.target.value }))}
                  />
                </div>
              ))}
              <div className="flex gap-3 justify-end mt-4">
                <button
                  onClick={() => { setIsEditing(false); setEditSections(data.medical_necessity_letter_sections || {}); }}
                  className="px-4 py-2 text-sm font-bold text-slate-600 hover:bg-slate-200 rounded cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  onClick={() => handleReviewClick("EDIT")}
                  disabled={submitting}
                  className="px-5 py-2 text-sm font-bold text-white bg-blue-600 hover:bg-blue-700 rounded shadow-sm cursor-pointer"
                >
                  {submitting ? 'Saving...' : 'Save Edits'}
                </button>
              </div>
            </div>
          ) : (
            <div className="printable-document bg-slate-50/50 border border-slate-200 rounded-xl p-8 font-serif text-[15px] leading-relaxed whitespace-pre-wrap text-slate-800 shadow-inner max-w-4xl mx-auto mb-8 print:p-0 print:m-0 print:max-w-none print:w-full print:border-none print:shadow-none print:bg-white print:text-black print:text-[13px] print:leading-relaxed">
              {/* Official Clinical Letterhead visible only on print */}
              <div className="hidden print:block mb-6 pb-4 border-b-2 border-slate-800">
                <div className="flex justify-between items-start">
                  <div>
                    <h1 className="text-lg font-bold uppercase tracking-wide text-slate-900">
                      {isApproved ? "Prior Authorization Medical Necessity Statement" : "Prior Authorization Medical Necessity Draft"}
                    </h1>
                    <p className="text-xs text-slate-600 mt-0.5">MetroHealth Medical Center &bull; Department of Prior Authorization &amp; Utilization Review</p>
                  </div>
                  <div className="text-right text-xs text-slate-700">
                    <p className="font-mono font-bold text-slate-900">Case ID: {caseId}</p>
                    <p className="mt-0.5">Date: {new Date().toLocaleDateString()}</p>
                    <p className="font-semibold text-[10px] mt-0.5 text-emerald-800">
                      {isApproved ? "STATUS: APPROVED & ATTESTED" : "STATUS: PENDING CLINICAL REVIEW"}
                    </p>
                  </div>
                </div>
              </div>

              {/* Status Banner (Screen View Only) */}
              {isApproved ? (
                <div className="mb-6 p-3 bg-emerald-50 border border-emerald-200 rounded-lg flex items-center justify-between text-xs text-emerald-900 no-print font-sans">
                  <div className="flex items-center gap-2 font-semibold">
                    <CheckCircle size={15} className="text-emerald-600 shrink-0" />
                    <span>Clinical Review Complete &bull; Statement Attested &amp; Approved</span>
                  </div>
                  <span className="text-[10px] uppercase font-mono font-bold bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded border border-emerald-200">
                    Approved
                  </span>
                </div>
              ) : (
                <div className="mb-6 p-3 bg-amber-50 border border-amber-200 rounded-lg flex items-center justify-between text-xs text-amber-900 no-print font-sans">
                  <div className="flex items-center gap-2 font-semibold">
                    <AlertCircle size={15} className="text-amber-600 shrink-0" />
                    <span>Draft Document &bull; Pending Human Review &amp; Attestation</span>
                  </div>
                  <span className="text-[10px] uppercase font-mono font-bold bg-amber-100 text-amber-800 px-2 py-0.5 rounded border border-amber-200">
                    Draft
                  </span>
                </div>
              )}

              {/* Letter Body */}
              {cleanLetterBody || "No letter content was generated."}

              {/* Attestation & Signature block visible only on print */}
              <div className="hidden print:block mt-10 pt-6 border-t border-slate-400 text-xs text-slate-800 break-inside-avoid">
                <div className="flex justify-between items-end">
                  <div>
                    <p className="font-semibold text-slate-900">Attending Physician / Reviewer Attestation:</p>
                    <p className="text-[11px] text-slate-600 mt-0.5">I certify that the requested procedure is medically necessary based on current clinical documentation.</p>
                    <div className="mt-8 border-b border-slate-700 w-64"></div>
                    <p className="text-[10px] text-slate-500 mt-1">Physician Signature &amp; Date</p>
                  </div>
                  <div className="text-right">
                    <p className="font-mono font-bold text-slate-900">NPI: 1948201847</p>
                    <p className="text-[11px] text-slate-600">Electronic Prior Authorization System</p>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Physical PDF Attachments Included in Packet */}
          <div className="max-w-4xl mx-auto mb-8 print:max-w-none print:w-full print:mt-6 print:break-before-page">
            <div className="flex items-center justify-between mb-4 border-b border-slate-200 pb-2">
              <h3 className="text-[11px] font-bold text-slate-400 uppercase tracking-wider flex items-center gap-2">
                <Paperclip size={14} /> Attached Physical Documents for Payer
              </h3>
              <div className="flex items-center gap-2 no-print">
                <input
                  type="file"
                  ref={fileInputRef}
                  onChange={handleUploadAdditionalDoc}
                  accept=".pdf,.docx,.txt"
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={uploadingDoc || (currentStage !== "human_packet_review_gate" && currentStage !== "human_submission_gate")}
                  className="inline-flex items-center gap-1.5 text-xs font-bold text-blue-600 hover:text-blue-700 bg-blue-50 hover:bg-blue-100 px-3 py-1.5 rounded-lg transition-colors border border-blue-200 cursor-pointer disabled:opacity-50"
                >
                  <Plus size={14} /> {uploadingDoc ? "Uploading..." : "Attach Additional File"}
                </button>
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-sm">
              <div className="p-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                <div className="text-sm font-medium text-slate-700">
                  Raw physical PDF files automatically bundled for this patient &amp; case:
                </div>
                <div className="text-xs font-bold bg-blue-100 text-blue-700 px-2.5 py-0.5 rounded-full">
                  {(caseDocs.length || data.supporting_evidence?.length || 0)} files ready to send
                </div>
              </div>
              <div className="divide-y divide-slate-200">
                {caseDocs.length > 0 ? (
                  caseDocs.map((doc, idx) => (
                    <div key={idx} className="p-4 flex items-center justify-between hover:bg-slate-50 transition-colors">
                      <div className="flex items-center gap-3">
                        <div className="bg-blue-100 p-2 rounded-lg text-blue-600">
                          <FileText size={16} />
                        </div>
                        <div>
                          <div className="text-sm font-bold text-slate-800">{doc.filename}</div>
                          <div className="text-[11px] text-slate-500 mt-0.5">
                            Raw physical PDF attached to email — <span className="font-semibold text-slate-700">{doc.doc_type}</span>
                          </div>
                        </div>
                      </div>
                      <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">
                        <CheckCircle size={14} className="text-emerald-500" /> Attached
                      </span>
                    </div>
                  ))
                ) : (
                  data.supporting_evidence?.map((doc, idx) => (
                    <div key={idx} className="p-4 flex items-center justify-between hover:bg-slate-50 transition-colors">
                      <div className="flex items-center gap-3">
                        <div className="bg-blue-100 p-2 rounded-lg text-blue-600">
                          <FileText size={16} />
                        </div>
                        <div>
                          <div className="text-sm font-bold text-slate-800">{formatEvidenceSource(doc.document_id, doc.document_type).label}</div>
                          <div className="text-[11px] text-slate-500 mt-0.5">Physical document attached - {doc.document_type}</div>
                        </div>
                      </div>
                      <CheckCircle size={16} className="text-emerald-500" />
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Inline Dispatched Banner after Submission */}
        {(lastSubmissionId || (currentStage !== "human_packet_review_gate" && currentStage !== "human_submission_gate" && data.human_review_status === "APPROVED")) && (
          <div className="border border-emerald-200 bg-emerald-50 rounded-xl p-6 mt-8 max-w-4xl mx-auto shadow-sm flex items-start gap-4">
            <CheckCircle className="text-emerald-600 shrink-0 mt-0.5" size={22} />
            <div className="flex-1">
              <div className="flex items-center justify-between">
                <h4 className="font-bold text-emerald-900 text-base">Prior Authorization Packet Dispatched to Payer</h4>
                <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200">
                  SUBMITTED
                </span>
              </div>
              <p className="text-sm text-emerald-800 mt-1">
                The approved Medical Necessity Letter and supporting evidence bundle have been transmitted to the payer.
                {lastSubmissionId && (
                  <span className="ml-2 inline-flex items-center px-2 py-0.5 rounded bg-white border border-emerald-200 font-mono text-xs font-bold text-emerald-950">
                    Submission ID: {lastSubmissionId}
                  </span>
                )}
              </p>
            </div>
          </div>
        )}

        {currentStage === "human_submission_gate" && (
          <div className="border border-emerald-200 bg-emerald-50/50 rounded-xl p-6 mt-8 max-w-4xl mx-auto shadow-sm flex flex-col sm:flex-row items-center justify-between gap-6 no-print">
            <div>
              <h4 className="font-bold text-emerald-900 text-lg flex items-center gap-2">
                <CheckCircle size={20} /> Approved - Ready to Submit
              </h4>
              <p className="text-sm text-emerald-800 mt-1">
                The packet has been approved by a human reviewer. Submitting sends it to the payer through the simulated channel.
              </p>
            </div>
            <button
              onClick={() => setConfirmAction('SUBMIT')}
              disabled={submitting}
              className="flex items-center gap-2 px-6 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold rounded-lg transition-colors shadow-sm disabled:opacity-50 shrink-0 cursor-pointer"
            >
              <Send size={16} /> Submit to Payer
            </button>
          </div>
        )}

        {currentStage === "human_packet_review_gate" && data.packet_status === "DRAFT_READY" && (
          <div className="border border-blue-200 bg-blue-50/50 rounded-xl p-6 mt-8 max-w-4xl mx-auto shadow-sm no-print">
            <div className="flex items-start gap-4">
              <div className="bg-white p-2 rounded-full border border-blue-200 shadow-sm shrink-0 mt-1">
                <AlertCircle className="text-blue-600" size={24} />
              </div>
              <div className="flex-1">
                <h4 className="font-bold text-blue-900 text-lg">Human Review Required</h4>
                <p className="text-sm text-blue-800 mt-1 mb-4">Please review the AI-generated packet before submission. You can approve it as-is, edit it, or reject it back to the agent with feedback.</p>

                <div className={`bg-white rounded-lg border p-1 mb-2 shadow-sm transition-colors ${validationError ? 'border-rose-400 ring-2 ring-rose-100' : 'border-blue-100'}`}>
                  <textarea
                    className="w-full bg-transparent p-3 text-sm focus:ring-0 focus:outline-none min-h-[80px] resize-y"
                    placeholder="Add feedback for the AI agent (required if rejecting)..."
                    value={comment}
                    onChange={e => {
                      setComment(e.target.value);
                      if (validationError) setValidationError(null);
                    }}
                  />
                </div>

                {validationError && (
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-rose-600 mb-3">
                    <AlertCircle size={14} />
                    <span>{validationError}</span>
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-3 mt-3">
                  <button
                    onClick={() => handleReviewClick("APPROVE")}
                    disabled={submitting}
                    className="flex items-center justify-center gap-2 px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold rounded-lg transition-colors shadow-sm disabled:opacity-50 min-w-[140px] cursor-pointer"
                  >
                    <CheckCircle size={18} /> Approve
                  </button>

                  <button
                    onClick={() => handleReviewClick("REJECT")}
                    disabled={submitting}
                    className="flex items-center justify-center gap-2 px-5 py-2.5 bg-white border border-rose-200 text-rose-600 hover:bg-rose-50 hover:border-rose-300 text-sm font-bold rounded-lg transition-colors shadow-sm disabled:opacity-50 min-w-[140px] cursor-pointer"
                  >
                    <XCircle size={18} /> Reject
                  </button>

                  <div className="w-px h-8 bg-blue-200 mx-2 hidden sm:block"></div>

                  <button
                    onClick={() => setIsEditing(!isEditing)}
                    disabled={submitting}
                    className="flex items-center justify-center gap-2 px-5 py-2.5 bg-white border border-blue-200 hover:bg-blue-50 text-blue-700 text-sm font-bold rounded-lg transition-colors shadow-sm disabled:opacity-50 cursor-pointer"
                  >
                    <Edit size={16} /> {isEditing ? "Cancel Edit" : "Edit"}
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
