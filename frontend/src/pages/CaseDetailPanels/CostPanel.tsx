import { useEffect, useState } from 'react';
import apiClient, { getApiErrorMessage } from '../../api/client';
import type { CostResponse, CaseSummary } from '../../types/domain';
import { Calculator, CheckCircle, XCircle, Bot, Receipt, Send, Printer, User, Building, ShieldCheck, Lock, Database, Activity } from 'lucide-react';
import { StatusBadge } from '../../components/StatusBadge';
import { ConfirmModal, ToastNotification, type ToastMessage } from '../../components/ConfirmDialog';
import { CopyButton } from '../../components/CopyButton';

export function CostPanel({ caseId, onUpdate, currentStage: _currentStage, caseData }: { caseId: string, onUpdate: () => void, currentStage: string, caseData?: CaseSummary | null }) {
  const [data, setData] = useState<CostResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [confirmModal, setConfirmModal] = useState<null | 'APPROVE' | 'RESEND'>(null);
  const [toast, setToast] = useState<ToastMessage | null>(null);

  const fetchCost = () => {
    apiClient.get(`/cases/${caseId}/cost`)
      .then(res => setData(res.data.data))
      .catch(() => setData(null))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    fetchCost();
  }, [caseId, _currentStage, caseData?.cost?.status]);

  const runEstimate = async () => {
    setSubmitting(true);
    try {
      await apiClient.post(`/cases/${caseId}/cost/run`, {});
      setToast({
        type: 'success',
        title: 'Patient Responsibility Calculated',
        description: 'Good Faith Estimate generated using verified EDI 271 & Fee Schedule data.',
        badge: `Reference: ${caseId}`
      });
      fetchCost();
      onUpdate();
    } catch (err: any) {
      setToast({
        type: 'error',
        title: 'Calculation Failed',
        description: getApiErrorMessage(err)
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleReview = async (action: 'APPROVE' | 'REJECT') => {
    const targetEmail = data?.recipient_email || 'ashish.kumar@maqsoftware.com';
    setSubmitting(true);
    try {
      await apiClient.post(`/cases/${caseId}/cost/review`, {
        action,
        reviewer_id: "USER-001"
      });
      setConfirmModal(null);
      if (action === 'APPROVE') {
        setToast({
          type: 'success',
          title: 'Good Faith Estimate Approved & Dispatched',
          description: `Formatted patient cost estimate notice sent to ${targetEmail}.`,
          badge: `Reference: ${caseId}`
        });
      } else {
        setToast({
          type: 'info',
          title: 'Estimate Reset for Recalculation',
          description: 'Returned to the verified payer benefit screen.'
        });
      }
      fetchCost();
      onUpdate();
    } catch (err: any) {
      setConfirmModal(null);
      setToast({
        type: 'error',
        title: 'Review Action Failed',
        description: getApiErrorMessage(err)
      });
    } finally {
      setSubmitting(false);
    }
  };

  const resendEmail = async () => {
    const targetEmail = data?.recipient_email || 'ashish.kumar@maqsoftware.com';
    setSubmitting(true);
    try {
      const res = await apiClient.post(`/cases/${caseId}/cost/resend-email`);
      setConfirmModal(null);
      setToast({
        type: 'success',
        title: 'Estimate Email Dispatched',
        description: res.data.message || `Good Faith Estimate notice successfully sent to ${targetEmail}.`,
        badge: `Reference: ${caseId}`
      });
      fetchCost();
    } catch (err: any) {
      setConfirmModal(null);
      setToast({
        type: 'error',
        title: 'Email Dispatch Failed',
        description: getApiErrorMessage(err)
      });
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) return null;

  const formatCurrency = (val?: number) => {
    if (val === undefined || val === null) return '-';
    return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(val);
  };

  // Screen 1: Auto-Fetched Verified Payer Benefit & Fee Schedule Data (Read-Only) -> Click "Calculate Patient Responsibility"
  if (!data || data.status !== 'ESTIMATE_READY' || data.review?.status === 'REJECTED') {
    const syncedInputs = data?.inputs || {};
    const meta = data?.benefit_metadata || {};
    const coinsurancePct = syncedInputs.coinsurance_rate !== undefined
      ? `${Math.round(syncedInputs.coinsurance_rate * 100)}%`
      : '20%';

    return (
      <div className="bg-white rounded-xl shadow-sm border border-slate-200 mt-6 overflow-hidden">
        <div className="p-5 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
          <div className="flex items-center gap-3 text-slate-800 font-bold tracking-tight">
            <Bot size={20} className="text-teal-600" />
            COST AGENT
          </div>
          <div className="flex items-center gap-2.5">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold bg-teal-50 text-teal-700 border border-teal-200">
              <Activity size={13} className="text-teal-600" />
              EDI 271 &amp; FEE SCHEDULE SYNCED
            </span>
            <StatusBadge status={data?.status || 'BENEFITS_SYNCED'} size="sm" />
          </div>
        </div>

        <div className="p-6">
          {/* Real-Time Eligibility & Contract Banner */}
          <div className="bg-teal-50/70 border border-teal-200 rounded-xl p-4 mb-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <Database className="text-teal-600 shrink-0 mt-0.5" size={18} />
              <div>
                <div className="text-sm font-bold text-teal-950">
                  Verified Payer Benefit &amp; Contracted Fee Schedule Data (Read-Only)
                </div>
                <div className="text-xs text-teal-800 mt-0.5">
                  Automatically retrieved via Real-Time Eligibility (EDI 271) and Hospital-Payer Contract Matrix.
                </div>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
              <span className="bg-white border border-teal-200 text-teal-900 px-2.5 py-1 rounded-md font-bold">
                {meta.edi_trace_id || `EDI271-${caseId.replace('PA-', '')}`}
              </span>
              <span className="bg-white border border-teal-200 text-teal-900 px-2.5 py-1 rounded-md font-bold">
                {meta.fee_schedule_code || 'FS-STD-2026'}
              </span>
            </div>
          </div>

          {/* Two Read-Only Data Cards */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-6">
            {/* Card 1: Contracted Fee Schedule */}
            <div className="bg-slate-50 rounded-xl p-5 border border-slate-200/80">
              <div className="flex items-center justify-between mb-4 pb-2 border-b border-slate-200/70">
                <h4 className="text-xs font-bold text-slate-500 uppercase tracking-wider flex items-center gap-2">
                  <Building size={14} className="text-teal-600" />
                  Contracted Payer Fee Schedule
                </h4>
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-400">
                  <Lock size={11} /> Locked
                </span>
              </div>
              <div className="space-y-3 text-sm">
                <div className="flex justify-between items-center">
                  <span className="text-slate-500">Insurance Payer</span>
                  <span className="font-bold text-slate-800">{meta.payer_name || caseData?.request?.payer_name || caseData?.request?.payer_id}</span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-slate-500">Benefit Plan</span>
                  <span className="font-semibold text-slate-800">{meta.plan_name || 'Commercial Plan'}</span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-slate-500">Approved Procedure</span>
                  <span className="font-semibold text-slate-800">
                    {meta.procedure_name || caseData?.request?.procedure_name || caseData?.request?.procedure_id}
                    {meta.procedure_code ? ` (CPT ${meta.procedure_code})` : ''}
                  </span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-slate-500">Provider Network Status</span>
                  <span className="inline-flex items-center gap-1.5 font-bold text-teal-700 bg-teal-50 border border-teal-200 px-2.5 py-0.5 rounded-md text-xs">
                    <ShieldCheck size={13} />
                    {syncedInputs.in_network !== false ? 'In-Network Provider' : 'Out-of-Network'}
                  </span>
                </div>
                <div className="pt-2 border-t border-slate-200/70 flex justify-between items-center">
                  <span className="font-bold text-slate-700">Contracted Allowed Amount</span>
                  <span className="text-lg font-black text-teal-700">{formatCurrency(syncedInputs.allowed_amount)}</span>
                </div>
              </div>
            </div>

            {/* Card 2: EDI 271 Patient Accumulator */}
            <div className="bg-slate-50 rounded-xl p-5 border border-slate-200/80">
              <div className="flex items-center justify-between mb-4 pb-2 border-b border-slate-200/70">
                <h4 className="text-xs font-bold text-slate-500 uppercase tracking-wider flex items-center gap-2">
                  <User size={14} className="text-teal-600" />
                  Patient Benefit Accumulator (EDI 271)
                </h4>
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-400">
                  <Lock size={11} /> Locked
                </span>
              </div>
              <div className="space-y-3 text-sm">
                <div className="flex justify-between items-center">
                  <span className="text-slate-500">Deductible Remaining</span>
                  <span className="font-bold text-slate-800">{formatCurrency(syncedInputs.deductible_remaining)}</span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-slate-500">Plan Coinsurance Rate</span>
                  <span className="font-bold text-slate-800">{coinsurancePct}</span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-slate-500">Procedure / Specialist Copay</span>
                  <span className="font-bold text-slate-800">{formatCurrency(syncedInputs.copay)}</span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-slate-500">Annual Out-of-Pocket Max</span>
                  <span className="font-medium text-slate-700">{formatCurrency(syncedInputs.out_of_pocket_max)}</span>
                </div>
                <div className="pt-2 border-t border-slate-200/70 flex justify-between items-center">
                  <span className="font-bold text-slate-700">Remaining OOP Max</span>
                  <span className="text-base font-black text-slate-900">
                    {formatCurrency(syncedInputs.remaining_out_of_pocket_max ?? syncedInputs.out_of_pocket_max)}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Action Bar */}
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-5 flex flex-col sm:flex-row items-center justify-between gap-4">
            <div className="text-xs text-slate-600 leading-relaxed">
              <span className="font-bold text-slate-800 block mb-0.5">Deterministic Cost Engine Ready</span>
              The patient responsibility calculation uses strictly verified payer contract rates and real-time accumulator balances — no manual entry or LLM arithmetic.
            </div>
            <button
              onClick={runEstimate}
              disabled={submitting}
              className="flex items-center gap-2 px-6 py-3 bg-teal-600 hover:bg-teal-700 text-white text-sm font-bold rounded-lg transition-colors shadow-sm disabled:opacity-50 shrink-0 cursor-pointer"
            >
              <Calculator size={16} />
              {submitting ? 'Calculating...' : 'Calculate Patient Responsibility'}
            </button>
          </div>
        </div>
        <ToastNotification toast={toast} onClose={() => setToast(null)} />
      </div>
    );
  }

  const targetEmail = data.recipient_email || 'ashish.kumar@maqsoftware.com';

  return (
    <div className="bg-white rounded-xl shadow-sm border border-slate-200 mt-6 overflow-hidden">
      <ToastNotification toast={toast} onClose={() => setToast(null)} />
      <ConfirmModal
        open={confirmModal === 'APPROVE'}
        title="Approve & Dispatch Good Faith Estimate"
        description={`Confirm final approval of this Patient Cost Estimate (${formatCurrency(data.calculation.estimated_patient_responsibility)}) and dispatch the Good Faith Estimate notice to ${targetEmail}?`}
        confirmLabel="Approve & Send Email"
        variant="teal"
        loading={submitting}
        onConfirm={() => handleReview('APPROVE')}
        onCancel={() => setConfirmModal(null)}
      />
      <ConfirmModal
        open={confirmModal === 'RESEND'}
        title="Resend Good Faith Estimate Notice"
        description={`Resend the approved Good Faith Estimate email notice to ${targetEmail} now?`}
        confirmLabel="Send Email Now"
        variant="teal"
        loading={submitting}
        onConfirm={resendEmail}
        onCancel={() => setConfirmModal(null)}
      />

      <div className="p-5 border-b border-slate-200 bg-slate-50 flex items-center justify-between no-print">
        <div className="flex items-center gap-3 text-slate-800 font-bold tracking-tight">
          <Receipt size={20} className="text-teal-600" />
          <span>GOOD FAITH ESTIMATE</span>
          <CopyButton text={caseId} size="xs" variant="badge" label={caseId} title="Copy Case ID" />
        </div>
        <div className="flex items-center gap-3">
          <button 
            type="button"
            onClick={() => window.print()}
            className="flex items-center gap-2 px-3 py-1.5 text-xs font-bold text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 cursor-pointer shadow-2xs transition-colors"
            title="Print or Save Estimate as PDF"
          >
            <Printer size={14} className="text-slate-500" /> Print
          </button>
          <StatusBadge status={data.status} size="sm" />
        </div>
      </div>

      <div className="p-8 printable-document">
        
        {/* Letter Header */}
        <div className="flex flex-col md:flex-row justify-between border-b border-slate-200 pb-6 mb-6">
          <div>
            <h2 className="text-2xl font-black text-slate-800 tracking-tight">Patient Cost Estimate</h2>
            <p className="text-sm text-slate-500 mt-1">Generated on {new Date(data.estimated_at || new Date()).toLocaleDateString()}</p>
          </div>
          <div className="mt-4 md:mt-0 text-left md:text-right text-sm">
            <div className="font-bold text-slate-800">{caseData?.request?.provider_name || 'MetroHealth Medical Center'}</div>
            <div className="text-slate-500 flex items-center gap-1 md:justify-end mt-0.5">
              <span>PriorAuth Reference:</span>
              <span className="font-mono font-medium text-slate-700">{caseId}</span>
              <CopyButton text={caseId} size="xs" variant="ghost" title="Copy Reference" />
            </div>
          </div>
        </div>

        {/* Patient & Service Details */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-8">
          <div className="bg-slate-50 rounded-xl p-5 border border-slate-200 shadow-xs">
            <h3 className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-3 flex items-center gap-2">
              <User size={14} /> Patient Information
            </h3>
            <div className="space-y-2 text-sm">
              <div className="flex justify-between"><span className="text-slate-500">Name</span> <span className="font-bold text-slate-800">{caseData?.patient?.name || caseData?.patient?.patient_id}</span></div>
              <div className="flex justify-between"><span className="text-slate-500">DOB</span> <span className="font-medium text-slate-800">{caseData?.patient?.dob || 'N/A'}</span></div>
              <div className="flex justify-between"><span className="text-slate-500">Notice Email</span> <span className="font-medium text-teal-700 font-mono text-xs">{targetEmail}</span></div>
            </div>
          </div>
          
          <div className="bg-slate-50 rounded-xl p-5 border border-slate-200 shadow-xs">
            <h3 className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-3 flex items-center gap-2">
              <Building size={14} /> Insurance & Service Details
            </h3>
            <div className="space-y-2 text-sm">
              <div className="flex justify-between"><span className="text-slate-500">Payer</span> <span className="font-bold text-slate-800">{caseData?.request?.payer_name || caseData?.request?.payer_id}</span></div>
              <div className="flex justify-between items-center">
                <span className="text-slate-500">Auth Number</span> 
                <span className="flex items-center gap-1 font-bold text-teal-700 bg-teal-50 px-2 py-0.5 rounded border border-teal-100 font-mono text-xs">
                  {data.authorization_number || 'N/A'}
                  {data.authorization_number && (
                    <CopyButton text={data.authorization_number} size="xs" variant="ghost" title="Copy Authorization Number" />
                  )}
                </span>
              </div>
              <div className="flex justify-between"><span className="text-slate-500">Procedure</span> <span className="font-medium text-slate-800">{caseData?.request?.procedure_name || caseData?.request?.procedure_id}</span></div>
            </div>
          </div>
        </div>

        {/* Financial Breakdown Table */}
        <h3 className="text-sm font-bold text-slate-800 mb-4 flex items-center gap-2">
          <Calculator size={16} className="text-slate-400" /> Itemized Financial Responsibility
        </h3>
        <div className="border border-slate-200 rounded-xl overflow-hidden mb-6">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase tracking-wider text-slate-500 font-bold">
              <tr>
                <th className="px-6 py-3">Description</th>
                <th className="px-6 py-3 text-right">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              <tr className="bg-white">
                <td className="px-6 py-4 font-medium text-slate-600">Total Allowed Amount (Insurance Rate)</td>
                <td className="px-6 py-4 text-right font-medium">{formatCurrency(data.inputs.allowed_amount)}</td>
              </tr>
              <tr className="bg-white">
                <td className="px-6 py-4 font-medium text-slate-600">Deductible Applied</td>
                <td className="px-6 py-4 text-right font-bold text-rose-600">{formatCurrency(data.calculation.deductible_applied)}</td>
              </tr>
              <tr className="bg-white">
                <td className="px-6 py-4 font-medium text-slate-600">Coinsurance ({data.inputs.coinsurance_rate ? data.inputs.coinsurance_rate * 100 : 0}%)</td>
                <td className="px-6 py-4 text-right font-medium">{formatCurrency(data.calculation.coinsurance_amount)}</td>
              </tr>
              <tr className="bg-white">
                <td className="px-6 py-4 font-medium text-slate-600">Copay</td>
                <td className="px-6 py-4 text-right font-medium">{formatCurrency(data.calculation.copay)}</td>
              </tr>
            </tbody>
            <tfoot className="bg-slate-50 border-t border-slate-200">
              <tr>
                <td className="px-6 py-4 font-black text-slate-900 uppercase tracking-wide">Estimated Patient Responsibility</td>
                <td className="px-6 py-4 text-right text-xl font-black text-teal-700">{formatCurrency(data.calculation.estimated_patient_responsibility)}</td>
              </tr>
            </tfoot>
          </table>
        </div>

        {/* Network & Policy Context */}
        <div className="flex flex-wrap gap-4 mb-8">
          <div className="bg-white border border-slate-200 px-4 py-2 rounded-lg text-xs font-medium text-slate-600 flex items-center gap-2">
            <ShieldCheck size={14} className={data.inputs.in_network ? "text-teal-500" : "text-rose-500"} />
            {data.inputs.in_network ? 'In-Network Provider' : 'Out-of-Network Provider'}
          </div>
          <div className="bg-white border border-slate-200 px-4 py-2 rounded-lg text-xs font-medium text-slate-600">
            Deductible Remaining: <span className="font-bold text-slate-800">{formatCurrency(data.inputs.deductible_remaining)}</span>
          </div>
          <div className="bg-white border border-slate-200 px-4 py-2 rounded-lg text-xs font-medium text-slate-600">
            OOP Max Remaining: <span className="font-bold text-slate-800">{formatCurrency(data.inputs.remaining_out_of_pocket_max ?? data.inputs.out_of_pocket_max)}</span>
          </div>
        </div>

        {/* Finalize Action */}
        {data.status === 'ESTIMATE_READY' && (!data.review || data.review.status === 'PENDING') && (
          <div className="border border-teal-200 bg-teal-50/50 rounded-xl p-6 mt-8 shadow-sm flex flex-col sm:flex-row items-center justify-between gap-6">
            <div>
              <h4 className="font-bold text-teal-900 text-lg">Finalize & Dispatch Estimate</h4>
              <p className="text-sm text-teal-800 mt-1">
                Review the calculation above. Approving will lock the estimate and automatically dispatch a Good Faith Estimate letter to:
              </p>
              <div className="mt-2 inline-flex items-center gap-2 px-3 py-1 bg-white border border-teal-200 rounded-lg text-xs font-bold text-teal-900 shadow-xs">
                <span className="text-teal-600">✉</span>
                <span className="font-mono">{targetEmail}</span>
              </div>
            </div>
            
            <div className="flex items-center gap-3 shrink-0">
              <button 
                onClick={() => handleReview('REJECT')}
                disabled={submitting}
                className="flex items-center gap-2 px-5 py-2.5 bg-white border border-rose-200 text-rose-600 hover:bg-rose-50 text-sm font-bold rounded-lg transition-colors shadow-sm disabled:opacity-50 cursor-pointer"
              >
                <XCircle size={16} /> Reject & Recalculate
              </button>
              
              <button 
                onClick={() => setConfirmModal('APPROVE')}
                disabled={submitting}
                className="flex items-center gap-2 px-6 py-2.5 bg-teal-600 hover:bg-teal-700 text-white text-sm font-bold rounded-lg transition-colors shadow-sm disabled:opacity-50 cursor-pointer"
              >
                <Send size={16} /> Approve & Send to Patient
              </button>
            </div>
          </div>
        )}

        {/* Approval & Email Delivery Confirmation Banner */}
        {data.review?.status === 'APPROVED' && (
          <div className="border border-emerald-200 bg-emerald-50 rounded-xl p-6 mt-8 shadow-sm flex items-start gap-4">
            <CheckCircle className="text-emerald-600 shrink-0 mt-0.5" size={22} />
            <div className="flex-1">
              <div className="flex items-center justify-between">
                <h4 className="font-bold text-emerald-900 text-base">Good Faith Estimate Approved & Dispatched</h4>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => setConfirmModal('RESEND')}
                    disabled={submitting}
                    className="flex items-center gap-1.5 px-3 py-1 bg-white border border-emerald-300 text-emerald-800 hover:bg-emerald-100/60 text-xs font-bold rounded-lg transition-colors shadow-2xs disabled:opacity-50 cursor-pointer"
                  >
                    <Send size={12} /> Resend Email
                  </button>
                  <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200">
                    DISPATCHED
                  </span>
                </div>
              </div>
              <p className="text-sm text-emerald-800 mt-1">
                A formatted Good Faith Estimate notice has been sent to the patient at:
                <span className="font-bold ml-1.5 text-emerald-950 font-mono underline">{targetEmail}</span>
              </p>
              {data.review?.reviewed_at && (
                <p className="text-xs text-emerald-700/80 mt-1.5">
                  Approved on {new Date(data.review.reviewed_at).toLocaleString()}
                </p>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
