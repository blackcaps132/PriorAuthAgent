export interface CaseSummary {
  case_id: string;
  status?: string;
  patient: { patient_id: string; name?: string | null; dob?: string | null; member_id?: string | null };
  request: {
    payer_id: string;
    payer_name?: string | null;
    procedure_id: string | null;
    procedure_name?: string | null;
    procedure_code?: string | null;
    provider_name?: string | null;
    provider_npi?: string | null;
  };
  workflow: {
    status: string;
    current_stage: string;
    human_action_required: boolean;
  };
  insurer: {
    decision: string | null;
    authorization_number: string | null;
    decision_date?: string | null;
    denial_code?: string | null;
    denial_reason?: string | null;
    is_reconsideration_pending?: boolean;
    previous_decision?: string | null;
    previous_denial_code?: string | null;
    previous_denial_reason?: string | null;
  };
  appeal: { status: string | null; cycle_count?: number; submission_id?: string | null; has_appeal?: boolean };
  cost: {
    status: string | null;
    allowed_amount?: number | null;
    estimated_patient_responsibility?: number | null;
    calculation?: any;
  };
  created_at?: string;
  updated_at?: string;
}

export interface WorkflowStatus {
  case_id: string;
  workflow_status: string;
  current_stage: string;
  human_action_required: boolean;
  required_action: string | null;
  created_at: string;
  updated_at: string;
}

export interface IntakeResult {
  case_id: string;
  patient_identifiers: string;
  diagnosis_extracted: string;
  diagnosis_code: string;
  procedure_extracted: string;
  symptoms: string;
  prior_treatments: string;
  clinical_findings: string;
  evidence_quotes: Record<string, string>;
}

export interface PolicyRequirement {
  requirement_id: string;
  description: string;
  mandatory: boolean;
  status: string;
  source: Record<string, any>;
}

export interface PolicyCitation {
  evidence_id: string;
  quote: string;
  source_document: string;
  source_page: number | null;
  source_section: string | null;
  effective_date: string | null;
}

export interface PolicyResponse {
  case_id?: string;
  payer_id: string;
  procedure_id: string;
  requirements: PolicyRequirement[];
  evidence: PolicyCitation[];
  policy_status: string;
  error?: string | null;
}

export interface EvidenceAssessment {
  requirement_id: string;
  description: string;
  status: string;
  evidence: {
    evidence_id: string;
    document_id?: string;
    source_document_id: string;
    source_type: string;
    quote: string;
  }[];
  missing_evidence: string | null;
  rejected_upload?: {
    filename: string;
    reason: string;
  } | null;
}

export interface EvidenceResponse {
  case_id: string;
  evidence_status: string;
  evidence_revision: number;
  assessments: EvidenceAssessment[];
  supporting_evidence: any[];
  missing_evidence: any[];
  error: string | null;
}

export interface PacketResponse {
  case_id: string;
  packet_status: string;
  packet_revision: number;
  human_review_status: string;
  medical_necessity_letter: string;
  medical_necessity_letter_sections: Record<string, string>;
  pa_submission: Record<string, any>;
  supporting_evidence: any[];
  validation_status: Record<string, any>;
  policy_traceability: any[];
  evidence_traceability: any[];
  missing_evidence: any[];
  error: string | null;
}

export interface InsurerDecisionResponse {
  case_id: string;
  status: string;
  authorization_number: string | null;
  decision_date: string | null;
  denial_code: string | null;
  denial_reason: string | null;
}

export interface AppealResponse {
  case_id: string;
  appeal_status: string;
  appeal_revision: number;
  appeal_cycle_count: number;
  appeal_review_status: string;
  appeal_submission_id: string | null;
  denial_analysis: {
    decision_status?: string;
    denial_code?: string | null;
    denial_reason?: string | null;
    missing_requirements?: string[];
    suggested_evidence_sources?: string[];
    related_requirements?: { requirement_id: string; description: string; status: string }[];
    additional_evidence_needed?: string[];
    appeal_rationale?: string;
  };
  appeal_draft: {
    title?: string;
    content?: string;
    warning_label?: string;
  };
}

export interface CostResponse {
  case_id: string;
  status: string;
  authorization_number: string | null;
  estimated_at: string | null;
  inputs: {
    allowed_amount?: number;
    deductible_remaining?: number;
    copay?: number;
    coinsurance_rate?: number;
    out_of_pocket_max?: number;
    remaining_out_of_pocket_max?: number;
    in_network?: boolean;
    [key: string]: any;
  };
  calculation: {
    estimated_patient_responsibility?: number;
    deductible_applied?: number;
    coinsurance_amount?: number;
    copay?: number;
    out_of_pocket_limit_applied?: number;
  };
  estimate: { patient_responsibility?: number };
  missing_inputs: string[];
  error: string | null;
  recipient_email?: string | null;
  benefit_metadata?: {
    edi_trace_id?: string;
    fee_schedule_code?: string;
    service_category?: string;
    plan_name?: string;
    payer_id?: string;
    payer_name?: string;
    procedure_id?: string;
    procedure_name?: string;
    procedure_code?: string;
    patient_name?: string;
    synced_at?: string;
  };
  review: {
    status: string;
    reviewer_id?: string | null;
    comment?: string | null;
    reviewed_at?: string | null;
  };
  revision: number;
  disclaimer: string;
}

export interface AuditEvent {
  event_id: string;
  event_type: string;
  actor: string;
  timestamp: string;
  metadata: Record<string, any>;
}

export interface AuditResponse {
  case_id: string;
  events: AuditEvent[];
}

export interface DocumentResponse {
  id: string;
  case_id?: string | null;
  patient_id: string;
  filename: string;
  doc_type: string;
  uploaded_by: string;
  status: string;
  created_at?: string;
}

