import json
import logging
from fastapi import APIRouter, Depends, Request
from sqlalchemy.orm import Session
from app.api import deps
from app.core.exceptions import AppException
from app.schemas.base import StandardResponse
from app.agents.packet_agent import PacketAgent
from app.services.llm_service import LLMService
from app.models.domain import Case, IntakeResult, PolicyRequirement, EvidenceResult, Packet, AuditLog
from app.workflows.state import PriorAuthGraphState

router = APIRouter()
logger = logging.getLogger(__name__)
llm_service = LLMService()
packet_agent = PacketAgent(llm_service=llm_service)

def _log_audit(db: Session, case_id: str, action: str, actor: str, details: str = None):
    log = AuditLog(case_id=case_id, action=action, actor=actor, details=details)
    db.add(log)

@router.post("/cases/{case_id}/packet/run")
def run_packet(
    case_id: str,
    request: Request,
    db: Session = Depends(deps.get_db),
    request_id: str = Depends(deps.get_request_id)
):
    case_obj = db.query(Case).filter(Case.id == case_id).first()
    if not case_obj:
        raise AppException(message="Case not found", status_code=404, error_code="NOT_FOUND")

    intake = db.query(IntakeResult).filter(IntakeResult.case_id == case_id).first()
    policy = db.query(PolicyRequirement).filter(PolicyRequirement.case_id == case_id).first()
    evidence = db.query(EvidenceResult).filter(EvidenceResult.case_id == case_id).first()

    if not intake or not policy or not evidence:
        raise AppException(message="Missing prerequisites (Intake, Policy, or Evidence).", status_code=400, error_code="MISSING_PREREQUISITES")

    _log_audit(db, case_id, "PACKET_AGENT_STARTED", "System")

    state: PriorAuthGraphState = {
        "case_id": case_id,
        "payer_id": case_obj.payer_id,
        "procedure_id": case_obj.procedure_id,
        "intake_result": {
            "patient_identifiers": intake.patient_identifiers,
            "diagnosis_extracted": intake.diagnosis_extracted,
            "diagnosis_code": intake.diagnosis_code,
            "procedure_extracted": intake.procedure_extracted,
            "symptoms": intake.symptoms,
            "prior_treatments": intake.prior_treatments,
            "clinical_findings": intake.clinical_findings
        },
        "policy_requirements": json.loads(policy.requirements_json) if policy.requirements_json else [],
        "evidence_assessment": json.loads(evidence.assessment_json) if evidence.assessment_json else [],
        "missing_evidence": json.loads(evidence.missing_evidence_json) if evidence.missing_evidence_json else [],
        "evidence_status": evidence.evidence_status,
        
        "packet_draft": {},
        "pa_submission": {},
        "medical_necessity_letter": {},
        "packet_supporting_evidence": [],
        "packet_validation": {},
        "packet_status": "PENDING",
        "packet_error": None
    }

    new_state = packet_agent.run(state)
    
    # Audit log
    if new_state["packet_status"] == "FAILED":
        _log_audit(db, case_id, "PACKET_AGENT_FAILED", "System", new_state["packet_error"])
    else:
        _log_audit(db, case_id, "PACKET_VALIDATION_COMPLETED", "System", "Valid: " + str(new_state["packet_validation"]["valid"]))
        if new_state["packet_status"] == "DRAFT_READY":
            _log_audit(db, case_id, "PACKET_DRAFT_READY", "System")
        elif new_state["packet_status"] == "INCOMPLETE":
            _log_audit(db, case_id, "PACKET_INCOMPLETE", "System")

    # Persist Results
    existing_pkt = db.query(Packet).filter(Packet.case_id == case_id).first()
    if existing_pkt:
        db.delete(existing_pkt)
        db.commit()

    db_pkt = Packet(
        case_id=case_id,
        packet_status=new_state["packet_status"],
        packet_json=json.dumps(new_state["packet_draft"]),
        validation_json=json.dumps(new_state["packet_validation"]),
        error=new_state["packet_error"]
    )
    db.add(db_pkt)
    db.commit()

    return StandardResponse(
        success=True,
        message="Packet draft generated.",
        data={
            "case_id": case_id,
            "packet_status": new_state["packet_status"],
            "packet": new_state["packet_draft"],
            "validation": new_state["packet_validation"],
            "error": new_state["packet_error"]
        },
        request_id=request_id
    )

@router.get("/cases/{case_id}/packet")
def get_packet(
    case_id: str,
    db: Session = Depends(deps.get_db)
):
    pkt = db.query(Packet).filter(Packet.case_id == case_id).first()
    if not pkt:
        from fastapi import HTTPException
        raise HTTPException(status_code=404, detail={"error": {"code": "NOT_FOUND"}})

    packet_data = json.loads(pkt.packet_json) if pkt.packet_json else {}
    letter = packet_data.get("medical_necessity_letter") or {}
    submission = packet_data.get("submission") or {}

    # The letter is generated as structured sections; render it for display
    # while keeping the structured version available to API consumers.
    section_order = [
        "patient_information",
        "requested_procedure",
        "diagnosis_clinical_indication",
        "relevant_clinical_history",
        "policy_requirement_alignment",
        "medical_necessity_explanation",
    ]
    rendered_letter = "\n\n".join(
        f"{key.replace('_', ' ').upper()}\n{letter[key]}"
        for key in section_order
        if letter.get(key)
    )
    is_approved = pkt.human_review_status == "APPROVED" or pkt.packet_status == "APPROVED"
    if letter.get("warning_label") and not is_approved:
        rendered_letter = f"{letter['warning_label']}\n\n{rendered_letter}" if rendered_letter else letter["warning_label"]

    evidence_summary = submission.get("evidence_summary", [])

    return {
        "case_id": case_id,
        "packet_status": pkt.packet_status,
        "packet_revision": pkt.packet_revision,
        "human_review_status": pkt.human_review_status,
        "medical_necessity_letter": rendered_letter,
        "medical_necessity_letter_sections": letter,
        "pa_submission": submission,
        "supporting_evidence": packet_data.get("supporting_documents", []),
        "validation_status": json.loads(pkt.validation_json) if pkt.validation_json else {},
        "policy_traceability": [
            {
                "requirement_id": item.get("requirement_id"),
                "requirement": item.get("requirement"),
                "policy_source": item.get("policy_source", {}),
            }
            for item in evidence_summary
        ],
        "evidence_traceability": [
            {
                "requirement_id": item.get("requirement_id"),
                "status": item.get("status"),
                "supporting_evidence": item.get("supporting_evidence", []),
            }
            for item in evidence_summary
        ],
        "missing_evidence": submission.get("missing_evidence", []),
        "error": pkt.error
    }
