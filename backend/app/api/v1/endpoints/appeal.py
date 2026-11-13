import json
import logging
import uuid
from datetime import datetime, timezone
from typing import Optional, Dict, Any

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.api import deps
from app.schemas.base import StandardResponse
from app.agents.status_appeal_agent import StatusAppealAgent
from app.models.domain import (
    Case, Appeal, AuditLog, InsurerDecision, IntakeResult,
    PolicyRequirement, EvidenceResult, Document, Submission,
)
from app.services.email_service import EmailService
from app.workflows.graph import app_graph, resume_graph
from app.workflows.nodes import get_submission_recipient, _collect_physical_pdf_attachments

router = APIRouter()
logger = logging.getLogger(__name__)
email_service = EmailService()


def _log_audit(db: Session, case_id: str, action: str, actor: str, details: str = None):
    log = AuditLog(case_id=case_id, action=action, actor=actor, details=details)
    db.add(log)


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


def _latest_decision(db: Session, case_id: str) -> Optional[InsurerDecision]:
    return (
        db.query(InsurerDecision)
        .filter(InsurerDecision.case_id == case_id)
        .order_by(InsurerDecision.processed_at.desc())
        .first()
    )


class AppealReviewRequest(BaseModel):
    action: str
    reviewer_id: str
    comment: Optional[str] = None
    changes: Optional[Dict[str, Any]] = None
    edited_data: Optional[Dict[str, Any]] = None


@router.post("/cases/{case_id}/status-appeal/run", response_model=StandardResponse[Dict[str, Any]])
def run_status_appeal(
    case_id: str,
    db: Session = Depends(deps.get_db),
    request_id: str = Depends(deps.get_request_id)
):
    """Processes the latest payer decision and drafts an appeal when required."""
    case_obj = db.query(Case).filter(Case.id == case_id).first()
    if not case_obj:
        raise HTTPException(status_code=404, detail={"error": {"code": "CASE_NOT_FOUND"}})

    decision = _latest_decision(db, case_id)
    if not decision:
        raise HTTPException(status_code=400, detail={"error": {
            "code": "NO_DECISION", "message": "No payer decision has been received for this case."
        }})

    _log_audit(db, case_id, "STATUS_APPEAL_AGENT_STARTED", "System")
    db.commit()

    intake = db.query(IntakeResult).filter(IntakeResult.case_id == case_id).first()
    policy = db.query(PolicyRequirement).filter(PolicyRequirement.case_id == case_id).first()
    evidence = (
        db.query(EvidenceResult)
        .filter(EvidenceResult.case_id == case_id)
        .order_by(EvidenceResult.revision.desc())
        .first()
    )
    documents = db.query(Document).filter(Document.case_id == case_id).all()

    try:
        result = StatusAppealAgent.process_decision(decision, intake, policy, evidence, documents)
    except Exception as exc:
        logger.error(f"StatusAppealAgent failed for {case_id}: {exc}")
        _log_audit(db, case_id, "APPEAL_ANALYSIS_FAILED", "System", str(exc))
        db.commit()
        raise HTTPException(status_code=502, detail={"error": {
            "code": "APPEAL_ANALYSIS_FAILED", "message": str(exc)
        }})

    appeal = db.query(Appeal).filter(Appeal.case_id == case_id).first()
    if not appeal:
        appeal = Appeal(case_id=case_id, original_submission_id=decision.submission_id)
        db.add(appeal)

    appeal.appeal_status = result["appeal_status"]
    if result.get("analysis"):
        appeal.analysis_json = json.dumps(result["analysis"])
    if result.get("draft"):
        appeal.draft_content = json.dumps(result["draft"])

    _log_audit(db, case_id, "APPEAL_ANALYSIS_COMPLETED", "System", f"Status: {result['appeal_status']}")
    db.commit()

    try:
        app_graph.update_state({"configurable": {"thread_id": case_id}}, {
            "insurer_decision_status": decision.decision_status,
            "appeal_status": result["appeal_status"],
            "appeal_analysis": result.get("analysis") or {},
            "appeal_draft": result.get("draft") or {},
            "workflow_status": result.get("workflow_status"),
        })
    except Exception as exc:
        logger.warning(f"Could not update graph state after status/appeal run: {exc}")

    return StandardResponse(
        success=True,
        message="Status and appeal analysis completed.",
        data={
            "case_id": case_id,
            "decision_status": decision.decision_status,
            "workflow_status": result.get("workflow_status"),
            "appeal_status": result["appeal_status"],
            "analysis": result.get("analysis"),
            "draft": result.get("draft"),
        },
        request_id=request_id
    )


@router.get("/cases/{case_id}/appeal", response_model=StandardResponse[Dict[str, Any]])
def get_appeal(
    case_id: str,
    db: Session = Depends(deps.get_db),
    request_id: str = Depends(deps.get_request_id)
):
    appeal = db.query(Appeal).filter(Appeal.case_id == case_id).first()
    if not appeal:
        raise HTTPException(status_code=404, detail={"error": {"code": "NOT_FOUND"}})

    analysis = json.loads(appeal.analysis_json) if appeal.analysis_json else {}
    draft = json.loads(appeal.draft_content) if appeal.draft_content else {}
    decision = _latest_decision(db, case_id)

    return StandardResponse(
        success=True,
        message="Appeal retrieved.",
        data={
            "case_id": case_id,
            "appeal_status": appeal.appeal_status,
            "appeal_revision": appeal.revision,
            "appeal_cycle_count": appeal.cycle_count or 0,
            "appeal_review_status": appeal.review_status,
            "review_status": appeal.review_status,
            "appeal_submission_id": appeal.appeal_submission_id,
            "denial": {
                "code": analysis.get("denial_code") or (decision.denial_code if decision else None),
                "reason": analysis.get("denial_reason") or (decision.denial_reason if decision else None),
                "decision_status": analysis.get("decision_status") or (decision.decision_status if decision else None),
            },
            "denial_analysis": analysis,
            "related_policy_requirements": analysis.get("related_requirements", []),
            "policy_citations": [],
            "supporting_evidence": json.loads(appeal.supporting_evidence_json) if appeal.supporting_evidence_json else [],
            "missing_evidence": analysis.get("additional_evidence_needed", []),
            "draft": draft,
            "appeal_draft": draft,
        },
        request_id=request_id
    )


@router.post("/cases/{case_id}/appeal/review", response_model=StandardResponse[Dict[str, Any]])
def review_appeal(
    case_id: str,
    payload: AppealReviewRequest,
    db: Session = Depends(deps.get_db),
    request_id: str = Depends(deps.get_request_id)
):
    appeal = db.query(Appeal).filter(Appeal.case_id == case_id).first()
    if not appeal:
        raise HTTPException(status_code=404, detail={"error": {"code": "NOT_FOUND"}})

    if not appeal.draft_content:
        raise HTTPException(status_code=409, detail={"error": {
            "code": "NOT_READY", "message": "There is no appeal draft to review."
        }})

    if payload.action not in ["APPROVE", "REJECT", "EDIT"]:
        raise HTTPException(status_code=400, detail={"error": {"code": "INVALID_ACTION"}})

    appeal.reviewer_id = payload.reviewer_id
    appeal.review_comment = payload.comment
    appeal.reviewed_at = _now()

    changes = payload.changes or payload.edited_data

    if payload.action == "EDIT" and changes:
        draft = json.loads(appeal.draft_content)
        draft.update(changes)
        appeal.draft_content = json.dumps(draft)
        appeal.revision = (appeal.revision or 1) + 1
        appeal.review_status = "EDITED"
        _log_audit(db, case_id, "APPEAL_EDITED", payload.reviewer_id, payload.comment)
    elif payload.action == "APPROVE":
        appeal.review_status = "APPROVED"
        appeal.appeal_status = "APPROVED_FOR_SUBMISSION"
        _log_audit(db, case_id, "APPEAL_APPROVED", payload.reviewer_id, payload.comment)
    elif payload.action == "REJECT":
        appeal.review_status = "REJECTED"
        appeal.appeal_status = "REJECTED"
        _log_audit(db, case_id, "APPEAL_REJECTED", payload.reviewer_id, payload.comment)
    else:
        appeal.review_status = "EDITED"

    db.commit()

    # The appeal review gate reads the decision back from SQLite when resumed,
    # so nothing is injected into the interrupted thread here.
    return StandardResponse(
        success=True,
        message=f"Appeal {appeal.review_status.lower()}.",
        data={
            "case_id": case_id,
            "review_status": appeal.review_status,
            "appeal_review_status": appeal.review_status,
            "appeal_status": appeal.appeal_status,
            "appeal_revision": appeal.revision,
        },
        request_id=request_id
    )


@router.post("/cases/{case_id}/appeal/submit", response_model=StandardResponse[Dict[str, Any]])
def submit_appeal(
    case_id: str,
    db: Session = Depends(deps.get_db),
    request_id: str = Depends(deps.get_request_id)
):
    """Submits a human-approved appeal through the simulated payer channel."""
    appeal = db.query(Appeal).filter(Appeal.case_id == case_id).first()
    if not appeal:
        raise HTTPException(status_code=404, detail={"error": {"code": "NOT_FOUND"}})

    # Idempotent: a second call returns the original submission.
    if appeal.appeal_submission_id:
        existing = db.query(Submission).filter(Submission.id == appeal.appeal_submission_id).first()
        return StandardResponse(
            success=True,
            message="Appeal already submitted.",
            data={
                "case_id": case_id,
                "appeal_status": appeal.appeal_status,
                "appeal_submission_id": appeal.appeal_submission_id,
                "message_id": existing.message_id if existing else None,
            },
            request_id=request_id
        )

    if appeal.review_status != "APPROVED":
        raise HTTPException(status_code=409, detail={"error": {
            "code": "SUBMISSION_NOT_ALLOWED",
            "message": "The appeal must be approved by a human reviewer before submission."
        }})

    case_obj = db.query(Case).filter(Case.id == case_id).first()
    draft = json.loads(appeal.draft_content) if appeal.draft_content else {}
    subject = f"Prior Authorization Appeal - Case {case_id}"

    target_recipient = get_submission_recipient()
    pdf_attachments = _collect_physical_pdf_attachments(db, case_id, case_obj.patient_id if case_obj else None)

    message_id = email_service.send_email(
        recipient=target_recipient,
        subject=subject,
        body=draft.get("content", "Appeal draft unavailable."),
        attachments=pdf_attachments,
    )

    submission_id = f"APL-{uuid.uuid4().hex[:12].upper()}"
    submitted_at = _now()

    db.add(Submission(
        id=submission_id,
        case_id=case_id,
        payer_id=case_obj.payer_id if case_obj else None,
        procedure_id=case_obj.procedure_id if case_obj else None,
        submission_status="SUBMITTED",
        channel="EMAIL",
        recipient=target_recipient,
        subject=subject,
        message_id=message_id,
        packet_revision=appeal.revision or 1,
        submitted_by=appeal.reviewer_id or "System",
        submitted_at=submitted_at,
    ))

    appeal.appeal_submission_id = submission_id
    appeal.appeal_status = "SUBMITTED"
    appeal.cycle_count = (appeal.cycle_count or 0) + 1

    if case_obj:
        case_obj.status = "APPEAL_SUBMITTED"

    _log_audit(db, case_id, "APPEAL_SUBMITTED", appeal.reviewer_id or "System", f"Submission: {submission_id}")
    db.commit()

    # Advance the workflow past the appeal review gate if it is waiting there.
    try:
        config = {"configurable": {"thread_id": case_id}}
        snapshot = app_graph.get_state(config)
        if snapshot.next and snapshot.next[0] == "human_appeal_review_gate":
            resume_graph(case_id)
    except Exception as exc:
        logger.warning(f"Could not advance workflow after appeal submission: {exc}")

    return StandardResponse(
        success=True,
        message="Appeal submitted.",
        data={
            "case_id": case_id,
            "appeal_status": "SUBMITTED",
            "appeal_submission_id": submission_id,
            "message_id": message_id,
            "recipient": target_recipient,
            "submitted_at": submitted_at,
        },
        request_id=request_id
    )
