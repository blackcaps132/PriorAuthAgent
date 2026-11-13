import json
import logging
from typing import Dict, Any
from app.services.llm_service import LLMService
from app.services.policy_kb import PolicyKnowledgeBase, parse_requirement_blocks
from app.services.prompt_service import get_prompt, format_prompt
from app.schemas.policy_schema import PolicyAgentExtraction
from app.workflows.state import PriorAuthGraphState
import uuid

logger = logging.getLogger(__name__)

POLICY_PROMPT = get_prompt("policy_prompt")
LEGACY_POLICY_PROMPT = get_prompt("legacy_policy_prompt")

# Requirement fields that are authored in the policy document and must never be
# overridden by the model.
AUTHORED_FIELDS = (
    "description",
    "evidence_source",
    "requirement_type",
    "mandatory",
    "document_type",
    "document_recency",
    "body_part",
)


class PolicyAgent:
    def __init__(self, llm_service: LLMService, kb: PolicyKnowledgeBase):
        self.llm_service = llm_service
        self.kb = kb

    def _collect_authored_requirements(self, formatted_evidence, raw_chunks):
        """Parse the stable requirement records authored in the policy markdown.

        Returns a dict keyed by requirement_id, preserving document order.
        """
        authored = {}
        for ev, chunk in zip(formatted_evidence, raw_chunks):
            for req in parse_requirement_blocks(chunk["text"]):
                if req["requirement_id"] in authored:
                    continue
                record = dict(req)
                record["source_document"] = ev["source_document"]
                record["source_page"] = ev["source_page"]
                record["source_section"] = ev["source_section"]
                record["effective_date"] = ev["effective_date"]
                record["payer_id"] = ev["payer_id"]
                record["procedure_id"] = ev["procedure_id"]
                authored[req["requirement_id"]] = record
        return authored

    def _finalize(self, authored_record, payer_id, procedure_id, evidence_expected=""):
        """Build the persisted requirement dict from the authored policy record."""
        requirement = {
            "requirement_id": authored_record["requirement_id"],
            "payer_id": payer_id,
            "procedure_id": procedure_id,
            "evidence_expected": evidence_expected or authored_record["description"],
            "source_document": authored_record.get("source_document", "Unknown"),
            "source_page": authored_record.get("source_page", 0),
            "source_section": authored_record.get("source_section", "Unknown"),
            "effective_date": authored_record.get("effective_date", "Unknown"),
        }
        for field in AUTHORED_FIELDS:
            requirement[field] = authored_record.get(field)
        return requirement

    def _run_legacy(self, state, formatted_evidence, payer_id, procedure_id,
                    clinical_context):
        """Extraction path for policy text that predates authored requirement IDs."""
        prompt = format_prompt(
            "legacy_policy_prompt",
            payer_id=payer_id,
            procedure_id=procedure_id,
            context=clinical_context,
            evidence=json.dumps(formatted_evidence, indent=2),
        )

        try:
            extraction: PolicyAgentExtraction = self.llm_service.generate_structured(
                prompt=prompt,
                schema=PolicyAgentExtraction
            )

            valid_reqs = []
            primary_ev = formatted_evidence[0] if formatted_evidence else {}
            for req in extraction.policy_requirements:
                if req.payer_id != payer_id or req.procedure_id != procedure_id:
                    logger.warning("LLM hallucinated a different payer/procedure. Rejecting requirement.")
                    continue
                rd = req.model_dump()
                if not rd.get("source_document") or rd.get("source_document") in ("Unknown", ""):
                    rd["source_document"] = primary_ev.get("source_document", "Policy Document")
                if not rd.get("source_page") or rd.get("source_page") == 0:
                    rd["source_page"] = primary_ev.get("source_page", 1)
                if not rd.get("source_section") or rd.get("source_section") in ("Unknown", ""):
                    rd["source_section"] = primary_ev.get("source_section", "Clinical Criteria")
                if not rd.get("effective_date") or rd.get("effective_date") in ("Unknown", ""):
                    rd["effective_date"] = primary_ev.get("effective_date", "")
                valid_reqs.append(rd)

            state["policy_requirements"] = valid_reqs
            state["policy_status"] = extraction.policy_status if valid_reqs else "POLICY_NOT_FOUND"
            state["policy_error"] = extraction.policy_error if valid_reqs else (extraction.policy_error or f"No clinical policy requirements found for payer {payer_id} and procedure {procedure_id}")

        except Exception as e:
            logger.warning(f"PolicyAgent LLM failure. Falling back to offline parsing: {str(e)}")

            import re
            valid_reqs = []
            for ev in formatted_evidence:
                for match in re.finditer(r'- \*\*(.*?)\*\*:\s*(.*)', ev["quote"]):
                    req_name = match.group(1).strip()
                    req_id = req_name.upper().replace(' ', '_')
                    valid_reqs.append({
                        "requirement_id": req_id,
                        "description": match.group(2).strip(),
                        "mandatory": True,
                        "payer_id": payer_id,
                        "procedure_id": procedure_id,
                        "source_document": ev["source_document"],
                        "source_page": ev["source_page"],
                        "source_section": ev["source_section"],
                    })
                    # Keep citations aligned with the generated requirement_id.
                    ev["evidence_id"] = req_id

            state["policy_requirements"] = valid_reqs
            state["policy_status"] = "COMPLETED" if valid_reqs else "POLICY_NOT_FOUND"
            state["policy_error"] = None if valid_reqs else f"No clinical policy requirements found for payer {payer_id} and procedure {procedure_id}."

        return state

    def run(self, state: PriorAuthGraphState) -> PriorAuthGraphState:
        logger.info(f"PolicyAgent started for case {state['case_id']}")
        
        payer_id = state.get("payer_id")
        procedure_id = state.get("procedure_id")
        
        if not payer_id or not procedure_id:
            state["policy_status"] = "FAILED"
            state["policy_error"] = (
                "Missing payer_id or procedure_id. The procedure must be supplied on the "
                "case form or resolvable from the clinical note before policy retrieval."
            )
            state["policy_requirements"] = []
            state["policy_retrieved_evidence"] = []
            return state

        # 1. Build Deterministic Query and Full Clinical Context
        intake = state.get("intake_result", {})
        diag = intake.get("diagnosis_extracted", "")
        diag_code = intake.get("diagnosis_code", "")
        proc_extracted = intake.get("procedure_extracted", "")
        symptoms = intake.get("symptoms", "")
        prior_treatments = intake.get("prior_treatments", "")
        clinical_findings = intake.get("clinical_findings", "")

        context_items = [f"Procedure: {proc_extracted}", f"Diagnosis: {diag} ({diag_code})"]
        if symptoms:
            context_items.append(f"Symptoms: {symptoms}")
        if prior_treatments:
            context_items.append(f"Prior/Prescribed Treatments: {prior_treatments}")
        if clinical_findings:
            context_items.append(f"Clinical Findings: {clinical_findings}")
        full_context = "; ".join(context_items)
        
        query = f"Prior authorization requirements for {proc_extracted} {diag} {diag_code}".strip()
        state["policy_query"] = query

        # 2. Strict Deterministic Retrieval
        logger.info(f"Retrieving policy for {payer_id} and {procedure_id}")
        raw_chunks = self.kb.search_policy(query=query, payer_id=payer_id, procedure_id=procedure_id, top_k=8)
        
        if not raw_chunks:
            logger.warning("No policy chunks found for payer %s and procedure %s", payer_id, procedure_id)
            state["policy_status"] = "POLICY_NOT_FOUND"
            state["policy_error"] = f"No policy found for payer {payer_id} and procedure {procedure_id}"
            state["policy_requirements"] = []
            state["policy_retrieved_evidence"] = []
            return state

        # 3. Format Evidence for LLM and State
        formatted_evidence = []
        for i, chunk in enumerate(raw_chunks):
            meta = chunk["metadata"]
            formatted_evidence.append({
                "evidence_id": meta.get("id", str(uuid.uuid4())),
                "quote": chunk["text"],
                "source_document": meta.get("policy_document_id", "Unknown"),
                "source_page": meta.get("page_number", 0),
                "source_section": meta.get("section", "Unknown"),
                "effective_date": meta.get("effective_date", "Unknown"),
                "payer_id": meta.get("payer_id", payer_id),
                "procedure_id": meta.get("procedure_id", procedure_id)
            })
            
        state["policy_retrieved_evidence"] = formatted_evidence

        # 4. Parse the authoritative requirement records straight from the policy text.
        authored = self._collect_authored_requirements(formatted_evidence, raw_chunks)
        if not authored:
            # Legacy policy text without authored requirement blocks. Requirement IDs
            # cannot be guaranteed stable here, so document linking is best-effort.
            logger.warning(
                "No authored requirement blocks found for %s/%s; falling back to "
                "model-driven extraction with unstable requirement IDs.",
                payer_id, procedure_id,
            )
            return self._run_legacy(state, formatted_evidence, payer_id, procedure_id,
                                    full_context)

        authored_catalog = [
            {
                "requirement_id": r["requirement_id"],
                "title": r.get("title"),
                "description": r["description"],
                "evidence_source": r["evidence_source"],
                "requirement_type": r["requirement_type"],
                "mandatory": r["mandatory"],
                "document_type": r.get("document_type"),
            }
            for r in authored.values()
        ]

        # 5. LLM Extraction
        evidence_str = json.dumps(formatted_evidence, indent=2)
        prompt = format_prompt(
            "policy_prompt",
            payer_id=payer_id,
            procedure_id=procedure_id,
            context=full_context,
            evidence=evidence_str,
            authored_requirements=json.dumps(authored_catalog, indent=2),
        )
        
        try:
            extraction: PolicyAgentExtraction = self.llm_service.generate_structured(
                prompt=prompt,
                schema=PolicyAgentExtraction
            )

            # Post-Validation Guardrail: the authored policy record always wins, so a
            # model that renames an ID or flips `mandatory` cannot corrupt the case.
            llm_by_id = {}
            for req in extraction.policy_requirements:
                if req.payer_id != payer_id or req.procedure_id != procedure_id:
                    logger.warning("LLM hallucinated a different payer/procedure. Rejecting requirement.")
                    continue
                if req.requirement_id not in authored:
                    logger.warning(
                        "LLM produced unknown requirement_id %s; it is not in the policy document.",
                        req.requirement_id,
                    )
                    continue
                llm_by_id[req.requirement_id] = req

            valid_reqs = [
                self._finalize(
                    record,
                    payer_id,
                    procedure_id,
                    evidence_expected=getattr(llm_by_id.get(req_id), "evidence_expected", ""),
                )
                for req_id, record in authored.items()
            ]

            state["policy_requirements"] = valid_reqs
            if extraction.policy_status == "POLICY_UNCERTAIN":
                state["policy_status"] = "POLICY_UNCERTAIN"
                state["policy_error"] = extraction.policy_error
            else:
                state["policy_status"] = "COMPLETED"
                state["policy_error"] = None
            
        except Exception as e:
            logger.warning(f"PolicyAgent LLM failure (likely missing API key or rate limit). Falling back to offline parsing: {str(e)}")

            # Offline fallback: the authored records are already fully structured,
            # so the deterministic path produces identical requirement IDs.
            valid_reqs = [
                self._finalize(record, payer_id, procedure_id)
                for record in authored.values()
            ]

            state["policy_requirements"] = valid_reqs
            state["policy_status"] = "COMPLETED" if valid_reqs else "POLICY_NOT_FOUND"
            state["policy_error"] = None if valid_reqs else f"No clinical policy requirements found for payer {payer_id} and procedure {procedure_id}."
            
        return state
