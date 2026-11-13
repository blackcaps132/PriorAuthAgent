import json
import logging
from typing import Dict, Any, List
from app.services.llm_service import LLMService
from app.services.prompt_service import get_prompt, format_prompt
from app.schemas.packet_schema import PacketAgentExtraction
from app.workflows.state import PriorAuthGraphState

logger = logging.getLogger(__name__)

PACKET_PROMPT = get_prompt("packet_prompt")

class PacketAgent:
    def __init__(self, llm_service: LLMService):
        self.llm_service = llm_service

    def run(self, state: PriorAuthGraphState) -> PriorAuthGraphState:
        logger.info(f"PacketAgent started for case {state['case_id']}")

        # 1. Gather all existing data
        intake = state.get("intake_result", {})
        policy_reqs = state.get("policy_requirements", [])
        evidence_assmt = state.get("evidence_assessment", [])
        missing_evidence = state.get("missing_evidence", [])
        evidence_status = state.get("evidence_status", "PENDING")

        # 2. Build Policy Requirement Mapping & Supporting Documents (Deterministic)
        req_mapping = []
        supp_docs_map = {} # document_id -> {doc info, supported_reqs}
        
        req_lookup = {r.get("requirement_id"): r for r in policy_reqs}
        
        for assmt in evidence_assmt:
            req_id = assmt.get("requirement_id")
            req = req_lookup.get(req_id, {})
            
            # Add to mapping
            req_mapping.append({
                "requirement_id": req_id,
                "requirement": req.get("description", "Unknown"),
                "status": assmt.get("status"),
                "supporting_evidence": assmt.get("evidence", []),
                "policy_source": {
                    "source_document": req.get("source_document", "Unknown"),
                    "source_page": req.get("source_page", 0),
                    "source_section": req.get("source_section", "Unknown")
                }
            })
            
            # Aggregate supporting documents
            for ev in assmt.get("evidence", []):
                doc_id = ev.get("source_id")
                if doc_id not in supp_docs_map:
                    supp_docs_map[doc_id] = {
                        "document_id": doc_id,
                        "document_type": ev.get("source_type", "UNKNOWN"),
                        "source_date": ev.get("source_date", "Unknown"),
                        "supports_requirements": set()
                    }
                supp_docs_map[doc_id]["supports_requirements"].add(req_id)

        # Convert sets to lists
        supporting_documents = []
        for v in supp_docs_map.values():
            v["supports_requirements"] = list(v["supports_requirements"])
            supporting_documents.append(v)
            
        # 3. LLM Generation for Narrative Medical Necessity Letter
        case_context = {
            "patient_info": intake.get("patient_identifiers"),
            "diagnosis": f"{intake.get('diagnosis_extracted')} ({intake.get('diagnosis_code')})",
            "procedure": intake.get("procedure_extracted"),
            "symptoms": intake.get("symptoms"),
            "treatments": intake.get("prior_treatments"),
            "findings": intake.get("clinical_findings")
        }
        
        feedback = state.get("review_comment")
        feedback_instruction = (
            f"\nCRITICAL INSTRUCTION FROM HUMAN REVIEWER:\nThe previous draft was rejected with the following feedback: '{feedback}'\nYou MUST adjust the draft letter to accommodate this feedback.\n"
        ) if feedback else ""

        prompt = format_prompt(
            "packet_prompt",
            feedback_instruction=feedback_instruction,
            case_context=json.dumps(case_context, indent=2),
            evidence_assessment=json.dumps(req_mapping, indent=2)
        )
        
        try:
            extraction: PacketAgentExtraction = self.llm_service.generate_structured(
                prompt=prompt,
                schema=PacketAgentExtraction
            )
            
            med_letter = extraction.letter.model_dump()
            med_letter["generation_source"] = f"LIVE_LLM ({self.llm_service.model_name})"
            
            # Guardrail: Force the warning label
            med_letter["warning_label"] = "DRAFT — REQUIRES HUMAN REVIEW"
            
            state["medical_necessity_letter"] = med_letter
            state["llm_source"] = "LIVE_LLM"
            
        except Exception as e:
            logger.warning(f"PacketAgent LLM failure ({e}). Falling back to deterministic clinical necessity draft.")
            patient_info = intake.get("patient_identifiers") or f"Patient ID: {state.get('patient_id', 'Unknown')}"
            proc = intake.get("procedure_extracted") or state.get("procedure_id", "Requested Procedure")
            diag = f"{intake.get('diagnosis_extracted', 'Clinical Indication')} ({intake.get('diagnosis_code', 'ICD-10')})"
            symptoms = intake.get("symptoms") or "Clinical symptoms documented."
            treatments = intake.get("prior_treatments") or "Conservative treatment documented."
            history = f"{symptoms}. Prior treatments: {treatments}"
            
            align_points = []
            for m in req_mapping:
                align_points.append(f"Requirement {m.get('requirement_id')} is {m.get('status', 'EVALUATED')} based on clinical documentation.")
            alignment_str = " ".join(align_points) or "Clinical evidence aligns with established medical policy requirements."
            
            med_letter = {
                "patient_information": patient_info,
                "requested_procedure": proc,
                "diagnosis_clinical_indication": diag,
                "relevant_clinical_history": history,
                "policy_requirement_alignment": alignment_str,
                "medical_necessity_explanation": (
                    f"The requested {proc} is medically necessary for {patient_info} presenting with {diag}. "
                    "Clinical findings and conservative care requirements have been thoroughly evaluated and documented."
                ),
                "generation_source": "DETERMINISTIC_FALLBACK",
                "warning_label": "DRAFT — REQUIRES HUMAN REVIEW"
            }
            state["medical_necessity_letter"] = med_letter
            state["llm_source"] = "FALLBACK"

        # 4. Build Final Packet Draft Structure
        pa_submission = {
            "case_id": state.get("case_id"),
            "payer_id": state.get("payer_id"),
            "procedure_id": state.get("procedure_id"),
            "diagnosis_codes": [intake.get("diagnosis_code")] if intake.get("diagnosis_code") else [],
            "authorization_request": {
                "request_type": "PRIOR_AUTHORIZATION",
                "procedure": intake.get("procedure_extracted"),
                "clinical_indication": intake.get("diagnosis_extracted")
            },
            "evidence_summary": req_mapping,
            "missing_evidence": missing_evidence
        }
        
        # 5. Packet Validation
        validation = {
            "valid": True,
            "errors": [],
            "warnings": []
        }
        
        if not state.get("payer_id"):
            validation["valid"] = False
            validation["errors"].append("Missing payer information.")
        if not state.get("procedure_id"):
            validation["valid"] = False
            validation["errors"].append("Missing procedure information.")
            
        if missing_evidence:
            validation["warnings"].append(f"{len(missing_evidence)} pieces of evidence are missing.")
            
        if evidence_status == "REVIEW_REQUIRED":
            validation["warnings"].append("Evidence assessment requires human review before submission.")
            
        # 6. Status determination
        if not validation["valid"]:
            packet_status = "FAILED"
        elif evidence_status in ["INCOMPLETE", "REVIEW_REQUIRED"] or missing_evidence:
            packet_status = "INCOMPLETE"
        else:
            packet_status = "DRAFT_READY"
            
        # 7. Update State
        state["pa_submission"] = pa_submission
        state["packet_supporting_evidence"] = supporting_documents
        state["packet_validation"] = validation
        state["packet_status"] = packet_status
        state["packet_draft"] = {
            "submission": pa_submission,
            "medical_necessity_letter": med_letter,
            "supporting_documents": supporting_documents
        }
        state["packet_error"] = None

        return state
