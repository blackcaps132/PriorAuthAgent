from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy.orm import Session
from typing import Dict, Any
import json
import logging

from app.api import deps
from app.models.domain import Case, Document, IntakeResult, AuditLog, PolicyRequirement
from app.workflows.graph import app_graph, resume_graph
from app.workflows.nodes import intake_result_to_dict, MAX_APPEAL_CYCLES
from pydantic import BaseModel

router = APIRouter()
logger = logging.getLogger(__name__)

class WorkflowStartRequest(BaseModel):
    # clinical_note is no longer required because it is uploaded via the intake/upload endpoint
    pass

class WorkflowResumeRequest(BaseModel):
    action: str = "RESUME"
    actor_id: str

def _log_audit(db: Session, case_id: str, action: str, actor: str, details: str = None):
    log = AuditLog(case_id=case_id, action=action, actor=actor, details=details)
    db.add(log)
    db.commit()

@router.post("/cases/{case_id}/workflow/start")
def start_workflow(
    case_id: str,
    db: Session = Depends(deps.get_db)
):
    case_obj = db.query(Case).filter(Case.id == case_id).first()
    if not case_obj:
        raise HTTPException(status_code=404, detail={"error": {"code": "CASE_NOT_FOUND", "message": f"Case {case_id} not found."}})
        
    # Check if IntakeResult exists
    intake_res = db.query(IntakeResult).filter(IntakeResult.case_id == case_id).first()
    if not intake_res:
        raise HTTPException(status_code=400, detail={"error": {"code": "INTAKE_MISSING", "message": "Cannot start workflow. Intake extraction has not been completed."}})

    if intake_res.is_patient_mismatch:
        # Safety control: never run a case against another patient's record.
        raise HTTPException(status_code=409, detail={"error": {
            "code": "INTAKE_PATIENT_CONFLICT",
            "message": "The clinical note does not belong to the patient on the case form. "
                       "Upload the correct document before starting the workflow."
        }})

    if intake_res.is_procedure_mismatch:
        raise HTTPException(status_code=409, detail={"error": {
            "code": "INTAKE_PROCEDURE_CONFLICT",
            "message": intake_res.mismatch_details or (
                "The procedure requested in the clinical note does not match the procedure selected on the case form. "
                "Please upload the matching clinical note before starting the workflow."
            )
        }})

    if not case_obj.procedure_id:
        raise HTTPException(status_code=409, detail={"error": {
            "code": "PROCEDURE_UNRESOLVED",
            "message": "The requested procedure could not be determined. Set it on the case before starting the workflow."
        }})
        
    _log_audit(db, case_id, "WORKFLOW_STARTED", "SYSTEM")
    
    config = {"configurable": {"thread_id": case_id}}

    # Starting (or restarting) the workflow always begins from a clean thread.
    # Streaming a fresh input into an existing thread would resume from
    # wherever it was paused and leave the checkpoint pointer inconsistent.
    try:
        app_graph.checkpointer.delete_thread(case_id)
    except Exception as exc:
        logger.warning(f"Could not reset workflow thread for {case_id}: {exc}")
    
    # Run graph. Key names must match what the downstream agents read.
    initial_state = {
        "case_id": case_id, 
        "workflow_status": "STARTED",
        "payer_id": case_obj.payer_id,
        "procedure_id": case_obj.procedure_id,
        "document_id": intake_res.document_id,
        "intake_result": intake_result_to_dict(intake_res),
        "intake_status": "COMPLETED",
        "appeal_cycle_count": 0,
        "appeal_cycle_limit": MAX_APPEAL_CYCLES,
    }
    try:
        for _ in app_graph.stream(initial_state, config):
            pass
    except Exception as exc:
        import traceback
        tb = traceback.format_exc()
        logger.error(f"Error during workflow stream for {case_id}:\n{tb}")
        raise HTTPException(
            status_code=500,
            detail={"error": {"code": "WORKFLOW_STREAM_ERROR", "message": str(exc), "traceback": tb}}
        )
        
    state = app_graph.get_state(config)
    vals = state.values
    wf_status = vals.get("workflow_status", "STARTED")
    if wf_status in ("POLICY_NOT_FOUND", "POLICY_UNCERTAIN", "FAILED") or vals.get("policy_status") in ("POLICY_NOT_FOUND", "POLICY_UNCERTAIN", "FAILED"):
        stage = "policy_node"
        human_req = True
    else:
        stage = state.next[0] if state.next else "END"
        human_req = len(state.next) > 0
    
    return {
        "case_id": case_id,
        "workflow_status": wf_status,
        "current_stage": stage,
        "human_action_required": human_req
    }

@router.get("/cases/{case_id}/workflow")
def get_workflow_status(
    case_id: str,
    db: Session = Depends(deps.get_db)
):
    case_obj = db.query(Case).filter(Case.id == case_id).first()
    if not case_obj:
        raise HTTPException(status_code=404, detail={"error": {"code": "CASE_NOT_FOUND"}})
        
    config = {"configurable": {"thread_id": case_id}}
    state = app_graph.get_state(config)
    vals = state.values
    
    req_action = None
    is_human_gate = False
    if state.next:
        next_node = state.next[0]
        if "review" in next_node or "gate" in next_node:
            if "wait_for_insurer" in next_node:
                is_human_gate = False
                req_action = "WAIT_FOR_EMAIL"
            else:
                is_human_gate = True
                req_action = "APPROVE_REJECT_EDIT"
                if "evidence" in next_node:
                    req_action = "UPLOAD_EVIDENCE"
                
    from app.models.domain import Appeal, Submission, InsurerDecision
    appeal = db.query(Appeal).filter(Appeal.case_id == case_id).first()
    appeal_sub = (
        db.query(Submission).filter(Submission.id == appeal.appeal_submission_id).first()
    ) if (appeal and appeal.appeal_submission_id) else None

    subsequent_decision = None
    if appeal_sub and appeal_sub.submitted_at:
        subsequent_decision = (
            db.query(InsurerDecision)
            .filter(
                InsurerDecision.case_id == case_id,
                InsurerDecision.processed_at > appeal_sub.submitted_at
            )
            .order_by(InsurerDecision.processed_at.desc())
            .first()
        )

    appeal_active = bool(
        appeal and 
        appeal.appeal_status == "SUBMITTED" and 
        (subsequent_decision is None)
    )

    policy_req = db.query(PolicyRequirement).filter(PolicyRequirement.case_id == case_id).first()
    has_policy_failure = False
    policy_status_val = None
    if policy_req:
        policy_status_val = policy_req.policy_status
        reqs = []
        if policy_req.requirements_json:
            try:
                reqs = json.loads(policy_req.requirements_json)
            except Exception:
                reqs = []
        if policy_status_val in ("POLICY_NOT_FOUND", "POLICY_UNCERTAIN", "FAILED") or not reqs:
            has_policy_failure = True
    elif vals.get("policy_status") in ("POLICY_NOT_FOUND", "POLICY_UNCERTAIN", "FAILED") or vals.get("workflow_status") in ("POLICY_NOT_FOUND", "POLICY_UNCERTAIN", "POLICY_FAILED"):
        has_policy_failure = True
        policy_status_val = vals.get("policy_status") or vals.get("workflow_status")

    if appeal_active:
        workflow_status = "WAITING_FOR_INSURER"
        current_stage = "wait_for_insurer_gate"
        is_human_gate = False
        req_action = "WAIT_FOR_EMAIL"
    elif has_policy_failure:
        workflow_status = policy_status_val or vals.get("workflow_status") or "POLICY_NOT_FOUND"
        current_stage = "policy_node"
        is_human_gate = True
        req_action = "POLICY_NOT_FOUND_MANUAL_REVIEW"
    else:
        workflow_status = vals.get("workflow_status", "CREATED")
        
        if workflow_status == "CREATED":
            intake_res = db.query(IntakeResult).filter(IntakeResult.case_id == case_id).first()
            if intake_res and (intake_res.is_patient_mismatch or intake_res.is_procedure_mismatch):
                workflow_status = "INTAKE_CONFLICT"
                current_stage = "intake_node"
                is_human_gate = True
                req_action = "UPLOAD_CORRECT_DOCUMENT"
            elif intake_res:
                workflow_status = "INTAKE_COMPLETED"
                current_stage = "intake_node"
            else:
                current_stage = "NOT_STARTED"
        else:
            current_stage = state.next[0] if state.next else "COMPLETED"

    return {
        "case_id": case_id,
        "workflow_status": workflow_status,
        "current_stage": current_stage,
        "human_action_required": is_human_gate,
        "required_action": req_action,
        "created_at": str(case_obj.created_at),
        "updated_at": str(case_obj.updated_at)
    }

@router.post("/cases/{case_id}/workflow/resume")
def resume_workflow(
    case_id: str,
    request: WorkflowResumeRequest,
    db: Session = Depends(deps.get_db)
):
    case_obj = db.query(Case).filter(Case.id == case_id).first()
    if not case_obj:
        raise HTTPException(status_code=404, detail={"error": {"code": "CASE_NOT_FOUND"}})
        
    config = {"configurable": {"thread_id": case_id}}
    state = app_graph.get_state(config)
    
    if not state.next:
        raise HTTPException(status_code=409, detail={"error": {"code": "WORKFLOW_NOT_PAUSED", "message": "Workflow is not paused."}})
        
    _log_audit(db, case_id, "WORKFLOW_RESUMED", request.actor_id)
    
    new_state = resume_graph(case_id)
    vals = new_state.values
    
    return {
        "case_id": case_id,
        "workflow_status": vals.get("workflow_status", "RESUMED"),
        "current_stage": new_state.next[0] if new_state.next else "COMPLETED",
        "human_action_required": len(new_state.next) > 0
    }
