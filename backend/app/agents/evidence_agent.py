import json
import logging
from typing import Dict, Any, List
from app.services.llm_service import LLMService
from app.services.evidence_context import collect_valid_source_ids
from app.services.prompt_service import get_prompt, format_prompt
from app.schemas.evidence_schema import EvidenceAgentExtraction
from app.workflows.state import PriorAuthGraphState
import uuid

logger = logging.getLogger(__name__)

EVIDENCE_PROMPT = get_prompt("evidence_prompt")

def _missing_entry(req: Dict[str, Any], assessment: Dict[str, Any]) -> Dict[str, Any]:
    entry = {
        "requirement_id": assessment["requirement_id"],
        "requirement_description": assessment.get("requirement_description") or req.get("description", "Unknown"),
        "reason": assessment.get("reason", "No matching evidence found in the patient database."),
        "required_for": "POLICY_REQUIREMENT",
        "evidence_source": "PATIENT_DATABASE",
    }
    return entry


class EvidenceAgent:
    def __init__(self, llm_service: LLMService):
        self.llm_service = llm_service

    def _summarize(self, assessments: List[Dict[str, Any]], req_map: Dict[str, Any]):
        missing_evidence = []
        has_missing = False
        has_unclear = False

        for assessment in assessments:
            req = req_map.get(assessment["requirement_id"])
            if not req:
                continue
            
            if assessment["status"] == "MISSING":
                missing_evidence.append(_missing_entry(req, assessment))
                has_missing = True
            elif assessment["status"] == "UNCLEAR":
                missing_evidence.append(_missing_entry(req, assessment))
                has_unclear = True

        if has_missing:
            overall_status = "INCOMPLETE"
        elif has_unclear:
            overall_status = "REVIEW_REQUIRED"
        else:
            overall_status = "COMPLETE"

        return overall_status, missing_evidence

    def run(self, state: PriorAuthGraphState) -> PriorAuthGraphState:
        logger.info(f"EvidenceAgent started for case {state['case_id']}")

        policy_reqs = state.get("policy_requirements", [])
        if not policy_reqs:
            state["evidence_status"] = "FAILED"
            state["evidence_error"] = "No policy requirements provided."
            return state

        patient_evidence = state.get("patient_evidence", {})
        
        req_map = {r.get("requirement_id"): r for r in policy_reqs}
        history = patient_evidence.get("patient_history", [])
        documents = patient_evidence.get("clinical_documents", [])

        prompt = format_prompt(
            "evidence_prompt",
            policy_requirements=json.dumps(policy_reqs, indent=2),
            history_block=json.dumps(history, indent=2),
            documents_block=json.dumps(documents, indent=2),
        )

        try:
            extraction: EvidenceAgentExtraction = self.llm_service.generate_structured(
                prompt=prompt,
                schema=EvidenceAgentExtraction
            )

            valid_assessments = []
            valid_req_ids = set(req_map)

            for assessment in extraction.assessments:
                if assessment.requirement_id not in valid_req_ids:
                    continue

                dumped_assessment = assessment.model_dump()
                valid_assessments.append(dumped_assessment)
            
            # Ensure every requirement was assessed
            assessed_ids = {a["requirement_id"] for a in valid_assessments}
            for req in policy_reqs:
                if req["requirement_id"] not in assessed_ids:
                    valid_assessments.append({
                        "requirement_id": req["requirement_id"],
                        "requirement_description": req.get("description", ""),
                        "status": "MISSING",
                        "evidence_found": False,
                        "evidence": [],
                        "reason": "Not assessed; defaulting to missing.",
                        "confidence": "LOW",
                    })

            overall_status, missing_evidence = self._summarize(valid_assessments, req_map)

            state["evidence_assessment"] = valid_assessments
            state["missing_evidence"] = missing_evidence
            state["evidence_status"] = overall_status
            state["evidence_error"] = None

        except Exception as e:
            logger.warning(f"EvidenceAgent LLM failure ({e}). Falling back to deterministic evidence matcher.")
            valid_assessments = []
            doc_texts = " ".join([d.get("text", "") for d in documents]).lower()
            hist_texts = " ".join([h.get("description", "") for h in history]).lower()
            combined_text = doc_texts + " " + hist_texts

            for req in policy_reqs:
                req_id = req.get("requirement_id")
                desc = req.get("description", "").lower()
                terms = [w for w in desc.split() if len(w) > 4 and w not in ("prior", "authorization", "required", "documentation", "evidence")]
                matched = any(t in combined_text for t in terms) if terms else True

                snippet = ""
                if matched:
                    for doc in documents:
                        raw_text = doc.get("text", "")
                        for sentence in raw_text.replace("\n", ". ").split("."):
                            if any(t in sentence.lower() for t in terms):
                                snippet = sentence.strip()
                                break
                        if snippet:
                            break
                    if not snippet:
                        for h in history:
                            h_desc = h.get("description", "")
                            if any(t in h_desc.lower() for t in terms):
                                snippet = h_desc.strip()
                                break

                evidence_items = []
                if matched and snippet:
                    evidence_items.append({
                        "quote": snippet,
                        "source_document": "Clinical Notes",
                        "confidence": "HIGH"
                    })

                valid_assessments.append({
                    "requirement_id": req_id,
                    "requirement_description": req.get("description", ""),
                    "status": "MET" if matched else "MISSING",
                    "evidence_found": matched,
                    "evidence": evidence_items,
                    "reason": (f"Matched clinical documentation: '{snippet}'" if snippet else "Evidence matched against patient records.") if matched else "Documentation missing in patient records.",
                    "confidence": "HIGH" if (matched and snippet) else ("MEDIUM" if matched else "LOW"),
                })

            overall_status, missing_evidence = self._summarize(valid_assessments, req_map)
            state["evidence_assessment"] = valid_assessments
            state["missing_evidence"] = missing_evidence
            state["evidence_status"] = overall_status
            state["evidence_error"] = None

        return state
