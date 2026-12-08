import { useEffect, useState, useRef } from 'react';
import apiClient, { getApiErrorMessage } from '../../api/client';
import type { CostResponse, CaseSummary } from '../../types/domain';
import { Calculator, CheckCircle, Receipt, Send, RefreshCw } from 'lucide-react';
import { StatusBadge } from '../../components/StatusBadge';
import { ToastNotification, type ToastMessage } from '../../components/ConfirmDialog';

export function CostPanel({ caseId, onUpdate, currentStage: _currentStage, caseData }: { caseId: string, onUpdate: () => void, currentStage: string, caseData?: CaseSummary | null }) {
  const [data, setData] = useState<CostResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [autoGenerating, setAutoGenerating] = useState(false);
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const autoTriedRef = useRef<string | null>(null);

  const fetchCost = () => {
    apiClient.get(`/cases/${caseId}/cost`)
      .then(async (res) => {
        const costRes: CostResponse = res.data.data;
        setData(costRes);

        if (
          costRes &&
          costRes.status !== 'ESTIMATE_READY' &&
          costRes.review?.status !== 'REJECTED' &&
          autoTriedRef.current !== caseId
        ) {
          autoTriedRef.current = caseId;
          setAutoGenerating(true);
          try {
            await apiClient.post(`/cases/${caseId}/cost/run`, {});
            const refreshed = await apiClient.get(`/cases/${caseId}/cost`);
            setData(refreshed.data.data);
            onUpdate();
          } catch {
            // Keep fallback synced benefits table visible
          } finally {
            setAutoGenerating(false);
          }
        }
      })
      .catch(() => setData(null))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    autoTriedRef.current = null;
    fetchCost();
  }, [caseId, _currentStage, caseData?.cost?.status]);

  const runEstimate = async () => {
    setSubmitting(true);
    try {
      await apiClient.post(`/cases/${caseId}/cost/run`, {});
      setToast({
        type: 'success',
        title: 'Cost Estimate Updated',
        description: 'Recalculated patient responsibility from verified plan benefits.',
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
    const targetEmail = data?.recipient_email || 'ayushjai@maqsoftware.com';
    setSubmitting(true);
    try {
      await apiClient.post(`/cases/${caseId}/cost/review`, {
        action,
        reviewer_id: 'USER-001'
      });
      if (action === 'APPROVE') {
        setToast({
          type: 'success',
          title: 'Cost Estimate Sent to Patient',
          description: `Patient cost notice dispatched to ${targetEmail}.`,
        });
      }
      fetchCost();
      onUpdate();
    } catch (err: any) {
      setToast({
        type: 'error',
        title: 'Action Failed',
        description: getApiErrorMessage(err)
      });
    } finally {
      setSubmitting(false);
    }
  };

  const resendEmail = async () => {
    const targetEmail = data?.recipient_email || 'ayushjai@maqsoftware.com';
    setSubmitting(true);
    try {
      const res = await apiClient.post(`/cases/${caseId}/cost/resend-email`);
      setToast({
        type: 'success',
        title: 'Estimate Email Sent',
        description: res.data.message || `Cost estimate notice sent to ${targetEmail}.`,
      });
      fetchCost();
    } catch (err: any) {
      setToast({
        type: 'error',
        title: 'Email Send Failed',
        description: getApiErrorMessage(err)
      });
    } finally {
      setSubmitting(false);
    }
  };

  if (loading || autoGenerating) {
    return (
      <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-10 text-center text-slate-500">
        <div className="animate-spin inline-block w-5 h-5 border-2 border-teal-500 border-t-transparent rounded-full mb-2" />
        <p className="text-xs font-medium">
          {autoGenerating ? 'Generating patient cost estimate...' : 'Loading cost estimate...'}
        </p>
      </div>
    );
  }

  const formatCurrency = (val?: number) => {
    if (val === undefined || val === null) return '-';
    return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(val);
  };

  // Fallback compact table view only if auto-generation failed or estimate is not yet ready
  if (!data || data.status !== 'ESTIMATE_READY' || data.review?.status === 'REJECTED') {
    const syncedInputs = data?.inputs || {};
    const meta = data?.benefit_metadata || {};
    const coinsurancePct = syncedInputs.coinsurance_rate !== undefined
      ? `${Math.round(syncedInputs.coinsurance_rate * 100)}%`
      : '20%';

    return (
      <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
        <ToastNotification toast={toast} onClose={() => setToast(null)} />
        <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
          <div className="flex items-center gap-2.5 text-slate-800 font-bold text-sm">
            <Receipt size={18} className="text-teal-600" />
            Cost Estimate
          </div>
          <button
            onClick={runEstimate}
            disabled={submitting}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold rounded-lg shadow-xs disabled:opacity-50 cursor-pointer"
          >
            <Calculator size={13} />
            {submitting ? 'Calculating...' : 'Generate Estimate'}
          </button>
        </div>

        <table className="w-full text-left text-xs">
          <thead className="bg-slate-50/70 text-[11px] font-bold uppercase tracking-wider text-slate-500 border-b border-slate-200">
            <tr>
              <th className="px-5 py-2.5">Benefit / Fee Item</th>
              <th className="px-5 py-2.5 text-right">Synced Value</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            <tr>
              <td className="px-5 py-2.5 text-slate-600">Benefit Plan</td>
              <td className="px-5 py-2.5 text-right font-semibold text-slate-800">{meta.plan_name || 'Commercial Plan'}</td>
            </tr>
            <tr>
              <td className="px-5 py-2.5 text-slate-600">Contracted Allowed Amount</td>
              <td className="px-5 py-2.5 text-right font-bold text-teal-700">{formatCurrency(syncedInputs.allowed_amount)}</td>
            </tr>
            <tr>
              <td className="px-5 py-2.5 text-slate-600">Deductible Remaining</td>
              <td className="px-5 py-2.5 text-right font-semibold text-slate-800">{formatCurrency(syncedInputs.deductible_remaining)}</td>
            </tr>
            <tr>
              <td className="px-5 py-2.5 text-slate-600">Plan Coinsurance Rate</td>
              <td className="px-5 py-2.5 text-right font-semibold text-slate-800">{coinsurancePct}</td>
            </tr>
            <tr>
              <td className="px-5 py-2.5 text-slate-600">Copay</td>
              <td className="px-5 py-2.5 text-right font-semibold text-slate-800">{formatCurrency(syncedInputs.copay)}</td>
            </tr>
            <tr>
              <td className="px-5 py-2.5 text-slate-600">Remaining Out-of-Pocket Max</td>
              <td className="px-5 py-2.5 text-right font-semibold text-slate-800">
                {formatCurrency(syncedInputs.remaining_out_of_pocket_max ?? syncedInputs.out_of_pocket_max)}
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    );
  }

  const targetEmail = data.recipient_email || 'ayushjai@maqsoftware.com';
  const isSent = data.review?.status === 'APPROVED';

  return (
    <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
      <ToastNotification toast={toast} onClose={() => setToast(null)} />

      {/* Slim Header */}
      <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex items-center justify-between no-print">
        <div className="flex items-center gap-2.5">
          <Receipt size={18} className="text-teal-600" />
          <span className="font-bold text-sm text-slate-800">Cost Estimate</span>
        </div>
        <StatusBadge status={isSent ? 'COMPLETED' : data.status} size="sm" />
      </div>

      {/* Compact Context Strip */}
      <div className="px-5 py-2.5 bg-slate-50/40 border-b border-slate-200 flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-slate-600">
        <span>
          Recipient: <strong className="font-mono text-slate-800">{targetEmail}</strong>
        </span>
        <span>&bull;</span>
        <span>
          Deductible Remaining: <strong className="text-slate-800">{formatCurrency(data.inputs.deductible_remaining)}</strong>
        </span>
        <span>&bull;</span>
        <span>
          OOP Max Remaining: <strong className="text-slate-800">{formatCurrency(data.inputs.remaining_out_of_pocket_max ?? data.inputs.out_of_pocket_max)}</strong>
        </span>
      </div>

      {/* Itemized Financial Responsibility Table */}
      <div className="printable-document">
        <div className="hidden print:block p-6 border-b border-slate-300">
          <h2 className="text-xl font-bold text-slate-900">Patient Cost Estimate</h2>
          <p className="text-xs text-slate-600 mt-1">
            Case {caseId} &bull; {caseData?.patient?.name || caseData?.patient?.patient_id} &bull; {caseData?.request?.procedure_name || caseData?.request?.procedure_id}
          </p>
        </div>

        <table className="w-full text-xs text-left">
          <thead className="bg-slate-50/70 border-b border-slate-200 text-[11px] uppercase tracking-wider text-slate-500 font-bold">
            <tr>
              <th className="px-5 py-2.5">Itemized Cost Breakdown</th>
              <th className="px-5 py-2.5 text-right">Amount</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            <tr>
              <td className="px-5 py-3 font-medium text-slate-600">Total Allowed Amount (Contracted Rate)</td>
              <td className="px-5 py-3 text-right font-medium text-slate-800">{formatCurrency(data.inputs.allowed_amount)}</td>
            </tr>
            <tr>
              <td className="px-5 py-3 font-medium text-slate-600">Deductible Applied</td>
              <td className="px-5 py-3 text-right font-semibold text-rose-600">{formatCurrency(data.calculation.deductible_applied)}</td>
            </tr>
            <tr>
              <td className="px-5 py-3 font-medium text-slate-600">
                Coinsurance ({data.inputs.coinsurance_rate ? Math.round(data.inputs.coinsurance_rate * 100) : 0}%)
              </td>
              <td className="px-5 py-3 text-right font-medium text-slate-800">{formatCurrency(data.calculation.coinsurance_amount)}</td>
            </tr>
            <tr>
              <td className="px-5 py-3 font-medium text-slate-600">Copay</td>
              <td className="px-5 py-3 text-right font-medium text-slate-800">{formatCurrency(data.calculation.copay)}</td>
            </tr>
          </tbody>
          <tfoot className="bg-slate-50 border-t border-slate-200">
            <tr>
              <td className="px-5 py-3.5 font-bold text-slate-900 uppercase tracking-wide text-xs">
                Estimated Patient Responsibility
              </td>
              <td className="px-5 py-3.5 text-right text-lg font-black text-teal-700">
                {formatCurrency(data.calculation.estimated_patient_responsibility)}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>

      {/* Slim 1-Click Action Footer */}
      {isSent ? (
        <div className="border-t border-emerald-200 bg-emerald-50/70 px-5 py-3 flex flex-wrap items-center justify-between gap-3 no-print">
          <div className="flex items-center gap-2 text-xs text-emerald-900">
            <CheckCircle className="text-emerald-600 shrink-0" size={16} />
            <span>
              Sent to <strong className="font-mono">{targetEmail}</strong>
              {data.review?.reviewed_at && (
                <span className="text-emerald-700/80 ml-2">
                  ({new Date(data.review.reviewed_at).toLocaleString()})
                </span>
              )}
            </span>
          </div>
          <button
            onClick={resendEmail}
            disabled={submitting}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white border border-emerald-300 text-emerald-800 hover:bg-emerald-100/60 text-xs font-semibold rounded-lg disabled:opacity-50 cursor-pointer"
          >
            <Send size={12} /> {submitting ? 'Sending...' : 'Resend Email'}
          </button>
        </div>
      ) : (
        <div className="border-t border-slate-200 bg-slate-50/70 px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 no-print">
          <span className="text-xs text-slate-600">
            One click sends this estimate to <strong className="font-mono text-slate-800">{targetEmail}</strong> and completes the case.
          </span>
          <div className="flex items-center gap-2">
            <button
              onClick={runEstimate}
              disabled={submitting}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white border border-slate-300 text-slate-700 hover:bg-slate-100 text-xs font-semibold rounded-lg disabled:opacity-50 cursor-pointer"
            >
              <RefreshCw size={12} /> Recalculate
            </button>
            <button
              onClick={() => handleReview('APPROVE')}
              disabled={submitting}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold rounded-lg shadow-xs disabled:opacity-50 cursor-pointer"
            >
              <Send size={13} /> {submitting ? 'Sending...' : 'Send to Patient'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
