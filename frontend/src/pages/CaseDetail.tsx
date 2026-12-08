import { useEffect, useState, useRef, useCallback } from 'react';
import { useParams, useLocation, Link } from 'react-router-dom';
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
import { RefreshCcw, AlertCircle, ArrowLeft, History } from 'lucide-react';
import { cn } from '../components/Layout';
import { CopyButton } from '../components/CopyButton';
import { QuickSearchButton } from '../components/StickyPageHeader';
import { formatPatientLabel, formatPayerLabel, formatProcedureLabel } from '../utils/clinicalLabels';

const STAGE_TO_TAB: Record<string, string> = {
  NOT_STARTED: 'intake',
  intake_node: 'intake',
  policy_node: 'policy',
  evidence_node: 'evidence',
  human_evidence_gate: 'evidence',
  packet_node: 'packet',
  human_packet_review_gate: 'packet',
  human_submission_gate: 'packet',
  submission_node: 'decision',
  wait_for_insurer_gate: 'decision',
  status_appeal_node: 'appeal',
  human_appeal_review_gate: 'appeal',
  appeal_submission_node: 'appeal',
  cost_estimator_node: 'cost',
  human_cost_review_gate: 'cost',
};

const STAGE_TO_STEP_ORDER: Record<string, number> = {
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

function resolveDefaultTab(
  wf: WorkflowStatus,
  summary: CaseSummary,
  isPolicyNotFound: boolean,
  showCost: boolean
): string {
  if (isPolicyNotFound) return 'policy';
  if (wf.workflow_status === 'DRAFT' || wf.workflow_status === 'CREATED' || wf.workflow_status === 'INTAKE_COMPLETED' || wf.workflow_status === 'INTAKE_CONFLICT') {
    return 'intake';
  }
  if (wf.current_stage === 'COMPLETED') {
    if (showCost) return 'cost';
    if (summary.insurer?.decision) return 'decision';
    return 'intake';
  }
  return STAGE_TO_TAB[wf.current_stage] || 'intake';
}

export default function CaseDetail() {
  const { id } = useParams<{ id: string }>();
  const location = useLocation();
  const explicitInitialTab = (location.state as { initialTab?: string } | null)?.initialTab || null;

  const [summary, setSummary] = useState<CaseSummary | null>(null);
  const [workflow, setWorkflow] = useState<WorkflowStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const [activeTab, setActiveTab] = useState<string>(explicitInitialTab || 'intake');
  const hasInitializedTabRef = useRef<boolean>(Boolean(explicitInitialTab));
  const lastStageRef = useRef<string | null>(null);

  const fetchState = useCallback((isManualRefresh = false) => {
    if (!id) return;
    if (isManualRefresh) setRefreshing(true);
    apiClient.get(`/cases/${id}`)
      .then((sumRes) => {
        const caseData: CaseSummary = sumRes.data.data;
        setSummary(caseData);
        if (caseData?.workflow) {
          const wf: WorkflowStatus = {
            case_id: id,
            workflow_status: caseData.workflow.status,
            current_stage: caseData.workflow.current_stage,
            human_action_required: caseData.workflow.human_action_required,
            required_action: null,
            created_at: caseData.created_at || '',
            updated_at: caseData.updated_at || '',
          };
          setWorkflow(wf);

          if (!hasInitializedTabRef.current) {
            const pnf =
              wf.workflow_status === 'POLICY_NOT_FOUND' ||
              wf.workflow_status === 'POLICY_UNCERTAIN' ||
              (wf.current_stage === 'policy_node' && wf.human_action_required);
            const preStart =
              ['DRAFT', 'CREATED', 'INTAKE_COMPLETED', 'INTAKE_CONFLICT'].includes(wf.workflow_status) ||
              wf.current_stage === 'NOT_STARTED';
            const finished = wf.current_stage === 'COMPLETED' && !pnf && !preStart;
            const stageIdx = finished ? 6 : (STAGE_TO_STEP_ORDER[wf.current_stage] ?? 0);
            const hasCost = !pnf && (stageIdx >= 6 || Boolean(caseData.cost?.status) || (finished && caseData.insurer?.decision === 'APPROVED'));
            setActiveTab(resolveDefaultTab(wf, caseData, pnf, hasCost));
            hasInitializedTabRef.current = true;
          }
        }
        if (isManualRefresh) {
          setRefreshKey((k) => k + 1);
        }
      })
      .catch(console.error)
      .finally(() => {
        setLoading(false);
        if (isManualRefresh) setRefreshing(false);
      });
  }, [id]);

  useEffect(() => {
    hasInitializedTabRef.current = Boolean(explicitInitialTab);
    setActiveTab(explicitInitialTab || 'intake');
    lastStageRef.current = null;
    fetchState();
  }, [id, explicitInitialTab, fetchState]);

  // Auto-polling for real-time updates while AI nodes are running
  useEffect(() => {
    if (!workflow) return;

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
      workflow.workflow_status !== 'DRAFT' &&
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
      }, 10000);
      return () => clearInterval(interval);
    }
  }, [id, workflow, summary?.insurer?.decision, summary?.insurer?.is_reconsideration_pending, activeTab, fetchState]);

  // Auto-advance active view when workflow progresses to a new stage
  useEffect(() => {
    if (!workflow) return;

    if (lastStageRef.current && lastStageRef.current !== workflow.current_stage) {
      const stage = workflow.current_stage;
      if (stage === 'policy_node' && activeTab === 'intake') {
        setActiveTab('policy');
      } else if ((stage === 'evidence_node' || stage === 'human_evidence_gate') && (activeTab === 'intake' || activeTab === 'policy')) {
        setActiveTab('evidence');
      } else if ((stage === 'packet_node' || stage === 'human_packet_review_gate') && activeTab === 'evidence') {
        setActiveTab('packet');
      } else if ((stage === 'submission_node' || stage === 'wait_for_insurer_gate') && activeTab === 'packet') {
        setActiveTab('decision');
      } else if ((stage === 'cost_estimator_node' || stage === 'human_cost_review_gate') && activeTab === 'decision') {
        setActiveTab('cost');
      }
    }
    lastStageRef.current = workflow.current_stage;
  }, [workflow, activeTab]);

  if (loading) return <CaseDetailSkeleton />;
  if (!summary || !workflow || !id) return <div className="p-12 text-center text-rose-500">Case not found.</div>;

  const isPolicyNotFound =
    workflow.workflow_status === 'POLICY_NOT_FOUND' ||
    workflow.workflow_status === 'POLICY_UNCERTAIN' ||
    (workflow.current_stage === 'policy_node' && workflow.human_action_required);

  const isPreStart =
    ['DRAFT', 'CREATED', 'INTAKE_COMPLETED', 'INTAKE_CONFLICT'].includes(workflow.workflow_status) ||
    workflow.current_stage === 'NOT_STARTED';

  const isFinished = workflow.current_stage === 'COMPLETED' && !isPolicyNotFound && !isPreStart;
  const currentStageIndex = isFinished
    ? 6
    : (isPolicyNotFound ? 1 : STAGE_TO_STEP_ORDER[workflow.current_stage] ?? 0);

  const showPacket = !isPolicyNotFound && !isPreStart && currentStageIndex >= 3;
  const showDecision = !isPolicyNotFound && !isPreStart && (currentStageIndex >= 4 || Boolean(summary.insurer?.decision));
  const showAppeal = !isPolicyNotFound && !isPreStart && (
    (Boolean(summary.appeal?.status) && summary.appeal.status !== 'NOT_REQUIRED') ||
    (summary.appeal?.cycle_count ?? 0) > 0 ||
    Boolean(summary.appeal?.submission_id) ||
    Boolean(summary.appeal?.has_appeal) ||
    workflow.current_stage === 'human_appeal_review_gate' ||
    workflow.current_stage === 'status_appeal_node' ||
    workflow.current_stage === 'appeal_submission_node'
  );
  const showCost = !isPolicyNotFound && !isPreStart && (
    currentStageIndex >= 6 ||
    Boolean(summary.cost?.status) ||
    (isFinished && summary.insurer?.decision === 'APPROVED')
  );

  const getStepStatus = (stepId: string): Step['status'] => {
    switch (stepId) {
      case 'intake':
        if (workflow.workflow_status === 'DRAFT' || workflow.workflow_status === 'CREATED') return 'current';
        if (workflow.workflow_status === 'INTAKE_CONFLICT') return 'warning';
        return 'completed';

      case 'policy':
        if (isPreStart) return 'pending';
        if (isPolicyNotFound) return 'error';
        if (currentStageIndex === 1) return workflow.human_action_required ? 'warning' : 'current';
        return currentStageIndex > 1 || isFinished ? 'completed' : 'pending';

      case 'evidence':
        if (isPreStart || isPolicyNotFound) return 'pending';
        if (workflow.current_stage === 'human_evidence_gate') return 'warning';
        if (workflow.current_stage === 'evidence_node') return 'current';
        return currentStageIndex > 2 || isFinished ? 'completed' : 'pending';

      case 'packet':
        if (isPolicyNotFound || currentStageIndex < 3) return 'pending';
        if (workflow.current_stage === 'human_packet_review_gate' || workflow.current_stage === 'human_submission_gate') {
          return 'warning';
        }
        if (workflow.current_stage === 'packet_node') return 'current';
        return currentStageIndex > 3 || isFinished ? 'completed' : 'pending';

      case 'decision':
        if (isPolicyNotFound || !showDecision) return 'pending';
        if (summary.insurer?.decision === 'APPROVED' || isFinished) return 'completed';
        if (summary.insurer?.is_reconsideration_pending || workflow.current_stage === 'wait_for_insurer_gate' || workflow.current_stage === 'submission_node') {
          return 'current';
        }
        if (summary.insurer?.decision === 'DENIED') return 'warning';
        return 'pending';

      case 'appeal':
        if (!showAppeal) return 'pending';
        if (summary.insurer?.decision === 'APPROVED') return 'completed';
        if (workflow.current_stage === 'human_appeal_review_gate') return 'warning';
        if (workflow.current_stage === 'status_appeal_node' || workflow.current_stage === 'appeal_submission_node' || summary.insurer?.is_reconsideration_pending) {
          return 'current';
        }
        return summary.appeal?.status === 'SUBMITTED' ? 'completed' : 'pending';

      case 'cost':
        if (!showCost) return 'pending';
        if (isFinished) return 'completed';
        if (workflow.current_stage === 'human_cost_review_gate') return 'warning';
        if (workflow.current_stage === 'cost_estimator_node') return 'current';
        return 'pending';

      default:
        return 'pending';
    }
  };

  const isIntakePending = workflow.workflow_status === 'DRAFT' || workflow.workflow_status === 'CREATED';
  const steps: Step[] = [
    { id: 'intake', label: 'Intake', status: getStepStatus('intake'), disabled: false },
    { id: 'policy', label: 'Policy', status: getStepStatus('policy'), disabled: isPreStart && isIntakePending },
    { id: 'evidence', label: 'Evidence', status: getStepStatus('evidence'), disabled: isPolicyNotFound || (isPreStart && isIntakePending) },
    { id: 'packet', label: 'Draft', status: getStepStatus('packet'), disabled: !showPacket },
    { id: 'decision', label: 'Decision', status: getStepStatus('decision'), disabled: !showDecision },
    ...(showAppeal ? [{ id: 'appeal', label: 'Appeal', status: getStepStatus('appeal'), disabled: false }] : []),
    ...(showCost ? [{ id: 'cost', label: 'Cost', status: getStepStatus('cost'), disabled: false }] : []),
  ];

  const actionTargetTab = resolveDefaultTab(workflow, summary, isPolicyNotFound, showCost);
  const showJumpToAction = workflow.human_action_required && activeTab !== actionTargetTab;

  const actionButtonLabel: Record<string, string> = {
    intake: 'Verify Intake',
    policy: 'Review Policy',
    evidence: 'Upload Docs',
    packet: 'Review Draft',
    decision: 'View Decision',
    appeal: 'Review Appeal',
    cost: 'Review Cost',
  };

  return (
    <div className="pb-20 print:pb-0">
      {/* Single Compact Sticky Header + Interactive Workflow Checklist */}
      <div className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-slate-200 shadow-2xs no-print">
        <div className="max-w-6xl mx-auto px-6 sm:px-8 py-3 space-y-2.5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 pb-2.5 border-b border-slate-100">
          {/* Left: Back + Case ID + Status + Inline Clinical Context */}
          <div className="min-w-0 space-y-1">
            <div className="flex items-center gap-2 flex-wrap">
              <Link
                to="/cases"
                className="text-xs font-medium text-slate-500 hover:text-blue-600 inline-flex items-center gap-1 mr-1 transition-colors"
              >
                <ArrowLeft size={13} /> Cases
              </Link>
              <span className="text-slate-300">/</span>
              <h1 className="text-base font-bold text-slate-900 tracking-tight font-mono">{id}</h1>
              <CopyButton text={id} size="xs" variant="ghost" title="Copy Case ID" />
              <StatusBadge
                status={workflow.human_action_required ? 'REVIEW_REQUIRED' : workflow.workflow_status}
                size="sm"
              />
              {summary.insurer?.is_reconsideration_pending && (
                <StatusBadge status="APPEAL_SUBMITTED" size="sm" />
              )}
            </div>

            <div className="flex items-center gap-x-3 gap-y-1 flex-wrap text-xs text-slate-600">
              <span className="font-semibold text-slate-800">{formatPatientLabel(summary.patient.patient_id)}</span>
              <span className="text-slate-300">&bull;</span>
              <span>{formatPayerLabel(summary.request.payer_id)}</span>
              <span className="text-slate-300">&bull;</span>
              <span className="font-medium text-slate-800">{formatProcedureLabel(summary.request.procedure_id)}</span>
              {summary.patient?.member_id && (
                <>
                  <span className="text-slate-300 hidden sm:inline">&bull;</span>
                  <span className="font-mono text-[11px] text-slate-500 hidden sm:inline">
                    Member: {summary.patient.member_id}
                  </span>
                </>
              )}
            </div>
          </div>

          {/* Right: Contextual Action + Activity Toggle + Print + Refresh */}
          <div className="flex items-center gap-2 shrink-0 flex-wrap">
            {showJumpToAction && (
              <button
                type="button"
                onClick={() => setActiveTab(actionTargetTab)}
                className="text-xs font-bold bg-amber-500 hover:bg-amber-600 text-white px-3 py-1.5 rounded-lg shadow-2xs flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <AlertCircle size={13} />
                <span>{actionButtonLabel[actionTargetTab] || 'Review Now'} &rarr;</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setActiveTab(activeTab === 'audit' ? actionTargetTab : 'audit')}
              className={cn(
                'text-xs font-semibold border px-2.5 py-1.5 rounded-lg transition-colors flex items-center gap-1.5 cursor-pointer',
                activeTab === 'audit'
                  ? 'bg-slate-800 text-white border-slate-800'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              )}
              title="Toggle Activity Log"
            >
              <History size={13} />
              <span>Activity</span>
            </button>

            <button
              type="button"
              onClick={() => fetchState(true)}
              disabled={refreshing}
              className="text-xs font-semibold text-slate-700 hover:text-slate-900 bg-white hover:bg-slate-50 border border-slate-200 px-2.5 py-1.5 rounded-lg transition-colors flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              title="Refresh Case"
            >
              <RefreshCcw size={13} className={loading || refreshing ? 'animate-spin text-blue-600' : ''} />
              <span className="hidden sm:inline">{refreshing ? 'Refreshing...' : 'Refresh'}</span>
            </button>

            <QuickSearchButton />
          </div>
        </div>

        {/* Interactive Workflow Checklist (Clicking any unlocked step opens its view) */}
        <Stepper
          steps={steps}
          activeStepId={activeTab}
          onSelectStep={(stepId) => setActiveTab(stepId)}
        />
        </div>
      </div>

      {/* Active Stage Content */}
      <div key={refreshKey} className="max-w-6xl mx-auto px-6 sm:px-8 pt-5 print:p-0 print:max-w-none print:w-full">
        {activeTab === 'intake' && (
          <IntakePanel caseId={id} onUpdate={fetchState} workflow={workflow} />
        )}

        {activeTab === 'policy' && (
          <PolicyPanel caseId={id} workflow={workflow} />
        )}

        {activeTab === 'evidence' && (
          <EvidencePanel caseId={id} onUpdate={fetchState} workflow={workflow} />
        )}

        {showPacket && activeTab === 'packet' && (
          <PacketPanel caseId={id} onUpdate={fetchState} currentStage={workflow.current_stage} />
        )}

        {showDecision && activeTab === 'decision' && (
          <InsurerDecisionPanel
            caseId={id}
            onUpdate={fetchState}
            currentStage={workflow.current_stage}
            caseSummary={summary}
            activeTab={activeTab}
            onNavigateToAppeal={() => setActiveTab('appeal')}
          />
        )}

        {showAppeal && activeTab === 'appeal' && (
          <AppealPanel caseId={id} onUpdate={fetchState} currentStage={workflow.current_stage} caseSummary={summary} />
        )}

        {showCost && activeTab === 'cost' && (
          <CostPanel caseId={id} onUpdate={fetchState} currentStage={workflow.current_stage} caseData={summary} />
        )}

        {activeTab === 'audit' && (
          <AuditTimeline caseId={id} />
        )}
      </div>
    </div>
  );
}
