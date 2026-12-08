import { useEffect, useState } from 'react';
import apiClient from '../../api/client';
import type { InsurerDecisionResponse } from '../../types/domain';
import { Building2, Mail, ShieldAlert, RefreshCw } from 'lucide-react';
import { StatusBadge } from '../../components/StatusBadge';
import { ToastNotification, type ToastMessage } from '../../components/ConfirmDialog';

export function InsurerDecisionPanel({
  caseId,
  onUpdate,
  currentStage,
  caseSummary,
  activeTab,
  onNavigateToAppeal
}: {
  caseId: string,
  onUpdate?: () => void,
  currentStage?: string,
  caseSummary?: any,
  activeTab?: string,
  onNavigateToAppeal?: () => void
}) {
  const [data, setData] = useState<InsurerDecisionResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [checkingMailbox, setCheckingMailbox] = useState(false);
  const [toast, setToast] = useState<ToastMessage | null>(null);

  const fetchDecision = (silent = false) => {
    if (!silent) setLoading(true);
    apiClient.get(`/cases/${caseId}/insurer-decision`)
      .then(res => setData(res.data.data))
      .catch(() => setData(null))
      .finally(() => {
        if (!silent) setLoading(false);
      });
  };

  useEffect(() => {
    fetchDecision();
  }, [
    caseId,
    currentStage,
    caseSummary?.insurer?.decision,
    caseSummary?.insurer?.authorization_number,
    caseSummary?.insurer?.is_reconsideration_pending,
    caseSummary?.appeal?.status,
    activeTab
  ]);

  useEffect(() => {
    const isWaiting =
      !data?.status ||
      currentStage === 'wait_for_insurer_gate' ||
      Boolean(caseSummary?.insurer?.is_reconsideration_pending) ||
      !caseSummary?.insurer?.decision;

    if (!isWaiting) return;

    const interval = setInterval(() => {
      if (document.hidden) return;
      apiClient.get(`/cases/${caseId}/insurer-decision`)
        .then(res => {
          const freshData = res.data.data;
          if (freshData && freshData.status && freshData.status !== data?.status) {
            setData(freshData);
            if (onUpdate) onUpdate();
          }
        })
        .catch(() => {});
    }, 10000);

    return () => clearInterval(interval);
  }, [caseId, data?.status, currentStage, caseSummary?.insurer?.is_reconsideration_pending, caseSummary?.insurer?.decision, onUpdate]);

  const handleCheckMailbox = async () => {
    setCheckingMailbox(true);
    try {
      const res = await apiClient.post(`/cases/${caseId}/insurer/check-inbox`);
      const resData = res.data.data;
      const decisionStatus = resData?.decision?.status;
      const hasValidDecision = Boolean(decisionStatus && decisionStatus !== 'UNRECOGNIZED');
      if ((resData?.processed_count || 0) > 0 || hasValidDecision) {
        fetchDecision();
        if (onUpdate) onUpdate();
        setToast({
          type: hasValidDecision ? 'success' : 'info',
          title: hasValidDecision ? `Payer Response: ${decisionStatus}` : 'Mailbox Checked',
          description: res.data.message || 'Decision captured and case updated.'
        });
      } else {
        fetchDecision();
        setToast({
          type: 'info',
          title: 'No New Replies',
          description: res.data.message || 'No new unread payer replies found yet.'
        });
      }
    } catch {
      fetchDecision();
    } finally {
      setCheckingMailbox(false);
    }
  };

  if (loading && !data && !caseSummary?.insurer?.decision) return null;

  const isReconsiderationWaiting = Boolean(
    (currentStage === 'wait_for_insurer_gate' && (caseSummary?.appeal?.status === 'SUBMITTED' || (caseSummary?.appeal?.cycle_count || 0) > 0)) ||
    caseSummary?.insurer?.is_reconsideration_pending
  );

  const hasDecision = Boolean(data?.status || caseSummary?.insurer?.decision);
  if (!hasDecision || currentStage === 'wait_for_insurer_gate' || isReconsiderationWaiting) {
    const prevDenialReason = caseSummary?.insurer?.previous_denial_reason || data?.denial_reason;
    const prevDenialCode = caseSummary?.insurer?.previous_denial_code || data?.denial_code;
    const submissionRef = caseSummary?.appeal?.submission_id;

    return (
      <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
        <ToastNotification toast={toast} onClose={() => setToast(null)} />
        <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
          <div className="flex items-center gap-2.5 text-slate-800 font-bold text-sm">
            <Building2 size={18} className={isReconsiderationWaiting ? 'text-amber-600' : 'text-slate-600'} />
            Payer Decision
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleCheckMailbox}
              disabled={checkingMailbox}
              className="inline-flex items-center gap-1.5 px-3 py-1 bg-white hover:bg-slate-100 text-slate-700 font-semibold rounded-lg border border-slate-200 text-xs cursor-pointer disabled:opacity-50"
            >
              <RefreshCw size={12} className={checkingMailbox ? 'animate-spin text-blue-600' : ''} />
              {checkingMailbox ? 'Checking...' : 'Check Inbox Now'}
            </button>
            <StatusBadge status={isReconsiderationWaiting ? 'APPEAL_SUBMITTED' : 'WAITING_FOR_INSURER'} size="sm" />
          </div>
        </div>

        <div className="p-6 space-y-4">
          <div className="flex items-start gap-3 text-xs text-slate-600">
            <Mail size={18} className="text-blue-600 shrink-0 mt-0.5" />
            <div>
              <div className="font-bold text-slate-800 text-sm">
                {isReconsiderationWaiting ? 'Awaiting Payer Reconsideration on Appeal' : 'Awaiting Payer Response'}
              </div>
              <p className="mt-1 leading-relaxed">
                {data?.status === 'UNRECOGNIZED'
                  ? 'A reply email was received, but the decision text could not be clearly parsed (e.g., typo or missing keyword). Reply with Approved or Denied and click Check Inbox Now.'
                  : isReconsiderationWaiting
                    ? 'Your appeal and supplemental documents were sent to the payer. Updates appear automatically when the payer replies.'
                    : 'The authorization request was sent by email. Updates appear automatically when the payer replies.'}
              </p>
            </div>
          </div>

          {isReconsiderationWaiting && (prevDenialReason || prevDenialCode || submissionRef) && (
            <table className="w-full text-left text-xs border border-slate-200 rounded-lg overflow-hidden">
              <thead className="bg-slate-50 text-[10px] uppercase tracking-wider text-slate-500 font-bold border-b border-slate-200">
                <tr>
                  <th className="px-4 py-2">Prior Outcome</th>
                  <th className="px-4 py-2">Denial Code</th>
                  <th className="px-4 py-2">Appeal Ref</th>
                  <th className="px-4 py-2">Prior Reason</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td className="px-4 py-2.5 font-bold text-rose-700">Denied</td>
                  <td className="px-4 py-2.5 font-mono text-slate-700">{prevDenialCode || '—'}</td>
                  <td className="px-4 py-2.5 font-mono text-emerald-700">{submissionRef || '—'}</td>
                  <td className="px-4 py-2.5 text-slate-600">{prevDenialReason || '—'}</td>
                </tr>
              </tbody>
            </table>
          )}
        </div>
      </div>
    );
  }

  const effectiveStatus = (caseSummary?.insurer?.decision && caseSummary.insurer.decision !== data?.status)
    ? caseSummary.insurer.decision
    : (data?.status || caseSummary?.insurer?.decision || 'PENDING');

  const isApproved = effectiveStatus === 'APPROVED';
  const isDenied = effectiveStatus === 'DENIED';
  const effectiveDenialCode = isApproved ? null : (data?.denial_code || caseSummary?.insurer?.denial_code);
  const effectiveDenialReason = isApproved ? null : (data?.denial_reason || caseSummary?.insurer?.denial_reason);
  const decisionDate = data?.decision_date || caseSummary?.insurer?.decision_date || null;

  return (
    <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
      <ToastNotification toast={toast} onClose={() => setToast(null)} />

      {/* Slim Header */}
      <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
        <div className="flex items-center gap-2.5 text-slate-800 font-bold text-sm">
          <Building2 size={18} className="text-slate-600" />
          Payer Decision
        </div>
        <div className="flex items-center gap-2">
          {isDenied && onNavigateToAppeal && (
            <button
              type="button"
              onClick={onNavigateToAppeal}
              className="px-3 py-1 bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs rounded-lg shadow-2xs inline-flex items-center gap-1.5 cursor-pointer"
            >
              <ShieldAlert size={13} /> Open Appeal &rarr;
            </button>
          )}
          <StatusBadge status={effectiveStatus} size="sm" />
        </div>
      </div>

      {/* Compact Decision Summary Table */}
      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-50/70 text-[11px] font-bold uppercase tracking-wider text-slate-500 border-b border-slate-200">
            <tr>
              <th className="px-5 py-2.5 w-36">Outcome</th>
              {!isApproved && <th className="px-4 py-2.5 w-52">Denial Code</th>}
              <th className="px-4 py-2.5 w-36">Decision Date</th>
              <th className="px-5 py-2.5">Details</th>
            </tr>
          </thead>
          <tbody>
            <tr className="align-top">
              <td className="px-5 py-3.5">
                <StatusBadge status={effectiveStatus} size="sm" />
              </td>
              {!isApproved && (
                <td className="px-4 py-3.5">
                  {effectiveDenialCode ? (
                    <span className="font-mono font-bold text-rose-800 bg-rose-50 px-2 py-0.5 rounded border border-rose-200">
                      {effectiveDenialCode}
                    </span>
                  ) : (
                    <span className="text-slate-400">&mdash;</span>
                  )}
                </td>
              )}
              <td className="px-4 py-3.5 text-slate-700 font-medium">{decisionDate || '—'}</td>
              <td className="px-5 py-3.5 text-slate-700 leading-relaxed">
                {effectiveDenialReason || (isApproved ? 'Prior authorization approved by payer.' : '—')}
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  );
}
