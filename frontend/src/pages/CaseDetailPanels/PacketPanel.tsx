import { useEffect, useState, useRef } from 'react';
import apiClient, { getApiErrorMessage } from '../../api/client';
import type { PacketResponse, DocumentResponse } from '../../types/domain';
import { CheckCircle, Paperclip, FileText, Send, Plus, Eye, Printer } from 'lucide-react';
import { StatusBadge } from '../../components/StatusBadge';
import { ToastNotification, type ToastMessage } from '../../components/ConfirmDialog';
import { DocumentViewerModal, type ViewableDocument } from '../../components/DocumentViewerModal';
import { formatEvidenceSource } from '../../utils/evidenceFormatter';
import { ReviewActionBar } from './ReviewActionBar';

export function PacketPanel({ caseId, onUpdate, currentStage }: { caseId: string, onUpdate: () => void, currentStage: string }) {
  const [data, setData] = useState<PacketResponse | null>(null);
  const [caseDocs, setCaseDocs] = useState<DocumentResponse[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [uploadingDoc, setUploadingDoc] = useState(false);
  const [comment, setComment] = useState('');
  const [validationError, setValidationError] = useState<string | null>(null);
  const [isEditing, setIsEditing] = useState(false);
  const [editSections, setEditSections] = useState<Record<string, string>>({});
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const [lastSubmissionId, setLastSubmissionId] = useState<string | null>(null);
  const [viewerDoc, setViewerDoc] = useState<ViewableDocument | null>(null);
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
        title: 'Document Attached',
        subtitle: `${file.name} attached and ready to send with the draft.`,
      });
      fetchDocs();
      fetchPacket();
    } catch (err: any) {
      setToast({
        type: 'error',
        title: 'Upload Failed',
        subtitle: getApiErrorMessage(err, 'Could not upload document.'),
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
      const payload: any = { action, reviewer_id: 'USER-001', comment: comment || undefined };
      if (action === 'EDIT') {
        payload.edited_data = { medical_necessity_letter: editSections };
      }
      await apiClient.post('/cases/' + caseId + '/review', payload);

      if (action === 'EDIT') {
        setIsEditing(false);
        setToast({
          type: 'success',
          title: 'Draft Updated',
          subtitle: 'Your edits to the Medical Necessity Letter have been saved.',
        });
      } else if (action === 'APPROVE') {
        const res = await apiClient.post('/cases/' + caseId + '/submit');
        const subId = res.data?.data?.submission_id || `SUB-${caseId}`;
        setLastSubmissionId(subId);
        setToast({
          type: 'success',
          title: 'Draft Approved & Sent to Payer',
          subtitle: 'The Medical Necessity Letter and attachments have been sent.',
          badge: `Submission ID: ${subId}`,
        });
      } else if (action === 'REJECT') {
        setToast({
          type: 'info',
          title: 'Returned for Revision',
          subtitle: 'Regenerating the draft based on your feedback.',
        });
      }
      fetchPacket();
      onUpdate();
    } catch (err: any) {
      setToast({
        type: 'error',
        title: 'Action Failed',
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

  const executeSubmitToPayer = async () => {
    setSubmitting(true);
    try {
      const res = await apiClient.post('/cases/' + caseId + '/submit');
      const subId = res.data?.data?.submission_id || `SUB-${caseId}`;
      setLastSubmissionId(subId);
      setToast({
        type: 'success',
        title: 'Sent to Payer',
        subtitle: 'The approved letter and supporting documents have been sent.',
        badge: `Submission ID: ${subId}`,
      });
      fetchPacket();
      onUpdate();
    } catch (err: any) {
      setToast({
        type: 'error',
        title: 'Submission Failed',
        subtitle: getApiErrorMessage(err),
      });
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) return <div className="p-8 text-center text-sm text-slate-500 animate-pulse">Loading draft...</div>;
  if (!data) return <div className="p-8 text-center text-sm text-rose-500">Failed to load draft.</div>;

  const isApproved = data.packet_status === 'APPROVED' || data.human_review_status === 'APPROVED';
  const rawLetter = data.medical_necessity_letter || '';
  const cleanLetterBody = isApproved
    ? rawLetter.replace(/^\s*DRAFT\s*—\s*REQUIRES HUMAN REVIEW\s*\n*/i, '').trim()
    : rawLetter;

  const isDispatched = Boolean(
    lastSubmissionId ||
    (currentStage !== 'human_packet_review_gate' && currentStage !== 'human_submission_gate' && data.human_review_status === 'APPROVED')
  );

  const attachedRows = caseDocs.length > 0
    ? caseDocs.map((doc) => ({ id: doc.id, name: doc.filename, type: doc.doc_type }))
    : (data.supporting_evidence || []).map((doc) => ({
        id: doc.document_id,
        name: formatEvidenceSource(doc.document_id, doc.document_type).label,
        type: doc.document_type,
      }));

  return (
    <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden print:p-0 print:border-none print:shadow-none print:bg-white">
      <ToastNotification toast={toast} onClose={() => setToast(null)} />
      <DocumentViewerModal document={viewerDoc} onClose={() => setViewerDoc(null)} />

      {/* Slim Header */}
      <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex items-center justify-between gap-3 no-print">
        <div className="flex items-center gap-2.5">
          <FileText size={18} className="text-blue-600" />
          <span className="font-bold text-sm text-slate-800">Draft</span>
          <span className="text-xs text-slate-400">Medical Necessity Letter &amp; Attachments</span>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:text-slate-900 bg-white hover:bg-slate-100 border border-slate-200 rounded-lg transition-colors cursor-pointer"
            title="Download or print letter as PDF"
          >
            <Printer size={13} className="text-slate-500" />
            <span>Download / Print Letter</span>
          </button>
          <StatusBadge status={isDispatched ? 'SUBMITTED' : isApproved ? 'APPROVED' : data.packet_status} size="sm" />
        </div>
      </div>

      {/* Inline Dispatched Strip */}
      {isDispatched && (
        <div className="px-5 py-2.5 bg-emerald-50 border-b border-emerald-200 flex items-center justify-between text-xs text-emerald-900 no-print">
          <span className="inline-flex items-center gap-1.5 font-semibold">
            <CheckCircle size={14} className="text-emerald-600" />
            Draft approved and sent to payer.
          </span>
          {lastSubmissionId && <span className="font-mono font-bold">{lastSubmissionId}</span>}
        </div>
      )}

      {/* Letter Body or Editor */}
      <div className="p-6 print:p-0">
        {isEditing ? (
          <div className="space-y-4 max-w-4xl mx-auto no-print">
            <div className="text-xs font-bold text-slate-500 uppercase tracking-wider">Edit Medical Necessity Letter</div>
            {Object.keys(editSections).filter(k => k !== 'warning_label').map(key => (
              <div key={key}>
                <label className="block text-xs font-semibold text-slate-600 capitalize mb-1">{key.replace(/_/g, ' ')}</label>
                <textarea
                  className="w-full bg-white border border-slate-300 rounded-lg p-3 text-sm focus:border-blue-500 focus:ring-1 focus:ring-blue-500 min-h-[90px]"
                  value={editSections[key]}
                  onChange={e => setEditSections(prev => ({ ...prev, [key]: e.target.value }))}
                />
              </div>
            ))}
            <div className="flex gap-2 justify-end">
              <button
                onClick={() => { setIsEditing(false); setEditSections(data.medical_necessity_letter_sections || {}); }}
                className="px-3.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-lg cursor-pointer"
              >
                Cancel
              </button>
              <button
                onClick={() => handleReviewClick('EDIT')}
                disabled={submitting}
                className="px-4 py-1.5 text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 rounded-lg shadow-xs cursor-pointer"
              >
                {submitting ? 'Saving...' : 'Save Edits'}
              </button>
            </div>
          </div>
        ) : (
          <div className="printable-document bg-slate-50/40 border border-slate-200 rounded-lg p-6 font-serif text-[14px] leading-relaxed whitespace-pre-wrap text-slate-800 max-w-4xl mx-auto print:p-0 print:m-0 print:max-w-none print:w-full print:border-none print:bg-white print:text-black print:text-[13px]">
            <div className="hidden print:block mb-6 pb-4 border-b-2 border-slate-800">
              <div className="flex justify-between items-start">
                <div>
                  <h1 className="text-lg font-bold uppercase tracking-wide text-slate-900">
                    {isApproved ? 'Prior Authorization Medical Necessity Statement' : 'Prior Authorization Medical Necessity Draft'}
                  </h1>
                  <p className="text-xs text-slate-600 mt-0.5">MetroHealth Medical Center &bull; Utilization Review</p>
                </div>
                <div className="text-right text-xs text-slate-700">
                  <p className="font-mono font-bold text-slate-900">Case ID: {caseId}</p>
                  <p className="mt-0.5">Date: {new Date().toLocaleDateString()}</p>
                </div>
              </div>
            </div>

            {cleanLetterBody || 'No letter content was generated.'}

            <div className="hidden print:block mt-10 pt-6 border-t border-slate-400 text-xs text-slate-800 break-inside-avoid">
              <div className="flex justify-between items-end">
                <div>
                  <p className="font-semibold text-slate-900">Attending Physician / Reviewer Attestation:</p>
                  <p className="text-[11px] text-slate-600 mt-0.5">I certify that the requested procedure is medically necessary based on current clinical documentation.</p>
                  <div className="mt-8 border-b border-slate-700 w-64" />
                  <p className="text-[10px] text-slate-500 mt-1">Physician Signature &amp; Date</p>
                </div>
                <div className="text-right">
                  <p className="font-mono font-bold text-slate-900">NPI: 1948201847</p>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Compact Attachments Table */}
      <div className="border-t border-slate-200 print:mt-6 print:break-before-page">
        <div className="px-5 py-2.5 bg-slate-50/70 border-b border-slate-200 flex items-center justify-between">
          <span className="text-xs font-bold text-slate-600 inline-flex items-center gap-1.5">
            <Paperclip size={13} /> Attached Documents ({attachedRows.length})
          </span>
          <div className="no-print">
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
              disabled={uploadingDoc || (currentStage !== 'human_packet_review_gate' && currentStage !== 'human_submission_gate')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:text-blue-700 disabled:opacity-40 cursor-pointer"
            >
              <Plus size={13} /> {uploadingDoc ? 'Uploading...' : 'Attach File'}
            </button>
          </div>
        </div>

        {attachedRows.length > 0 && (
          <table className="w-full text-left text-xs">
            <tbody className="divide-y divide-slate-100">
              {attachedRows.map((doc, idx) => (
                <tr key={idx} className="hover:bg-slate-50/60">
                  <td className="px-5 py-2.5 font-medium text-slate-800 flex items-center gap-2">
                    <FileText size={13} className="text-blue-500 shrink-0" />
                    <span>{doc.name}</span>
                  </td>
                  <td className="px-4 py-2.5 text-slate-500 w-40">{doc.type}</td>
                  <td className="px-5 py-2.5 text-right w-44">
                    <div className="inline-flex items-center justify-end gap-3">
                      {doc.id && (
                        <button
                          type="button"
                          onClick={() => setViewerDoc({ documentId: doc.id, filename: doc.name })}
                          className="inline-flex items-center gap-1 text-blue-600 hover:text-blue-700 font-semibold no-print cursor-pointer"
                        >
                          <Eye size={12} /> View
                        </button>
                      )}
                      <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold">
                        <CheckCircle size={12} /> Attached
                      </span>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* Legacy fallback if already approved but not yet sent */}
      {currentStage === 'human_submission_gate' && (
        <div className="border-t border-emerald-200 bg-emerald-50/60 px-5 py-3.5 flex items-center justify-between gap-4 no-print">
          <span className="text-xs font-semibold text-emerald-900">Draft approved and ready to transmit to payer.</span>
          <button
            onClick={executeSubmitToPayer}
            disabled={submitting}
            className="inline-flex items-center gap-1.5 px-4 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-lg shadow-xs disabled:opacity-50 cursor-pointer"
          >
            <Send size={13} /> {submitting ? 'Sending...' : 'Send to Payer'}
          </button>
        </div>
      )}

      {/* Shared Compact 1-Click Review Bar */}
      {currentStage === 'human_packet_review_gate' && data.packet_status === 'DRAFT_READY' && (
        <ReviewActionBar
          title="Review & Send Draft"
          subtitle="One click approves this letter and sends it with all attached documents to the payer."
          approveLabel="Approve & Send"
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
