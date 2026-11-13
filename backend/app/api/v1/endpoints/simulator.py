import logging
from datetime import datetime, timezone
from fastapi import APIRouter, Depends, Request
from sqlalchemy.orm import Session
from app.api import deps
from app.core.exceptions import AppException
from app.schemas.base import StandardResponse
from app.schemas.submission_schema import (
    SimulatorApproveRequest, SimulatorDenyRequest, SimulatorMoreInfoRequest
)
from app.models.domain import Submission, AuditLog
from app.services.email_service import EmailService

router = APIRouter()
logger = logging.getLogger(__name__)
email_service = EmailService()

INBOUND_MAILBOX = "app-inbound@priorauth-poc.test"

def _log_audit(db: Session, case_id: str, action: str, actor: str, details: str = None):
    log = AuditLog(case_id=case_id, action=action, actor=actor, details=details)
    db.add(log)


def _latest_submission(db: Session, case_id: str) -> Submission:
    sub = (
        db.query(Submission)
        .filter(Submission.case_id == case_id, Submission.submission_status == "SUBMITTED")
        .order_by(Submission.submitted_at.desc())
        .first()
    )
    if not sub:
        raise AppException(message="Case has not been submitted.", status_code=400, error_code="NOT_SUBMITTED")
    return sub


def _send_response(db: Session, case_id: str, sub: Submission, decision: str, lines: list, audit_action: str, audit_detail: str) -> str:
    body = "\n".join([
        f"Case-ID: {case_id}",
        f"Payer-ID: {sub.payer_id}",
        f"Procedure-ID: {sub.procedure_id}",
        f"Decision: {decision}",
        *lines,
    ])
    subject = f"Payer Response: {decision} - {case_id}"
    message_id = email_service.send_email(INBOUND_MAILBOX, subject, body)

    _log_audit(db, case_id, audit_action, "Simulator", audit_detail)
    db.commit()
    return message_id

@router.post("/simulator/cases/{case_id}/approve")
def simulator_approve(
    case_id: str,
    payload: SimulatorApproveRequest,
    db: Session = Depends(deps.get_db),
    request_id: str = Depends(deps.get_request_id)
):
    sub = _latest_submission(db, case_id)
    now_iso = datetime.now(timezone.utc).isoformat()

    message_id = _send_response(
        db, case_id, sub, "APPROVED",
        [
            f"Authorization-Number: {payload.authorization_number}",
            f"Decision-Date: {now_iso}",
        ],
        "INSURER_SIMULATOR_APPROVAL_CREATED",
        f"Auth: {payload.authorization_number}",
    )
    
    return StandardResponse(success=True, message="Simulator created approval", data={
        "case_id": case_id,
        "decision": "APPROVED",
        "message_id": message_id,
        "authorization_number": payload.authorization_number,
        "decision_date": now_iso,
        "valid_until": payload.valid_until
    }, request_id=request_id)

@router.post("/simulator/cases/{case_id}/deny")
def simulator_deny(
    case_id: str,
    payload: SimulatorDenyRequest,
    db: Session = Depends(deps.get_db),
    request_id: str = Depends(deps.get_request_id)
):
    sub = _latest_submission(db, case_id)
    now_iso = datetime.now(timezone.utc).isoformat()

    message_id = _send_response(
        db, case_id, sub, "DENIED",
        [
            f"Denial-Code: {payload.denial_code}",
            f"Denial-Reason: {payload.denial_reason}",
            f"Decision-Date: {now_iso}",
        ],
        "INSURER_SIMULATOR_DENIAL_CREATED",
        f"Code: {payload.denial_code}",
    )
    
    return StandardResponse(success=True, message="Simulator created denial", data={
        "case_id": case_id,
        "decision": "DENIED",
        "message_id": message_id,
        "denial_code": payload.denial_code,
        "denial_reason": payload.denial_reason,
        "decision_date": now_iso
    }, request_id=request_id)

@router.post("/simulator/cases/{case_id}/more-information")
def simulator_more_information(
    case_id: str,
    payload: SimulatorMoreInfoRequest,
    db: Session = Depends(deps.get_db),
    request_id: str = Depends(deps.get_request_id)
):
    """Simulates the payer asking for additional information before deciding."""
    sub = _latest_submission(db, case_id)
    now_iso = datetime.now(timezone.utc).isoformat()

    message_id = _send_response(
        db, case_id, sub, "MORE_INFORMATION_REQUIRED",
        [
            f"Denial-Code: {payload.denial_code}",
            f"Denial-Reason: {payload.denial_reason}",
            f"Decision-Date: {now_iso}",
        ],
        "INSURER_SIMULATOR_MORE_INFO_CREATED",
        f"Code: {payload.denial_code}",
    )

    return StandardResponse(success=True, message="Simulator requested more information", data={
        "case_id": case_id,
        "decision": "MORE_INFORMATION_REQUIRED",
        "message_id": message_id,
        "denial_code": payload.denial_code,
        "denial_reason": payload.denial_reason,
        "decision_date": now_iso
    }, request_id=request_id)
