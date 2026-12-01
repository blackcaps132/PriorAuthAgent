import { useEffect, useState, useRef } from 'react';
import apiClient, { getApiErrorMessage } from '../../api/client';
import type { AppealResponse, DocumentResponse, CaseSummary } from '../../types/domain';
import { CheckCircle, XCircle, Edit, Bot, FileSignature, AlertCircle, Sparkles, Paperclip, FileText, Plus } from 'lucide-react';
import { StatusBadge } from '../../components/StatusBadge';
import { ConfirmModal, ToastNotification, type ToastMessage } from '../../components/ConfirmDialog';
import { MarkdownRenderer } from '../../components/MarkdownRenderer';

export function AppealPanel({ caseId, onUpdate, currentStage, caseSummary }: { caseId: string, onUpdate: () => void, currentStage: string, caseSummary?: CaseSummary }) {
  const [data, setData] = useState<AppealResponse | null>(null);
  const [caseDocs, setCaseDocs] = useState<DocumentResponse[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [uploadingDoc, setUploadingDoc] = useState(false);
  const [comment, setComment] = useState("");
  const [validationError, setValidationError] = useState<string | null>(null);
  const [isEditing, setIsEditing] = useState(false);
  const [editContent, setEditContent] = useState("");
  const [confirmApproveOpen, setConfirmApproveOpen] = useState(false);
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const [submittedId, setSubmittedId] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const fetchAppeal = () => {
    setLoading(true);
    apiClient.get(`/cases/${caseId}/appeal`)
      .then(res => {
        const appealData = res.data.data;
        setData(appealData);
        setEditContent(appealData?.appeal_draft?.content || "");
        if (appealData?.appeal_submission_id) {
          setSubmittedId(appealData.appeal_submission_id);
        }
      })
      .catch(() => setData(null))
      .finally(() => setLoading(false));
  };

  const fetchDocs = () => {
    apiClient.get(`/cases/${caseId}/documents`)
      .then(res => setCaseDocs(res.data.data || []))
      .catch(() => setCaseDocs([]));
  };

  useEffect(() => {
    fetchAppeal();
    fetchDocs();
  }, [caseId, currentStage]);

  const handleUploadSupplementalDoc = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploadingDoc(true);
    const formData = new FormData();
    formData.append('file', file);
    formData.append('document_type', 'CLINICAL_NOTE');
    formData.append('uploaded_by', 'AppealReviewer');

    try {
      await apiClient.post(`/cases/${caseId}/documents`, formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      setToast({
        type: 'success',
        title: 'Supplemental Document Attached to Appeal',
        subtitle: `${file.name} has been attached and will be transmitted to the payer for manual verification.`,
      });
      fetchDocs();
      fetchAppeal();
    } catch (err: any) {
      setToast({
        type: 'error',
        title: 'Upload Failed',
        subtitle: getApiErrorMessage(err, "Could not upload supplemental document."),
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
      const payload: any = {
        action,
        reviewer_id: "USER-001",
        comment: comment || undefined,
      };
      if (action === 'EDIT') {
        payload.edited_data = { content: editContent };
      }

      await apiClient.post(`/cases/${caseId}/appeal/review`, payload);

      if (action === 'EDIT') {
        setIsEditing(false);
        setToast({
          type: 'success',
          title: 'Appeal Draft Updated',
          subtitle: 'Your edits to the clinical appeal letter have been saved.',
        });
      } else if (action === 'APPROVE') {
        const res = await apiClient.post(`/cases/${caseId}/appeal/submit`);
        const aplId = res.data?.data?.appeal_submission_id || `APL-${caseId}`;
        setSubmittedId(aplId);
        setConfirmApproveOpen(false);
        setToast({
          type: 'success',
          title: 'Appeal Approved & Submitted to Payer',
          subtitle: 'The appeal package has been transmitted to the insurer for reconsideration.',
          badge: `Submission ID: ${aplId}`,
        });
      } else if (action === 'REJECT') {
        setToast({
          type: 'info',
          title: 'Appeal Returned to AI Agent',
          subtitle: 'The Appeal Agent has received your feedback.',
        });
      }
      fetchAppeal();
      onUpdate();
    } catch (err: any) {
      setConfirmApproveOpen(false);
      setToast({
        type: 'error',
        title: 'Appeal Action Failed',
        subtitle: getApiErrorMessage(err),
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleReviewClick = (action: 'APPROVE' | 'REJECT' | 'EDIT') => {
    if (action === 'REJECT' && !comment.trim()) {
      setValidationError("Please enter feedback for the AI agent before rejecting this appeal.");
      return;
    }
    setValidationError(null);

    if (action === 'APPROVE') {
      setConfirmApproveOpen(true);
      return;
    }

    executeReview(action);
  };

  if (loading) return null;
  if (!data) return null;

  const displaySubmissionId = submittedId || data.appeal_submission_id;

  return (
    <div className="bg-white rounded-xl shadow-sm border border-slate-200 mt-6 overflow-hidden">
      <ToastNotification toast={toast} onClose={() => setToast(null)} />

      <ConfirmModal
        open={confirmApproveOpen}
        title="Confirm Appeal Approval & Submission"
        description={`You are about to approve the clinical appeal letter for case ${caseId} and transmit it to the insurance payer for reconsideration.`}
        highlightBadge={`Case Reference: ${caseId} (Rev ${data.appeal_revision})`}
        confirmLabel="Approve & Submit Appeal"
        variant="emerald"
        loading={submitting}
        onConfirm={() => executeReview('APPROVE')}
        onCancel={() => setConfirmApproveOpen(false)}
      />

      <div className="p-5 border-b border-amber-200 bg-amber-50/50 flex items-center justify-between">
        <div className="flex items-center gap-3 text-amber-900 font-bold tracking-tight">
          <Bot size={20} className="text-amber-600" />
          APPEAL AGENT
        </div>
        <div className="flex items-center gap-3">
          <span className="text-[10px] font-bold text-slate-700 uppercase tracking-wider bg-white px-2 py-1 rounded border border-slate-200">Rev {data.appeal_revision}</span>
          {caseSummary?.insurer?.decision === 'APPROVED' ? (
            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-800 bg-emerald-100/90 px-2.5 py-1 rounded-full border border-emerald-300">
              <CheckCircle size={13} className="text-emerald-600" /> APPEAL OVERTURNED &amp; APPROVED
            </span>
          ) : (
            <StatusBadge status={data.appeal_status} size="sm" />
          )}
        </div>
      </div>

      <div className="p-6">
        <div className="mb-8">
          <h4 className="text-[11px] font-bold text-slate-400 uppercase tracking-wider mb-4 border-b border-slate-200 pb-2">AI Denial Analysis</h4>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 text-sm">
            <div className="bg-rose-50/50 p-5 rounded-xl border border-rose-200 shadow-xs">
              <span className="flex items-center gap-2 font-bold text-rose-900 mb-3"><XCircle size={16} className="text-rose-500" /> Requirements Contested by Insurer</span>
              <ul className="list-disc pl-5 text-rose-800 space-y-1">
                {data.denial_analysis?.missing_requirements?.map((req, i) => <li key={i}>{req}</li>)}
                {(!data.denial_analysis?.missing_requirements || data.denial_analysis.missing_requirements.length === 0) && <li>None explicitly identified</li>}
              </ul>
            </div>
            <div className="bg-indigo-50/50 p-5 rounded-xl border border-indigo-200 shadow-xs">
              <span className="flex items-center gap-2 font-bold text-indigo-900 mb-3"><Sparkles size={16} className="text-indigo-500" /> Strategy / Evidence Sources</span>
              <ul className="list-disc pl-5 text-indigo-800 space-y-1">
                {data.denial_analysis?.suggested_evidence_sources?.map((req, i) => <li key={i}>{req}</li>)}
                {(!data.denial_analysis?.suggested_evidence_sources || data.denial_analysis.suggested_evidence_sources.length === 0) && <li>No specific strategy identified</li>}
              </ul>
            </div>
          </div>
        </div>

        {/* Supplemental Physical PDF Documents for Appeal */}
        <div className="max-w-4xl mx-auto mb-8">
          <div className="flex items-center justify-between mb-4 border-b border-slate-200 pb-2">
            <h3 className="text-[11px] font-bold text-slate-400 uppercase tracking-wider flex items-center gap-2">
              <Paperclip size={14} /> Supplemental Documents for Insurer (No Agent Validation Required)
            </h3>
            <div className="flex items-center gap-2">
              <input
                type="file"
                ref={fileInputRef}
                onChange={handleUploadSupplementalDoc}
                accept=".pdf,.docx,.txt"
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={uploadingDoc || data.appeal_status === 'SUBMITTED'}
                className="inline-flex items-center gap-1.5 text-xs font-bold text-amber-700 hover:text-amber-800 bg-amber-50 hover:bg-amber-100 px-3 py-1.5 rounded-lg transition-colors border border-amber-200 cursor-pointer disabled:opacity-50"
              >
                <Plus size={14} /> {uploadingDoc ? "Uploading..." : "Attach Supplemental PDF"}
              </button>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-sm">
            <div className="p-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
              <div className="text-sm font-medium text-slate-700">
                Documents queued to be transmitted with this appeal package:
              </div>
              <div className="text-xs font-bold bg-amber-100 text-amber-800 px-2.5 py-0.5 rounded-full">
                {caseDocs.length} files attached
              </div>
            </div>
            <div className="divide-y divide-slate-200">
              {caseDocs.length > 0 ? (
                caseDocs.map((doc, idx) => (
                  <div key={idx} className="p-4 flex items-center justify-between hover:bg-slate-50 transition-colors">
                    <div className="flex items-center gap-3">
                      <div className="bg-amber-100 p-2 rounded-lg text-amber-700">
                        <FileText size={16} />
                      </div>
                      <div>
                        <div className="text-sm font-bold text-slate-800">{doc.filename}</div>
                        <div className="text-[11px] text-slate-500 mt-0.5">
                          Supplemental physical document for insurer review — <span className="font-semibold text-slate-700">{doc.doc_type}</span>
                        </div>
                      </div>
                    </div>
                    <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">
                      <CheckCircle size={14} className="text-emerald-500" /> Attached to Appeal
                    </span>
                  </div>
                ))
              ) : (
                <div className="p-6 text-center text-sm text-slate-500">
                  No supplemental documents attached yet. Click &quot;Attach Supplemental PDF&quot; to provide the document requested by the insurer.
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="mb-6">
          <div className="flex items-center justify-between mb-4 border-b border-slate-200 pb-2">
            <h3 className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Generated Appeal Letter</h3>
            <span className="flex items-center gap-1.5 text-[10px] font-bold text-blue-600 uppercase tracking-wider bg-blue-50 px-2 py-0.5 rounded border border-blue-100">
              <FileSignature size={12} /> Ready for Signature
            </span>
          </div>

          {isEditing ? (
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-6 max-w-4xl mx-auto mb-6 space-y-4 shadow-sm">
              <div className="text-sm font-bold text-slate-700 border-b border-slate-200 pb-2">Edit Appeal Letter Content</div>
              <textarea
                className="w-full bg-white border border-slate-200 rounded-lg p-4 text-sm font-serif leading-relaxed focus:border-blue-500 focus:ring-1 focus:ring-blue-500 min-h-[220px]"
                value={editContent}
                onChange={e => setEditContent(e.target.value)}
              />
              <div className="flex gap-3 justify-end">
                <button
                  onClick={() => {
                    setIsEditing(false);
                    setEditContent(data.appeal_draft?.content || "");
                  }}
                  className="px-4 py-2 text-sm font-bold text-slate-600 hover:bg-slate-200 rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  onClick={() => handleReviewClick('EDIT')}
                  disabled={submitting}
                  className="px-5 py-2 text-sm font-bold text-white bg-blue-600 hover:bg-blue-700 rounded-lg shadow-sm cursor-pointer"
                >
                  {submitting ? 'Saving...' : 'Save Appeal Edits'}
                </button>
              </div>
            </div>
          ) : (
            <div className="bg-slate-50/50 border border-slate-200 rounded-xl p-8 font-serif text-[15px] leading-relaxed text-slate-800 shadow-inner max-w-4xl mx-auto">
              {data.appeal_draft?.content ? (
                <MarkdownRenderer content={data.appeal_draft.content} />
              ) : (
                <p className="text-slate-500 italic">No draft content generated.</p>
              )}
            </div>
          )}
        </div>

        {/* Banner when Appeal was Overturned & Approved by Payer */}
        {caseSummary?.insurer?.decision === 'APPROVED' ? (
          <div className="border border-emerald-300 bg-emerald-50 rounded-xl p-6 mt-8 max-w-4xl mx-auto shadow-sm flex items-start gap-4">
            <CheckCircle className="text-emerald-600 shrink-0 mt-0.5" size={24} />
            <div className="flex-1">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <h4 className="font-bold text-emerald-950 text-base flex items-center gap-2">
                  Appeal Granted — Overturned to Approved by Insurer
                </h4>
                <span className="text-xs font-bold px-3 py-1 rounded-full bg-emerald-600 text-white shadow-2xs">
                  PAYER APPROVED
                </span>
              </div>
              <p className="text-sm text-emerald-800 mt-1">
                The insurer accepted this clinical appeal package and overturned the initial denial to <strong>Approved</strong>.
                {caseSummary.insurer.authorization_number && (
                  <span className="ml-2 inline-flex items-center px-2.5 py-0.5 rounded bg-white border border-emerald-300 font-mono text-xs font-bold text-emerald-950">
                    Authorization #{caseSummary.insurer.authorization_number}
                  </span>
                )}
                {displaySubmissionId && (
                  <span className="ml-2 inline-flex items-center px-2.5 py-0.5 rounded bg-white border border-emerald-200 font-mono text-xs font-medium text-slate-600">
                    Appeal Submission ID: {displaySubmissionId}
                  </span>
                )}
              </p>
            </div>
          </div>
        ) : (data.appeal_status === 'SUBMITTED' || displaySubmissionId) && (
          <div className="border border-emerald-200 bg-emerald-50 rounded-xl p-6 mt-8 max-w-4xl mx-auto shadow-sm flex items-start gap-4">
            <CheckCircle className="text-emerald-600 shrink-0 mt-0.5" size={22} />
            <div className="flex-1">
              <div className="flex items-center justify-between">
                <h4 className="font-bold text-emerald-900 text-base">Appeal Approved &amp; Dispatched to Payer</h4>
                <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200">
                  SUBMITTED
                </span>
              </div>
              <p className="text-sm text-emerald-800 mt-1">
                The formal reconsideration appeal has been transmitted to the insurance payer.
                {displaySubmissionId && (
                  <span className="ml-2 inline-flex items-center px-2.5 py-0.5 rounded bg-white border border-emerald-200 font-mono text-xs font-bold text-emerald-950">
                    Submission ID: {displaySubmissionId}
                  </span>
                )}
              </p>
            </div>
          </div>
        )}

        {currentStage === 'human_appeal_review_gate' && data.appeal_status !== 'SUBMITTED' && (
          <div className="border border-blue-200 bg-blue-50/50 rounded-xl p-6 mt-8 max-w-4xl mx-auto shadow-sm">
            <div className="flex items-start gap-4">
              <div className="bg-white p-2 rounded-full border border-blue-200 shadow-sm shrink-0 mt-1">
                <AlertCircle className="text-blue-600" size={24} />
              </div>
              <div className="flex-1">
                <h4 className="font-bold text-blue-900 text-lg">Human Review Required</h4>
                <p className="text-sm text-blue-800 mt-1 mb-4">Please review the AI-generated appeal letter before submission. You can approve it as-is, edit it, or reject it back to the agent with feedback.</p>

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
                    onClick={() => handleReviewClick('APPROVE')}
                    disabled={submitting}
                    className="flex items-center justify-center gap-2 px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold rounded-lg transition-colors shadow-sm disabled:opacity-50 min-w-[140px] cursor-pointer"
                  >
                    <CheckCircle size={18} /> Approve
                  </button>

                  <button
                    onClick={() => handleReviewClick('REJECT')}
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
