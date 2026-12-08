import type { CaseSummary } from '../types/domain';

export function mapCaseSummary(c: any): CaseSummary {
  const workflow = c.workflow || {
    status: c.status || 'DRAFT',
    current_stage: c.status || 'DRAFT',
    human_action_required: false,
  };
  return {
    case_id: c.id || c.case_id || '',
    status: c.status,
    patient: {
      patient_id: c.patient_id || c.patient?.patient_id || '',
      name: c.patient?.name || null,
    },
    request: {
      payer_id: c.payer_id || c.request?.payer_id || '',
      procedure_id: c.procedure_id || c.request?.procedure_id || null,
      procedure_code: c.request?.procedure_code || null,
      provider_name: c.provider_name || null,
    },
    workflow,
    insurer: c.insurer || { decision: null, authorization_number: null },
    appeal: c.appeal || { status: null },
    cost: c.cost || { status: null },
    created_at: c.created_at || '',
    updated_at: c.updated_at || '',
  };
}

export function getCaseOutcome(c: any): 'APPROVED' | 'DENIED' | 'AWAITING' {
  if (c.insurer?.is_reconsideration_pending) return 'AWAITING';
  if (c.insurer?.decision === 'APPROVED') return 'APPROVED';
  if (c.insurer?.decision === 'DENIED') return 'DENIED';
  if (c.status === 'APPROVED') return 'APPROVED';
  if (c.status === 'DENIED') return 'DENIED';
  if (c.workflow?.status === 'APPROVED') return 'APPROVED';
  if (c.workflow?.status === 'DENIED') return 'DENIED';

  const stage = c.workflow?.current_stage || '';
  const wfStatus = c.workflow?.status || '';

  if (wfStatus === 'POLICY_NOT_FOUND' || c.status === 'POLICY_NOT_FOUND') {
    return 'AWAITING';
  }
  if (stage === 'human_cost_review_gate' || wfStatus === 'COST_ESTIMATION') return 'APPROVED';
  if (stage === 'COMPLETED' && (c.status === 'APPROVED' || c.insurer?.decision === 'APPROVED' || wfStatus === 'COMPLETED')) {
    return 'APPROVED';
  }
  if (stage === 'human_appeal_review_gate' || wfStatus === 'APPEAL_HUMAN_REVIEW') return 'DENIED';

  return 'AWAITING';
}

export function isPendingReviewCase(c: CaseSummary): boolean {
  const stage = c.workflow?.current_stage || '';
  const status = c.workflow?.status || '';
  const isHumanReq = c.workflow?.human_action_required;

  if (isCompletedCase(c)) return false;
  if (stage === 'COMPLETED' || status === 'COMPLETED') return false;
  if (stage === 'wait_for_insurer_gate' || status === 'WAITING_FOR_INSURER' || c.insurer?.is_reconsideration_pending) {
    return false;
  }

  return Boolean(
    isHumanReq ||
    stage === 'human_evidence_gate' ||
    stage === 'human_packet_review_gate' ||
    stage === 'human_submission_gate' ||
    stage === 'human_cost_review_gate' ||
    stage === 'human_appeal_review_gate' ||
    stage === 'packet_node' ||
    stage === 'NOT_STARTED' ||
    status === 'WAITING_FOR_EVIDENCE' ||
    status === 'EVIDENCE_VERIFIED' ||
    status === 'PACKET_HUMAN_REVIEW' ||
    status === 'DRAFT_READY' ||
    status === 'DRAFT' ||
    status === 'CREATED' ||
    status === 'INTAKE_COMPLETED' ||
    status === 'INTAKE_CONFLICT'
  );
}

export function isSubmittedCase(c: CaseSummary): boolean {
  const stage = c.workflow?.current_stage || '';
  const status = c.workflow?.status || '';
  const caseStatus = c.status || '';

  if (status === 'POLICY_NOT_FOUND' || caseStatus === 'POLICY_NOT_FOUND') return false;
  if (c.insurer?.decision || caseStatus === 'APPROVED' || caseStatus === 'DENIED') return true;

  return (
    stage === 'wait_for_insurer_gate' ||
    stage === 'human_appeal_review_gate' ||
    stage === 'human_cost_review_gate' ||
    (stage === 'COMPLETED' && (status === 'COMPLETED' || Boolean(c.insurer?.decision))) ||
    status === 'WAITING_FOR_INSURER' ||
    status === 'SUBMITTED' ||
    status === 'APPROVED' ||
    status === 'DENIED'
  );
}

export function isAppealCase(c: CaseSummary): boolean {
  if (c.insurer?.decision === 'APPROVED' || c.status === 'APPROVED') return false;
  return Boolean(
    c.insurer?.decision === 'DENIED' ||
    c.status === 'DENIED' ||
    c.workflow?.status === 'DENIED' ||
    c.workflow?.current_stage === 'human_appeal_review_gate' ||
    c.appeal?.status
  );
}

export function isCompletedCase(c: CaseSummary): boolean {
  const stage = c.workflow?.current_stage || '';
  const wfStatus = c.workflow?.status || '';
  const status = c.status || '';

  const isGenuineCompleted =
    stage === 'COMPLETED' &&
    (status === 'COMPLETED' ||
      wfStatus === 'COMPLETED' ||
      c.cost?.status === 'ESTIMATE_READY' ||
      (status === 'APPROVED' && c.insurer?.decision === 'APPROVED' && !c.workflow?.human_action_required));

  const isPolicyNotFoundCompleted =
    stage === 'COMPLETED' && (wfStatus === 'POLICY_NOT_FOUND' || status === 'POLICY_NOT_FOUND');

  return Boolean(isGenuineCompleted || isPolicyNotFoundCompleted);
}
