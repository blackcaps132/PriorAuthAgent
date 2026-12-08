import hashlib
import logging
from datetime import datetime, timezone
from typing import Optional
from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session
from pydantic import BaseModel

from app.api import deps
from app.core.exceptions import AppException
from app.schemas.base import StandardResponse
from app.models.domain import Case, Submission, InsurerDecision, AuditLog
from app.services.email_service import EmailService
from app.agents.decision_parser import DecisionParser
from app.workflows.graph import app_graph, resume_graph

router = APIRouter()
logger = logging.getLogger(__name__)
email_service = EmailService()

VALID_DECISIONS = ("APPROVED", "DENIED", "MORE_INFORMATION_REQUIRED")

class ProcessEmailRequest(BaseModel):
    """Either a Message-ID to fetch, or the email content itself."""
    message_id: Optional[str] = None
    sender: Optional[str] = None
    subject: Optional[str] = None
    body: Optional[str] = None

def _log_audit(db: Session, case_id: str, action: str, actor: str, details: str = None):
    log = AuditLog(case_id=case_id, action=action, actor=actor, details=details)
    db.add(log)


def _process(case_id: str, payload: ProcessEmailRequest, db: Session, request_id: str):
    now_iso = datetime.now(timezone.utc).isoformat()

    if not payload.message_id and not payload.body:
        raise AppException(
            message="Either message_id or body must be provided.",
            status_code=400,
            error_code="INVALID_PAYLOAD",
        )

    # Deterministic so the same inline email stays idempotent across restarts.
    if payload.message_id:
        msg_id = payload.message_id
    else:
        digest = hashlib.sha256(f"{case_id}|{payload.body}".encode("utf-8")).hexdigest()
        msg_id = f"inline-{digest[:32]}"

    # Guard: Reject outgoing system-generated submissions/appeals if accidentally passed
    if payload.message_id:
        clean_msg = payload.message_id.strip()
        existing_sub = db.query(Submission).filter(
            (Submission.message_id == clean_msg) |
            (Submission.message_id == f"<{clean_msg.strip('<>')}>")
        ).first()
        if existing_sub or "@priorauth-system.com" in clean_msg.lower() or "@priorauth-poc.test" in clean_msg.lower():
            logger.info(f"Skipping processing outgoing system submission {clean_msg}")
            return StandardResponse(
                success=True,
                message="Ignored outgoing system submission.",
                data={"status": "IGNORED_OUTGOING", "case_id": case_id},
                request_id=request_id
            )
    
    # 1. Idempotency Check (allow re-parsing if the previous attempt ended as UNRECOGNIZED)
    existing_decision = db.query(InsurerDecision).filter(InsurerDecision.email_message_id == msg_id).first()
    if existing_decision and existing_decision.decision_status != "UNRECOGNIZED":
        _log_audit(db, case_id, "INSURER_EMAIL_DUPLICATE", "System", f"Message ID {msg_id} already processed.")
        db.commit()
        return StandardResponse(
            success=True,
            message="Email already processed",
            data={"status": "ALREADY_PROCESSED", "decision": existing_decision.decision_status, "id": existing_decision.id},
            request_id=request_id
        )
    
    # 2. Log receipt
    _log_audit(db, case_id, "INSURER_EMAIL_RECEIVED", "System", f"Message ID {msg_id}")
    db.commit()

    # 3. Retrieve Email
    if payload.body:
        subject, body = payload.subject or "", payload.body
    else:
        email_data = email_service.get_email(msg_id)
        subject = email_data.get("subject", "")
        body = email_data.get("body", "")

    # 4. Parse (deterministic, no LLM)
    parsed = DecisionParser.parse_email(body)
    _log_audit(db, case_id, "INSURER_EMAIL_PARSED", "System", f"Extracted decision: {parsed.get('decision')}")
    db.commit()

    # 5. Deterministic Validation
    validation_errors = []
    
    if parsed.get("case_id") and parsed.get("case_id") != case_id:
        validation_errors.append("Case-ID mismatch")
        
    c = db.query(Case).filter(Case.id == case_id).first()
    if not c:
        validation_errors.append("Unknown Case-ID")

    sub = (
        db.query(Submission)
        .filter(Submission.case_id == case_id)
        .order_by(Submission.submitted_at.desc())
        .first()
    )
    expected_payer = sub.payer_id if sub else (c.payer_id if c else None)
    expected_proc = sub.procedure_id if sub else (c.procedure_id if c else None)

    if parsed.get("payer_id") and parsed.get("payer_id") != expected_payer:
        validation_errors.append("Payer mismatch")
    if parsed.get("procedure_id") and parsed.get("procedure_id") != expected_proc:
        validation_errors.append("Procedure mismatch")

    decision = parsed.get("decision")
    if decision not in VALID_DECISIONS:
        validation_errors.append("Unknown decision")

    if decision == "APPROVED" and not parsed.get("authorization_number"):
        validation_errors.append("Missing required approval information")
    if decision in ("DENIED", "MORE_INFORMATION_REQUIRED") and not parsed.get("denial_code"):
        validation_errors.append("Missing required denial information")

    # 6. Apply Decision
    status = decision if not validation_errors else "UNRECOGNIZED"
    error_str = ", ".join(validation_errors) if validation_errors else None

    if status == "UNRECOGNIZED":
        _log_audit(db, case_id, "INSURER_EMAIL_UNRECOGNIZED", "System", f"Errors: {error_str}")
    elif status == "APPROVED":
        _log_audit(db, case_id, "INSURER_DECISION_APPROVED", "System", f"Auth: {parsed.get('authorization_number')}")
    elif status == "DENIED":
        _log_audit(db, case_id, "INSURER_DECISION_DENIED", "System", f"Code: {parsed.get('denial_code')}")
    else:
        _log_audit(db, case_id, "INSURER_MORE_INFORMATION_REQUIRED", "System", f"Code: {parsed.get('denial_code')}")

    # Store or update previous UNRECOGNIZED record in DB
    if existing_decision and existing_decision.decision_status == "UNRECOGNIZED":
        existing_decision.submission_id = sub.id if sub else existing_decision.submission_id
        existing_decision.payer_id = parsed.get("payer_id") or (expected_payer or "UNKNOWN")
        existing_decision.procedure_id = parsed.get("procedure_id") or (expected_proc or "UNKNOWN")
        existing_decision.decision_status = status
        existing_decision.authorization_number = parsed.get("authorization_number")
        existing_decision.denial_code = parsed.get("denial_code")
        existing_decision.denial_reason = parsed.get("denial_reason")
        existing_decision.decision_date = parsed.get("decision_date") or now_iso
        existing_decision.raw_subject = subject
        existing_decision.processed_at = now_iso
        existing_decision.processing_error = error_str
    else:
        decision_record = InsurerDecision(
            case_id=case_id,
            submission_id=sub.id if sub else None,
            email_message_id=msg_id,
            payer_id=parsed.get("payer_id") or (expected_payer or "UNKNOWN"),
            procedure_id=parsed.get("procedure_id") or (expected_proc or "UNKNOWN"),
            decision_status=status,
            authorization_number=parsed.get("authorization_number"),
            denial_code=parsed.get("denial_code"),
            denial_reason=parsed.get("denial_reason"),
            decision_date=parsed.get("decision_date") or now_iso,
            raw_subject=subject,
            received_at=now_iso,
            processed_at=now_iso,
            processing_error=error_str
        )
        db.add(decision_record)
    if c and status in ["APPROVED", "DENIED"]:
        from app.models.enums import CaseStatus
        c.status = CaseStatus.APPROVED if status == "APPROVED" else CaseStatus.DENIED
    db.commit()

    # 7. Return response matching UNRECOGNIZED if failed
    if status == "UNRECOGNIZED":
        return StandardResponse(
            success=False,
            message="Unable to safely validate insurer response",
            data={
                "case_id": case_id,
                "status": "UNRECOGNIZED",
                "error": error_str
            },
            request_id=request_id
        )

    # 8. Release the wait-for-insurer gate so the Status & Appeal Agent runs.
    #    The gate reads the decision back from SQLite.
    config = {"configurable": {"thread_id": case_id}}
    workflow_status = None
    try:
        snapshot = app_graph.get_state(config)
        if snapshot.next and snapshot.next[0] == "wait_for_insurer_gate":
            new_state = resume_graph(case_id)
            workflow_status = new_state.values.get("workflow_status")
        else:
            workflow_status = snapshot.values.get("workflow_status")
    except Exception as e:
        logger.warning(f"Failed to advance LangGraph workflow after payer response: {e}")

    return StandardResponse(
        success=True,
        message="Email processed successfully",
        data={
            "case_id": case_id,
            "status": status,
            "authorization_number": parsed.get("authorization_number"),
            "denial_code": parsed.get("denial_code"),
            "denial_reason": parsed.get("denial_reason"),
            "workflow_status": workflow_status,
        },
        request_id=request_id
    )


@router.post("/cases/{case_id}/insurer-email/process")
def process_insurer_email(
    case_id: str,
    payload: ProcessEmailRequest,
    db: Session = Depends(deps.get_db),
    request_id: str = Depends(deps.get_request_id)
):
    return _process(case_id, payload, db, request_id)


@router.post("/cases/{case_id}/insurer/email/process")
def process_insurer_email_alias(
    case_id: str,
    payload: ProcessEmailRequest,
    db: Session = Depends(deps.get_db),
    request_id: str = Depends(deps.get_request_id)
):
    """Alias accepting an inline email payload from the review console."""
    return _process(case_id, payload, db, request_id)

@router.get("/cases/{case_id}/insurer-decision", response_model=StandardResponse[dict])
def get_insurer_decision(
    case_id: str,
    db: Session = Depends(deps.get_db),
    request_id: str = Depends(deps.get_request_id)
):
    decision = (
        db.query(InsurerDecision)
        .filter(InsurerDecision.case_id == case_id)
        .order_by(InsurerDecision.processed_at.desc())
        .first()
    )
    if not decision:
        from fastapi import HTTPException
        raise HTTPException(status_code=404, detail={"error": {"code": "NOT_FOUND"}})

    return StandardResponse(
        success=True,
        message="Insurer decision retrieved.",
        data={
            "case_id": decision.case_id,
            "status": decision.decision_status,
            "authorization_number": decision.authorization_number,
            "decision_date": decision.decision_date,
            "denial_code": decision.denial_code,
            "denial_reason": decision.denial_reason,
            "submission_id": decision.submission_id,
            "processed_at": decision.processed_at,
        },
        request_id=request_id
    )


@router.post("/cases/{case_id}/insurer/check-inbox", response_model=StandardResponse[dict])
def trigger_inbox_check(
    case_id: str,
    db: Session = Depends(deps.get_db),
    request_id: str = Depends(deps.get_request_id)
):
    """Triggers an on-demand IMAP poll to immediately fetch and parse insurer email replies."""
    from app.services.email_listener import check_inbox_for_payer_replies
    processed = 0
    try:
        processed = check_inbox_for_payer_replies(target_case_id=case_id)
    except Exception as e:
        logger.warning(f"Manual inbox check warning: {e}")

    # Check if this case now has a decision
    decision = (
        db.query(InsurerDecision)
        .filter(InsurerDecision.case_id == case_id)
        .order_by(InsurerDecision.processed_at.desc())
        .first()
    )

    decision_data = None
    if decision:
        decision_data = {
            "status": decision.decision_status,
            "authorization_number": decision.authorization_number,
            "decision_date": decision.decision_date,
            "denial_code": decision.denial_code,
            "denial_reason": decision.denial_reason,
        }

    return StandardResponse(
        success=True,
        message=f"Mailbox checked. {processed} new replies processed.",
        data={
            "processed_count": processed,
            "decision": decision_data
        },
        request_id=request_id
    )
