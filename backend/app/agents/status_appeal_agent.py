import json
import logging
from typing import Dict, Any, List, Optional
from pydantic import BaseModel, Field

from app.services.llm_service import LLMService
from app.services.prompt_service import get_prompt, format_prompt
from app.models.domain import IntakeResult, PolicyRequirement, EvidenceResult, Document, InsurerDecision

logger = logging.getLogger(__name__)
llm_service = LLMService()

class RelatedRequirement(BaseModel):
    requirement_id: str = Field(description="The ID of the policy requirement")
    description: str = Field(description="Description of the requirement")
    status: str = Field(description="Status of the requirement (e.g. MISSING, MET)")

class AppealAnalysisExtraction(BaseModel):
    related_requirements: List[RelatedRequirement] = Field(description="Policy requirements related to the denial")
    additional_evidence_needed: List[str] = Field(description="List of extra evidence/documents needed to appeal")
    appeal_rationale: str = Field(description="Rationale to include in the appeal draft")

APPEAL_SYSTEM_PROMPT = get_prompt("appeal_system_prompt")

# Payer outcomes that keep the case on the non-approval path.
NON_APPROVAL_STATUSES = ("DENIED", "MORE_INFORMATION_REQUIRED")

class StatusAppealAgent:
    """
    Phase 17 Agent to process insurer decisions and draft appeals if denied.
    """
    
    @staticmethod
    def process_decision(
        decision: InsurerDecision,
        intake: IntakeResult,
        policy: PolicyRequirement,
        evidence: EvidenceResult,
        documents: List[Document]
    ) -> Dict[str, Any]:
        """
        Process the decision. Returns a dictionary with the results to be stored in the state/Appeal table.
        """
        if decision.decision_status == "APPROVED":
            return {
                "appeal_status": "NOT_REQUIRED",
                "workflow_status": "APPROVED",
                "analysis": None,
                "draft": None
            }
            
        if decision.decision_status in NON_APPROVAL_STATUSES:
            # Check if we can run analysis
            policy_reqs = json.loads(policy.requirements_json) if policy and policy.requirements_json else []
            evidence_assess = json.loads(evidence.assessment_json) if evidence and evidence.assessment_json else []
            missing_evidence = json.loads(evidence.missing_evidence_json) if evidence and evidence.missing_evidence_json else []
            
            # Combine all text from available docs
            doc_texts = "\n\n".join([f"Doc {d.filename}: {d.extracted_text}" for d in documents if d.extracted_text])
            
            system_prompt = get_prompt("appeal_system_prompt")
            prompt = format_prompt(
                "appeal_user_prompt",
                decision_status=decision.decision_status,
                denial_code=decision.denial_code,
                denial_reason=decision.denial_reason,
                policy_reqs_json=json.dumps(policy_reqs, indent=2),
                evidence_assess_json=json.dumps(evidence_assess, indent=2),
                missing_evidence_json=json.dumps(missing_evidence, indent=2),
                doc_texts=doc_texts,
            )
            # Call LLM
            extraction = llm_service.generate_structured(
                prompt=f"{system_prompt}\n\n{prompt}",
                schema=AppealAnalysisExtraction
            )
                
            related_requirements = [req.model_dump() for req in extraction.related_requirements]
            analysis = {
                "decision_status": decision.decision_status,
                "denial_code": decision.denial_code,
                "denial_reason": decision.denial_reason,
                "related_requirements": related_requirements,
                "additional_evidence_needed": extraction.additional_evidence_needed,
                # Flattened aliases consumed by the review console.
                "missing_requirements": [
                    r.get("description") or r.get("requirement_id")
                    for r in related_requirements
                    if r.get("status") != "MET"
                ],
                "suggested_evidence_sources": extraction.additional_evidence_needed,
                "appeal_rationale": extraction.appeal_rationale,
            }
            
            # Format the Draft
            draft_content = f"""# Appeal for Prior Authorization

**Case ID:** {decision.case_id}
**Payer Outcome:** {decision.decision_status}

**Insurer Denial:**
- Code: {decision.denial_code}
- Reason: {decision.denial_reason}

**Appeal Rationale:**
{extraction.appeal_rationale}

**Requested Action:**
We kindly request a reconsideration of this denial based on the clinical context provided.

---
DRAFT — REQUIRES HUMAN REVIEW
"""
            draft = {
                "title": "Appeal for Prior Authorization",
                "content": draft_content,
                "warning_label": "DRAFT — REQUIRES HUMAN REVIEW",
            }
            
            # The Appeal Agent prepares the draft directly for human review on the Appeal screen,
            # allowing optional attachment of supplemental PDFs directly without bouncing back to Evidence.
            appeal_status = "DRAFT_READY"
            workflow_status = "APPEAL_HUMAN_REVIEW"
                
            return {
                "appeal_status": appeal_status,
                "workflow_status": workflow_status,
                "analysis": analysis,
                "draft": draft
            }
            
        return {
            "appeal_status": "NOT_REQUIRED",
            "workflow_status": decision.decision_status,
            "analysis": None,
            "draft": None
        }
