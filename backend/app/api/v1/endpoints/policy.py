import json
import logging
from datetime import datetime
from fastapi import APIRouter, Depends, Request
from sqlalchemy.orm import Session
from app.api import deps
from app.core.exceptions import AppException
from app.schemas.base import StandardResponse
from app.schemas.policy_schema import PolicyReviewRequest
from app.agents.policy_agent import PolicyAgent
from app.services.llm_service import LLMService
from app.services.policy_kb import PolicyKnowledgeBase, get_policy_kb
from app.models.domain import Case, IntakeResult, PolicyRequirement, AuditLog
from app.workflows.state import PriorAuthGraphState

router = APIRouter()
logger = logging.getLogger(__name__)

_policy_agent = None

def get_policy_agent():
    global _policy_agent
    if _policy_agent is None:
        llm_service = LLMService()
        policy_kb = get_policy_kb()
        _policy_agent = PolicyAgent(llm_service=llm_service, kb=policy_kb)
    return _policy_agent

def _log_audit(db: Session, case_id: str, action: str, actor: str, details: str = None):
    log = AuditLog(case_id=case_id, action=action, actor=actor, details=details)
    db.add(log)

@router.post("/cases/{case_id}/policy/run")
def run_policy(
    case_id: str,
    request: Request,
    db: Session = Depends(deps.get_db),
    request_id: str = Depends(deps.get_request_id)
):
    case_obj = db.query(Case).filter(Case.id == case_id).first()
    if not case_obj:
        raise AppException(message="Case not found", status_code=404, error_code="NOT_FOUND")

    intake = db.query(IntakeResult).filter(IntakeResult.case_id == case_id).first()
    if not intake:
        raise AppException(message="Intake result not found. Run intake first.", status_code=400, error_code="MISSING_INTAKE")

    _log_audit(db, case_id, "POLICY_AGENT_STARTED", "System")

    # 1. Build Initial State
    state: PriorAuthGraphState = {
        "case_id": case_id,
        "intake_result": {
            "patient_identifiers": intake.patient_identifiers,
            "procedure_extracted": intake.procedure_extracted,
            "diagnosis_extracted": intake.diagnosis_extracted,
            "diagnosis_code": intake.diagnosis_code,
        },
        "payer_id": case_obj.payer_id,
        "procedure_id": case_obj.procedure_id,
        "policy_query": None,
        "policy_retrieved_evidence": [],
        "policy_requirements": [],
        "policy_status": "PENDING",
        "policy_error": None
    }

    # 2. Run LangGraph Node (Policy Agent)
    new_state = get_policy_agent().run(state)
    _log_audit(db, case_id, "POLICY_RETRIEVAL_COMPLETED", "System")

    if new_state["policy_status"] == "COMPLETED":
        _log_audit(db, case_id, "POLICY_REQUIREMENTS_GENERATED", "System")
        _log_audit(db, case_id, "POLICY_COMPLETED", "System")
    elif new_state["policy_status"] == "POLICY_UNCERTAIN":
        _log_audit(db, case_id, "POLICY_UNCERTAIN", "System", new_state.get("policy_error"))
    else:
        _log_audit(db, case_id, "POLICY_AGENT_FAILED", "System", new_state.get("policy_error"))

    # 3. Persist to SQLite
    existing_req = db.query(PolicyRequirement).filter(PolicyRequirement.case_id == case_id).first()
    if existing_req:
        db.delete(existing_req)
        db.commit()

    db_req = PolicyRequirement(
        case_id=case_id,
        policy_status=new_state["policy_status"],
        payer_id=new_state["payer_id"],
        procedure_id=new_state["procedure_id"],
        requirements_json=json.dumps(new_state["policy_requirements"]),
        evidence_json=json.dumps(new_state["policy_retrieved_evidence"]),
        error=new_state["policy_error"]
    )
    db.add(db_req)
    db.commit()

    return StandardResponse(
        success=True,
        message="Policy agent executed.",
        data={
            "case_id": case_id,
            "policy_status": new_state["policy_status"],
            "payer_id": new_state["payer_id"],
            "procedure_id": new_state["procedure_id"],
            "requirements": new_state["policy_requirements"],
            "evidence": new_state["policy_retrieved_evidence"],
            "error": new_state["policy_error"]
        },
        request_id=request_id
    )

@router.get("/cases/{case_id}/policy")
def get_policy(
    case_id: str,
    db: Session = Depends(deps.get_db)
):
    db_req = db.query(PolicyRequirement).filter(PolicyRequirement.case_id == case_id).first()
    if not db_req:
        from fastapi import HTTPException
        raise HTTPException(status_code=404, detail={"error": {"code": "NOT_FOUND"}})

    reqs = json.loads(db_req.requirements_json) if db_req.requirements_json else []
    evid = json.loads(db_req.evidence_json) if db_req.evidence_json else []

    requirements = []
    for r in reqs:
        requirements.append({
            "requirement_id": r.get("requirement_id", ""),
            "description": r.get("description", ""),
            "requirement_type": r.get("requirement_type"),
            "evidence_expected": r.get("evidence_expected"),
            "evidence_source": r.get("evidence_source"),
            "document_type": r.get("document_type"),
            "document_recency": r.get("document_recency"),
            "body_part": r.get("body_part"),
            "mandatory": r.get("mandatory", True),
            "status": r.get("status", "PENDING"),
            "source": {
                "source_document": r.get("source_document", "Unknown"),
                "source_page": r.get("source_page", 0),
                "source_section": r.get("source_section", "Unknown"),
                "effective_date": r.get("effective_date"),
            }
        })
        
    citations = []
    for e in evid:
        citations.append({
            "evidence_id": e.get("evidence_id", ""),
            "quote": e.get("quote", ""),
            "source_document": e.get("source_document", ""),
            "source_page": e.get("source_page"),
            "source_section": e.get("source_section", ""),
            "effective_date": e.get("effective_date"),
            "payer_id": e.get("payer_id") or db_req.payer_id or "",
            "procedure_id": e.get("procedure_id") or db_req.procedure_id or ""
        })

    return {
        "case_id": case_id,
        "payer_id": db_req.payer_id or "",
        "procedure_id": db_req.procedure_id or "",
        "requirements": requirements,
        "evidence": citations,
        "policy_status": db_req.policy_status,
        "error": db_req.error
    }


@router.post("/cases/{case_id}/policy/review")
def review_policy(
    case_id: str,
    payload: PolicyReviewRequest,
    db: Session = Depends(deps.get_db),
    request_id: str = Depends(deps.get_request_id)
):
    """Human gate for policy retrieval that the agent flagged as uncertain."""
    db_req = db.query(PolicyRequirement).filter(PolicyRequirement.case_id == case_id).first()
    if not db_req:
        raise AppException(message="Policy requirement not found", status_code=404, error_code="NOT_FOUND")

    if db_req.policy_status != "POLICY_UNCERTAIN":
        raise AppException(message="Only POLICY_UNCERTAIN cases can be reviewed.", status_code=400, error_code="INVALID_STATE")

    if payload.decision == "APPROVE":
        db_req.policy_status = "COMPLETED"
        _log_audit(db, case_id, "POLICY_HUMAN_APPROVED", payload.reviewer_id, payload.comment)
    elif payload.decision == "REJECT":
        db_req.policy_status = "FAILED"
        _log_audit(db, case_id, "POLICY_HUMAN_REJECTED", payload.reviewer_id, payload.comment)
    else:
        raise AppException(message="Invalid decision", status_code=400, error_code="INVALID_DECISION")

    db_req.reviewer_id = payload.reviewer_id
    db_req.reviewer_comment = payload.comment
    db.commit()

    return StandardResponse(
        success=True,
        message=f"Policy reviewed and marked as {db_req.policy_status}.",
        data={"case_id": case_id, "policy_status": db_req.policy_status},
        request_id=request_id
    )
