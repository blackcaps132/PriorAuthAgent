import json
import logging
import os
import uuid
from datetime import datetime, timezone
from typing import Dict, Any, List

from app.db.session import SessionLocal
from app.workflows.state import PriorAuthGraphState
from app.agents.intake_agent import IntakeAgent
from app.agents.policy_agent import PolicyAgent
from app.agents.evidence_agent import EvidenceAgent
from app.agents.packet_agent import PacketAgent
from app.agents.status_appeal_agent import StatusAppealAgent
from app.agents.cost_estimator_agent import CostEstimatorAgent
from app.services.llm_service import LLMService
from app.services.policy_kb import PolicyKnowledgeBase, get_policy_kb
from app.services.email_service import EmailService
from app.services.benefit_lookup_service import fetch_benefit_and_fee_schedule
from app.services.evidence_context import (
    build_patient_evidence,
    MAX_EVIDENCE_DOCUMENTS,
    MAX_EVIDENCE_CHARS_PER_DOCUMENT,
)
from app.utils.document_parser import resolve_document_file_path

from app.models.domain import (
    Case, IntakeResult, PolicyRequirement, EvidenceResult, Document, 
    Packet, InsurerDecision, Appeal, CostEstimate, CostEstimateRevision, AuditLog,
    Submission
)

logger = logging.getLogger(__name__)

ENV_PATH = os.path.join(
    os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))),
    ".env"
)

# Controlled limit on repeated appeal cycles so the loop cannot run forever.
MAX_APPEAL_CYCLES = 2


def _get_submission_recipient() -> str:
    """Gets the target insurer recipient email from environment or SMTP user."""
    if os.path.exists(ENV_PATH):
        from dotenv import load_dotenv
        load_dotenv(ENV_PATH, override=True)
    return (
        os.getenv("INSURER_SUBMISSION_EMAIL")
        or os.getenv("SUBMISSION_RECIPIENT")
        or os.getenv("SMTP_USERNAME")
        or "askumar101105@gmail.com"
    )

SUBMISSION_RECIPIENT = _get_submission_recipient()
get_submission_recipient = _get_submission_recipient

def _collect_physical_pdf_attachments(db, case_id: str, patient_id: str = None) -> List[Dict[str, Any]]:
    """Collects raw physical PDF attachments belonging strictly to this case and patient."""
    query_filter = Document.case_id == case_id
    if patient_id:
        query_filter = (Document.case_id == case_id) | ((Document.patient_id == patient_id) & (Document.case_id == None))
    
    doc_records = db.query(Document).filter(query_filter).all()
    pdf_attachments = []
    seen_paths = set()

    for doc in doc_records:
        real_path = resolve_document_file_path(doc.file_path, doc.filename)
        if real_path and os.path.exists(real_path) and real_path not in seen_paths:
            try:
                with open(real_path, "rb") as f:
                    content_bytes = f.read()
                pdf_attachments.append({
                    "filename": doc.filename,
                    "content": content_bytes,
                    "maintype": "application",
                    "subtype": "pdf" if doc.filename.lower().endswith(".pdf") else "octet-stream"
                })
                seen_paths.add(real_path)
                logger.info(f"Attached physical document {doc.filename} ({len(content_bytes)} bytes) for {case_id}")
            except Exception as read_err:
                logger.warning(f"Failed to read physical document {real_path}: {read_err}")

    return pdf_attachments


# Initialize services
llm_service = LLMService()
intake_agent = IntakeAgent(llm_service=llm_service)
evidence_agent = EvidenceAgent(llm_service=llm_service)
packet_agent = PacketAgent(llm_service=llm_service)
email_service = EmailService()
class _LazyPolicyKB:
    def __init__(self):
        self._kb = None

    def _get(self):
        if self._kb is None:
            self._kb = get_policy_kb()
        return self._kb

    def __getattr__(self, name):
        return getattr(self._get(), name)

class _LazyPolicyAgent:
    def __init__(self):
        self._agent = None

    def _get(self):
        if self._agent is None:
            self._agent = PolicyAgent(llm_service=llm_service, kb=policy_kb)
        return self._agent

    def run(self, *args, **kwargs):
        return self._get().run(*args, **kwargs)

    def __getattr__(self, name):
        return getattr(self._get(), name)

policy_kb = _LazyPolicyKB()
policy_agent = _LazyPolicyAgent()

def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()

def _log_audit(db, case_id: str, action: str, actor: str, details: str = None):
    log = AuditLog(case_id=case_id, action=action, actor=actor, details=details)
    db.add(log)


def _clean_source_name(raw_source: str, source_type: str = "Document") -> str:
    if not raw_source:
        return "Patient Clinical Record"
    raw_str = str(raw_source).strip()
    lower = raw_str.lower()
    
    # EHR / Patient History
    if any(k in lower for k in ["patienthistory", "history:", "ehr:"]) or lower == "patient_history" or "history" in str(source_type).lower():
        return "Electronic Health Record (EHR History & Diagnosis)"
        
    # Strip UUID prefix if present
    import re
    clean = re.sub(r"^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}_", "", raw_str)
    clean_lower = clean.lower()
    
    if "intake_" in clean_lower or "intake note" in clean_lower or clean_lower.startswith("intake:"):
        return f"Clinical Intake Note ({clean})"
    elif "prescription" in clean_lower:
        return f"Physical Therapy Prescription ({clean})"
    elif any(k in clean_lower for k in ["pt_notes", "spine_pt", "_pt.", "physical_therapy"]):
        return f"Physical Therapy Records ({clean})"
    elif "chest" in clean_lower:
        return f"Chest Radiology Report ({clean})"
    elif "xray" in clean_lower or "x-ray" in clean_lower:
        return f"Radiology X-Ray Report ({clean})"
    elif "injection" in clean_lower:
        return f"Steroid Injection Procedure Record ({clean})"
    elif "surgery" in clean_lower or "operative" in clean_lower:
        return f"Surgical / Operative Report ({clean})"
    elif clean_lower.endswith(".pdf") or clean_lower.endswith(".docx"):
        return f"Clinical Document ({clean})"
    elif len(clean) == 36 and "-" in clean:
        return "Electronic Health Record (EHR)"
    return clean


def build_linked_assessments(policy_reqs: list, assessments: list) -> list:
    """Flatten raw Evidence Agent output into the shape the console reads.

    The agent returns `requirement_description` / `evidence[].source_id`, while
    the API and UI expect `description` / `evidence[].source_document_id` plus
    the originating policy citation. Both the graph node and the REST endpoint
    persist through here so a case looks identical whichever path produced it.
    """
    req_map = {r.get("requirement_id"): r for r in (policy_reqs or [])}
    linked = []
    for assmt in assessments or []:
        req = req_map.get(assmt.get("requirement_id"), {})
        status = assmt.get("status")
        linked.append({
            "requirement_id": assmt.get("requirement_id"),
            "description": (
                req.get("description")
                or assmt.get("requirement_description")
                or "Unknown"
            ),
            "status": status,
            "evidence": [
                {
                    "evidence_id": ev.get("evidence_id") or f"EVD-{uuid.uuid4().hex[:6]}",
                    "source_document_id": ev.get("source_document_id") or ev.get("source_id"),
                    "source_name": _clean_source_name(ev.get("source_document_id") or ev.get("source_id"), ev.get("source_type")),
                    "source_type": ev.get("source_type", "Document"),
                    "quote": ev.get("quote"),
                } for ev in assmt.get("evidence", [])
            ],
            "missing_evidence": assmt.get("reason", "No evidence found") if status != "MET" else None,
            "policy": {
                "source_document": req.get("source_document", "Unknown"),
                "source_page": req.get("source_page", 0),
                "source_section": req.get("source_section", "Unknown"),
            },
        })
    return linked

def _as_text(value):
    """Coerce a value to a JSON-serialisable string (or None)."""
    if value is None or isinstance(value, (str, int, float, bool)):
        return value
    return str(value)


def _load_json_mapping(value) -> Dict[str, Any]:
    if not isinstance(value, (str, bytes, bytearray)):
        return {}
    try:
        loaded = json.loads(value)
    except (ValueError, TypeError):
        return {}
    return loaded if isinstance(loaded, dict) else {}


def intake_result_to_dict(result: IntakeResult) -> Dict[str, Any]:
    """Structured Intake payload shared by the graph and the REST layer."""
    return {
        "patient_identifiers": _as_text(result.patient_identifiers),
        "diagnosis_extracted": _as_text(result.diagnosis_extracted),
        "diagnosis_code": _as_text(result.diagnosis_code),
        "procedure_extracted": _as_text(result.procedure_extracted),
        "symptoms": _as_text(result.symptoms),
        "duration": _as_text(result.duration),
        "clinical_findings": _as_text(result.clinical_findings),
        "prior_treatments": _as_text(result.prior_treatments),
        "treatment_response": _as_text(result.treatment_response),
        "physician_information": _as_text(result.physician_information),
        "requested_date": _as_text(result.requested_date),
        "source_document_id": _as_text(result.document_id),
        "evidence_quotes": _load_json_mapping(result.evidence_quotes_json),
    }

def intake_missing_fields(result: IntakeResult) -> list:
    """Fields the Intake Agent could not find in the clinical note."""
    checks = {
        "diagnosis": result.diagnosis_extracted,
        "diagnosis_code": result.diagnosis_code,
        "procedure": result.procedure_extracted,
        "symptoms": result.symptoms,
        "duration": result.duration,
        "clinical_findings": result.clinical_findings,
        "prior_treatments": result.prior_treatments,
        "physician_information": result.physician_information,
    }
    missing = []
    for name, value in checks.items():
        if value is None or value == [] or value == "":
            missing.append(name)
        elif isinstance(value, str) and value.strip().lower() in ("unknown", "n/a", "none"):
            missing.append(name)
    return missing

def intake_node(state: PriorAuthGraphState) -> PriorAuthGraphState:
    logger.info(f"LangGraph: intake_node for {state['case_id']}")
    db = SessionLocal()
    try:
        case_obj = db.query(Case).filter(Case.id == state["case_id"]).first()
        result = db.query(IntakeResult).filter(IntakeResult.case_id == state["case_id"]).first()
        if not result:
            try:
                result = intake_agent.run(db, state["case_id"])
            except Exception as exc:
                logger.error(f"Intake failed for {state['case_id']}: {exc}")
                state["intake_status"] = "FAILED"
                state["intake_error"] = str(exc)
                state["workflow_status"] = "INTAKE_FAILED"
                return state

        # Hydrate state with structured information only (never the raw document).
        state["intake_result"] = intake_result_to_dict(result)
        state["intake_status"] = "COMPLETED"
        state["intake_error"] = None
        state["intake_missing_fields"] = intake_missing_fields(result)

        if result.document is not None:
            state["document_id"] = _as_text(getattr(result.document, "id", None))
            state["document_filename"] = _as_text(getattr(result.document, "filename", None))
            doc_type = getattr(result.document, "doc_type", None)
            doc_status = getattr(result.document, "status", None)
            state["document_type"] = _as_text(getattr(doc_type, "value", None))
            state["extraction_status"] = _as_text(getattr(doc_status, "value", None))

        conflicts = []
        if getattr(result, "is_patient_mismatch", False) is True:
            conflicts.append({"field": "patient", "extracted_value": _as_text(result.patient_identifiers)})
        if getattr(result, "is_procedure_mismatch", False) is True:
            conflicts.append({"field": "procedure", "extracted_value": _as_text(result.procedure_extracted)})
        state["intake_conflicts"] = conflicts

        state["payer_id"] = case_obj.payer_id if case_obj else state.get("payer_id")
        state["procedure_id"] = case_obj.procedure_id if case_obj else state.get("procedure_id")
        state["appeal_cycle_limit"] = state.get("appeal_cycle_limit") or MAX_APPEAL_CYCLES
        state["appeal_cycle_count"] = state.get("appeal_cycle_count", 0)
        state["workflow_status"] = "INTAKE_CONFLICT" if conflicts else "POLICY_REVIEW"

        _log_audit(db, state["case_id"], "INTAKE_NODE_COMPLETED", "System")
        db.commit()
        return state
    finally:
        db.close()

def policy_node(state: PriorAuthGraphState) -> PriorAuthGraphState:
    logger.info(f"LangGraph: policy_node for {state['case_id']}")
    db = SessionLocal()
    try:
        _log_audit(db, state["case_id"], "POLICY_AGENT_STARTED", "System")

        # Run agent
        state = policy_agent.run(state)
        
        # Persist to DB so results survive a backend restart.
        pr = db.query(PolicyRequirement).filter(PolicyRequirement.case_id == state["case_id"]).first()
        if not pr:
            pr = PolicyRequirement(case_id=state["case_id"])
            db.add(pr)
        pr.payer_id = state.get("payer_id")
        pr.procedure_id = state.get("procedure_id")
        pr.requirements_json = json.dumps(state.get("policy_requirements", []))
        pr.evidence_json = json.dumps(state.get("policy_retrieved_evidence", []))
        pr.policy_status = state.get("policy_status", "FAILED")
        pr.error = state.get("policy_error")

        _log_audit(
            db, state["case_id"], "POLICY_AGENT_COMPLETED", "System",
            f"Status: {pr.policy_status}"
        )
        db.commit()

        if state.get("policy_status") in ("POLICY_NOT_FOUND", "POLICY_UNCERTAIN", "FAILED") or not state.get("policy_requirements"):
            state["workflow_status"] = state.get("policy_status") or "POLICY_NOT_FOUND"
        else:
            state["workflow_status"] = "EVIDENCE_REVIEW"
        return state
    finally:
        db.close()

def evidence_node(state: PriorAuthGraphState) -> PriorAuthGraphState:
    logger.info(f"LangGraph: evidence_node for {state['case_id']}")
    db = SessionLocal()
    try:
        _log_audit(db, state["case_id"], "EVIDENCE_AGENT_STARTED", "System")

        state["patient_evidence"] = build_patient_evidence(db, state["case_id"])
        logger.info(
            "Evidence Agent reading %s document(s), %s history record(s)",
            len(state["patient_evidence"]["clinical_documents"]),
            len(state["patient_evidence"]["patient_history"]),
        )
        
        state = evidence_agent.run(state)
        
        # Persist with revision tracking
        er = db.query(EvidenceResult).filter(EvidenceResult.case_id == state["case_id"]).first()
        if not er:
            er = EvidenceResult(case_id=state["case_id"], revision=1)
            db.add(er)
        else:
            er.revision = (er.revision or 0) + 1

        er.assessment_json = json.dumps(
            build_linked_assessments(
                state.get("policy_requirements", []),
                state.get("evidence_assessment", []),
            )
        )
        er.missing_evidence_json = json.dumps(state.get("missing_evidence", []))
        er.evidence_status = state.get("evidence_status", "FAILED")
        er.error = state.get("evidence_error")
        state["evidence_revision"] = er.revision

        _log_audit(
            db, state["case_id"], "EVIDENCE_ASSESSMENT_COMPLETED", "System",
            f"Status: {er.evidence_status}"
        )
        if state.get("missing_evidence"):
            _log_audit(
                db, state["case_id"], "EVIDENCE_MISSING", "System",
                f"{len(state['missing_evidence'])} item(s) missing"
            )

        state["workflow_status"] = (
            "EVIDENCE_VERIFIED" if state.get("evidence_status") == "COMPLETE"
            else "WAITING_FOR_EVIDENCE"
        )
        db.commit()
        return state
    finally:
        db.close()

def packet_node(state: PriorAuthGraphState) -> PriorAuthGraphState:
    logger.info(f"LangGraph: packet_node for {state['case_id']}")
    db = SessionLocal()
    try:
        _log_audit(db, state["case_id"], "PACKET_AGENT_STARTED", "System")
        state = packet_agent.run(state)
        
        # Persist
        p = db.query(Packet).filter(Packet.case_id == state["case_id"]).first()
        if not p:
            p = Packet(case_id=state["case_id"])
            db.add(p)
        p.packet_json = json.dumps(state.get("packet_draft", {}))
        p.validation_json = json.dumps(state.get("packet_validation", {}))
        p.packet_status = state.get("packet_status", "FAILED")
        p.error = state.get("packet_error")

        if state.get("packet_status") == "DRAFT_READY":
            p.packet_revision = (p.packet_revision or 0) + 1
            p.human_review_status = "PENDING"
            p.workflow_status = "WAITING_FOR_HUMAN_REVIEW"
            state["packet_revision"] = p.packet_revision
            state["human_review_status"] = "PENDING"
            state["workflow_status"] = "PACKET_HUMAN_REVIEW"

        source_label = state.get("medical_necessity_letter", {}).get("generation_source") or "LIVE_LLM (gemini-3.1-flash-lite)"
        _log_audit(
            db, state["case_id"], "PACKET_DRAFT_COMPLETED", "System",
            f"Status: {p.packet_status}, Generation Source: {source_label}"
        )
        db.commit()
        return state
    finally:
        db.close()

def submission_node(state: PriorAuthGraphState) -> PriorAuthGraphState:
    logger.info(f"LangGraph: submission_node for {state['case_id']}")
    db = SessionLocal()
    try:
        case_obj = db.query(Case).filter(Case.id == state["case_id"]).first()
        pkt = db.query(Packet).filter(Packet.case_id == state["case_id"]).first()

        # The REST endpoint may already have submitted this packet.
        existing = (
            db.query(Submission)
            .filter(Submission.case_id == state["case_id"], Submission.id.like("SUB-%"))
            .order_by(Submission.submitted_at.desc())
            .first()
        )
        if existing:
            logger.info(f"Case {state['case_id']} already submitted; skipping duplicate send.")
            state["submission_id"] = existing.id
            state["submission_message_id"] = existing.message_id
            state["submission_status"] = "SUBMITTED"
            state["submission_channel"] = existing.channel
            state["submission_recipient"] = existing.recipient
            state["submitted_at"] = existing.submitted_at
            state["submission_error"] = None
            state["workflow_status"] = "WAITING_FOR_INSURER"
            return state

        # Nothing is ever sent to the payer without a human approval on record.
        approved = (
            (pkt is not None and pkt.human_review_status == "APPROVED")
            or state.get("human_review_status") == "APPROVED"
        )
        if not approved:
            logger.warning(f"Refusing to submit case {state['case_id']}: packet not approved.")
            state["submission_status"] = "BLOCKED"
            state["submission_error"] = "The packet has not been approved by a human reviewer."
            state["workflow_status"] = "PACKET_HUMAN_REVIEW"
            _log_audit(db, state["case_id"], "SUBMISSION_BLOCKED", "System", "Packet not approved")
            db.commit()
            return state

        _log_audit(db, state["case_id"], "SUBMISSION_STARTED", "System")

        letter = state.get("medical_necessity_letter") or {}
        html_body = "<h1>Prior Authorization Submission</h1>"
        if letter:
            html_body += "".join(
                f"<h3>{key.replace('_', ' ').title()}</h3><p>{value}</p>"
                for key, value in letter.items() if isinstance(value, str)
            )

        subject = f"Prior Authorization Request - Case {state['case_id']}"
        payer_id = state.get("payer_id") or (case_obj.payer_id if case_obj else "UNKNOWN")
        procedure_id = state.get("procedure_id") or (case_obj.procedure_id if case_obj else "UNKNOWN")
        patient_id = state.get("patient_id") or (case_obj.patient_id if case_obj else None)

        # Collect raw physical PDF attachments belonging strictly to this case & patient
        pdf_attachments = _collect_physical_pdf_attachments(db, state["case_id"], patient_id)

        target_recipient = _get_submission_recipient()

        letter_text = "\n\n".join(
            f"{key.replace('_', ' ').upper()}:\n{value}"
            for key, value in letter.items() if isinstance(value, str)
        ) or "Prior Authorization Medical Necessity Packet attached."

        message_id = email_service.send_email(
            recipient=target_recipient,
            subject=subject,
            body=letter_text,
            html_body=html_body,
            attachments=pdf_attachments,
        )

        submission_id = f"SUB-{uuid.uuid4().hex[:12].upper()}"
        submitted_at = _now_iso()

        # The payer-response processor and the simulator both look the submission
        # up by case, so it has to be persisted here.
        db.add(Submission(
            id=submission_id,
            case_id=state["case_id"],
            payer_id=payer_id,
            procedure_id=procedure_id,
            submission_status="SUBMITTED",
            channel="EMAIL",
            recipient=target_recipient,
            subject=subject,
            message_id=message_id,
            packet_revision=(pkt.packet_revision if pkt else 1) or 1,
            submitted_by=state.get("reviewer_id") or "System",
            submitted_at=submitted_at,
        ))

        state["submission_id"] = submission_id
        state["submission_message_id"] = message_id
        state["submission_status"] = "SUBMITTED"
        state["submission_channel"] = "EMAIL"
        state["submission_recipient"] = target_recipient
        state["submitted_at"] = submitted_at
        state["submission_error"] = None
        state["workflow_status"] = "WAITING_FOR_INSURER"
        
        _log_audit(db, state["case_id"], "SUBMISSION_COMPLETED", "System", f"Submission: {submission_id}, Msg ID: {message_id}, Files: {len(pdf_attachments)}")
        db.commit()
        return state
    finally:
        db.close()

def appeal_submission_node(state: PriorAuthGraphState) -> PriorAuthGraphState:
    """Submits the human-approved appeal with attached physical supplemental PDFs."""
    logger.info(f"appeal_submission_node for {state.get('case_id')}")
    db = SessionLocal()
    try:
        case_obj = db.query(Case).filter(Case.id == state["case_id"]).first()
        appeal = db.query(Appeal).filter(Appeal.case_id == state["case_id"]).first()

        # The REST endpoint may already have submitted this appeal.
        if appeal and appeal.appeal_submission_id:
            logger.info(f"Appeal for {state['case_id']} already submitted; skipping.")
            state["appeal_submission_id"] = appeal.appeal_submission_id
            state["appeal_status"] = "SUBMITTED"
            state["appeal_cycle_count"] = appeal.cycle_count or state.get("appeal_cycle_count", 0)
            state["submission_status"] = "APPEAL_SUBMITTED"
            state["workflow_status"] = "WAITING_FOR_INSURER"
            state["insurer_decision_status"] = None
            return state

        draft = state.get("appeal_draft") or {}
        subject = f"Prior Authorization Appeal - Case {state['case_id']}"
        payer_id = state.get("payer_id") or (case_obj.payer_id if case_obj else "UNKNOWN")
        procedure_id = state.get("procedure_id") or (case_obj.procedure_id if case_obj else "UNKNOWN")
        patient_id = state.get("patient_id") or (case_obj.patient_id if case_obj else None)

        # Collect raw physical PDF attachments (including supplemental documents for appeal)
        pdf_attachments = _collect_physical_pdf_attachments(db, state["case_id"], patient_id)
        target_recipient = _get_submission_recipient()

        message_id = email_service.send_email(
            recipient=target_recipient,
            subject=subject,
            body=draft.get("content", "Appeal draft unavailable."),
            attachments=pdf_attachments,
        )

        submission_id = f"APL-{uuid.uuid4().hex[:12].upper()}"
        submitted_at = _now_iso()

        db.add(Submission(
            id=submission_id,
            case_id=state["case_id"],
            payer_id=payer_id,
            procedure_id=procedure_id,
            submission_status="SUBMITTED",
            channel="EMAIL",
            recipient=target_recipient,
            subject=subject,
            message_id=message_id,
            packet_revision=(appeal.revision if appeal else 1) or 1,
            submitted_by=state.get("reviewer_id") or "System",
            submitted_at=submitted_at,
        ))

        if appeal:
            appeal.appeal_submission_id = submission_id
            appeal.appeal_status = "SUBMITTED"
            appeal.cycle_count = (appeal.cycle_count or 0) + 1

        if case_obj:
            case_obj.status = "APPEAL_SUBMITTED"

        state["appeal_submission_id"] = submission_id
        state["appeal_status"] = "SUBMITTED"
        state["appeal_cycle_count"] = state.get("appeal_cycle_count", 0) + 1
        state["submission_id"] = submission_id
        state["submission_message_id"] = message_id
        state["submission_status"] = "APPEAL_SUBMITTED"
        state["workflow_status"] = "WAITING_FOR_INSURER"

        # A new payer response is expected, so clear the previous decision.
        state["insurer_decision_status"] = None

        _log_audit(db, state["case_id"], "APPEAL_SUBMITTED", "System", f"Submission: {submission_id}")
        db.commit()
        return state
    finally:
        db.close()

def status_appeal_node(state: PriorAuthGraphState) -> PriorAuthGraphState:
    logger.info(f"LangGraph: status_appeal_node for {state['case_id']}")
    db = SessionLocal()
    try:
        decision = db.query(InsurerDecision).filter(InsurerDecision.case_id == state["case_id"]).order_by(InsurerDecision.processed_at.desc()).first()
        if not decision:
            state["status_error"] = "No insurer decision found"
            state["workflow_status"] = "WAITING_FOR_INSURER"
            return state
            
        # Write to state for router
        state["insurer_decision_status"] = decision.decision_status
        state["insurer_authorization_number"] = decision.authorization_number
        state["insurer_denial_code"] = decision.denial_code
        state["insurer_denial_reason"] = decision.denial_reason
        state["insurer_decision_date"] = decision.decision_date
        state["status_error"] = None
        
        intake = db.query(IntakeResult).filter(IntakeResult.case_id == state["case_id"]).first()
        policy = db.query(PolicyRequirement).filter(PolicyRequirement.case_id == state["case_id"]).first()
        evidence = db.query(EvidenceResult).filter(EvidenceResult.case_id == state["case_id"]).order_by(EvidenceResult.revision.desc()).first()
        documents = db.query(Document).filter(Document.case_id == state["case_id"]).all()
        
        try:
            agent_result = StatusAppealAgent.process_decision(decision, intake, policy, evidence, documents)
        except Exception as exc:
            logger.error(f"StatusAppealAgent failed for {state['case_id']}: {exc}")
            state["appeal_status"] = "FAILED"
            state["status_error"] = f"Appeal analysis failed: {exc}"
            state["workflow_status"] = "APPEAL_FAILED"
            _log_audit(db, state["case_id"], "APPEAL_ANALYSIS_FAILED", "System", str(exc))
            db.commit()
            return state
        
        appeal = db.query(Appeal).filter(Appeal.case_id == state["case_id"]).first()
        if not appeal:
            appeal = Appeal(case_id=state["case_id"], original_submission_id=decision.submission_id)
            db.add(appeal)
        elif appeal.appeal_submission_id:
            if decision.decision_status != "APPROVED":
                # This decision answers a previously submitted appeal with another denial,
                # so a new cycle begins: clear the old submission and review so it can run again.
                appeal.appeal_submission_id = None
                appeal.review_status = "PENDING"
                appeal.original_submission_id = decision.submission_id
                state["appeal_submission_id"] = None
                state["appeal_review_status"] = None
            else:
                appeal.review_status = "APPROVED"
            
        state["appeal_status"] = agent_result["appeal_status"]
        appeal.appeal_status = agent_result["appeal_status"]
        state["appeal_cycle_count"] = appeal.cycle_count or 0
        state["appeal_cycle_limit"] = state.get("appeal_cycle_limit") or MAX_APPEAL_CYCLES
        
        if agent_result.get("analysis"):
            state["appeal_analysis"] = agent_result["analysis"]
            appeal.analysis_json = json.dumps(agent_result["analysis"])
            
        if agent_result.get("draft"):
            state["appeal_draft"] = agent_result["draft"]
            appeal.draft_content = json.dumps(agent_result["draft"])
            
        if decision.decision_status == "APPROVED":
            state["workflow_status"] = "COST_ESTIMATION"
            _log_audit(db, state["case_id"], "INSURER_DECISION_APPROVED", "System", decision.authorization_number)
        else:
            state["workflow_status"] = agent_result.get("workflow_status", "APPEAL_ANALYSIS")
            if agent_result["appeal_status"] == "DRAFT_READY":
                state["workflow_status"] = "APPEAL_HUMAN_REVIEW"
            elif agent_result["appeal_status"] == "REQUIRES_ADDITIONAL_EVIDENCE":
                state["workflow_status"] = "WAITING_FOR_EVIDENCE"
            _log_audit(
                db, state["case_id"], "APPEAL_ANALYSIS_COMPLETED", "System",
                f"Status: {agent_result['appeal_status']}"
            )
            
        db.commit()
        return state
    finally:
        db.close()

def cost_estimator_node(state: PriorAuthGraphState) -> PriorAuthGraphState:
    logger.info(f"LangGraph: cost_estimator_node for {state['case_id']}")
    db = SessionLocal()
    try:
        if state.get("insurer_decision_status") != "APPROVED":
            state["cost_status"] = "NOT_ELIGIBLE"
            return state

        auth = state.get("insurer_authorization_number")
        cost = db.query(CostEstimate).filter(CostEstimate.case_id == state["case_id"]).first()
        if not cost:
            cost = CostEstimate(case_id=state["case_id"])
            db.add(cost)

        # Check if an explicit calculation has already been performed
        inputs = state.get("cost_input", {})
        if not inputs and cost.cost_status == "ESTIMATE_READY" and cost.inputs_json:
            inputs = json.loads(cost.inputs_json)

        if inputs:
            result = CostEstimatorAgent.calculate_estimate(inputs, state["case_id"], auth)
            state["cost_status"] = result["cost_status"]
            cost.cost_status = result["cost_status"]
            cost.authorization_number = auth
            cost.estimated_at = _now_iso()
            state["cost_estimated_at"] = cost.estimated_at

            if result["cost_status"] == "ESTIMATE_READY":
                state["cost_input"] = inputs
                state["cost_estimate"] = result["estimate"]
                state["cost_calculation_breakdown"] = result["calculation"]
                state["cost_missing_inputs"] = []
                state["cost_error"] = None
                cost.inputs_json = json.dumps(inputs)
                cost.calculation_json = json.dumps(result["calculation"])
                cost.estimate_json = json.dumps(result["estimate"])
                cost.error_message = None
                cost.review_status = "PENDING"
                state["cost_review_status"] = "PENDING"
                state["workflow_status"] = "COST_HUMAN_REVIEW"
                _log_audit(db, state["case_id"], "COST_ESTIMATE_READY", "System")
        else:
            # Flow 1: Automatically sync Real-Time EDI 271 Benefits & Contracted Fee Schedule
            # and present read-only benefit data for one-click calculation.
            benefit_data = fetch_benefit_and_fee_schedule(state["case_id"], db)
            synced_inputs = benefit_data["inputs"]
            meta = benefit_data["metadata"]

            cost.cost_status = "BENEFITS_SYNCED"
            cost.authorization_number = auth
            cost.estimated_at = _now_iso()
            cost.inputs_json = json.dumps(synced_inputs)
            cost.calculation_json = None
            cost.estimate_json = None
            cost.error_message = None

            state["cost_status"] = "BENEFITS_SYNCED"
            state["cost_input"] = synced_inputs
            state["cost_missing_inputs"] = []
            state["cost_error"] = None
            state["cost_estimated_at"] = cost.estimated_at
            state["workflow_status"] = "COST_ESTIMATION"

            _log_audit(
                db,
                state["case_id"],
                "BENEFITS_SYNCED_EDI271",
                "System",
                f"EDI 271 & Fee Schedule synced: {meta.get('plan_name')} | {meta.get('fee_schedule_code')} (${synced_inputs.get('allowed_amount')})"
            )

        db.commit()
        return state
    finally:
        db.close()


# --- Human-in-the-loop gate nodes -------------------------------------------
# The graph pauses *before* each of these. When it resumes, the gate reads the
# human decision back from SQLite. State is never injected from the API while a
# thread is interrupted, because an external update would be attributed to the
# previously executed node and re-evaluate its conditional edges.

def human_evidence_gate(state: PriorAuthGraphState) -> PriorAuthGraphState:
    logger.info(f"Gate: human_evidence_gate for {state.get('case_id')}")
    db = SessionLocal()
    try:
        er = db.query(EvidenceResult).filter(EvidenceResult.case_id == state.get("case_id")).first()
        if er and er.evidence_status:
            state["evidence_status"] = er.evidence_status
            if er.assessment_json:
                state["evidence_assessment"] = json.loads(er.assessment_json)
            if er.missing_evidence_json:
                state["missing_evidence"] = json.loads(er.missing_evidence_json)
    finally:
        db.close()
    state["workflow_status"] = "EVIDENCE_REVIEW"
    return state


def human_packet_review_gate(state: PriorAuthGraphState) -> PriorAuthGraphState:
    logger.info(f"Gate: human_packet_review_gate for {state.get('case_id')}")
    db = SessionLocal()
    try:
        pkt = db.query(Packet).filter(Packet.case_id == state["case_id"]).first()
        # Adopt the recorded decision; a still-pending row leaves state untouched.
        if pkt and pkt.human_review_status and pkt.human_review_status != "PENDING":
            state["human_review_status"] = pkt.human_review_status
            state["reviewer_id"] = pkt.reviewer_id
            state["review_comment"] = pkt.review_comment
            state["packet_revision"] = pkt.packet_revision
        return state
    finally:
        db.close()


def human_submission_gate(state: PriorAuthGraphState) -> PriorAuthGraphState:
    logger.info(f"Gate: human_submission_gate for {state.get('case_id')}")
    return state


def wait_for_insurer_gate(state: PriorAuthGraphState) -> PriorAuthGraphState:
    logger.info(f"Gate: wait_for_insurer_gate for {state.get('case_id')}")
    db = SessionLocal()
    try:
        decision = (
            db.query(InsurerDecision)
            .filter(InsurerDecision.case_id == state["case_id"])
            .order_by(InsurerDecision.processed_at.desc())
            .first()
        )
        if decision:
            state["insurer_email_message_id"] = decision.email_message_id
            state["insurer_decision_status"] = decision.decision_status
            state["insurer_authorization_number"] = decision.authorization_number
            state["insurer_denial_code"] = decision.denial_code
            state["insurer_denial_reason"] = decision.denial_reason
            state["insurer_decision_date"] = decision.decision_date
        return state
    finally:
        db.close()


def human_appeal_review_gate(state: PriorAuthGraphState) -> PriorAuthGraphState:
    logger.info(f"Gate: human_appeal_review_gate for {state.get('case_id')}")
    db = SessionLocal()
    try:
        appeal = db.query(Appeal).filter(Appeal.case_id == state["case_id"]).first()
        if appeal:
            state["appeal_revision"] = appeal.revision
            state["appeal_status"] = appeal.appeal_status
            state["appeal_submission_id"] = appeal.appeal_submission_id
            state["appeal_cycle_count"] = appeal.cycle_count or 0
            # Adopt the recorded decision; a still-pending row leaves state untouched.
            if appeal.review_status and appeal.review_status != "PENDING":
                state["appeal_review_status"] = appeal.review_status
                state["appeal_review_comment"] = appeal.review_comment
        return state
    finally:
        db.close()


def human_cost_review_gate(state: PriorAuthGraphState) -> PriorAuthGraphState:
    logger.info(f"Gate: human_cost_review_gate for {state.get('case_id')}")
    db = SessionLocal()
    try:
        cost = db.query(CostEstimate).filter(CostEstimate.case_id == state["case_id"]).first()
        if cost:
            state["cost_status"] = cost.cost_status
            # Adopt the recorded decision; a still-pending row leaves state untouched.
            if cost.review_status and cost.review_status != "PENDING":
                state["cost_review_status"] = cost.review_status
                state["cost_review_comment"] = cost.review_comment
                state["cost_reviewed_by"] = cost.reviewer_id
                state["cost_reviewed_at"] = cost.reviewed_at
        return state
    finally:
        db.close()
