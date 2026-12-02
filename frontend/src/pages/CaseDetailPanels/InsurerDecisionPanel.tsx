import { useEffect, useState } from 'react';
import apiClient from '../../api/client';
import type { InsurerDecisionResponse } from '../../types/domain';
import { Building2, ShieldCheck, ShieldX, Mail, CheckCircle, ShieldAlert, RefreshCw } from 'lucide-react';
import { cn } from '../../components/Layout';
import { StatusBadge } from '../../components/StatusBadge';
import { ToastNotification, type ToastMessage } from '../../components/ConfirmDialog';
import { CopyButton } from '../../components/CopyButton';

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
      .then(res => {
        setData(res.data.data);
      })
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

  // Real-time automatic polling: silently fetch decision while awaiting payer reply
  useEffect(() => {
    const isWaiting = 
      !data?.status || 
      currentStage === "wait_for_insurer_gate" || 
      Boolean(caseSummary?.insurer?.is_reconsideration_pending) ||
      !caseSummary?.insurer?.decision;

    if (!isWaiting) return;

    const interval = setInterval(() => {
      apiClient.get(`/cases/${caseId}/insurer-decision`)
        .then(res => {
          const freshData = res.data.data;
          if (freshData && freshData.status && (freshData.status !== data?.status || freshData.authorization_number !== data?.authorization_number)) {
            setData(freshData);
            if (onUpdate) onUpdate();
          }
        })
        .catch(() => {});
    }, 3600000);

    return () => clearInterval(interval);
  }, [caseId, data?.status, data?.authorization_number, currentStage, caseSummary?.insurer?.is_reconsideration_pending, caseSummary?.insurer?.decision, onUpdate]);

  const handleCheckMailbox = async () => {
    setCheckingMailbox(true);
    try {
      const res = await apiClient.post(`/cases/${caseId}/insurer/check-inbox`);
      const resData = res.data.data;
      if ((resData?.processed_count || 0) > 0 && resData?.decision?.status) {
        fetchDecision();
        if (onUpdate) onUpdate();
        setToast({
          type: 'success',
          title: `Insurer Response Caught: ${resData.decision.status}`,
          description: 'The payer email was parsed and workflow updated automatically.'
        });
      } else {
        setToast({
          type: 'info',
          title: 'Mailbox Inspected',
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
    (currentStage === "wait_for_insurer_gate" && (caseSummary?.appeal?.status === "SUBMITTED" || (caseSummary?.appeal?.cycle_count || 0) > 0)) ||
    caseSummary?.insurer?.is_reconsideration_pending
  );

  // If waiting for decision (either initial packet or appeal reconsideration)
  const hasDecision = Boolean(data?.status || caseSummary?.insurer?.decision);
  if (!hasDecision || currentStage === "wait_for_insurer_gate" || isReconsiderationWaiting) {
    const prevDenialReason = caseSummary?.insurer?.previous_denial_reason || data?.denial_reason;
    const prevDenialCode = caseSummary?.insurer?.previous_denial_code || data?.denial_code;
    const submissionRef = caseSummary?.appeal?.submission_id;

    return (
      <div className="bg-white rounded-xl shadow-sm border border-slate-200 mt-6 overflow-hidden">
        <ToastNotification toast={toast} onClose={() => setToast(null)} />
        <div className="p-5 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
          <div className="flex items-center gap-3 text-slate-800 font-bold tracking-tight">
            <Building2 size={20} className={isReconsiderationWaiting ? "text-amber-600" : "text-slate-600"} />
            INSURER DECISION
          </div>
          <StatusBadge status={isReconsiderationWaiting ? "APPEAL_SUBMITTED" : "PENDING"} size="sm" />
        </div>
        <div className="p-12 text-center flex flex-col items-center">
          <div className={cn(
            "w-16 h-16 border rounded-full flex items-center justify-center mb-4 shadow-sm",
            isReconsiderationWaiting ? "bg-amber-50 border-amber-200 text-amber-600" : "bg-blue-50 border-blue-100 text-blue-600"
          )}>
            <Mail size={32} />
          </div>

          <h3 className="text-lg font-bold text-slate-800 mb-2">
            {isReconsiderationWaiting ? "Awaiting Insurer Reconsideration on Appeal" : "Waiting for Insurer Response"}
          </h3>
          <p className="text-slate-500 max-w-md mb-6 leading-relaxed text-sm">
            {isReconsiderationWaiting 
              ? "Your formal appeal letter and supplemental clinical documents have been transmitted to the payer for reconsideration. The workflow is paused while monitoring for the insurer's updated decision."
              : "The medical necessity packet has been sent via email with raw physical PDF reports attached. The workflow is paused until an email reply is received from the payer."}
          </p>

          {isReconsiderationWaiting && (prevDenialReason || prevDenialCode || submissionRef) && (
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-5 mb-6 text-left max-w-lg w-full shadow-sm">
              <div className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-2">Previous Determination (Under Reconsideration)</div>
              <div className="flex items-center gap-2 mb-2">
                <span className="px-2 py-0.5 rounded text-xs font-bold bg-rose-100 text-rose-800 border border-rose-200">
                  ORIGINAL OUTCOME: DENIED
                </span>
                {prevDenialCode && (
                  <span className="font-mono text-xs text-slate-600 bg-white px-2 py-0.5 rounded border border-slate-200">
                    {prevDenialCode}
                  </span>
                )}
              </div>
              {prevDenialReason && (
                <p className="text-xs text-slate-700 italic bg-white p-3 rounded-lg border border-slate-200 leading-relaxed mb-3">
                  &ldquo;{prevDenialReason}&rdquo;
                </p>
              )}
              {submissionRef && (
                <div className="text-[11px] text-emerald-700 font-semibold pt-2 border-t border-slate-200 flex items-center gap-1.5">
                  <CheckCircle size={13} className="text-emerald-600" />
                  Reconsideration Package Dispatched &bull; <span className="font-mono">{submissionRef}</span>
                </div>
              )}
            </div>
          )}

          <div className="bg-blue-50/60 border border-blue-200 text-blue-900 rounded-xl p-4 max-w-lg text-xs leading-relaxed text-left flex items-start gap-3 shadow-xs">
            <Mail size={18} className="text-blue-600 shrink-0 mt-0.5" />
            <div className="flex-1">
              <div>
                <span className="font-bold">Live Mailbox Listener Active:</span> Reply to the email thread in your inbox with <span className="font-mono font-bold text-emerald-800">&quot;APPROVED&quot;</span> or <span className="font-mono font-bold text-rose-800">&quot;DENIED&quot;</span>. The system detects responses automatically in real time without refreshing.
              </div>
              <div className="mt-2.5 flex items-center justify-between flex-wrap gap-2 pt-2 border-t border-blue-200/60">
                <button
                  type="button"
                  onClick={handleCheckMailbox}
                  disabled={checkingMailbox}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white hover:bg-blue-50 text-blue-700 font-semibold rounded-md border border-blue-300 text-[11px] shadow-2xs transition-colors cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw size={12} className={checkingMailbox ? "animate-spin text-blue-600" : "text-blue-600"} />
                  {checkingMailbox ? "Checking Mailbox..." : "Check Mailbox Now"}
                </button>
                <div className="flex items-center gap-1.5 text-[10px] text-blue-700 font-medium">
                  <span className="relative flex h-2 w-2">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-blue-400 opacity-75"></span>
                    <span className="relative inline-flex rounded-full h-2 w-2 bg-blue-500"></span>
                  </span>
                  Auto-checking every 1 hour
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // Synchronize effective decision details dynamically
  const effectiveStatus = (caseSummary?.insurer?.decision && caseSummary.insurer.decision !== data?.status)
    ? caseSummary.insurer.decision
    : (data?.status || caseSummary?.insurer?.decision || 'PENDING');

  const isApproved = effectiveStatus === 'APPROVED';
  const isDenied = effectiveStatus === 'DENIED';

  const effectiveAuthNumber = isApproved
    ? (caseSummary?.insurer?.authorization_number || data?.authorization_number)
    : data?.authorization_number;

  const effectiveDenialCode = isApproved
    ? null
    : (data?.denial_code || caseSummary?.insurer?.denial_code);

  const effectiveDenialReason = isApproved
    ? null
    : (data?.denial_reason || caseSummary?.insurer?.denial_reason);

  const decisionDate = data?.decision_date || caseSummary?.insurer?.decision_date || null;

  return (
    <div className="bg-white rounded-xl shadow-sm border border-slate-200 mt-6 overflow-hidden">
      <ToastNotification toast={toast} onClose={() => setToast(null)} />
      <div className="p-5 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
        <div className="flex items-center gap-3 text-slate-800 font-bold tracking-tight">
          <Building2 size={20} className="text-slate-600" />
          INSURER DECISION
        </div>
        <StatusBadge status={effectiveStatus} size="sm" />
      </div>

      <div className="p-6">
        <div className="flex items-center gap-5 mb-8 bg-slate-50 border border-slate-200 rounded-xl p-6 shadow-xs">
          <div className={cn(
            "w-16 h-16 rounded-full flex items-center justify-center border-4 shadow-sm shrink-0",
            isApproved ? "bg-emerald-50 border-emerald-100 text-emerald-600" : isDenied ? "bg-rose-50 border-rose-100 text-rose-600" : "bg-slate-50 border-slate-100 text-slate-600"
          )}>
            {isApproved ? <ShieldCheck size={32} /> : isDenied ? <ShieldX size={32} /> : <Building2 size={32} />}
          </div>
          <div>
            <h4 className="text-[11px] font-bold text-slate-400 uppercase tracking-wider mb-1">Final Authorization Status</h4>
            <div className={cn(
              "text-3xl font-black tracking-tight",
              isApproved ? "text-emerald-700" : isDenied ? "text-rose-700" : "text-slate-700"
            )}>
              {effectiveStatus}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-6 bg-white p-6 rounded-xl border border-slate-200 shadow-sm text-sm">
          {effectiveAuthNumber && (
            <div>
              <div className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1.5">Authorization Number</div>
              <div className="flex items-center gap-2 flex-wrap">
                <div className="text-slate-900 font-bold text-lg font-mono bg-slate-50 px-3 py-1.5 rounded border border-slate-200 inline-block shadow-2xs">
                  {effectiveAuthNumber}
                </div>
                <CopyButton text={effectiveAuthNumber} label="Copy Auth #" variant="button" size="sm" />
              </div>
            </div>
          )}
          {decisionDate && (
            <div>
              <div className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1.5">Decision Date</div>
              <div className="text-slate-900 font-medium">{decisionDate}</div>
            </div>
          )}
          {effectiveDenialCode && (
            <div>
              <div className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1.5">Denial Code</div>
              <div className="text-rose-900 font-bold font-mono bg-rose-50 px-2 py-1 rounded border border-rose-200 inline-block">
                {effectiveDenialCode}
              </div>
            </div>
          )}
          {effectiveDenialReason && (
            <div className="col-span-1 md:col-span-2 mt-2 pt-4 border-t border-slate-200">
              <div className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-2">Denial Reason</div>
              <div className="text-slate-800 bg-rose-50/50 p-4 rounded-xl border border-rose-200 leading-relaxed shadow-xs">
                {effectiveDenialReason}
              </div>
            </div>
          )}

          {isDenied && (
            <div className="col-span-1 md:col-span-2 mt-4 p-5 rounded-xl bg-rose-50 border border-rose-200/90 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <div className="text-xs font-bold text-rose-800 uppercase tracking-wider flex items-center gap-1.5">
                  <ShieldAlert size={16} /> Clinical Next-Action Required
                </div>
                <p className="text-xs text-rose-700 mt-1 max-w-lg leading-relaxed">
                  The payer has denied this authorization. The AI Appeal Agent has synthesized evidence-based arguments for formal reconsideration.
                </p>
              </div>
              {onNavigateToAppeal && (
                <button
                  type="button"
                  onClick={onNavigateToAppeal}
                  className="px-4 py-2.5 bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs uppercase tracking-wider rounded-lg shadow-sm transition-colors flex items-center gap-2 shrink-0 cursor-pointer"
                >
                  <ShieldAlert size={14} /> Proceed to Clinical Appeal &rarr;
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
