from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from app.api import deps
from app.schemas.base import StandardResponse
from app.models.domain import CostEstimate, CostEstimateRevision, AuditLog, InsurerDecision, Case
from app.agents.cost_estimator_agent import CostEstimatorAgent
from app.workflows.graph import app_graph, resume_graph
from app.services.patient_email_service import get_patient_email, send_patient_cost_estimate
from app.services.benefit_lookup_service import fetch_benefit_and_fee_schedule
from datetime import datetime, timezone
import json
import logging
from pydantic import BaseModel
from typing import Optional, Dict, Any

router = APIRouter()
logger = logging.getLogger(__name__)

DISCLAIMER = "Estimate — not a bill or guarantee"

# Case-level status reported back to the console for each review outcome.
REVIEW_WORKFLOW_STATUS = {
    "APPROVED": "COMPLETED",
    "REJECTED": "BLOCKED",
    "EDITED": "REVIEW_REQUIRED",
}


def _log_audit(db: Session, case_id: str, action: str, actor: str, details: str = None):
    log = AuditLog(case_id=case_id, action=action, actor=actor, details=details)
    db.add(log)


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


class CostRunRequest(BaseModel):
    """Plan-benefit inputs. Values are never invented by the agent."""
    inputs: Optional[Dict[str, Any]] = None


class CostReviewRequest(BaseModel):
    action: str
    reviewer_id: str
    comment: Optional[str] = None
    changes: Optional[Dict[str, Any]] = None
    edited_data: Optional[Dict[str, Any]] = None


def _persist(db: Session, case_id: str, inputs: Dict[str, Any], result: Dict[str, Any], auth: Optional[str]) -> CostEstimate:
    cost = db.query(CostEstimate).filter(CostEstimate.case_id == case_id).first()
    if not cost:
        cost = CostEstimate(case_id=case_id)
        db.add(cost)

    cost.cost_status = result["cost_status"]
    cost.authorization_number = auth
    cost.estimated_at = _now()
    cost.inputs_json = json.dumps(inputs)

    if result["cost_status"] == "ESTIMATE_READY":
        cost.calculation_json = json.dumps(result["calculation"])
        cost.estimate_json = json.dumps(result["estimate"])
        cost.error_message = None
        cost.review_status = "PENDING"
    else:
        cost.calculation_json = None
        cost.estimate_json = None
        cost.error_message = json.dumps({
            "missing_inputs": result.get("missing_inputs", []),
            "error": result.get("error") or result.get("message"),
        })
    return cost


def _run_payload(case_id: str, inputs: Dict[str, Any], result: Dict[str, Any], auth: Optional[str], benefit_metadata: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
    return {
        "case_id": case_id,
        "cost_status": result["cost_status"],
        "status": result["cost_status"],
        "authorization_number": auth,
        "inputs": inputs,
        "benefit_metadata": benefit_metadata or {},
        "calculation": result.get("calculation", {}),
        "cost_estimate": result.get("calculation", {}),
        "estimate": result.get("estimate", {}),
        "missing_inputs": result.get("missing_inputs", []),
        "error": result.get("error") or result.get("message"),
        "disclaimer": DISCLAIMER,
    }


@router.post("/cases/{case_id}/cost/run", response_model=StandardResponse[Dict[str, Any]])
def run_cost(
    case_id: str,
    payload: CostRunRequest,
    db: Session = Depends(deps.get_db),
    request_id: str = Depends(deps.get_request_id)
):
    """Runs the deterministic cost calculation using synced EDI 271 & Fee Schedule benefits. Only valid after an approval."""
    decision = (
        db.query(InsurerDecision)
        .filter(InsurerDecision.case_id == case_id)
        .order_by(InsurerDecision.processed_at.desc())
        .first()
    )

    # The Cost Estimator never runs on a denial and never touches the appeal loop.
    if not decision or decision.decision_status != "APPROVED":
        _log_audit(db, case_id, "COST_NOT_ELIGIBLE", "System", "No approved payer decision")
        db.commit()
        return StandardResponse(
            success=True,
            message="Cost estimation is only available after the payer approves the request.",
            data={
                "case_id": case_id,
                "cost_status": "NOT_ELIGIBLE",
                "status": "NOT_ELIGIBLE",
                "estimate": {},
                "calculation": {},
                "cost_estimate": {},
                "missing_inputs": [],
                "error": None,
                "disclaimer": DISCLAIMER,
            },
            request_id=request_id
        )

    benefit_data = fetch_benefit_and_fee_schedule(case_id, db)
    inputs = payload.inputs if (payload.inputs and len(payload.inputs) > 0) else benefit_data["inputs"]
    result = CostEstimatorAgent.calculate_estimate(inputs, case_id, decision.authorization_number)

    _persist(db, case_id, inputs, result, decision.authorization_number)

    if result["cost_status"] == "ESTIMATE_READY":
        _log_audit(db, case_id, "COST_ESTIMATE_READY", "System", f"Calculated from {benefit_data['metadata'].get('fee_schedule_code')}")
    else:
        _log_audit(db, case_id, "COST_ESTIMATE_UNAVAILABLE", "System", result.get("message") or result.get("error"))
    db.commit()

    # Feed the result back into the workflow. Only safe when the thread is not
    # interrupted, because an update to a paused thread re-runs the previous
    # node's routing.
    try:
        config = {"configurable": {"thread_id": case_id}}
        if not app_graph.get_state(config).next:
            new_wf_status = "COST_HUMAN_REVIEW" if result["cost_status"] == "ESTIMATE_READY" else "COST_ESTIMATION"
            app_graph.update_state(config, {
                "cost_input": inputs,
                "cost_status": result["cost_status"],
                "cost_estimate": result.get("estimate"),
                "cost_calculation_breakdown": result.get("calculation"),
                "cost_missing_inputs": result.get("missing_inputs", []),
                "workflow_status": new_wf_status
            })
    except Exception as exc:
        logger.warning(f"Could not update graph state with cost inputs: {exc}")

    return StandardResponse(
        success=True,
        message="Cost estimation completed.",
        data=_run_payload(case_id, inputs, result, decision.authorization_number, benefit_data["metadata"]),
        request_id=request_id
    )


@router.get("/cases/{case_id}/cost", response_model=StandardResponse[Dict[str, Any]])
def get_cost(
    case_id: str,
    db: Session = Depends(deps.get_db),
    request_id: str = Depends(deps.get_request_id)
):
    cost = db.query(CostEstimate).filter(CostEstimate.case_id == case_id).first()
    benefit_data = fetch_benefit_and_fee_schedule(case_id, db)

    if not cost:
        decision = (
            db.query(InsurerDecision)
            .filter(InsurerDecision.case_id == case_id, InsurerDecision.decision_status == "APPROVED")
            .order_by(InsurerDecision.processed_at.desc())
            .first()
        )
        if not decision:
            raise HTTPException(status_code=404, detail={"error": {"code": "NOT_FOUND"}})
        cost = CostEstimate(
            case_id=case_id,
            cost_status="BENEFITS_SYNCED",
            authorization_number=decision.authorization_number,
            estimated_at=_now(),
            inputs_json=json.dumps(benefit_data["inputs"]),
        )
        db.add(cost)
        db.commit()

    calc = json.loads(cost.calculation_json) if cost.calculation_json else {}
    inputs = json.loads(cost.inputs_json) if cost.inputs_json else {}
    estimate = json.loads(cost.estimate_json) if cost.estimate_json else {}
    error = json.loads(cost.error_message) if cost.error_message else None

    # Ensure any older cases with empty inputs or ESTIMATE_UNAVAILABLE automatically
    # receive the real-world synced EDI 271 & Fee Schedule inputs.
    effective_status = cost.cost_status
    if not inputs or effective_status != "ESTIMATE_READY":
        inputs = benefit_data["inputs"]
        if effective_status == "ESTIMATE_UNAVAILABLE":
            effective_status = "BENEFITS_SYNCED"

    case_obj = db.query(Case).filter(Case.id == case_id).first()
    patient_email = get_patient_email(case_obj.patient_id) if case_obj else None

    return StandardResponse(
        success=True,
        message="Cost estimate retrieved.",
        data={
            "case_id": case_id,
            "status": effective_status,
            "cost_status": effective_status,
            "recipient_email": patient_email,
            "benefit_metadata": benefit_data["metadata"],
            "authorization": {"authorization_number": cost.authorization_number},
            "authorization_number": cost.authorization_number,
            "estimated_at": cost.estimated_at,
            "inputs": inputs,
            "calculation": calc,
            "cost_estimate": calc,
            "estimate": estimate,
            "missing_inputs": [],
            "error": (error or {}).get("error") if effective_status not in ("BENEFITS_SYNCED", "ESTIMATE_READY") else None,
            "review": {
                "status": cost.review_status,
                "reviewer_id": cost.reviewer_id,
                "comment": cost.review_comment,
                "reviewed_at": cost.reviewed_at,
            },
            "revision": cost.revision,
            "disclaimer": DISCLAIMER
        },
        request_id=request_id
    )


@router.post("/cases/{case_id}/cost/review", response_model=StandardResponse[Dict[str, Any]])
def review_cost(
    case_id: str,
    payload: CostReviewRequest,
    db: Session = Depends(deps.get_db),
    request_id: str = Depends(deps.get_request_id)
):
    cost = db.query(CostEstimate).filter(CostEstimate.case_id == case_id).first()
    if not cost:
        raise HTTPException(status_code=404, detail={"error": {"code": "NOT_FOUND"}})

    if cost.cost_status != "ESTIMATE_READY":
        raise HTTPException(status_code=409, detail={"error": {
            "code": "NOT_READY", "message": "There is no estimate ready for review."
        }})

    if payload.action not in ["APPROVE", "REJECT", "EDIT"]:
        raise HTTPException(status_code=400, detail={"error": {"code": "INVALID_ACTION"}})

    cost.reviewer_id = payload.reviewer_id
    cost.review_comment = payload.comment

    changes = payload.changes or (payload.edited_data or {}).get("inputs")
    email_dispatch = None

    if payload.action == "EDIT" and changes:
        # Preserve the superseded version for auditability.
        db.add(CostEstimateRevision(
            case_id=case_id,
            revision_number=cost.revision,
            created_by=payload.reviewer_id,
            action="EDITED",
            comment=payload.comment,
            inputs_json=cost.inputs_json,
            calculation_json=cost.calculation_json,
            estimate_json=cost.estimate_json,
            created_at=_now()
        ))

        # Recalculate deterministically rather than trusting edited figures.
        edited_inputs = {**(json.loads(cost.inputs_json) if cost.inputs_json else {}), **changes}
        recalculated = CostEstimatorAgent.calculate_estimate(
            edited_inputs, case_id, cost.authorization_number
        )
        _persist(db, case_id, edited_inputs, recalculated, cost.authorization_number)
        cost.revision += 1
        cost.review_status = "EDITED"
        _log_audit(db, case_id, "COST_EDITED", payload.reviewer_id, payload.comment)

    elif payload.action == "APPROVE":
        cost.review_status = "APPROVED"
        _log_audit(db, case_id, "COST_APPROVED", payload.reviewer_id, payload.comment)

        # Dispatch Good Faith Estimate to the patient's email address
        try:
            email_res = send_patient_cost_estimate(case_id, db)
            email_dispatch = {
                "sent": True,
                "recipient": email_res.get("recipient_email"),
                "message_id": email_res.get("message_id"),
                "sent_at": email_res.get("sent_at"),
            }
            _log_audit(
                db,
                case_id,
                "PATIENT_ESTIMATE_EMAILED",
                payload.reviewer_id,
                f"Estimate emailed to {email_res.get('recipient_email')} (MsgID: {email_res.get('message_id')})"
            )
        except Exception as exc:
            logger.error(f"Failed to email Good Faith Estimate to patient for case {case_id}: {exc}")
            email_dispatch = {
                "sent": False,
                "error": str(exc),
            }
            _log_audit(
                db,
                case_id,
                "PATIENT_ESTIMATE_EMAIL_FAILED",
                payload.reviewer_id,
                f"Failed to email patient: {exc}"
            )

    elif payload.action == "REJECT":
        cost.review_status = "REJECTED"
        cost.cost_status = "REJECTED"
        _log_audit(db, case_id, "COST_REJECTED", payload.reviewer_id, payload.comment)
    else:
        cost.review_status = "EDITED"

    cost.reviewed_at = _now()
    db.commit()

    try:
        config = {"configurable": {"thread_id": case_id}}
        snapshot = app_graph.get_state(config)
        
        # If it was waiting at the gate, resuming it will execute the gate and route to END.
        if snapshot.next and snapshot.next[0] == "human_cost_review_gate":
            resume_graph(case_id)
            
        # The route_after_cost_review just returns END, meaning no node runs to clear the 
        # workflow_status flag. We must clear it manually so the dashboard doesn't stay stuck.
        if payload.action in ["APPROVE", "REJECT"]:
            app_graph.update_state(config, {
                "workflow_status": "COMPLETED"
            })
            
    except Exception as exc:
        logger.warning(f"Could not resume workflow after cost review: {exc}")

    return StandardResponse(
        success=True,
        message=f"Cost estimate {cost.review_status.lower()}.",
        data={
            "case_id": case_id,
            "review_status": cost.review_status,
            "cost_review_status": cost.review_status,
            "workflow_status": REVIEW_WORKFLOW_STATUS.get(cost.review_status, "REVIEW_REQUIRED"),
            "revision": cost.revision,
            "email_dispatch": email_dispatch,
            "recipient_email": email_dispatch.get("recipient") if email_dispatch else None,
        },
        request_id=request_id
    )


@router.post("/cases/{case_id}/cost/resend-email", response_model=StandardResponse[Dict[str, Any]])
def resend_cost_email(
    case_id: str,
    db: Session = Depends(deps.get_db),
    request_id: str = Depends(deps.get_request_id)
):
    cost = db.query(CostEstimate).filter(CostEstimate.case_id == case_id).first()
    if not cost:
        raise HTTPException(status_code=404, detail={"error": {"code": "NOT_FOUND"}})

    try:
        email_res = send_patient_cost_estimate(case_id, db)
        _log_audit(
            db,
            case_id,
            "PATIENT_ESTIMATE_RESENT",
            "User",
            f"Estimate re-sent to {email_res.get('recipient_email')} (MsgID: {email_res.get('message_id')})"
        )
        db.commit()
        return StandardResponse(
            success=True,
            message=f"Good Faith Estimate successfully delivered to {email_res.get('recipient_email')}.",
            data=email_res,
            request_id=request_id
        )
    except Exception as exc:
        logger.error(f"Failed to resend cost estimate to patient for case {case_id}: {exc}")
        _log_audit(
            db,
            case_id,
            "PATIENT_ESTIMATE_RESEND_FAILED",
            "User",
            str(exc)
        )
        db.commit()
        raise HTTPException(status_code=500, detail={"error": {"code": "EMAIL_FAILED", "message": str(exc)}})

