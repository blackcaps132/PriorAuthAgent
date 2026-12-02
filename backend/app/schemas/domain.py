from pydantic import BaseModel, ConfigDict
from typing import Optional, Dict, Any
from datetime import datetime
from app.models.enums import CaseStatus

class PatientCreate(BaseModel):
    first_name: str
    last_name: str
    dob: str

class PatientResponse(PatientCreate):
    id: str
    email: Optional[str] = None
    created_at: datetime
    updated_at: datetime
    model_config = ConfigDict(from_attributes=True)

class PayerCreate(BaseModel):
    name: str
    effective_date: Optional[str] = "2024-01-01"
    status: Optional[str] = "ACTIVE"
    metadata_json: Optional[str] = None

class PayerResponse(PayerCreate):
    id: str
    created_at: datetime
    updated_at: datetime
    model_config = ConfigDict(from_attributes=True)

class ProcedureCreate(BaseModel):
    code: str
    name: str
    description: Optional[str] = None

class ProcedureResponse(ProcedureCreate):
    id: str
    created_at: datetime
    updated_at: datetime
    model_config = ConfigDict(from_attributes=True)

class CaseCreate(BaseModel):
    """Lightweight case form: identification only.

    Detailed clinical information is never entered here -- it comes from the
    uploaded clinical note via the Intake Agent. The procedure is optional
    because it may only be stated in that note.
    """
    patient_id: str
    payer_id: str
    member_id: Optional[str] = None
    provider_name: Optional[str] = None
    provider_npi: Optional[str] = None
    procedure_id: Optional[str] = None
    status: Optional[CaseStatus] = CaseStatus.DRAFT

class CaseUpdate(BaseModel):
    status: Optional[CaseStatus] = None
    procedure_id: Optional[str] = None
    member_id: Optional[str] = None
    provider_name: Optional[str] = None
    provider_npi: Optional[str] = None

class CaseResponse(CaseCreate):
    id: str
    created_at: datetime
    updated_at: datetime
    workflow: Optional[Dict[str, Any]] = None
    insurer: Optional[Dict[str, Any]] = None
    appeal: Optional[Dict[str, Any]] = None
    cost: Optional[Dict[str, Any]] = None
    model_config = ConfigDict(from_attributes=True)

class DocumentCreate(BaseModel):
    case_id: Optional[str] = None
    patient_id: Optional[str] = None
    filename: str
    file_path: str
    doc_type: str
    uploaded_by: str
    status: Optional[str] = "UPLOADED"
    requirement_id: Optional[str] = None
    document_date: Optional[str] = None
    body_part: Optional[str] = None

class DocumentResponse(DocumentCreate):
    id: str
    created_at: datetime
    updated_at: datetime
    model_config = ConfigDict(from_attributes=True)

class IntakeResultResponse(BaseModel):
    id: str
    case_id: str
    document_id: Optional[str]
    patient_identifiers: Optional[str]
    procedure_extracted: Optional[str]
    diagnosis_extracted: Optional[str]
    diagnosis_code: Optional[str]
    symptoms: Optional[str]
    duration: Optional[str]
    clinical_findings: Optional[str]
    prior_treatments: Optional[str]
    treatment_response: Optional[str]
    physician_information: Optional[str]
    requested_date: Optional[str]
    is_patient_mismatch: bool
    is_procedure_mismatch: bool
    mismatch_details: Optional[str]
    evidence_quotes_json: Optional[str]
    created_at: datetime
    updated_at: datetime
    model_config = ConfigDict(from_attributes=True)
# ... (Append to domain.py)
from typing import List, Dict, Any

class WorkflowStartRequest(BaseModel):
    clinical_note: str

class WorkflowStatusResponse(BaseModel):
    case_id: str
    workflow_status: str
    current_stage: str
    human_action_required: bool
    required_action: Optional[str] = None
    created_at: Optional[str] = None
    updated_at: Optional[str] = None

class CaseSummaryResponse(BaseModel):
    case_id: str
    patient: Dict[str, Any]
    request: Dict[str, Any]
    workflow: Dict[str, Any]
    insurer: Dict[str, Any]
    appeal: Dict[str, Any]
    cost: Dict[str, Any]

class PolicyEvidenceCitation(BaseModel):
    evidence_id: str
    quote: str
    source_document: str
    source_page: Optional[int]
    source_section: Optional[str]
    effective_date: Optional[str]
    payer_id: str
    procedure_id: str

class PolicyRequirementResponse(BaseModel):
    requirement_id: str
    description: str
    mandatory: bool
    status: Optional[str] = None
    source: Optional[Dict[str, Any]] = None

class PolicyAPIResponse(BaseModel):
    payer_id: str
    procedure_id: str
    requirements: List[PolicyRequirementResponse]
    evidence: List[PolicyEvidenceCitation]
    policy_status: str

class EvidenceAssessmentResponse(BaseModel):
    requirement_id: str
    status: str
    evidence: List[Dict[str, Any]]

class EvidenceAPIResponse(BaseModel):
    evidence_status: str
    assessments: List[EvidenceAssessmentResponse]
    supporting_evidence: List[Dict[str, Any]]
    missing_evidence: List[Dict[str, Any]]

class HumanReviewRequest(BaseModel):
    action: str # APPROVE, REJECT, EDIT
    reviewer_id: str
    comment: Optional[str] = None
    edited_data: Optional[Dict[str, Any]] = None

class WorkflowResumeRequest(BaseModel):
    action: str = "RESUME"
    actor_id: str

class ErrorResponse(BaseModel):
    error: Dict[str, Any]
