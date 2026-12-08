import hashlib
import os
import glob
import json
from fastapi import APIRouter, Depends, Request, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session
from typing import List, Optional
from app.api import deps
from app.crud import case, patient, payer, procedure
from app.models.domain import AuditLog
from app.schemas.domain import CaseCreate, CaseResponse
from app.schemas.base import StandardResponse
from app.core.exceptions import AppException

router = APIRouter()

# backend/app/api/v1/endpoints -> backend -> repository root -> data/policies
BACKEND_DIR = os.path.dirname(os.path.dirname(os.path.dirname(os.path.dirname(
    os.path.dirname(os.path.abspath(__file__))))))
POLICY_DIR = os.path.join(os.path.dirname(BACKEND_DIR), "data", "policies")


def check_policy_exists(payer_name: str, payer_id: str) -> bool:
    clean_name = (payer_name or "").replace(' ', '_')
    for ext in (".md", ".pdf", ".txt"):
        if os.path.exists(os.path.join(POLICY_DIR, f"{payer_id}_{clean_name}{ext}")):
            return True
        if glob.glob(os.path.join(POLICY_DIR, f"{payer_id}_*{ext}")):
            return True
    return False


def _log_audit(db: Session, case_id: str, action: str, actor: str, details: str = None):
    db.add(AuditLog(case_id=case_id, action=action, actor=actor, details=details))
    db.commit()

@router.post("", response_model=StandardResponse[CaseResponse])
def create_case(
    case_in: CaseCreate,
    request: Request,
    db: Session = Depends(deps.get_db),
    request_id: str = Depends(deps.get_request_id)
):
    # 1. Validate Patient
    db_patient = patient.get(db, id=case_in.patient_id)
    if not db_patient:
        raise AppException(message="Patient not found", status_code=404, error_code="PATIENT_NOT_FOUND")
    
    # 2. Validate Payer
    db_payer = payer.get(db, id=case_in.payer_id)
    if not db_payer:
        raise AppException(message="Payer not found", status_code=404, error_code="PAYER_NOT_FOUND")
        
    # 3. Validate Procedure only when supplied. It is optional on the case form
    #    because the requested procedure may only appear in the clinical note.
    if case_in.procedure_id:
        db_proc = procedure.get(db, id=case_in.procedure_id)
        if not db_proc:
            raise AppException(message="Procedure not found", status_code=404, error_code="PROCEDURE_NOT_FOUND")
        
    # 4. Validate Policy Combination Exists
    if not check_policy_exists(db_payer.name, db_payer.id):
        raise AppException(message="Policy for this payer does not exist", status_code=400, error_code="POLICY_NOT_FOUND")
        
    # Create Case
    db_case = case.create(db, obj_in=case_in)
    _log_audit(db, db_case.id, "CASE_CREATED", "HospitalStaff", f"Payer: {db_case.payer_id}")
    return StandardResponse(
        success=True,
        message="Case created successfully",
        data=CaseResponse.model_validate(db_case),
        request_id=request_id
    )

@router.get("", response_model=StandardResponse[List[CaseResponse]])
def get_cases(
    request: Request,
    skip: int = 0,
    limit: int = 100,
    db: Session = Depends(deps.get_db),
    request_id: str = Depends(deps.get_request_id)
):
    from app.workflows.graph import app_graph
    from app.models.domain import InsurerDecision, Appeal, CostEstimate, Submission
    cases = case.get_multi(db, skip=skip, limit=limit)
    data = []
    
    for c in cases:
        base_case = {
            "id": c.id,
            "patient_id": c.patient_id,
            "payer_id": c.payer_id,
            "member_id": c.member_id,
            "provider_name": c.provider_name,
            "provider_npi": c.provider_npi,
            "procedure_id": c.procedure_id,
            "status": c.status.value if hasattr(c.status, "value") else str(c.status or "DRAFT"),
            "created_at": c.created_at,
            "updated_at": c.updated_at,
            "workflow": None,
            "insurer": None,
            "appeal": None,
            "cost": None
        }
        config = {"configurable": {"thread_id": c.id}}
        vals = {}
        try:
            state = app_graph.get_state(config)
            vals = state.values or {}
            
            # Use the exact logic from workflow.py
            is_human_gate = False
            if state.next:
                next_node = state.next[0]
                if ("review" in next_node or "gate" in next_node) and next_node != "wait_for_insurer_gate":
                    is_human_gate = True
                    
            workflow_status = vals.get("workflow_status", "CREATED")
            
            # If the graph has fully terminated but the status implies a review, mark it.
            if "REVIEW" in workflow_status or "GATE" in workflow_status:
                # Double check that we didn't already approve the cost estimate out-of-band
                if "COST" in workflow_status and hasattr(c, "cost_estimate") and c.cost_estimate:
                    cost_obj = c.cost_estimate[0] if isinstance(c.cost_estimate, list) else c.cost_estimate
                    if cost_obj and cost_obj.review_status == "APPROVED":
                        is_human_gate = False
                    else:
                        is_human_gate = True
                else:
                    is_human_gate = True
                
            if state.next:
                current_stage = state.next[0]
            elif not vals or workflow_status in ("DRAFT", "CREATED", "INTAKE_COMPLETED", "INTAKE_CONFLICT"):
                current_stage = "NOT_STARTED"
            else:
                current_stage = "COMPLETED"
                
            base_case["workflow"] = {
                "status": workflow_status,
                "current_stage": current_stage,
                "human_action_required": is_human_gate
            }
            # Remove the manual base_case["status"] overwrite that causes Enum validation failures
        except Exception as e:
            print(f"ERROR GETTING STATE FOR {c.id}: {e}")
            pass
            
        # Check persisted records for insurer decision, prior denial (if appealed & overturned), appeal, and cost
        decision = (
            db.query(InsurerDecision)
            .filter(InsurerDecision.case_id == c.id)
            .order_by(InsurerDecision.processed_at.desc())
            .first()
        )
        prior_denial = (
            db.query(InsurerDecision)
            .filter(
                InsurerDecision.case_id == c.id,
                InsurerDecision.decision_status.in_(["DENIED", "MORE_INFORMATION_REQUIRED"])
            )
            .order_by(InsurerDecision.processed_at.desc())
            .first()
        )
        appeal = db.query(Appeal).filter(Appeal.case_id == c.id).first()
        cost = db.query(CostEstimate).filter(CostEstimate.case_id == c.id).first()
        appeal_sub = (
            db.query(Submission)
            .filter(Submission.id == appeal.appeal_submission_id)
            .first()
        ) if (appeal and appeal.appeal_submission_id) else None

        subsequent_decision = None
        if appeal_sub and appeal_sub.submitted_at:
            subsequent_decision = (
                db.query(InsurerDecision)
                .filter(
                    InsurerDecision.case_id == c.id,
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

        effective_decision = subsequent_decision or decision
        prior_ref = prior_denial if (prior_denial and prior_denial != effective_decision) else None

        if appeal_active:
            waiting_denial = prior_denial or decision
            base_case["insurer"] = {
                "decision": None,
                "is_reconsideration_pending": True,
                "authorization_number": None,
                "decision_date": waiting_denial.decision_date if waiting_denial else None,
                "denial_code": waiting_denial.denial_code if waiting_denial else None,
                "denial_reason": waiting_denial.denial_reason if waiting_denial else None,
                "previous_decision": waiting_denial.decision_status if waiting_denial else None,
                "previous_denial_code": waiting_denial.denial_code if waiting_denial else None,
                "previous_denial_reason": waiting_denial.denial_reason if waiting_denial else None,
            }
            base_case["status"] = "APPEAL_SUBMITTED"
        elif effective_decision:
            base_case["insurer"] = {
                "decision": effective_decision.decision_status,
                "is_reconsideration_pending": False,
                "authorization_number": effective_decision.authorization_number,
                "decision_date": effective_decision.decision_date,
                "denial_code": effective_decision.denial_code,
                "denial_reason": effective_decision.denial_reason,
                "previous_decision": prior_ref.decision_status if prior_ref else None,
                "previous_denial_code": prior_ref.denial_code if prior_ref else None,
                "previous_denial_reason": prior_ref.denial_reason if prior_ref else None,
            }
            if effective_decision.decision_status in ["APPROVED", "DENIED"]:
                base_case["status"] = effective_decision.decision_status
        else:
            base_case["insurer"] = {
                "decision": None,
                "is_reconsideration_pending": False,
                "authorization_number": None,
                "decision_date": None,
                "denial_code": None,
                "denial_reason": None,
                "previous_decision": None,
                "previous_denial_code": None,
                "previous_denial_reason": None,
            }

        base_case["appeal"] = {
            "status": (appeal.appeal_status if appeal and appeal.appeal_status else vals.get("appeal_status")),
            "cycle_count": appeal.cycle_count if appeal else 0,
            "submission_id": appeal.appeal_submission_id if appeal else None,
            "has_appeal": bool(appeal and (appeal.draft_content or appeal.cycle_count or appeal.appeal_submission_id)),
        }
        cost_calc = None
        if cost and cost.calculation_json:
            try:
                cost_calc = json.loads(cost.calculation_json)
            except Exception:
                cost_calc = None

        base_case["cost"] = {
            "status": vals.get("cost_status") or (cost.cost_status if cost else None),
            "allowed_amount": cost_calc.get("allowed_amount") if isinstance(cost_calc, dict) else None,
            "estimated_patient_responsibility": cost_calc.get("estimated_patient_responsibility") if isinstance(cost_calc, dict) else None,
            "calculation": cost_calc,
        }
            
        data.append(base_case)

    return StandardResponse(
        success=True,
        message="Cases retrieved successfully",
        data=data,
        request_id=request_id
    )

@router.get("/form-options")
def get_case_form_options(
    db: Session = Depends(deps.get_db)
):
    """Return available patients, payers, and procedures from the database,
    along with each patient's registered procedure(s) inferred from their EHR records."""
    import json as _json
    from app.models.domain import Patient, Payer, Procedure, PatientHistory, Document

    patients_db = db.query(Patient).order_by(Patient.id).all()
    payers_db = db.query(Payer).order_by(Payer.id).all()
    procedures_db = db.query(Procedure).order_by(Procedure.id).all()

    procedures_list = [
        {
            "id": pr.id,
            "code": pr.code,
            "name": pr.name,
            "description": pr.description,
        }
        for pr in procedures_db
    ]

    payers_list = []
    for py in payers_db:
        meta = {}
        if py.metadata_json:
            try:
                meta = _json.loads(py.metadata_json)
            except Exception:
                meta = {}
        payers_list.append({
            "id": py.id,
            "name": py.name,
            "region": meta.get("region", ""),
            "type": meta.get("type", ""),
        })

    patients_list = []
    for pt in patients_db:
        histories = db.query(PatientHistory).filter(PatientHistory.patient_id == pt.id).all()
        docs = db.query(Document).filter(Document.patient_id == pt.id, Document.case_id.is_(None)).all()

        combined_context = " ".join(
            [pt.id, pt.first_name or "", pt.last_name or ""]
            + [h.description or "" for h in histories]
            + [(d.requirement_id or "") + " " + (d.body_part or "") + " " + (d.filename or "") for d in docs]
        ).lower()

        matched_proc_ids = []
        # Match against the patient's primary diagnosis & registered procedure indicators
        if "req-mri-knee" in combined_context or ("knee" in combined_context and "surgery" not in combined_context and "osteoarthritis" not in combined_context):
            matched_proc_ids.append("PROC_001")
        elif "req-mri-spine" in combined_context or "spine" in combined_context or "lumbar" in combined_context:
            matched_proc_ids.append("PROC_002")
        elif "req-ct-chest" in combined_context or "chest" in combined_context or "pulmonary" in combined_context or "pneumonia" in combined_context:
            matched_proc_ids.append("PROC_003")
        elif "req-tka" in combined_context or "surgery" in combined_context or "osteoarthritis" in combined_context or "arthroplasty" in combined_context:
            matched_proc_ids.append("PROC_004")
        elif "req-pt" in combined_context or "functional deficit" in combined_context or "_pt_" in pt.id.lower():
            matched_proc_ids.append("PROC_005")

        # Also support any newly added procedures in the future when not already matched
        if not matched_proc_ids:
            for pr in procedures_db:
                if (pr.code and pr.code.lower() in combined_context) or (pr.name and pr.name.lower() in combined_context):
                    matched_proc_ids.append(pr.id)

        # Keep only valid procedure IDs that exist in DB
        valid_ids = {pr.id for pr in procedures_db}
        matched_proc_ids = [pid for pid in matched_proc_ids if pid in valid_ids]

        patients_list.append({
            "id": pt.id,
            "name": f"{pt.first_name} {pt.last_name}".strip(),
            "dob": pt.dob,
            "registered_procedure_ids": matched_proc_ids,
        })

    return StandardResponse(
        success=True,
        data={
            "patients": patients_list,
            "payers": payers_list,
            "procedures": procedures_list,
        }
    )

class DenialSummaryRequest(BaseModel):
    case_ids: Optional[List[str]] = None


class DenialSummaryOutput(BaseModel):
    summary: str = Field(description="1-2 concise sentences summarizing what payers denied and why.")
    key_themes: List[str] = Field(description="2-3 brief bullet takeaways (max 12 words each).")
    recommended_action: str = Field(description="1 concise actionable next step for clinical/auth staff.")


_DENIAL_SUMMARY_CACHE: dict[str, dict] = {}


@router.post("/analytics/denial-summary")
def summarize_denials(
    payload: Optional[DenialSummaryRequest] = None,
    db: Session = Depends(deps.get_db),
):
    """Synthesize a compact LLM summary of actual insurer denials only when denials exist."""
    from app.models.domain import Case, InsurerDecision, Payer, Procedure, Appeal

    q = db.query(InsurerDecision).filter(
        InsurerDecision.decision_status.in_(["DENIED", "MORE_INFORMATION_REQUIRED"])
    )
    if payload and payload.case_ids is not None:
        if not payload.case_ids:
            return {"has_denials": False, "count": 0, "summary": None, "key_themes": [], "recommended_action": None}
        q = q.filter(InsurerDecision.case_id.in_(payload.case_ids))

    denials = q.order_by(InsurerDecision.processed_at.desc()).all()
    if not denials:
        return {"has_denials": False, "count": 0, "summary": None, "key_themes": [], "recommended_action": None}

    case_ids = list({d.case_id for d in denials})
    cases_map = {c.id: c for c in db.query(Case).filter(Case.id.in_(case_ids)).all()}
    payers_map = {p.id: p.name for p in db.query(Payer).all()}
    procs_map = {pr.id: f"{pr.name} (CPT {pr.code})" for pr in db.query(Procedure).all()}
    appeals_map = {a.case_id: a for a in db.query(Appeal).filter(Appeal.case_id.in_(case_ids)).all()}

    records = []
    for d in denials[:25]:
        c_obj = cases_map.get(d.case_id)
        payer_name = payers_map.get(d.payer_id or (c_obj.payer_id if c_obj else ""), d.payer_id or "Unknown Payer")
        proc_name = procs_map.get(d.procedure_id or (c_obj.procedure_id if c_obj else ""), d.procedure_id or "Procedure")
        raw_reason = (d.denial_reason or "").strip()
        # Trim legacy quoted dumps if overly long
        if len(raw_reason) > 260:
            raw_reason = raw_reason[:260].rsplit(" ", 1)[0] + "..."
        appeal_obj = appeals_map.get(d.case_id)
        records.append({
            "case_id": d.case_id,
            "payer": payer_name,
            "procedure": proc_name,
            "code": d.denial_code or "DENIED",
            "reason": raw_reason or "No detailed reason recorded.",
            "appeal_status": appeal_obj.appeal_status if appeal_obj else None,
        })

    cache_key = hashlib.sha256(json.dumps(records, sort_keys=True).encode("utf-8")).hexdigest()
    if cache_key in _DENIAL_SUMMARY_CACHE:
        return _DENIAL_SUMMARY_CACHE[cache_key]

    prompt = (
        "You are a healthcare prior-authorization operations analyst. "
        "Summarize the payer denial records below into a ultra-compact executive readout.\n"
        "Be strictly factual based ONLY on these records. Keep it brief and actionable.\n\n"
        f"Denial Records ({len(records)}):\n{json.dumps(records, indent=2)}\n"
    )

    result_payload = None
    try:
        from app.services.llm_service import LLMService
        llm = LLMService()
        parsed: DenialSummaryOutput = llm.generate_structured(prompt=prompt, schema=DenialSummaryOutput)
        if parsed and parsed.summary and parsed.summary != "MOCK":
            result_payload = {
                "has_denials": True,
                "count": len(denials),
                "summary": parsed.summary.strip(),
                "key_themes": [t.strip() for t in (parsed.key_themes or []) if t and t.strip()][:3],
                "recommended_action": (parsed.recommended_action or "").strip(),
                "source": "LLM",
            }
    except Exception as exc:
        logger.warning(f"Denial summary LLM call failed, using deterministic fallback: {exc}")

    if result_payload is None:
        codes = ", ".join(sorted({r["code"] for r in records}))
        payers = ", ".join(sorted({r["payer"] for r in records}))
        sample = records[0]["reason"]
        result_payload = {
            "has_denials": True,
            "count": len(denials),
            "summary": f"{len(denials)} denial(s) recorded across {payers} (codes: {codes}). Primary cited note: \"{sample}\"",
            "key_themes": [f"{r['case_id']} ({r['payer']} • {r['code']}): {r['reason'][:90]}" for r in records[:3]],
            "recommended_action": "Verify attached clinical documentation and submit reconsideration with requested records.",
            "source": "FALLBACK",
        }

    if len(_DENIAL_SUMMARY_CACHE) > 32:
        _DENIAL_SUMMARY_CACHE.clear()
    _DENIAL_SUMMARY_CACHE[cache_key] = result_payload
    return result_payload


@router.get("/{case_id}")
def get_case(
    case_id: str,
    db: Session = Depends(deps.get_db)
):
    db_case = case.get(db, id=case_id)
    if not db_case:
        raise HTTPException(status_code=404, detail={"error": {"code": "CASE_NOT_FOUND"}})

    from app.models.domain import InsurerDecision, Appeal, CostEstimate, Patient, Procedure, Payer, Submission, IntakeResult
    from app.workflows.graph import app_graph

    config = {"configurable": {"thread_id": case_id}}
    state = app_graph.get_state(config)
    vals = state.values or {}

    # Fall back to persisted records so the summary survives a backend restart.
    decision = (
        db.query(InsurerDecision)
        .filter(InsurerDecision.case_id == case_id)
        .order_by(InsurerDecision.processed_at.desc())
        .first()
    )
    prior_denial = (
        db.query(InsurerDecision)
        .filter(
            InsurerDecision.case_id == case_id,
            InsurerDecision.decision_status.in_(["DENIED", "MORE_INFORMATION_REQUIRED"])
        )
        .order_by(InsurerDecision.processed_at.desc())
        .first()
    )
    appeal = db.query(Appeal).filter(Appeal.case_id == case_id).first()
    cost = db.query(CostEstimate).filter(CostEstimate.case_id == case_id).first()
    db_patient = db.query(Patient).filter(Patient.id == db_case.patient_id).first()
    db_payer = db.query(Payer).filter(Payer.id == db_case.payer_id).first()
    db_proc = (
        db.query(Procedure).filter(Procedure.id == db_case.procedure_id).first()
        if db_case.procedure_id else None
    )

    # Find submission for appeal if exists
    appeal_sub = (
        db.query(Submission)
        .filter(Submission.id == appeal.appeal_submission_id)
        .first()
    ) if (appeal and appeal.appeal_submission_id) else None

    # Check if there is an insurer decision processed AFTER the appeal submission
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

    # An appeal is actively awaiting reconsideration if appeal is SUBMITTED and no newer insurer response has arrived
    appeal_active = bool(
        appeal and 
        appeal.appeal_status == "SUBMITTED" and 
        (subsequent_decision is None)
    )

    if appeal_active:
        current_decision = None
    elif subsequent_decision:
        current_decision = subsequent_decision.decision_status
    else:
        current_decision = vals.get("insurer_decision_status") or (decision.decision_status if decision else None)

    active_workflow_status = (
        "WAITING_FOR_INSURER" if appeal_active
        else vals.get("workflow_status", "CREATED")
    )
    if appeal_active:
        active_current_stage = "wait_for_insurer_gate"
    elif state.next:
        active_current_stage = state.next[0]
    elif active_workflow_status in ("DRAFT", "CREATED"):
        intake_res = db.query(IntakeResult).filter(IntakeResult.case_id == case_id).first()
        if intake_res and (intake_res.is_patient_mismatch or intake_res.is_procedure_mismatch):
            active_workflow_status = "INTAKE_CONFLICT"
            active_current_stage = "intake_node"
        elif intake_res:
            active_workflow_status = "INTAKE_COMPLETED"
            active_current_stage = "intake_node"
        else:
            active_workflow_status = "CREATED"
            active_current_stage = "NOT_STARTED"
    elif active_workflow_status in ("INTAKE_COMPLETED", "INTAKE_CONFLICT") or not vals:
        active_current_stage = "NOT_STARTED"
    else:
        active_current_stage = "COMPLETED"

    return StandardResponse(
            success=True,
            data={
                "case_id": case_id,
                "patient": {
                    "patient_id": db_case.patient_id,
                    "name": f"{db_patient.first_name} {db_patient.last_name}" if db_patient else None,
                    "dob": db_patient.dob if db_patient else None,
                    "member_id": db_case.member_id,
                },
                "request": {
                    "payer_id": db_case.payer_id,
                    "payer_name": db_payer.name if db_payer else None,
                    "procedure_id": db_case.procedure_id,
                    "procedure_name": db_proc.name if db_proc else None,
                    "procedure_code": db_proc.code if db_proc else None,
                    "provider_name": db_case.provider_name,
                    "provider_npi": db_case.provider_npi,
                },
                "workflow": {
                    "status": active_workflow_status,
                    "current_stage": active_current_stage,
                    "human_action_required": False if appeal_active else (len(state.next) > 0 and state.next[0] != "wait_for_insurer_gate")
                },
                "insurer": {
                    "decision": current_decision,
                    "is_reconsideration_pending": appeal_active,
                    "authorization_number": (subsequent_decision.authorization_number if subsequent_decision else (vals.get("insurer_authorization_number") or (decision.authorization_number if decision else None))),
                    "decision_date": (subsequent_decision.decision_date if subsequent_decision else (decision.decision_date if decision else None)),
                    "denial_code": (subsequent_decision.denial_code if subsequent_decision else (decision.denial_code if decision else None)),
                    "denial_reason": (subsequent_decision.denial_reason if subsequent_decision else (decision.denial_reason if decision else None)),
                    "previous_decision": (prior_denial.decision_status if prior_denial else (decision.decision_status if decision else None)),
                    "previous_denial_code": (prior_denial.denial_code if prior_denial else (decision.denial_code if decision else None)),
                    "previous_denial_reason": (prior_denial.denial_reason if prior_denial else (decision.denial_reason if decision else None)),
                },
                "appeal": {
                    "status": (appeal.appeal_status if appeal and appeal.appeal_status else vals.get("appeal_status")),
                    "cycle_count": appeal.cycle_count if appeal else 0,
                    "submission_id": appeal.appeal_submission_id if appeal else None,
                    "has_appeal": bool(appeal and (appeal.draft_content or appeal.cycle_count or appeal.appeal_submission_id)),
                },
                "cost": {
                    "status": vals.get("cost_status") or (cost.cost_status if cost else None),
                    "allowed_amount": (json.loads(cost.calculation_json).get("allowed_amount") if (cost and cost.calculation_json) else None),
                    "estimated_patient_responsibility": (json.loads(cost.calculation_json).get("estimated_patient_responsibility") if (cost and cost.calculation_json) else None),
                    "calculation": (json.loads(cost.calculation_json) if (cost and cost.calculation_json) else None),
                }
            }
        )
