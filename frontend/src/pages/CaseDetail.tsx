import { useEffect, useState, useRef } from 'react';
import { useParams, useLocation } from 'react-router-dom';
import apiClient from '../api/client';
import type { CaseSummary, WorkflowStatus } from '../types/domain';
import { IntakePanel } from './CaseDetailPanels/IntakePanel';
import { PolicyPanel } from './CaseDetailPanels/PolicyPanel';
import { EvidencePanel } from './CaseDetailPanels/EvidencePanel';
import { PacketPanel } from './CaseDetailPanels/PacketPanel';
import { InsurerDecisionPanel } from './CaseDetailPanels/InsurerDecisionPanel';
import { AppealPanel } from './CaseDetailPanels/AppealPanel';
import { CostPanel } from './CaseDetailPanels/CostPanel';
import { AuditTimeline } from './CaseDetailPanels/AuditTimeline';
import { StatusBadge } from '../components/StatusBadge';
import { CaseDetailSkeleton } from '../components/Skeleton';
import { Stepper, type Step } from '../components/Stepper';
import { RefreshCcw, AlertCircle, Printer } from 'lucide-react';
import { cn } from '../components/Layout';
import { CopyButton } from '../components/CopyButton';
import { formatPatientLabel, formatPayerLabel, formatProcedureLabel, formatStageLabel } from '../utils/clinicalLabels';

const STEP_COUNT = 6;

export default function CaseDetail() {
  const { id } = useParams<{ id: string }>();
  const location = useLocation();
  const initialTab = (location.state as { initialTab?: string } | null)?.initialTab || 'overview';
  const [summary, setSummary] = useState<CaseSummary | null>(null);
  const [workflow, setWorkflow] = useState<WorkflowStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<string>(initialTab);

  const fetchState = () => {
    if (!id) return;
    apiClient.get(`/cases/${id}`)
      .then((sumRes) => {
        const caseData: CaseSummary = sumRes.data.data;
        setSummary(caseData);
        if (caseData?.workflow) {
          setWorkflow({
            case_id: id,
            workflow_status: caseData.workflow.status,
            current_stage: caseData.workflow.current_stage,
            human_action_required: caseData.workflow.human_action_required,
            required_action: null,
            created_at: caseData.created_at || '',
            updated_at: caseData.updated_at || '',
          });
        }
      })
      .catch(console.error)
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    setActiveTab(initialTab);
    lastStageRef.current = null;
    fetchState();
  }, [id]);

  // Auto-polling for real-time AI updates & insurer determinations
  useEffect(() => {
    if (!workflow) return;

    // Check if the case is waiting for insurer email response or active in AI graph
    const isWaitingForInsurer =
      workflow.current_stage === 'wait_for_insurer_gate' ||
      workflow.workflow_status === 'WAITING_FOR_INSURER' ||
      workflow.workflow_status === 'SUBMITTED' ||
      Boolean(summary?.insurer?.is_reconsideration_pending) ||
      (activeTab === 'decision' && !summary?.insurer?.decision);

    const activeAiStages = new Set([
      'intake_node',
      'policy_node',
      'evidence_node',
      'packet_node',
      'submission_node',
      'status_appeal_node',
      'appeal_node',
      'appeal_submission_node',
      'cost_estimator_node',
    ]);

    const isActivelyRunning =
      !isWaitingForInsurer &&
      !workflow.human_action_required &&
      activeAiStages.has(workflow.current_stage) &&
      workflow.workflow_status !== 'COMPLETED' &&
      workflow.workflow_status !== 'CREATED' &&
      workflow.workflow_status !== 'INTAKE_COMPLETED' &&
      workflow.workflow_status !== 'INTAKE_CONFLICT' &&
      workflow.workflow_status !== 'POLICY_NOT_FOUND' &&
      workflow.workflow_status !== 'POLICY_UNCERTAIN';

    if (isActivelyRunning) {
      const interval = setInterval(() => {
        if (!document.hidden) fetchState();
      }, 5000);
      return () => clearInterval(interval);
    }

    if (isWaitingForInsurer) {
      const interval = setInterval(() => {
        if (!document.hidden) fetchState();
      }, 3600000);
      return () => clearInterval(interval);
    }
  }, [id, workflow?.workflow_status, workflow?.current_stage, workflow?.human_action_required, summary?.insurer?.decision, summary?.insurer?.is_reconsideration_pending, activeTab]);

  const lastStageRef = useRef<string | null>(null);

  // Auto-navigate to tabs based on workflow stage
  useEffect(() => {
    if (!workflow) return;

    if (lastStageRef.current && lastStageRef.current !== workflow.current_stage) {
      const stage = workflow.current_stage;
      if (stage === 'policy_node') {
        if (activeTab === 'intake') setActiveTab('policy');
      }
      else if (stage === 'evidence_node' || stage === 'human_evidence_gate') {
        if (activeTab === 'intake' || activeTab === 'policy') setActiveTab('evidence');
      }
      else if (stage === 'packet_node' || stage === 'human_packet_review_gate') {
        // If they just submitted evidence, move them to the packet review tab
        if (activeTab === 'evidence' || activeTab === 'overview') setActiveTab('packet');
      }
      else if (stage === 'submission_node' || stage === 'wait_for_insurer_gate') {
        // If they just approved the packet, move them to the decision tab
        if (activeTab === 'packet') setActiveTab('decision');
      }
    }
    lastStageRef.current = workflow.current_stage;
  }, [workflow?.current_stage, workflow?.workflow_status, activeTab]);

  if (loading) return <CaseDetailSkeleton />;
  if (!summary || !workflow || !id) return <div className="p-12 text-center text-rose-500">Case not found.</div>;

  // Map every graph node (including the human gates) onto a visible step, so
  // pausing at a gate still shows the preceding stages as completed.
  const STAGE_TO_STEP: Record<string, number> = {
    NOT_STARTED: 0,
    intake_node: 0,
    policy_node: 1,
    evidence_node: 2,
    human_evidence_gate: 2,
    packet_node: 3,
    human_packet_review_gate: 3,
    human_submission_gate: 3,
    submission_node: 4,
    wait_for_insurer_gate: 4,
    status_appeal_node: 5,
    human_appeal_review_gate: 5,
    appeal_submission_node: 5,
    cost_estimator_node: 6,
    human_cost_review_gate: 6,
  };

  const isPolicyNotFound =
    workflow.workflow_status === 'POLICY_NOT_FOUND' ||
    workflow.workflow_status === 'POLICY_UNCERTAIN' ||
    (workflow.current_stage === 'policy_node' && workflow.human_action_required);

  const isPreStart =
    ['CREATED', 'INTAKE_COMPLETED', 'INTAKE_CONFLICT'].includes(workflow.workflow_status) ||
    workflow.current_stage === 'NOT_STARTED';

  const isFinished = workflow.current_stage === 'COMPLETED' && !isPolicyNotFound && !isPreStart;
  const currentStageIndex = isFinished
    ? STEP_COUNT
    : (isPolicyNotFound ? 1 : STAGE_TO_STEP[workflow.current_stage] ?? 0);

  const getStepStatus = (index: number): Step['status'] => {
    if (index === 0) {
      if (workflow.workflow_status === 'CREATED') return 'current';
      if (workflow.workflow_status === 'INTAKE_CONFLICT') return 'warning';
      return 'completed';
    }
    if (index === 1) {
      if (isPolicyNotFound) return 'error';
      if (currentStageIndex === 1) {
        return workflow.human_action_required ? 'warning' : 'current';
      }
      if (currentStageIndex > 1) return 'completed';
      return 'pending';
    }
    if (isPolicyNotFound) return 'pending';
    if (isFinished) return 'completed';
    if (index < currentStageIndex) return 'completed';
    if (index === currentStageIndex) {
      if (workflow.human_action_required) return 'warning';
      return 'current';
    }
    return 'pending';
  };

  const steps: Step[] = [
    { id: 'intake', label: 'Intake', status: getStepStatus(0) },
    { id: 'policy', label: 'Policy', status: getStepStatus(1) },
    { id: 'evidence', label: 'Evidence', status: getStepStatus(2) },
    { id: 'review', label: 'Review', status: getStepStatus(3) },
    { id: 'insurer', label: 'Insurer', status: getStepStatus(4) },
    { id: 'decision', label: 'Decision', status: getStepStatus(5) },
  ];

  // Tab Logic — also driven by what actually exists on the case, so a tab does
  // not disappear just because the workflow has moved on.
  const showPacket = !isPolicyNotFound && currentStageIndex >= 3;
  const showDecision = !isPolicyNotFound && (currentStageIndex >= 4 || !!summary.insurer?.decision);
  const showAppeal = !isPolicyNotFound && (
    (!!summary.appeal?.status && summary.appeal.status !== 'NOT_REQUIRED') ||
    (summary.appeal?.cycle_count ?? 0) > 0 ||
    !!summary.appeal?.submission_id ||
    !!summary.appeal?.has_appeal ||
    workflow.current_stage === 'human_appeal_review_gate' ||
    workflow.current_stage === 'status_appeal_node' ||
    workflow.current_stage === 'appeal_submission_node'
  );
  const showCost = !isPolicyNotFound && (currentStageIndex >= 6 || !!summary.cost?.status || isFinished);

  const tabs = [
    { id: 'overview', label: 'Overview' },
    { id: 'intake', label: 'Intake' },
    { id: 'policy', label: 'Policy' },
    { id: 'evidence', label: 'Evidence' },
    ...(showPacket ? [{ id: 'packet', label: 'Packet' }] : []),
    ...(showDecision ? [{ id: 'decision', label: 'Insurer Decision' }] : []),
    ...(showAppeal ? [{ id: 'appeal', label: 'Appeal' }] : []),
    ...(showCost ? [{ id: 'cost', label: 'Cost Estimate' }] : []),
    { id: 'audit', label: 'Audit Trail' },
  ];

  const handleResolveGate = () => {
    let target = 'overview';
    if (workflow.current_stage === 'intake_node') target = 'intake';
    else if (workflow.current_stage === 'human_packet_review_gate') target = 'packet';
    else if (workflow.current_stage === 'human_evidence_gate') target = 'evidence';
    else if (workflow.current_stage === 'wait_for_insurer_gate') target = 'decision';
    else if (workflow.current_stage === 'human_appeal_review_gate') target = 'appeal';
    else if (workflow.current_stage === 'human_cost_review_gate') target = 'cost';
    setActiveTab(target);
  };

  return (
    <div className="space-y-6 pb-24 max-w-6xl mx-auto print:space-y-0 print:pb-0 print:max-w-none print:w-full">
      {/* Case Header Card (Static Top Overview) */}
      <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden no-print">
        <div className="p-6">
          <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
            <div>
              <div className="flex items-center gap-3 mb-1 flex-wrap">
                <div className="flex items-center gap-2">
                  <h1 className="text-2xl font-bold text-slate-900 tracking-tight font-mono">{id}</h1>
                  <CopyButton text={id} size="sm" variant="badge" label="Copy ID" />
                </div>
                <StatusBadge status={workflow.human_action_required ? 'REVIEW_REQUIRED' : workflow.workflow_status} size="md" />
                {summary.insurer?.is_reconsideration_pending ? (
                  <StatusBadge status="APPEAL_SUBMITTED" size="md" />
                ) : (
                  summary.insurer?.decision && <StatusBadge status={summary.insurer.decision} size="md" />
                )}
              </div>
              <p className="text-slate-500 font-medium">Prior Authorization Request</p>

              <div className="flex flex-wrap gap-8 text-sm mt-5">
                <div>
                  <span className="block text-[11px] font-bold text-slate-400 uppercase tracking-wider mb-1">Patient</span>
                  <span className="font-semibold text-slate-800 flex items-center gap-1.5">
                    {formatPatientLabel(summary.patient.patient_id)}
                    <CopyButton text={summary.patient.patient_id} size="xs" variant="ghost" title="Copy Patient ID" />
                  </span>
                </div>
                <div>
                  <span className="block text-[11px] font-bold text-slate-400 uppercase tracking-wider mb-1">Payer</span>
                  <span className="font-semibold text-slate-800">{formatPayerLabel(summary.request.payer_id)}</span>
                </div>
                <div>
                  <span className="block text-[11px] font-bold text-slate-400 uppercase tracking-wider mb-1">Procedure</span>
                  <span className="font-semibold text-slate-800">{formatProcedureLabel(summary.request.procedure_id)}</span>
                </div>
                {summary.patient?.member_id && (
                  <div>
                    <span className="block text-[11px] font-bold text-slate-400 uppercase tracking-wider mb-1">Member ID</span>
                    <span className="font-mono font-semibold text-slate-800 flex items-center gap-1">
                      {summary.patient.member_id}
                      <CopyButton text={summary.patient.member_id} size="xs" variant="ghost" title="Copy Member ID" />
                    </span>
                  </div>
                )}
                {summary.request?.provider_npi && (
                  <div>
                    <span className="block text-[11px] font-bold text-slate-400 uppercase tracking-wider mb-1">Provider NPI</span>
                    <span className="font-mono font-semibold text-slate-800 flex items-center gap-1">
                      {summary.request.provider_npi}
                      <CopyButton text={summary.request.provider_npi} size="xs" variant="ghost" title="Copy Provider NPI" />
                    </span>
                  </div>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => window.print()}
                className="px-3 py-2 bg-white border border-slate-300 text-slate-700 text-sm font-medium rounded-lg hover:bg-slate-50 shadow-sm flex items-center gap-2 transition-colors cursor-pointer"
                title="Print or Export Case Summary"
              >
                <Printer size={16} className="text-slate-500" />
                <span>Print</span>
              </button>
              <button
                onClick={fetchState}
                className="px-4 py-2 bg-white border border-slate-300 text-slate-700 text-sm font-medium rounded-lg hover:bg-slate-50 shadow-sm flex items-center gap-2 transition-colors cursor-pointer"
              >
                <RefreshCcw size={16} className={loading ? "animate-spin" : ""} /> Refresh
              </button>
            </div>
          </div>
        </div>

        {/* Workflow Visualizer */}
        <div className="bg-slate-50 border-t border-slate-200 px-8 py-2">
          <Stepper steps={steps} />
        </div>
      </div>

      {workflow.human_action_required && (
        <div className="bg-amber-50/90 border border-amber-300 ring-1 ring-amber-400/25 p-5 rounded-xl flex items-start gap-4 shadow-sm no-print">
          <div className="relative mt-0.5 shrink-0">
            <AlertCircle className="text-amber-600" size={24} />
            <span className="absolute -top-1 -right-1 flex h-2.5 w-2.5">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-amber-400 opacity-75"></span>
              <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-amber-500"></span>
            </span>
          </div>
          <div>
            <h3 className="text-base font-bold text-amber-900 flex items-center gap-2">
              Human Review Gate Active
            </h3>
            <div className="mt-1 text-sm text-amber-800">
              The AI workflow has paused and requires human intervention at the <strong>{formatStageLabel(workflow.current_stage)}</strong> stage.
            </div>
            <button
              onClick={handleResolveGate}
              className="mt-3 text-amber-900 bg-amber-200/80 hover:bg-amber-200 px-3.5 py-1.5 rounded-lg text-xs font-bold transition-colors border border-amber-300 shadow-2xs inline-flex items-center gap-1.5 cursor-pointer"
            >
              Resolve Review Gate &rarr;
            </button>
          </div>
        </div>
      )}

      {/* Persistent Sticky Case Context & Tabs Bar */}
      <div className="sticky top-16 z-20 bg-white/95 backdrop-blur-md border border-slate-200/90 rounded-xl shadow-sm px-4 pt-3 pb-1 no-print transition-all">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-2 border-b border-slate-100">
          {/* Left Context: Patient, Case, Payer, Status */}
          <div className="flex items-center gap-2.5 flex-wrap min-w-0">
            <div className="flex items-center gap-1 font-mono font-bold text-slate-900 text-sm">
              <span>{id}</span>
              <CopyButton text={id} size="xs" variant="ghost" title="Copy Case ID" />
            </div>
            <span className="text-slate-300">&bull;</span>
            <div className="text-xs font-semibold text-slate-800 truncate">
              {formatPatientLabel(summary.patient.patient_id)}
            </div>
            <span className="text-slate-300 hidden md:inline">&bull;</span>
            <div className="text-xs text-slate-500 hidden md:flex items-center gap-1 truncate">
              <span className="text-slate-700 font-medium">{formatPayerLabel(summary.request.payer_id)}</span>
              <span>/</span>
              <span className="text-slate-700 font-medium">{formatProcedureLabel(summary.request.procedure_id)}</span>
            </div>
            <div className="ml-1">
              <StatusBadge status={workflow.human_action_required ? 'REVIEW_REQUIRED' : workflow.workflow_status} size="sm" />
            </div>
          </div>

          {/* Right Context Actions */}
          <div className="flex items-center gap-2 shrink-0">
            {workflow.human_action_required && (
              <button
                type="button"
                onClick={handleResolveGate}
                className="text-xs font-bold bg-amber-500 hover:bg-amber-600 text-white px-3 py-1 rounded-md shadow-2xs flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <AlertCircle size={13} />
                <span>Resolve Gate</span>
              </button>
            )}
            <button
              type="button"
              onClick={fetchState}
              className="text-xs font-semibold text-slate-700 hover:text-slate-900 bg-slate-50 hover:bg-slate-100 border border-slate-200 px-2.5 py-1 rounded-md transition-colors flex items-center gap-1.5 cursor-pointer shadow-2xs"
              title="Refresh Case State"
            >
              <RefreshCcw size={12} className={loading ? "animate-spin" : ""} />
              <span>Refresh</span>
            </button>
          </div>
        </div>

        {/* Sticky Tabs Navigation */}
        <nav className="flex space-x-6 overflow-x-auto pt-1 scrollbar-none" aria-label="Tabs">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={cn(
                "whitespace-nowrap py-2.5 px-1 border-b-2 font-semibold text-xs tracking-wide transition-colors cursor-pointer",
                activeTab === tab.id
                  ? "border-blue-600 text-blue-600"
                  : "border-transparent text-slate-500 hover:text-slate-800 hover:border-slate-300"
              )}
            >
              {tab.label}
            </button>
          ))}
        </nav>
      </div>

      {/* Tab Content */}
      <div className="mt-6">
        {activeTab === 'overview' && (
          <div className="space-y-6">
            <IntakePanel caseId={id} onUpdate={fetchState} workflow={workflow} readOnly={true} />
            <PolicyPanel caseId={id} workflow={workflow} />
            <EvidencePanel caseId={id} onUpdate={fetchState} workflow={workflow} />
          </div>
        )}

        {activeTab === 'intake' && (
          <div>
            <IntakePanel caseId={id} onUpdate={fetchState} workflow={workflow} />
          </div>
        )}

        {activeTab === 'policy' && (
          <div>
            <PolicyPanel caseId={id} workflow={workflow} />
          </div>
        )}

        {activeTab === 'evidence' && (
          <div>
            <EvidencePanel caseId={id} onUpdate={fetchState} workflow={workflow} />
          </div>
        )}

        {showPacket && activeTab === 'packet' && (
          <div>
            <PacketPanel caseId={id} onUpdate={fetchState} currentStage={workflow.current_stage} />
          </div>
        )}

        {showDecision && activeTab === 'decision' && (
          <div>
            <InsurerDecisionPanel
              caseId={id}
              onUpdate={fetchState}
              currentStage={workflow.current_stage}
              caseSummary={summary}
              activeTab={activeTab}
              onNavigateToAppeal={() => setActiveTab('appeal')}
            />
          </div>
        )}

        {showAppeal && activeTab === 'appeal' && (
          <div>
            <AppealPanel caseId={id} onUpdate={fetchState} currentStage={workflow.current_stage} caseSummary={summary} />
          </div>
        )}

        {showCost && activeTab === 'cost' && (
          <div>
            <CostPanel caseId={id} onUpdate={fetchState} currentStage={workflow.current_stage} caseData={summary} />
          </div>
        )}

        {activeTab === 'audit' && (
          <div>
            <AuditTimeline caseId={id} />
          </div>
        )}
      </div>
    </div>
  );
}
