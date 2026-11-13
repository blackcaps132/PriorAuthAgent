import { useEffect, useState, useRef } from 'react';
import apiClient, { getApiErrorMessage } from '../../api/client';
import { ChevronDown, ChevronRight, Activity, Upload, CheckCircle, AlertTriangle, FileText, Bot } from 'lucide-react';
import { StatusBadge } from '../../components/StatusBadge';

export function IntakePanel({ caseId, onUpdate, workflow, readOnly = false }: { caseId: string, onUpdate: () => void, workflow?: any, readOnly?: boolean }) {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [expanded, setExpanded] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  
  const fileInputRef = useRef<HTMLInputElement>(null);

  const fetchIntake = () => {
    setLoading(true);
    apiClient.get(`/cases/${caseId}/intake`)
      .then(res => {
        setData(res.data);
      })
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
      fetchIntake();
      onUpdate();
    } catch (err: any) {
      setError(getApiErrorMessage(err, "Failed to upload document"));
    } finally {
      setUploading(false);
    }
  };

  const [starting, setStarting] = useState(false);

  const startWorkflow = async () => {
    setStarting(true);
    try {
      await apiClient.post(`/cases/${caseId}/workflow/start`);
      onUpdate();
    } catch (err: any) {
      setError(getApiErrorMessage(err, "Failed to start workflow"));
    } finally {
      setStarting(false);
    }
  };

  if (loading) return (
    <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-8 flex items-center justify-center text-slate-500">
      <Activity className="animate-spin mr-2" size={20} /> Loading intake data...
    </div>
  );

  const renderFieldValue = (val: string | undefined | null) => {
    if (!val || val.toLowerCase() === 'missing') {
      return <StatusBadge status="MISSING" size="sm" />;
    }
    if (val.toLowerCase() === 'unclear') {
      return <StatusBadge status="UNCLEAR" size="sm" />;
    }
    return <span className="text-slate-900 font-medium">{val}</span>;
  };

  return (
    <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden mt-6">
      <button 
        onClick={() => setExpanded(!expanded)}
        className="w-full flex items-center justify-between p-5 bg-slate-50 border-b border-slate-200 hover:bg-slate-100/80 transition-colors"
      >
        <div className="flex items-center gap-3 text-slate-800 font-bold tracking-tight">
          <Bot size={20} className="text-blue-600" />
          INTAKE AGENT
        </div>
        {expanded ? <ChevronDown size={20} className="text-slate-500" /> : <ChevronRight size={20} className="text-slate-500" />}
      </button>

      {expanded && (
        <div className="p-0">
          {!data ? (
            <div className="p-8">
              {readOnly ? (
                <div className="text-center text-slate-500 py-8">
                  Waiting for clinical note to be uploaded on the Intake tab...
                </div>
              ) : (
                <div 
                  className="border-2 border-dashed border-slate-300 rounded-xl bg-slate-50 hover:bg-slate-100 transition-colors p-12 text-center cursor-pointer flex flex-col items-center justify-center relative"
                  onClick={() => !uploading && fileInputRef.current?.click()}
                >
                  {uploading ? (
                    <>
                      <Activity size={48} className="text-blue-500 animate-spin mb-4" />
                      <h3 className="text-lg font-bold text-slate-900 mb-1">Extracting Document...</h3>
                      <p className="text-sm text-slate-500">Running OCR and passing through the Intake AI agent.</p>
                    </>
                  ) : (
                    <>
                      <Upload size={48} className="text-slate-400 mb-4" />
                      <h3 className="text-lg font-bold text-slate-900 mb-2">Upload Clinical Note</h3>
                      <p className="text-sm text-slate-500 max-w-sm mx-auto mb-6">Drag & drop or click to upload the supporting clinical document (PDF, DOCX). The Intake Agent will extract required patient details automatically.</p>
                      <span className="bg-blue-600 hover:bg-blue-700 text-white px-5 py-2.5 rounded-lg font-medium text-sm transition-colors shadow-sm inline-block">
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
              {error && <div className="mt-4 text-rose-500 text-sm p-3 bg-rose-50 rounded-lg flex items-center gap-2"><AlertTriangle size={16} /> {error}</div>}
            </div>
          ) : (
            <div className="flex flex-col">
              
              {/* Document Source Metadata */}
              <div className="bg-slate-50 p-5 border-b border-slate-200 flex flex-wrap gap-4 items-center justify-between">
                <div>
                  <h3 className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-1">Source Document</h3>
                  <div className="flex items-center gap-2">
                    <FileText size={16} className="text-blue-500" />
                    <span className="text-sm font-semibold text-slate-700">{data.document?.file_name}</span>
                    <span className="text-[10px] bg-slate-200 text-slate-600 px-2 py-0.5 rounded uppercase font-bold tracking-wider">{data.document?.file_type}</span>
                  </div>
                </div>
                
                {data.intake_status === 'COMPLETED' && (data.conflicts || []).length === 0 && !readOnly && (
                  <button 
                    onClick={startWorkflow}
                    disabled={starting}
                    className={`px-4 py-2 rounded-lg font-medium text-sm flex items-center gap-2 transition-colors shadow-sm text-white ${starting ? 'bg-slate-400 cursor-not-allowed' : (workflow && workflow.workflow_status !== 'CREATED' && workflow.workflow_status !== 'INTAKE_COMPLETED' ? 'bg-amber-500 hover:bg-amber-600' : 'bg-emerald-600 hover:bg-emerald-700')}`}
                  >
                    {starting ? <Activity size={16} className="animate-spin" /> : <CheckCircle size={16} />}
                    {starting ? 'Starting...' : (workflow && workflow.workflow_status !== 'CREATED' && workflow.workflow_status !== 'INTAKE_COMPLETED' ? 'Restart Workflow' : 'Verify & Start Workflow')}
                  </button>
                )}
              </div>
              
              {/* Conflicts Alert */}
              {data.conflicts && data.conflicts.length > 0 && (
                <div className="m-6 mb-0 bg-amber-50 border border-amber-200 p-4 rounded-xl flex items-start gap-3">
                  <AlertTriangle className="text-amber-600 mt-0.5 shrink-0" size={20} />
                  <div className="flex-1">
                    <h3 className="text-sm font-bold text-amber-900">Metadata Conflicts Detected</h3>
                    <p className="text-xs text-amber-800 mb-2 mt-1">The uploaded clinical note contains information that contradicts the initial case form. Please upload the correct document to proceed.</p>
                    <ul className="text-xs text-amber-800 space-y-1 bg-amber-100/50 p-3 rounded-lg border border-amber-200/50 mb-3">
                      {data.conflicts.map((c: any, i: number) => (
                        <li key={i} className="flex gap-2">
                          <span className="font-bold min-w-24 capitalize">{c.field}:</span>
                          <span>Case form says <strong>"{c.case_form_value}"</strong> but Document says <strong>"{c.extracted_value}"</strong>.</span>
                        </li>
                      ))}
                    </ul>
                    {!readOnly && (
                      <>
                        <button 
                          onClick={() => !uploading && fileInputRef.current?.click()}
                          disabled={uploading}
                          className="bg-amber-600 hover:bg-amber-700 disabled:bg-amber-400 text-white px-4 py-2 rounded-lg font-medium text-sm flex items-center gap-2 transition-colors shadow-sm"
                        >
                          {uploading ? <Activity size={16} className="animate-spin" /> : <Upload size={16} />}
                          {uploading ? "Extracting..." : "Upload Correct Document"}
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
                </div>
              )}

              {/* Extracted Data Grids */}
              <div className="p-6 grid grid-cols-1 md:grid-cols-2 gap-x-12 gap-y-8">
                
                <div className="col-span-1 md:col-span-2">
                  <h4 className="text-[11px] font-bold text-slate-400 uppercase tracking-wider border-b border-slate-200 pb-2 mb-4">Patient & Request Context</h4>
                  <div className="grid grid-cols-1 md:grid-cols-4 gap-6 text-sm">
                    <div>
                      <span className="block text-slate-500 mb-1">Diagnosis</span>
                      {renderFieldValue(data.intake_result?.diagnosis_extracted)}
                      <span className="text-slate-400 ml-2 text-xs">({data.intake_result?.diagnosis_code})</span>
                    </div>
                    <div>
                      <span className="block text-slate-500 mb-1">Procedure</span>
                      {renderFieldValue(data.intake_result?.procedure_extracted)}
                    </div>
                  </div>
                </div>

                <div className="col-span-1 md:col-span-2">
                  <h4 className="text-[11px] font-bold text-slate-400 uppercase tracking-wider border-b border-slate-200 pb-2 mb-4">Clinical Information</h4>
                  <div className="grid grid-cols-1 gap-6 text-sm">
                    <div>
                      <span className="block text-slate-500 mb-2 font-medium">Symptoms & Duration</span>
                      <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 shadow-xs">
                        {renderFieldValue(data.intake_result?.symptoms)}
                      </div>
                    </div>
                    <div>
                      <span className="block text-slate-500 mb-2 font-medium">Prior Treatments</span>
                      <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 shadow-xs">
                        {renderFieldValue(data.intake_result?.prior_treatments)}
                      </div>
                    </div>
                    <div>
                      <span className="block text-slate-500 mb-2 font-medium">Clinical Findings (Exam/Imaging)</span>
                      <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 shadow-xs whitespace-pre-wrap">
                        {renderFieldValue(data.intake_result?.clinical_findings)}
                      </div>
                    </div>
                  </div>
                </div>

              </div>
              
              {error && <div className="m-6 mt-0 p-4 bg-rose-50 border border-rose-200 text-rose-700 text-sm font-medium rounded-xl flex items-center gap-2"><AlertTriangle size={16} /> {error}</div>}
              
            </div>
          )}
        </div>
      )}
    </div>
  );
}
