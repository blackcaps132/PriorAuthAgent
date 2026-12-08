import { useEffect, useState, useRef } from 'react';
import apiClient, { getApiErrorMessage } from '../../api/client';
import type { AppealResponse, DocumentResponse, CaseSummary } from '../../types/domain';
import { CheckCircle, Paperclip, FileText, Plus, Eye, Printer, Scale } from 'lucide-react';
import { StatusBadge } from '../../components/StatusBadge';
import { ToastNotification, type ToastMessage } from '../../components/ConfirmDialog';
import { DocumentViewerModal, type ViewableDocument } from '../../components/DocumentViewerModal';
import { MarkdownRenderer } from '../../components/MarkdownRenderer';
import { ReviewActionBar } from './ReviewActionBar';

export function AppealPanel({ caseId, onUpdate, currentStage, caseSummary }: { caseId: string, onUpdate: () => void, currentStage: string, caseSummary?: CaseSummary }) {
  const [data, setData] = useState<AppealResponse | null>(null);
  const [caseDocs, setCaseDocs] = useState<DocumentResponse[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [uploadingDoc, setUploadingDoc] = useState(false);
  const [comment, setComment] = useState('');
  const [validationError, setValidationError] = useState<string | null>(null);
  const [isEditing, setIsEditing] = useState(false);
  const [editContent, setEditContent] = useState('');
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const [submittedId, setSubmittedId] = useState<string | null>(null);
  const [viewerDoc, setViewerDoc] = useState<ViewableDocument | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const fetchAppeal = () => {
    setLoading(true);
    apiClient.get(`/cases/${caseId}/appeal`)
      .then(res => {
        const appealData = res.data.data;
        setData(appealData);
        setEditContent(appealData?.appeal_draft?.content || '');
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
        title: 'Supplemental Document Attached',
        subtitle: `${file.name} attached and ready to send with this appeal.`,
      });
      fetchDocs();
      fetchAppeal();
    } catch (err: any) {
      setToast({
        type: 'error',
        title: 'Upload Failed',
        subtitle: getApiErrorMessage(err, 'Could not upload supplemental document.'),
      });
    } finally {
      setUploadingDoc(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const executeReview = async (action: 'APPROVE' | 'REJECT' | 'EDIT') => {
    setSubmitting(true);
    setValidationError(null);
    try {
      const payload: any = {
        action,
        reviewer_id: 'USER-001',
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
          title: 'Appeal Updated',
          subtitle: 'Your edits to the appeal letter have been saved.',
        });
      } else if (action === 'APPROVE') {
        const res = await apiClient.post(`/cases/${caseId}/appeal/submit`);
        const aplId = res.data?.data?.appeal_submission_id || `APL-${caseId}`;
        setSubmittedId(aplId);
        setToast({
          type: 'success',
          title: 'Appeal Approved & Sent to Payer',
          subtitle: 'The appeal has been sent to the payer for reconsideration.',
          badge: `Submission ID: ${aplId}`,
        });
      } else if (action === 'REJECT') {
        setToast({
          type: 'info',
          title: 'Returned for Revision',
          subtitle: 'Regenerating the appeal letter based on your feedback.',
        });
      }
      fetchAppeal();
      onUpdate();
    } catch (err: any) {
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
      setValidationError('Please enter feedback before requesting a revision.');
      return;
    }
    setValidationError(null);
    executeReview(action);
  };

  if (loading) return null;
  if (!data) return null;

  const displaySubmissionId = submittedId || data.appeal_submission_id;
  const contested = data.denial_analysis?.missing_requirements || [];
  const strategies = data.denial_analysis?.suggested_evidence_sources || [];

  return (
    <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden print:p-0 print:border-none print:shadow-none print:bg-white">
      <ToastNotification toast={toast} onClose={() => setToast(null)} />
      <DocumentViewerModal document={viewerDoc} onClose={() => setViewerDoc(null)} />

      {/* Slim Header */}
      <div className="px-5 py-3.5 border-b border-amber-200 bg-amber-50/50 flex items-center justify-between gap-3 no-print">
        <div className="flex items-center gap-2.5">
          <Scale size={18} className="text-amber-600" />
          <span className="font-bold text-sm text-amber-950">Appeal</span>
          <span className="text-[11px] font-semibold text-slate-600 bg-white px-2 py-0.5 rounded border border-slate-200">
            Rev {data.appeal_revision}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:text-slate-900 bg-white hover:bg-slate-100 border border-slate-200 rounded-lg transition-colors cursor-pointer"
            title="Download or print appeal letter as PDF"
          >
            <Printer size={13} className="text-slate-500" />
            <span>Download / Print Letter</span>
          </button>
          {caseSummary?.insurer?.decision === 'APPROVED' ? (
            <StatusBadge status="APPROVED" size="sm" />
          ) : (
            <StatusBadge status={data.appeal_status} size="sm" />
          )}
        </div>
      </div>

      {/* Status Strip if Overturned or Submitted */}
      {caseSummary?.insurer?.decision === 'APPROVED' ? (
        <div className="px-5 py-2.5 bg-emerald-50 border-b border-emerald-200 flex flex-wrap items-center justify-between gap-2 text-xs text-emerald-900 no-print">
          <span className="inline-flex items-center gap-1.5 font-semibold">
            <CheckCircle size={14} className="text-emerald-600" />
            Appeal granted — payer overturned denial to Approved.
          </span>
          {displaySubmissionId && <span className="font-mono font-bold text-slate-600">{displaySubmissionId}</span>}
        </div>
      ) : (data.appeal_status === 'SUBMITTED' || displaySubmissionId) && (
        <div className="px-5 py-2.5 bg-emerald-50 border-b border-emerald-200 flex items-center justify-between text-xs text-emerald-900 no-print">
          <span className="inline-flex items-center gap-1.5 font-semibold">
            <CheckCircle size={14} className="text-emerald-600" />
            Appeal approved and sent to payer for reconsideration.
          </span>
          {displaySubmissionId && <span className="font-mono font-bold">{displaySubmissionId}</span>}
        </div>
      )}

      {/* Compact 2-Column Denial Analysis Table */}
      {(contested.length > 0 || strategies.length > 0) && (
        <div className="border-b border-slate-200 overflow-x-auto no-print">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50/70 text-[11px] font-bold uppercase tracking-wider text-slate-500 border-b border-slate-200">
              <tr>
                <th className="px-5 py-2.5 w-1/2">Contested Requirements</th>
                <th className="px-5 py-2.5 w-1/2">Recommended Evidence &amp; Strategy</th>
              </tr>
            </thead>
            <tbody>
              <tr className="align-top">
                <td className="px-5 py-3 text-rose-800 border-r border-slate-100">
                  {contested.length > 0 ? (
                    <ul className="list-disc pl-4 space-y-1">
                      {contested.map((req, i) => <li key={i}>{req}</li>)}
                    </ul>
                  ) : (
                    <span className="text-slate-400">None specified</span>
                  )}
                </td>
                <td className="px-5 py-3 text-slate-700">
                  {strategies.length > 0 ? (
                    <ul className="list-disc pl-4 space-y-1">
                      {strategies.map((s, i) => <li key={i}>{s}</li>)}
                    </ul>
                  ) : (
                    <span className="text-slate-400">Standard reconsideration</span>
                  )}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      )}

      {/* Appeal Letter Body or Editor */}
      <div className="p-6 print:p-0">
        {isEditing ? (
          <div className="space-y-3 max-w-4xl mx-auto">
            <div className="text-xs font-bold text-slate-500 uppercase tracking-wider">Edit Appeal Letter</div>
            <textarea
              className="w-full bg-white border border-slate-300 rounded-lg p-4 text-sm font-serif leading-relaxed focus:border-blue-500 focus:ring-1 focus:ring-blue-500 min-h-[220px]"
              value={editContent}
              onChange={e => setEditContent(e.target.value)}
            />
            <div className="flex gap-2 justify-end">
              <button
                onClick={() => {
                  setIsEditing(false);
                  setEditContent(data.appeal_draft?.content || '');
                }}
                className="px-3.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-lg cursor-pointer"
              >
                Cancel
              </button>
              <button
                onClick={() => handleReviewClick('EDIT')}
                disabled={submitting}
                className="px-4 py-1.5 text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 rounded-lg shadow-xs cursor-pointer"
              >
                {submitting ? 'Saving...' : 'Save Appeal Edits'}
              </button>
            </div>
          </div>
        ) : (
          <div className="bg-slate-50/40 border border-slate-200 rounded-lg p-6 font-serif text-[14px] leading-relaxed text-slate-800 max-w-4xl mx-auto print:p-0 print:m-0 print:max-w-none print:w-full print:border-none print:bg-white print:text-black print:text-[13px]">
            {data.appeal_draft?.content ? (
              <MarkdownRenderer content={data.appeal_draft.content} />
            ) : (
              <p className="text-slate-500 italic">No appeal draft generated.</p>
            )}
          </div>
        )}
      </div>

      {/* Compact Supplemental Attachments Table */}
      <div className="border-t border-slate-200 no-print">
        <div className="px-5 py-2.5 bg-slate-50/70 border-b border-slate-200 flex items-center justify-between">
          <span className="text-xs font-bold text-slate-600 inline-flex items-center gap-1.5">
            <Paperclip size={13} /> Attached Documents ({caseDocs.length})
          </span>
          <div>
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
              className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700 hover:text-amber-800 disabled:opacity-40 cursor-pointer"
            >
              <Plus size={13} /> {uploadingDoc ? 'Uploading...' : 'Attach Supplemental File'}
            </button>
          </div>
        </div>
        {caseDocs.length > 0 ? (
          <table className="w-full text-left text-xs">
            <tbody className="divide-y divide-slate-100">
              {caseDocs.map((doc, idx) => (
                <tr key={idx} className="hover:bg-slate-50/60">
                  <td className="px-5 py-2.5 font-medium text-slate-800 flex items-center gap-2">
                    <FileText size={13} className="text-amber-600 shrink-0" />
                    <span>{doc.filename}</span>
                  </td>
                  <td className="px-4 py-2.5 text-slate-500 w-40">{doc.doc_type}</td>
                  <td className="px-5 py-2.5 text-right w-44">
                    <div className="inline-flex items-center justify-end gap-3">
                      <button
                        type="button"
                        onClick={() => setViewerDoc({ documentId: doc.id, filename: doc.filename })}
                        className="inline-flex items-center gap-1 text-blue-600 hover:text-blue-700 font-semibold cursor-pointer"
                      >
                        <Eye size={12} /> View
                      </button>
                      <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold">
                        <CheckCircle size={12} /> Attached
                      </span>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <div className="px-5 py-3 text-xs text-slate-400">
            No supplemental documents attached yet.
          </div>
        )}
      </div>

      {/* Shared Compact 1-Click Review Bar */}
      {currentStage === 'human_appeal_review_gate' && data.appeal_status !== 'SUBMITTED' && (
        <ReviewActionBar
          title="Review & Send Appeal"
          subtitle="One click approves this appeal letter and sends it with attached documents to the payer."
          approveLabel="Approve & Send Appeal"
          comment={comment}
          onCommentChange={(val) => {
            setComment(val);
            if (validationError) setValidationError(null);
          }}
          validationError={validationError}
          submitting={submitting}
          isEditing={isEditing}
          onApprove={() => handleReviewClick('APPROVE')}
          onReject={() => handleReviewClick('REJECT')}
          onToggleEdit={() => setIsEditing(!isEditing)}
        />
      )}
    </div>
  );
}
