import { useEffect, useState } from 'react';
import apiClient from '../../api/client';
import type { PolicyResponse } from '../../types/domain';
import { FileText, BookOpen, AlertCircle } from 'lucide-react';
import { cn } from '../../components/Layout';
import { formatRequirementLabel } from '../../utils/clinicalLabels';

export function PolicyPanel({ caseId, workflow }: { caseId: string, workflow?: any }) {
  const [data, setData] = useState<PolicyResponse | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiClient.get(`/cases/${caseId}/policy`)
      .then(res => setData(res.data))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [caseId, workflow?.current_stage, workflow?.workflow_status]);

  if (loading) {
    return (
      <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-8 text-center text-sm text-slate-500">
        <div className="animate-spin inline-block w-5 h-5 border-2 border-indigo-500 border-t-transparent rounded-full mb-2" />
        <p>Loading policy requirements...</p>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-10 text-center flex flex-col items-center">
        <BookOpen size={28} className="text-slate-300 mb-2" />
        <h3 className="text-sm font-bold text-slate-800">Policy Not Checked Yet</h3>
        <p className="text-xs text-slate-500 max-w-sm mt-1">
          Policy rules will load automatically once clinical intake finishes.
        </p>
      </div>
    );
  }

  const isPolicyNotFound =
    !data.requirements ||
    data.requirements.length === 0 ||
    data.policy_status === 'POLICY_NOT_FOUND' ||
    data.policy_status === 'POLICY_UNCERTAIN';

  const sourceDocs = data.evidence ? [...new Set(data.evidence.map(e => e.source_document))] : [];

  return (
    <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
      {/* Slim Header */}
      <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <BookOpen size={18} className="text-indigo-600" />
          <span className="font-bold text-sm text-slate-800">Policy</span>
          {sourceDocs.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 ml-2">
              {sourceDocs.map((doc, idx) => (
                <span
                  key={idx}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 text-[11px] font-medium border border-indigo-100"
                >
                  <FileText size={11} /> {doc}
                </span>
              ))}
            </div>
          )}
        </div>

        <span
          className={cn(
            'text-[11px] font-bold px-2.5 py-0.5 rounded-full border',
            isPolicyNotFound
              ? 'bg-amber-100 text-amber-800 border-amber-200'
              : 'bg-emerald-100 text-emerald-800 border-emerald-200'
          )}
        >
          {isPolicyNotFound ? 'No Policy Needed' : `${data.requirements.length} Criteria`}
        </span>
      </div>

      {isPolicyNotFound ? (
        <div className="p-5">
          <div className="flex items-start gap-3 mb-4">
            <AlertCircle size={20} className="text-amber-600 shrink-0 mt-0.5" />
            <div>
              <h4 className="text-sm font-bold text-slate-900">No Prior Authorization Policy Found</h4>
              <p className="text-xs text-slate-600 mt-0.5">
                {data.payer_id} does not list prior authorization criteria for {data.procedure_id}. Verify contract requirements before proceeding.
              </p>
            </div>
          </div>
          <table className="w-full text-left text-xs border border-slate-200 rounded-lg overflow-hidden">
            <tbody className="divide-y divide-slate-100">
              <tr>
                <th className="w-40 px-4 py-2.5 bg-slate-50 text-slate-800 font-bold">Payer</th>
                <td className="px-4 py-2.5 font-normal text-slate-700">{data.payer_id || 'N/A'}</td>
              </tr>
              <tr>
                <th className="px-4 py-2.5 bg-slate-50 text-slate-800 font-bold">Procedure</th>
                <td className="px-4 py-2.5 font-normal text-slate-700">{data.procedure_id || 'N/A'}</td>
              </tr>
              <tr>
                <th className="px-4 py-2.5 bg-slate-50 text-slate-800 font-bold">Search Result</th>
                <td className="px-4 py-2.5 font-normal text-rose-600">0 matching policy rules</td>
              </tr>
              {data.error && (
                <tr>
                  <th className="px-4 py-2.5 bg-slate-50 text-slate-800 font-bold">Note</th>
                  <td className="px-4 py-2.5 font-mono font-normal text-slate-700">{data.error}</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50/70 text-[11px] font-bold uppercase tracking-wider text-slate-500 border-b border-slate-200">
              <tr>
                <th className="px-4 py-2.5 w-10">#</th>
                <th className="px-4 py-2.5 w-52">Requirement</th>
                <th className="px-4 py-2.5 w-24">Rule</th>
                <th className="px-4 py-2.5">Criteria</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.requirements.map((req, index) => (
                <tr key={req.requirement_id} className="hover:bg-slate-50/60 align-top">
                  <td className="px-4 py-3 font-semibold text-slate-400">{index + 1}</td>
                  <td className="px-4 py-3 font-semibold text-slate-900" title={req.requirement_id}>
                    {formatRequirementLabel(req.requirement_id, req.description)}
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={cn(
                        'text-[10px] font-bold px-2 py-0.5 rounded-full uppercase',
                        req.mandatory
                          ? 'bg-rose-50 text-rose-700 border border-rose-200'
                          : 'bg-slate-100 text-slate-600 border border-slate-200'
                      )}
                    >
                      {req.mandatory ? 'Required' : 'Optional'}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-slate-700 leading-relaxed">{req.description}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
