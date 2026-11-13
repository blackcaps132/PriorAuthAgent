from pydantic import BaseModel, Field
from typing import List, Optional

class PolicyEvidenceItem(BaseModel):
    evidence_id: str = Field(description="Unique ID for this evidence item (use chunk ID if available)")
    quote: str = Field(description="Exact quote from the policy document")
    source_document: str = Field(description="Name of the source document")
    source_page: int = Field(description="Page number, default to 0 if unknown")
    source_section: str = Field(description="Section of the policy")
    effective_date: str = Field(description="Effective date of the policy")
    payer_id: str = Field(description="The payer ID")
    procedure_id: str = Field(description="The procedure ID")

class PolicyRequirementItem(BaseModel):
    requirement_id: str = Field(description="Must exactly match a Requirement ID authored in the policy document (e.g. PAYER_001-PROC_001-R01). Never invent one.")
    payer_id: str = Field(description="The payer ID")
    procedure_id: str = Field(description="The procedure ID")
    description: str = Field(description="Description of what is required")
    requirement_type: str = Field(description="Type: CLINICAL_CRITERIA, DOCUMENTATION, IMAGING, LAB_RESULT, CONSERVATIVE_TREATMENT, REFERRAL, MEDICAL_NECESSITY, OTHER")
    mandatory: bool = Field(description="Is this requirement strictly mandatory?")
    evidence_expected: str = Field(description="What kind of patient evidence is expected to fulfill this?")
    evidence_source: str = Field(
        default="CLINICAL_DOCUMENT",
        description="Where the Evidence Agent must look: INTAKE (current clinical note), PATIENT_HISTORY (prior checkups/treatments), or CLINICAL_DOCUMENT (supporting report metadata).",
    )
    document_type: Optional[str] = Field(
        default=None,
        description="For CLINICAL_DOCUMENT requirements, the document type that satisfies it (e.g. XRAY_REPORT).",
    )
    document_recency: Optional[str] = Field(
        default=None,
        description="For CLINICAL_DOCUMENT requirements, how recent the document must be (e.g. '6 months').",
    )
    body_part: Optional[str] = Field(
        default=None,
        description="For CLINICAL_DOCUMENT requirements, the body part / context the document must cover.",
    )
    source_document: str = Field(description="Source document name")
    source_page: int = Field(description="Source page number")
    source_section: str = Field(description="Source section")
    effective_date: str = Field(description="Policy effective date")

class PolicyAgentExtraction(BaseModel):
    """The structured output requested from the LLM after reading policy chunks."""
    policy_status: str = Field(description="Must be 'COMPLETED' if successful, or 'POLICY_UNCERTAIN' if evidence is insufficient/conflicting.")
    policy_requirements: List[PolicyRequirementItem] = Field(description="List of extracted requirements. Must be empty if POLICY_UNCERTAIN.")
    policy_error: Optional[str] = Field(description="If POLICY_UNCERTAIN, explain exactly why (e.g. 'No policy found', 'Ambiguous criteria'). Otherwise null.")

class PolicyReviewRequest(BaseModel):
    decision: str = Field(description="Must be 'APPROVE' or 'REJECT'")
    reviewer_id: str = Field(description="ID or name of the reviewer")
    comment: Optional[str] = Field(None, description="Optional comment from reviewer")
