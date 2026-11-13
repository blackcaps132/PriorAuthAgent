import { useEffect, useState } from 'react';
import apiClient from '../../api/client';
import type { PolicyResponse } from '../../types/domain';
import { FileText, Bot, ListChecks, Quote, AlertCircle } from 'lucide-react';
import { cn } from '../../components/Layout';

export function PolicyPanel({ caseId, workflow }: { caseId: string, workflow?: any }) {
  const [data, setData] = useState<PolicyResponse | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiClient.get(`/cases/${caseId}/policy`)
      .then(res => setData(res.data))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [caseId, workflow?.current_stage, workflow?.workflow_status]);

  if (loading) return (
    <div className="bg-white rounded-xl shadow-sm border border-slate-200 mt-6 p-12 text-center text-slate-500">
      <div className="animate-spin inline-block w-6 h-6 border-2 border-indigo-500 border-t-transparent rounded-full mb-3" />
      <p>Loading Policy data...</p>
    </div>
  );
  
  if (!data) return (
    <div className="bg-white rounded-xl shadow-sm border border-slate-200 mt-6 p-12 text-center flex flex-col items-center justify-center">
      <div className="w-16 h-16 bg-slate-100 rounded-full flex items-center justify-center mb-4">
        <Bot size={32} className="text-slate-400" />
      </div>
      <h3 className="text-lg font-bold text-slate-800 mb-2">Policy Not Generated</h3>
      <p className="text-sm text-slate-500 max-w-sm">
        The Policy Agent has not yet successfully extracted the guidelines for this case. This could be because the workflow hasn't started, or an error occurred.
      </p>
    </div>
  );

  const isPolicyNotFound = 
    !data.requirements || 
    data.requirements.length === 0 || 
    data.policy_status === 'POLICY_NOT_FOUND' || 
    data.policy_status === 'POLICY_UNCERTAIN';

  return (
    <div className="bg-white rounded-xl shadow-sm border border-slate-200 mt-6 overflow-hidden">
      <div className="p-5 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
        <div className="flex items-center gap-3 text-slate-800 font-bold tracking-tight">
          <Bot size={20} className="text-indigo-600" />
          POLICY AGENT
        </div>
        {isPolicyNotFound ? (
          <span className="text-[11px] font-bold px-2.5 py-1 rounded-full uppercase tracking-wider bg-amber-100 text-amber-800 border border-amber-200">
            {data.policy_status === 'POLICY_NOT_FOUND' ? 'POLICY NOT FOUND' : (data.policy_status || 'MISSING GUIDELINE')}
          </span>
        ) : (
          <span className="text-[11px] font-bold px-2.5 py-1 rounded-full uppercase tracking-wider bg-emerald-100 text-emerald-800 border border-emerald-200">
            GUIDELINES ACTIVE
          </span>
        )}
      </div>
      
      <div className="p-6">
        <div className="mb-8">
          <h3 className="text-[11px] font-bold text-slate-400 uppercase tracking-wider mb-4 border-b border-slate-200 pb-2">Policy Evaluation Context</h3>
          <div className="flex flex-wrap gap-8 text-sm bg-slate-50 border border-slate-200 rounded-xl p-5 shadow-xs">
            <div>
              <span className="block text-slate-500 mb-1">Payer Evaluated</span>
              <span className="font-semibold text-slate-900">{data.payer_id || 'N/A'}</span>
            </div>
            <div>
              <span className="block text-slate-500 mb-1">Procedure Evaluated</span>
              <span className="font-semibold text-slate-900">{data.procedure_id || 'N/A'}</span>
            </div>
            <div className="flex-1 min-w-[200px]">
              <span className="block text-slate-500 mb-1">Vector Database Documents Searched</span>
              <div className="flex flex-wrap gap-2">
                {data.evidence && data.evidence.length > 0 ? (
                  [...new Set(data.evidence.map(e => e.source_document))].map((doc, idx) => (
                    <span key={idx} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-indigo-50 text-indigo-700 text-xs font-medium border border-indigo-100">
                      <FileText size={12} /> {doc}
                    </span>
                  ))
                ) : (
                  <span className="text-xs text-slate-400 italic">No matching guideline documents found in policy database</span>
                )}
              </div>
            </div>
          </div>
        </div>

        {isPolicyNotFound ? (
          <div className="bg-amber-50/70 border border-amber-200 rounded-xl p-6 text-left">
            <div className="flex items-start gap-4">
              <div className="w-12 h-12 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center shrink-0 shadow-sm">
                <AlertCircle size={26} />
              </div>
              <div className="flex-1">
                <div className="flex items-center gap-2 mb-1.5">
                  <span className="px-2.5 py-0.5 rounded text-[11px] font-bold bg-amber-200 text-amber-800 uppercase tracking-wider">
                    Policy Guideline Not Found
                  </span>
                  <span className="text-xs text-amber-600 font-medium">Prior Authorization Guideline Gap</span>
                </div>
                <h4 className="text-base font-bold text-slate-900 mb-1">
                  No Clinical Prior Authorization Guidelines Found for Requested Procedure
                </h4>
                <p className="text-sm text-slate-600 leading-relaxed mb-4">
                  The payer <strong className="font-semibold text-slate-900">{data.payer_id}</strong> does not have an active prior authorization policy on file for procedure <strong className="font-semibold text-slate-900">{data.procedure_id}</strong>. Because no clinical guidelines could be retrieved, requirement evaluation and packet generation cannot proceed automatically.
                </p>
                
                <div className="bg-white/90 border border-amber-200/80 rounded-lg p-3.5 text-xs text-slate-700 space-y-2 mb-4">
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500 font-medium">Payer:</span>
                    <span className="font-semibold text-slate-800">{data.payer_id || 'N/A'}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500 font-medium">Requested Procedure:</span>
                    <span className="font-semibold text-slate-800">{data.procedure_id || 'N/A'}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500 font-medium">Policy Search Result:</span>
                    <span className="font-semibold text-rose-600">0 Matching Policy Documents in Database</span>
                  </div>
                  {data.error && (
                    <div className="flex items-center justify-between pt-1 border-t border-slate-100">
                      <span className="text-slate-500 font-medium">Agent Diagnostic:</span>
                      <span className="font-mono text-slate-600 text-[11px]">{data.error}</span>
                    </div>
                  )}
                </div>

                <div className="bg-amber-100/60 rounded-lg p-3 flex items-start gap-2.5 text-xs text-amber-900">
                  <span className="w-2 h-2 rounded-full bg-amber-500 mt-1 shrink-0" />
                  <div>
                    <strong>Clinical Staff Recommendation:</strong> Please verify whether prior authorization is required for this procedure under the patient's insurance contract, or select a payer that maintains clinical criteria for this procedure.
                  </div>
                </div>
              </div>
            </div>
          </div>
        ) : (
          <div>
            <h3 className="text-[11px] font-bold text-slate-400 uppercase tracking-wider mb-4 border-b border-slate-100 pb-2">Authorization Requirements</h3>
            <div className="space-y-6">
              {data.requirements.map((req, index) => {
                const citations = data.evidence.filter(e => e.evidence_id === req.requirement_id);
                return (
                  <div key={req.requirement_id} className="border border-slate-200 rounded-xl overflow-hidden bg-white shadow-sm">
                    <div className="p-5 flex items-start gap-4">
                      <div className="w-8 h-8 rounded-full bg-slate-100 text-slate-500 font-bold flex items-center justify-center shrink-0 border border-slate-200 shadow-sm mt-0.5">
                        {index + 1}
                      </div>
                      <div className="flex-1">
                        <div className="flex items-center justify-between mb-2">
                          <span className="font-bold text-slate-900 text-lg tracking-tight">{req.requirement_id.replace(/_/g, ' ')}</span>
                          <span className={cn(
                            "text-[10px] font-bold px-2.5 py-1 rounded-full uppercase tracking-wider",
                            req.mandatory ? "bg-rose-100 text-rose-700 border border-rose-200" : "bg-slate-100 text-slate-600 border border-slate-200"
                          )}>
                            {req.mandatory ? 'MANDATORY' : 'OPTIONAL'}
                          </span>
                        </div>
                        <p className="text-slate-600 font-medium leading-relaxed">{req.description}</p>
                      </div>
                    </div>

                    {citations.length > 0 && (
                      <div className="bg-slate-50 border-t border-slate-200 p-5 px-6">
                        <h5 className="text-[10px] font-bold text-indigo-600 uppercase tracking-wider flex items-center gap-1.5 mb-3">
                          <ListChecks size={14} /> Payer Policy Evidence
                        </h5>
                        {citations.map((cite, i) => (
                          <div key={i} className="mb-4 last:mb-0">
                            <div className="flex items-start gap-3 bg-white p-4 rounded-xl border border-indigo-200/70 shadow-xs">
                              <Quote size={20} className="text-indigo-200 shrink-0 mt-0.5" fill="currentColor" />
                              <div>
                                <p className="text-slate-700 italic font-medium leading-relaxed text-sm">
                                  "{cite.quote}"
                                </p>
                                <div className="text-[11px] font-medium text-slate-400 flex flex-wrap items-center gap-x-3 gap-y-1 mt-3 pt-3 border-t border-slate-200">
                                  <span className="flex items-center gap-1"><FileText size={12} /> {cite.source_document}</span>
                                  {cite.source_page && <span>Page {cite.source_page}</span>}
                                  {cite.source_section && <span className="bg-slate-100 px-2 py-0.5 rounded text-slate-500">{cite.source_section}</span>}
                                </div>
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
