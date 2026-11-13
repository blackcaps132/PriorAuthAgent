import json
import logging
import uuid
from datetime import datetime, timezone
from typing import Dict, Any

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.api import deps
from app.core.exceptions import AppException
from app.schemas.base import StandardResponse
from app.models.domain import Case, Packet, Submission, AuditLog
from app.services.email_service import EmailService
from app.workflows.graph import app_graph, resume_graph
from app.workflows.nodes import get_submission_recipient, _collect_physical_pdf_attachments

router = APIRouter()
logger = logging.getLogger(__name__)
email_service = EmailService()


def _log_audit(db: Session, case_id: str, action: str, actor: str, details: str = None):
    db.add(AuditLog(case_id=case_id, action=action, actor=actor, details=details))


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


def _render_letter(packet_data: Dict[str, Any]) -> str:
    letter = packet_data.get("medical_necessity_letter") or {}
    return "\n\n".join(
        f"{key.replace('_', ' ').upper()}\n{value}"
        for key, value in letter.items()
        if isinstance(value, str) and value
    )


@router.post("/cases/{case_id}/submit", response_model=StandardResponse[Dict[str, Any]])
def submit_case(
    case_id: str,
    db: Session = Depends(deps.get_db),
    request_id: str = Depends(deps.get_request_id)
):
    case_obj = db.query(Case).filter(Case.id == case_id).first()
    if not case_obj:
        raise AppException(message="Case not found", status_code=404, error_code="NOT_FOUND")

    pkt = db.query(Packet).filter(Packet.case_id == case_id).first()
    if not pkt:
        raise AppException(message="Packet not found", status_code=404, error_code="PACKET_NOT_FOUND")

    # Idempotent: submitting twice must not send a second request to the payer.
    existing = (
        db.query(Submission)
        .filter(Submission.case_id == case_id, Submission.id.like("SUB-%"))
        .order_by(Submission.submitted_at.desc())
        .first()
    )
    if existing:
        return StandardResponse(
            success=True,
            message="Case already submitted.",
            data={
                "case_id": case_id,
                "submission_id": existing.id,
                "submission_status": existing.submission_status,
                "status": existing.submission_status,
                "message_id": existing.message_id,
                "channel": existing.channel,
                "recipient": existing.recipient,
                "submitted_at": existing.submitted_at,
                "workflow_status": "SUBMITTED",
            },
            request_id=request_id
        )

    if pkt.human_review_status != "APPROVED":
        raise AppException(
            message="The case must be approved by a human reviewer before submission.",
            status_code=400,
            error_code="SUBMISSION_NOT_ALLOWED",
        )

    val_json = json.loads(pkt.validation_json) if pkt.validation_json else {}
    if val_json.get("valid") is False:
        raise AppException(
            message="Packet validation failed; the case cannot be submitted.",
            status_code=400,
            error_code="SUBMISSION_NOT_ALLOWED",
        )

    packet_data = json.loads(pkt.packet_json) if pkt.packet_json else {}
    subject = f"Prior Authorization Request - Case {case_id}"

    _log_audit(db, case_id, "SUBMISSION_STARTED", "System")

    target_recipient = get_submission_recipient()
    pdf_attachments = _collect_physical_pdf_attachments(db, case_id, case_obj.patient_id if case_obj else None)

    message_id = email_service.send_email(
        recipient=target_recipient,
        subject=subject,
        body=_render_letter(packet_data) or "Prior authorization submission.",
        attachments=pdf_attachments,
    )

    submission_id = f"SUB-{uuid.uuid4().hex[:12].upper()}"
    submitted_at = _now()

    db.add(Submission(
        id=submission_id,
        case_id=case_id,
        payer_id=case_obj.payer_id,
        procedure_id=case_obj.procedure_id,
        submission_status="SUBMITTED",
        channel="EMAIL",
        recipient=target_recipient,
        subject=subject,
        message_id=message_id,
        packet_revision=pkt.packet_revision or 1,
        submitted_by=pkt.reviewer_id or "System",
        submitted_at=submitted_at,
    ))

    _log_audit(db, case_id, "SUBMISSION_COMPLETED", "System", f"Submission: {submission_id}")
    db.commit()

    # Advance the workflow past the human submission gate if it is waiting there.
    current_stage = "wait_for_insurer_gate"
    try:
        config = {"configurable": {"thread_id": case_id}}
        snapshot = app_graph.get_state(config)
        if snapshot.next and snapshot.next[0] == "human_submission_gate":
            new_state = resume_graph(case_id)
            current_stage = new_state.next[0] if new_state.next else "COMPLETED"
    except Exception as exc:
        logger.warning(f"Could not advance workflow after submission: {exc}")

    return StandardResponse(
        success=True,
        message="Case submitted to the payer.",
        data={
            "case_id": case_id,
            "submission_id": submission_id,
            "submission_status": "SUBMITTED",
            "status": "SUBMITTED",
            "message_id": message_id,
            "channel": "EMAIL",
            "recipient": target_recipient,
            "submitted_at": submitted_at,
            "workflow_status": "SUBMITTED",
            "current_stage": current_stage,
        },
        request_id=request_id
    )


@router.get("/cases/{case_id}/submission", response_model=StandardResponse[Dict[str, Any]])
def get_submission(
    case_id: str,
    db: Session = Depends(deps.get_db),
    request_id: str = Depends(deps.get_request_id)
):
    submissions = (
        db.query(Submission)
        .filter(Submission.case_id == case_id)
        .order_by(Submission.submitted_at.desc())
        .all()
    )
    if not submissions:
        raise HTTPException(status_code=404, detail={"error": {"code": "NOT_FOUND"}})

    return StandardResponse(
        success=True,
        message="Submissions retrieved.",
        data={
            "case_id": case_id,
            "submissions": [
                {
                    "submission_id": s.id,
                    "submission_status": s.submission_status,
                    "channel": s.channel,
                    "recipient": s.recipient,
                    "subject": s.subject,
                    "message_id": s.message_id,
                    "packet_revision": s.packet_revision,
                    "submitted_by": s.submitted_by,
                    "submitted_at": s.submitted_at,
                }
                for s in submissions
            ],
        },
        request_id=request_id
    )
