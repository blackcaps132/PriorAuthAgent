import { useState, useMemo, useEffect } from 'react';
import { POLICY_GUIDELINES, type PolicyGuideline } from '../utils/policyGuidelines';
import { PAYER_MAP, PROCEDURE_MAP } from '../utils/clinicalLabels';
import { CopyButton } from '../components/CopyButton';
import {
  BookOpen,
  Building2,
  Stethoscope,
  FileText,
  AlertCircle,
  ShieldCheck
} from 'lucide-react';

export default function PolicyExplorer() {
  // Selected filters
  const [selectedPayerId, setSelectedPayerId] = useState<string>('PAYER_001');
  const [selectedProcedureId, setSelectedProcedureId] = useState<string>('PROC_001');

  // Dynamically compute available procedures that actually exist for the selected payer
  const availableProcedures = useMemo(() => {
    const procedureIdsForPayer = new Set(
      POLICY_GUIDELINES.filter(p => p.payerId === selectedPayerId).map(p => p.procedureId)
    );
    return Object.entries(PROCEDURE_MAP).filter(([id]) => procedureIdsForPayer.has(id));
  }, [selectedPayerId]);

  // When selected payer changes, ensure selectedProcedureId is valid for that payer
  useEffect(() => {
    if (availableProcedures.length > 0) {
      const isCurrentlyValid = availableProcedures.some(([id]) => id === selectedProcedureId);
      if (!isCurrentlyValid) {
        setSelectedProcedureId(availableProcedures[0][0]);
      }
    }
  }, [availableProcedures, selectedProcedureId]);

  // Active Policy Guideline
  const activePolicy: PolicyGuideline | undefined = useMemo(() => {
    return POLICY_GUIDELINES.find(
      p => p.payerId === selectedPayerId && p.procedureId === selectedProcedureId
    );
  }, [selectedPayerId, selectedProcedureId]);

  return (
    <div className="space-y-6">
      {/* Header Banner (View-Only, No Action Buttons) */}
      <div className="pb-2 border-b border-slate-200">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center border border-indigo-200">
            <BookOpen size={18} />
          </div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">Payer Rules & Policy Explorer</h1>
        </div>
        <p className="text-sm text-slate-500 mt-1">
          Clinical coverage criteria, mandatory step therapy rules, and documentation prerequisites by payer.
        </p>
      </div>

      {/* Selectors Bar (2 Clean Selectors: Payer + Dependent Procedure) */}
      <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Payer Selector */}
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1.5 flex items-center gap-1.5">
              <Building2 size={13} className="text-blue-600" />
              <span>Insurance Payer</span>
            </label>
            <select
              value={selectedPayerId}
              onChange={(e) => setSelectedPayerId(e.target.value)}
              className="w-full text-xs font-medium bg-slate-50 border border-slate-300 rounded-lg p-2.5 text-slate-800 focus:outline-hidden focus:ring-2 focus:ring-blue-500 focus:bg-white"
            >
              {Object.entries(PAYER_MAP).map(([id, info]) => {
                const count = POLICY_GUIDELINES.filter(p => p.payerId === id).length;
                return (
                  <option key={id} value={id}>
                    {info.name} ({id}) — {info.type} ({count} {count === 1 ? 'Procedure' : 'Procedures'})
                  </option>
                );
              })}
            </select>
          </div>

          {/* Procedure Selector (Only procedures that exist for the selected payer) */}
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1.5 flex items-center justify-between">
              <span className="flex items-center gap-1.5">
                <Stethoscope size={13} className="text-indigo-600" />
                <span>Requested Procedure / CPT</span>
              </span>
              <span className="text-[11px] font-semibold text-indigo-600">
                {availableProcedures.length} Available
              </span>
            </label>
            <select
              value={selectedProcedureId}
              onChange={(e) => setSelectedProcedureId(e.target.value)}
              className="w-full text-xs font-medium bg-slate-50 border border-slate-300 rounded-lg p-2.5 text-slate-800 focus:outline-hidden focus:ring-2 focus:ring-blue-500 focus:bg-white"
            >
              {availableProcedures.map(([id, info]) => (
                <option key={id} value={id}>
                  {info.name} (CPT {info.code})
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {activePolicy ? (
        <div className="space-y-6">
          {/* Policy Overview Header Card (View-Only) */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-6 bg-gradient-to-r from-slate-50 via-white to-indigo-50/20">
            <div className="space-y-2 pb-4 border-b border-slate-200">
              <div className="flex flex-wrap items-center gap-2">
                <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-indigo-50 text-indigo-700 border border-indigo-200">
                  {activePolicy.payerName} Clinical Policy
                </span>
                <span className="px-2.5 py-0.5 rounded-full text-xs font-mono bg-slate-100 text-slate-700 border border-slate-200">
                  CPT {activePolicy.cptCode}
                </span>
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs bg-emerald-50 text-emerald-700 border border-emerald-200 font-medium">
                  <ShieldCheck size={12} />
                  <span>Active &amp; Enforced</span>
                </span>
              </div>

              <h2 className="text-xl font-bold text-slate-900 tracking-tight">
                {activePolicy.procedureName} — Clinical Coverage Guidelines
              </h2>

              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500 font-mono">
                <div className="flex items-center gap-1.5">
                  <span>Policy ID:</span>
                  <strong className="text-slate-800">{activePolicy.policyId}</strong>
                  <CopyButton text={activePolicy.policyId} label="Policy ID" />
                </div>
                <span>•</span>
                <span>Effective Date: <strong>{activePolicy.effectiveDate}</strong></span>
                <span>•</span>
                <span>Geographic Region: <strong>{activePolicy.region}</strong></span>
              </div>
            </div>

            <p className="text-xs text-slate-700 mt-4 leading-relaxed bg-white p-3.5 rounded-xl border border-slate-200/80">
              {activePolicy.overview}
            </p>
          </div>

          {/* Detailed Policy Requirements Grid (View-Only) */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-6 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div>
                <h3 className="text-base font-bold text-slate-900">Coverage Criteria Specifications</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Detailed clinical evidence requirements and acceptable documentation guidelines.
                </p>
              </div>
              <span className="text-xs font-semibold text-slate-500">
                {activePolicy.requirements.length} Criteria Enforced
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {activePolicy.requirements.map(req => (
                <div key={req.id} className="p-4 bg-slate-50/80 rounded-xl border border-slate-200/90 flex flex-col justify-between gap-3">
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider ${
                          req.category === 'CONSERVATIVE_THERAPY' ? 'bg-amber-100 text-amber-800 border border-amber-200' :
                          req.category === 'IMAGING' ? 'bg-purple-100 text-purple-800 border border-purple-200' :
                          req.category === 'DIAGNOSIS' ? 'bg-blue-100 text-blue-800 border border-blue-200' :
                          'bg-emerald-100 text-emerald-800 border border-emerald-200'
                        }`}>
                          {req.category.replace(/_/g, ' ')}
                        </span>
                        {req.mandatory ? (
                          <span className="text-[10px] font-bold text-rose-700 bg-rose-50 px-1.5 py-0.2 rounded border border-rose-200">
                            Required
                          </span>
                        ) : (
                          <span className="text-[10px] font-medium text-slate-600 bg-slate-200 px-1.5 py-0.2 rounded">
                            Optional
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-1">
                        <span className="font-mono text-[11px] font-bold text-slate-700 bg-white px-2 py-0.5 rounded border border-slate-200">
                          {req.id}
                        </span>
                        <CopyButton text={req.id} label="Req ID" />
                      </div>
                    </div>

                    <h4 className="text-sm font-bold text-slate-900">{req.title}</h4>
                    <p className="text-xs text-slate-700 leading-relaxed bg-white p-3 rounded-lg border border-slate-100">
                      {req.description}
                    </p>
                  </div>

                  <div className="pt-2 border-t border-slate-200 text-xs text-slate-500">
                    <span className="font-semibold text-slate-700">Accepted Clinical Proof: </span>
                    <span className="text-slate-600">{req.typicalEvidence}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Mandatory Documentation Checklist Box */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-6 space-y-3">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <FileText size={16} className="text-blue-600" />
              <span>Mandatory Clinical Documentation Checklist</span>
            </h3>
            <p className="text-xs text-slate-500">
              Prior authorization submissions for {activePolicy.procedureName} under {activePolicy.payerName} must include:
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
              {activePolicy.requiredDocuments.map((doc, idx) => (
                <div key={idx} className="p-3 bg-blue-50/50 rounded-xl border border-blue-200/60 flex items-center gap-2.5">
                  <div className="w-6 h-6 rounded-full bg-blue-600 text-white flex items-center justify-center text-xs font-bold shrink-0">
                    {idx + 1}
                  </div>
                  <span className="text-xs font-semibold text-slate-800">{doc}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      ) : (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-12 text-center max-w-xl mx-auto space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center mx-auto border border-amber-200">
            <AlertCircle size={24} />
          </div>
          <div>
            <h3 className="text-base font-bold text-slate-800">
              No Specific Clinical Policy Bulletin on Record
            </h3>
            <p className="text-xs text-slate-500 mt-1 leading-relaxed">
              <strong>{PAYER_MAP[selectedPayerId]?.name || selectedPayerId}</strong> does not publish a separate sub-specialty bulletin for <strong>{PROCEDURE_MAP[selectedProcedureId]?.name || selectedProcedureId}</strong>.
              In clinical prior authorization workflows, standard commercial guidelines apply.
            </p>
          </div>
          <div className="pt-2 flex items-center justify-center gap-2">
            <button
              onClick={() => setSelectedPayerId('PAYER_001')}
              className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-lg shadow-xs transition-colors"
            >
              View Standard Commercial Policy (HealthFirst)
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
