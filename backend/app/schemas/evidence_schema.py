from pydantic import BaseModel, Field
from typing import List, Optional

class EvidenceSourceItem(BaseModel):
    evidence_id: str = Field(description="Unique ID for the evidence found")
    quote: str = Field(description="Exact quote from the clinical document or data")
    source_type: str = Field(description="E.g., CLINICAL_NOTE, LAB_RESULT")
    source_id: str = Field(description="The ID of the source document")
    source_date: str = Field(description="Date of the evidence if available")
    field: Optional[str] = Field(None, description="Specific field name if structured data")

class RequirementAssessment(BaseModel):
    requirement_id: str = Field(description="Must exactly match a requirement_id from the Policy Agent")
    requirement_description: str = Field(description="Description of the requirement being assessed")
    status: str = Field(description="Must be 'MET', 'MISSING', or 'UNCLEAR'")
    evidence_found: bool = Field(description="True if evidence was found")
    evidence: List[EvidenceSourceItem] = Field(default_factory=list, description="Evidence items supporting the assessment")
    reason: str = Field(description="Explanation of why this status was chosen")
    confidence: str = Field(description="'HIGH', 'MEDIUM', 'LOW'")

class MissingEvidenceItem(BaseModel):
    requirement_id: str = Field(description="Must exactly match a requirement_id from the Policy Agent")
    requirement_description: str = Field(description="Description of what is missing")
    reason: str = Field(description="Why it is considered missing")
    required_for: str = Field(description="E.g., POLICY_REQUIREMENT")

class EvidenceAgentExtraction(BaseModel):
    """Structured output expected from the LLM for Evidence Agent"""
    assessments: List[RequirementAssessment] = Field(description="Assessment for EVERY policy requirement")
