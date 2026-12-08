import { useEffect, useState, useRef } from 'react';
import apiClient, { getApiErrorMessage } from '../../api/client';
import { Activity, Upload, CheckCircle, AlertTriangle, FileText, ClipboardList, Eye } from 'lucide-react';
import { StatusBadge } from '../../components/StatusBadge';
import { DocumentViewerModal, type ViewableDocument } from '../../components/DocumentViewerModal';

export function IntakePanel({ caseId, onUpdate, workflow, readOnly = false }: { caseId: string, onUpdate: () => void, workflow?: any, readOnly?: boolean }) {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [viewerDoc, setViewerDoc] = useState<ViewableDocument | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const fetchIntake = () => {
    setLoading(true);
    apiClient.get(`/cases/${caseId}/intake`)
      .then(res => setData(res.data))
      .catch(() => setData(null))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    fetchIntake();
  }, [caseId, workflow?.updated_at]);

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploading(true);
    setError(null);
    const formData = new FormData();
    formData.append('file', file);

    try {
      await apiClient.post(`/cases/${caseId}/intake/upload`, formData, {
        headers: { 'Content-Type': 'multipart/form-data' }
      });
      const intakeRes = await apiClient.get(`/cases/${caseId}/intake`).catch(() => null);
      const intakeData = intakeRes?.data;
      if (intakeData) setData(intakeData);

      if (
        intakeData?.intake_status === 'COMPLETED' &&
        (intakeData?.conflicts || []).length === 0 &&
        (!workflow || workflow.workflow_status === 'CREATED' || workflow.workflow_status === 'INTAKE_COMPLETED' || workflow.current_stage === 'NOT_STARTED')
      ) {
        await apiClient.post(`/cases/${caseId}/workflow/start`).catch(() => {});
      }
      onUpdate();
    } catch (err: any) {
      setError(getApiErrorMessage(err, 'Failed to upload document'));
    } finally {
      setUploading(false);
    }
  };

  const startWorkflow = async () => {
    setStarting(true);
    try {
      await apiClient.post(`/cases/${caseId}/workflow/start`);
      onUpdate();
    } catch (err: any) {
      setError(getApiErrorMessage(err, 'Failed to start workflow'));
    } finally {
      setStarting(false);
    }
  };

  if (loading) {
    return (
      <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-8 flex items-center justify-center text-sm text-slate-500">
        <Activity className="animate-spin mr-2" size={18} /> Loading intake data...
      </div>
    );
  }

  const renderFieldValue = (val: string | undefined | null) => {
    if (!val || val.toLowerCase() === 'missing') return <StatusBadge status="MISSING" size="sm" />;
    if (val.toLowerCase() === 'unclear') return <StatusBadge status="UNCLEAR" size="sm" />;
    return <span className="text-slate-800 whitespace-pre-wrap">{val}</span>;
  };

  const clinicalRows = data?.intake_result ? [
    {
      label: 'Diagnosis',
      value: (
        <span>
          {renderFieldValue(data.intake_result.diagnosis_extracted)}
          {data.intake_result.diagnosis_code && (
            <span className="ml-2 font-mono text-xs text-slate-500">({data.intake_result.diagnosis_code})</span>
          )}
        </span>
      ),
    },
    { label: 'Procedure', value: renderFieldValue(data.intake_result.procedure_extracted) },
    { label: 'Symptoms & Duration', value: renderFieldValue(data.intake_result.symptoms) },
    { label: 'Prior Treatments', value: renderFieldValue(data.intake_result.prior_treatments) },
    { label: 'Clinical Findings', value: renderFieldValue(data.intake_result.clinical_findings) },
  ] : [];

  return (
    <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
      <DocumentViewerModal document={viewerDoc} onClose={() => setViewerDoc(null)} />
      {/* Slim Header */}
      <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <ClipboardList size={18} className="text-blue-600" />
          <span className="font-bold text-sm text-slate-800">Intake</span>
          {data?.document?.file_name && (
            <>
              <span className="text-slate-300">&bull;</span>
              <span className="inline-flex items-center gap-1.5 text-xs text-slate-600">
                <FileText size={13} className="text-blue-500" />
                <span className="font-medium">{data.document.file_name}</span>
                {data.document.file_type && (
                  <span className="text-[10px] bg-slate-200/80 text-slate-600 px-1.5 py-0.5 rounded uppercase font-semibold">
                    {data.document.file_type}
                  </span>
                )}
              </span>
              {data.document.document_id && data.document.document_id !== 'UNKNOWN' && (
                <button
                  type="button"
                  onClick={() =>
                    setViewerDoc({
                      documentId: data.document.document_id,
                      filename: data.document.file_name,
                      subtitle: 'Clinical Intake Note',
                    })
                  }
                  className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold text-blue-600 hover:text-blue-700 hover:bg-blue-50 rounded border border-blue-200 bg-white transition-colors cursor-pointer"
                >
                  <Eye size={12} /> View File
                </button>
              )}
            </>
          )}
        </div>

        {data?.intake_status === 'COMPLETED' && (data.conflicts || []).length === 0 && !readOnly && (
          <button
            onClick={startWorkflow}
            disabled={starting}
            className={`px-3 py-1.5 rounded-lg font-semibold text-xs flex items-center gap-1.5 transition-colors text-white cursor-pointer ${
              starting
                ? 'bg-slate-400 cursor-not-allowed'
                : workflow && workflow.workflow_status !== 'CREATED' && workflow.workflow_status !== 'INTAKE_COMPLETED'
                  ? 'bg-amber-500 hover:bg-amber-600'
                  : 'bg-emerald-600 hover:bg-emerald-700'
            }`}
          >
            {starting ? <Activity size={14} className="animate-spin" /> : <CheckCircle size={14} />}
            {starting
              ? 'Running...'
              : workflow && workflow.workflow_status !== 'CREATED' && workflow.workflow_status !== 'INTAKE_COMPLETED'
                ? 'Re-run Evaluation'
                : 'Start Evaluation'}
          </button>
        )}
      </div>

      {!data ? (
        <div className="p-6">
          {readOnly ? (
            <div className="text-center text-sm text-slate-500 py-6">Waiting for clinical note upload...</div>
          ) : (
            <div
              className="border-2 border-dashed border-slate-300 rounded-xl bg-slate-50 hover:bg-slate-100 transition-colors p-10 text-center cursor-pointer flex flex-col items-center justify-center"
              onClick={() => !uploading && fileInputRef.current?.click()}
            >
              {uploading ? (
                <>
                  <Activity size={36} className="text-blue-500 animate-spin mb-3" />
                  <h3 className="text-sm font-bold text-slate-900">Extracting Clinical Note...</h3>
                  <p className="text-xs text-slate-500 mt-1">Extracting clinical details and starting policy checks.</p>
                </>
              ) : (
                <>
                  <Upload size={36} className="text-slate-400 mb-3" />
                  <h3 className="text-sm font-bold text-slate-900">Upload Clinical Note</h3>
                  <p className="text-xs text-slate-500 max-w-sm mt-1 mb-4">
                    Drag &amp; drop or click to upload the clinical note (PDF, DOCX, TXT). Details will be extracted and evaluated automatically.
                  </p>
                  <span className="bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-lg font-semibold text-xs shadow-xs">
                    Browse Files
                  </span>
                </>
              )}
              <input
                type="file"
                ref={fileInputRef}
                onChange={handleUpload}
                className="hidden"
                accept=".pdf,.doc,.docx,.txt"
              />
            </div>
          )}
          {error && (
            <div className="mt-4 text-rose-600 text-xs p-3 bg-rose-50 border border-rose-200 rounded-lg flex items-center gap-2">
              <AlertTriangle size={15} /> {error}
            </div>
          )}
        </div>
      ) : (
        <div>
          {/* Conflicts Table (only if conflicts exist) */}
          {data.conflicts && data.conflicts.length > 0 && (
            <div className="p-4 bg-amber-50 border-b border-amber-200 space-y-2.5">
              <div className="flex items-center justify-between gap-3 flex-wrap">
                <div className="flex items-center gap-2 text-xs font-bold text-amber-900">
                  <AlertTriangle className="text-amber-600" size={16} />
                  <span>Document mismatch detected — upload the matching clinical note to proceed</span>
                </div>
                {!readOnly && (
                  <>
                    <button
                      onClick={() => !uploading && fileInputRef.current?.click()}
                      disabled={uploading}
                      className="bg-amber-600 hover:bg-amber-700 disabled:bg-amber-400 text-white px-3 py-1.5 rounded-lg font-semibold text-xs flex items-center gap-1.5 cursor-pointer"
                    >
                      {uploading ? <Activity size={13} className="animate-spin" /> : <Upload size={13} />}
                      {uploading ? 'Extracting...' : 'Upload Correct Document'}
                    </button>
                    <input
                      type="file"
                      ref={fileInputRef}
                      onChange={handleUpload}
                      className="hidden"
                      accept=".pdf,.doc,.docx,.txt"
                    />
                  </>
                )}
              </div>
              <table className="w-full text-left text-xs bg-white rounded-lg border border-amber-200 overflow-hidden">
                <thead className="bg-amber-100/60 text-[10px] uppercase tracking-wider text-amber-900 font-bold">
                  <tr>
                    <th className="px-3 py-2">Field</th>
                    <th className="px-3 py-2">Case Form</th>
                    <th className="px-3 py-2">Uploaded Document</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-amber-100">
                  {data.conflicts.map((c: any, i: number) => (
                    <tr key={i}>
                      <td className="px-3 py-2 font-semibold capitalize text-amber-950">{c.field}</td>
                      <td className="px-3 py-2 text-slate-700">{c.case_form_value}</td>
                      <td className="px-3 py-2 font-medium text-rose-700">{c.extracted_value}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* Compact 2-Column Clinical Summary Table */}
          <table className="w-full text-left text-xs">
            <tbody className="divide-y divide-slate-100">
              {clinicalRows.map((row) => (
                <tr key={row.label} className="hover:bg-slate-50/60">
                  <th className="w-48 px-5 py-3 font-bold text-slate-800 align-top bg-slate-50/40">
                    {row.label}
                  </th>
                  <td className="px-5 py-3 font-normal text-slate-700 leading-relaxed">{row.value}</td>
                </tr>
              ))}
            </tbody>
          </table>

          {error && (
            <div className="m-4 p-3 bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium rounded-lg flex items-center gap-2">
              <AlertTriangle size={14} /> {error}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
