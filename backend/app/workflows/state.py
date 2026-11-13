from typing import TypedDict, List, Dict, Any, Optional

class PriorAuthGraphState(TypedDict, total=False):
    """
    LangGraph state schema spanning the lifecycle of a Prior Auth case.

    Only structured information and references are kept here. The uploaded
    clinical document itself stays on disk and in SQLite; the state carries the
    document reference, its extraction status and the structured Intake result.
    """
    case_id: str
    
    # Clinical document reference (binary content is never stored in state)
    document_id: Optional[str]
    document_filename: Optional[str]
    document_type: Optional[str]
    extraction_status: Optional[str]
    extraction_error: Optional[str]

    # Intake Result
    intake_result: Dict[str, Any]
    intake_status: Optional[str]
    intake_missing_fields: List[str]
    intake_conflicts: List[Dict[str, Any]]
    intake_error: Optional[str]
    
    # Policy Routing Variables
    payer_id: str
    procedure_id: Optional[str]
    
    # Policy Agent Result
    policy_query: Optional[str]
    policy_retrieved_evidence: List[Dict[str, Any]]
    policy_requirements: List[Dict[str, Any]]
    policy_status: Optional[str] # "PENDING", "COMPLETED", "POLICY_UNCERTAIN", "FAILED"
    policy_error: Optional[str]

    # Evidence Agent Result
    patient_evidence: Dict[str, Any]
    evidence_assessment: List[Dict[str, Any]]
    missing_evidence: List[Dict[str, Any]]
    evidence_status: str # "PENDING", "COMPLETE", "INCOMPLETE", "REVIEW_REQUIRED", "FAILED"
    evidence_error: Optional[str]
    evidence_revision: int
    evidence_run_id: Optional[str]

    # Packet Agent Result
    packet_draft: Dict[str, Any]
    pa_submission: Dict[str, Any]
    medical_necessity_letter: Dict[str, Any]
    packet_supporting_evidence: List[Dict[str, Any]]
    packet_validation: Dict[str, Any]
    packet_status: str # "PENDING", "DRAFT_READY", "INCOMPLETE", "FAILED"
    packet_error: Optional[str]

    # Human Review State
    human_review_status: str
    review_requested_at: Optional[str]
    reviewer_id: Optional[str]
    review_decision: Optional[str]
    review_comment: Optional[str]
    reviewed_at: Optional[str]
    packet_revision: int
    review_changes: List[Dict[str, Any]]
    workflow_status: str

    # Submission State
    submission_id: Optional[str]
    submission_status: str # "PENDING", "SUBMITTED", "FAILED"
    submission_channel: str
    submission_message_id: Optional[str]
    submission_recipient: Optional[str]
    submitted_at: Optional[str]
    submission_error: Optional[str]
    
    # Phase 16: Insurer Decision State
    insurer_email_message_id: Optional[str]
    insurer_decision_status: Optional[str]
    insurer_authorization_number: Optional[str]
    insurer_denial_code: Optional[str]
    insurer_denial_reason: Optional[str]
    insurer_decision_date: Optional[str]
    insurer_parsed_response: Dict[str, Any]
    decision_error: Optional[str]
    
    # Phase 17: Status & Appeal State
    appeal_analysis: Dict[str, Any]
    appeal_requirements: List[Dict[str, Any]]
    appeal_supporting_evidence: List[Dict[str, Any]]
    appeal_draft: Dict[str, Any]
    appeal_status: Optional[str]
    appeal_review_status: Optional[str]
    appeal_review_comment: Optional[str]
    appeal_revision: Optional[int]
    appeal_submission_id: Optional[str]
    appeal_cycle_count: int
    appeal_cycle_limit: int
    status_error: Optional[str]
    
    # Phase 18: Cost Estimator State
    cost_input: Optional[Dict[str, Any]]
    cost_estimate: Optional[Dict[str, Any]]
    cost_status: Optional[str]
    cost_error: Optional[str]
    cost_calculation_breakdown: Optional[Dict[str, Any]]
    cost_missing_inputs: Optional[List[str]]
    cost_estimated_at: Optional[str]
    cost_review_status: Optional[str]
    cost_review_comment: Optional[str]
    cost_reviewed_by: Optional[str]
    cost_reviewed_at: Optional[str]
