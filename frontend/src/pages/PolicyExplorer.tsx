import { useState, useMemo, useEffect } from 'react';
import { POLICY_GUIDELINES, type PolicyGuideline } from '../utils/policyGuidelines';
import { PAYER_MAP, PROCEDURE_MAP } from '../utils/clinicalLabels';
import { CopyButton } from '../components/CopyButton';
import { StickyPageHeader } from '../components/StickyPageHeader';
import { BookOpen, Building2, Stethoscope, FileText, AlertCircle, ShieldCheck } from 'lucide-react';

export default function PolicyExplorer() {
  const [selectedPayerId, setSelectedPayerId] = useState<string>('PAYER_001');
  const [selectedProcedureId, setSelectedProcedureId] = useState<string>('PROC_001');

  const availableProcedures = useMemo(() => {
    const procedureIdsForPayer = new Set(
      POLICY_GUIDELINES.filter(p => p.payerId === selectedPayerId).map(p => p.procedureId)
    );
    return Object.entries(PROCEDURE_MAP).filter(([id]) => procedureIdsForPayer.has(id));
  }, [selectedPayerId]);

  useEffect(() => {
    if (availableProcedures.length > 0) {
      const isCurrentlyValid = availableProcedures.some(([id]) => id === selectedProcedureId);
      if (!isCurrentlyValid) {
        setSelectedProcedureId(availableProcedures[0][0]);
      }
    }
  }, [availableProcedures, selectedProcedureId]);

  const activePolicy: PolicyGuideline | undefined = useMemo(() => {
    return POLICY_GUIDELINES.find(
      p => p.payerId === selectedPayerId && p.procedureId === selectedProcedureId
    );
  }, [selectedPayerId, selectedProcedureId]);

  return (
    <div>
      <StickyPageHeader
        title="Policies"
        subtitle="Coverage criteria and required documentation by payer and procedure."
        icon={<BookOpen size={20} className="text-indigo-600" />}
      />

      <div className="max-w-7xl mx-auto px-6 sm:px-8 py-6 space-y-5">

      {/* Compact Selector Bar */}
      <div className="bg-white px-4 py-3.5 rounded-xl border border-slate-200 shadow-xs grid grid-cols-1 md:grid-cols-2 gap-4">
        <div>
          <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1 flex items-center gap-1.5">
            <Building2 size={12} className="text-blue-600" /> Payer
          </label>
          <select
            value={selectedPayerId}
            onChange={(e) => setSelectedPayerId(e.target.value)}
            className="w-full text-xs font-medium bg-slate-50 border border-slate-300 rounded-lg px-3 py-2 text-slate-800 focus:outline-hidden focus:ring-2 focus:ring-blue-500 focus:bg-white"
          >
            {Object.entries(PAYER_MAP).map(([id, info]) => {
              const count = POLICY_GUIDELINES.filter(p => p.payerId === id).length;
              return (
                <option key={id} value={id}>
                  {info.name} — {info.type} ({count} {count === 1 ? 'Policy' : 'Policies'})
                </option>
              );
            })}
          </select>
        </div>

        <div>
          <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1 flex items-center gap-1.5">
            <Stethoscope size={12} className="text-indigo-600" /> Procedure
          </label>
          <select
            value={selectedProcedureId}
            onChange={(e) => setSelectedProcedureId(e.target.value)}
            className="w-full text-xs font-medium bg-slate-50 border border-slate-300 rounded-lg px-3 py-2 text-slate-800 focus:outline-hidden focus:ring-2 focus:ring-blue-500 focus:bg-white"
          >
            {availableProcedures.map(([id, info]) => (
              <option key={id} value={id}>
                {info.name} (CPT {info.code})
              </option>
            ))}
          </select>
        </div>
      </div>

      {activePolicy ? (
        <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
          {/* Policy Header Strip */}
          <div className="px-5 py-4 bg-slate-50/70 border-b border-slate-200 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-bold text-slate-900">
                  {activePolicy.payerName} — {activePolicy.procedureName}
                </h2>
                <span className="px-2 py-0.5 rounded text-xs font-mono bg-white text-slate-700 border border-slate-200">
                  CPT {activePolicy.cptCode}
                </span>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] bg-emerald-50 text-emerald-700 border border-emerald-200 font-semibold">
                  <ShieldCheck size={11} /> Active
                </span>
              </div>

              <div className="flex items-center gap-3 text-xs text-slate-500 font-mono">
                <span className="inline-flex items-center gap-1">
                  {activePolicy.policyId}
                  <CopyButton text={activePolicy.policyId} size="xs" title="Copy Policy ID" />
                </span>
                <span>&bull;</span>
                <span>Effective {activePolicy.effectiveDate}</span>
                <span>&bull;</span>
                <span>{activePolicy.region}</span>
              </div>
            </div>
            <p className="text-xs text-slate-600">{activePolicy.overview}</p>
          </div>

          {/* Coverage Criteria Table */}
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-[11px] font-bold uppercase tracking-wider text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="px-5 py-2.5 w-36">Req ID</th>
                  <th className="px-4 py-2.5 w-40">Category</th>
                  <th className="px-4 py-2.5 w-24">Rule</th>
                  <th className="px-4 py-2.5">Criteria</th>
                  <th className="px-5 py-2.5">Accepted Proof</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {activePolicy.requirements.map(req => (
                  <tr key={req.id} className="hover:bg-slate-50/60 align-top">
                    <td className="px-5 py-3 font-mono font-semibold text-slate-700 whitespace-nowrap">
                      {req.id}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider ${
                          req.category === 'CONSERVATIVE_THERAPY'
                            ? 'bg-amber-100 text-amber-800'
                            : req.category === 'IMAGING'
                              ? 'bg-purple-100 text-purple-800'
                              : req.category === 'DIAGNOSIS'
                                ? 'bg-blue-100 text-blue-800'
                                : 'bg-emerald-100 text-emerald-800'
                        }`}
                      >
                        {req.category.replace(/_/g, ' ')}
                      </span>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                          req.mandatory
                            ? 'bg-rose-50 text-rose-700 border border-rose-200'
                            : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {req.mandatory ? 'Required' : 'Optional'}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-slate-800 leading-relaxed">
                      <div className="font-semibold text-slate-900 mb-0.5">{req.title}</div>
                      {req.description}
                    </td>
                    <td className="px-5 py-3 text-slate-600 leading-relaxed">{req.typicalEvidence}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Required Documents Strip */}
          <div className="px-5 py-3 bg-slate-50/70 border-t border-slate-200 flex flex-wrap items-center gap-2 text-xs">
            <span className="font-bold text-slate-600 inline-flex items-center gap-1.5 mr-1">
              <FileText size={13} className="text-blue-600" /> Required Documents:
            </span>
            {activePolicy.requiredDocuments.map((doc, idx) => (
              <span key={idx} className="px-2.5 py-1 bg-white border border-slate-200 rounded-md text-slate-700 font-medium">
                {idx + 1}. {doc}
              </span>
            ))}
          </div>
        </div>
      ) : (
        <div className="bg-white rounded-xl border border-slate-200 shadow-xs p-10 text-center max-w-lg mx-auto space-y-3">
          <AlertCircle size={28} className="text-amber-600 mx-auto" />
          <h3 className="text-sm font-bold text-slate-800">No Specific Policy on Record</h3>
          <p className="text-xs text-slate-500">
            {PAYER_MAP[selectedPayerId]?.name || selectedPayerId} does not list a separate guideline for{' '}
            {PROCEDURE_MAP[selectedProcedureId]?.name || selectedProcedureId}.
          </p>
          <button
            onClick={() => setSelectedPayerId('PAYER_001')}
            className="px-3.5 py-1.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-lg cursor-pointer"
          >
            View HealthFirst Policy
          </button>
        </div>
      )}
      </div>
    </div>
  );
}
