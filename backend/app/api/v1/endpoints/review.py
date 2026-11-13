import json
import logging
from typing import Optional, Dict, Any

from fastapi import APIRouter, Depends
from pydantic import BaseModel, model_validator
from sqlalchemy.orm import Session

from app.api import deps
from app.core.exceptions import AppException
from app.schemas.base import StandardResponse
from app.models.domain import Case, Packet, PacketRevision, AuditLog
from app.workflows.graph import resume_graph

router = APIRouter()
logger = logging.getLogger(__name__)

# Case-level status reported for each review outcome.
REVIEW_WORKFLOW_STATUS = {
    "APPROVED": "READY_FOR_SUBMISSION",
    "REJECTED": "BLOCKED",
    "EDITED": "WAITING_FOR_HUMAN_REVIEW",
}

# Identity fields a reviewer must never be able to rewrite through an edit.
RESTRICTED_PACKET_FIELDS = {"case_id", "patient_id", "payer_id", "procedure_id", "member_id"}


class HumanReviewRequest(BaseModel):
    action: Optional[str] = None
    decision: Optional[str] = None
    reviewer_id: str
    comment: Optional[str] = None
    changes: Optional[Dict[str, Any]] = None
    edited_data: Optional[Dict[str, Any]] = None

    @model_validator(mode="after")
    def _normalise(self):
        if not self.action and self.decision:
            self.action = self.decision
        return self


def _log_audit(db: Session, case_id: str, action: str, actor: str, details: str = None):
    db.add(AuditLog(case_id=case_id, action=action, actor=actor, details=details))


def _contains_restricted(changes: Dict[str, Any]) -> bool:
    """True if an edit tries to alter identity fields at any nesting level."""
    if not isinstance(changes, dict):
        return False
    for key, value in changes.items():
        if key in RESTRICTED_PACKET_FIELDS:
            return True
        if isinstance(value, dict) and _contains_restricted(value):
            return True
    return False


@router.post("/cases/{case_id}/review", response_model=StandardResponse[Dict[str, Any]])
def review_packet(
    case_id: str,
    payload: HumanReviewRequest,
    db: Session = Depends(deps.get_db),
    request_id: str = Depends(deps.get_request_id)
):
    pkt = db.query(Packet).filter(Packet.case_id == case_id).first()
    if not pkt:
        raise AppException(message="Packet not found", status_code=404, error_code="NOT_FOUND")

    if payload.action not in ["APPROVE", "REJECT", "EDIT"]:
        raise AppException(message="Invalid review action", status_code=400, error_code="INVALID_ACTION")

    if payload.action == "REJECT" and not payload.comment:
        raise AppException(
            message="A reason is required when rejecting a packet.",
            status_code=400,
            error_code="COMMENT_REQUIRED",
        )

    validation = json.loads(pkt.validation_json) if pkt.validation_json else {}
    if payload.action == "APPROVE" and validation.get("valid") is False:
        raise AppException(
            message="This packet cannot be approved because validation failed.",
            status_code=400,
            error_code="VALIDATION_FAILED",
        )

    changes = payload.changes or payload.edited_data

    if payload.action == "EDIT":
        if not changes:
            raise AppException(
                message="An edit must include the changed packet content.",
                status_code=400,
                error_code="NO_CHANGES",
            )
        if _contains_restricted(changes):
            raise AppException(
                message="Patient, payer and procedure identifiers cannot be edited during review.",
                status_code=400,
                error_code="RESTRICTED_FIELD",
            )

        # Preserve the superseded version so every revision stays auditable.
        db.add(PacketRevision(
            case_id=case_id,
            revision_number=pkt.packet_revision or 1,
            created_by=payload.reviewer_id,
            action="EDITED",
            comment=payload.comment,
            packet_json=pkt.packet_json or "{}",
        ))
        packet_data = json.loads(pkt.packet_json) if pkt.packet_json else {}
        packet_data.update(changes)
        pkt.packet_json = json.dumps(packet_data)
        pkt.packet_revision = (pkt.packet_revision or 1) + 1

    status_map = {"APPROVE": "APPROVED", "REJECT": "REJECTED", "EDIT": "EDITED"}
    pkt.human_review_status = status_map[payload.action]
    pkt.workflow_status = REVIEW_WORKFLOW_STATUS[pkt.human_review_status]
    pkt.reviewer_id = payload.reviewer_id
    pkt.review_comment = payload.comment

    c = db.query(Case).filter(Case.id == case_id).first()
    if c and payload.action == "APPROVE":
        from app.models.enums import CaseStatus
        c.status = CaseStatus.APPROVED_FOR_SUBMISSION

    _log_audit(db, case_id, f"PACKET_REVIEW_{pkt.human_review_status}", payload.reviewer_id, payload.comment)
    db.commit()

    # Release the human review gate. The gate node reads the decision back from
    # SQLite, so no state is injected here.
    current_stage = None
    try:
        new_state = resume_graph(case_id)
        current_stage = new_state.next[0] if new_state.next else "COMPLETED"
    except Exception as exc:
        logger.warning(f"Could not resume workflow after packet review: {exc}")

    return StandardResponse(
        success=True,
        message=f"Packet {pkt.human_review_status.lower()}.",
        data={
            "case_id": case_id,
            "human_review_status": pkt.human_review_status,
            "workflow_status": pkt.workflow_status,
            "packet_revision": pkt.packet_revision,
            "current_stage": current_stage,
        },
        request_id=request_id
    )
