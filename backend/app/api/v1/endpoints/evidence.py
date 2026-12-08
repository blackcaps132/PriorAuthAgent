import json
import logging
import uuid
from datetime import datetime, timezone
from typing import Dict, Any, List, Optional
from fastapi import APIRouter, Depends, Request
from sqlalchemy.orm import Session
from app.api import deps
from app.core.exceptions import AppException
from app.schemas.base import StandardResponse
from app.agents.evidence_agent import EvidenceAgent
from app.services.llm_service import LLMService
from app.models.domain import Case, IntakeResult, PolicyRequirement, Document, PatientHistory, EvidenceResult, EvidenceRevision, AuditLog
from app.workflows.state import PriorAuthGraphState
from app.workflows.nodes import build_linked_assessments
from app.services.evidence_context import (
    build_patient_evidence,
    find_requirement,
    resolve_document_type,
)

router = APIRouter()
logger = logging.getLogger(__name__)
llm_service = LLMService()
evidence_agent = EvidenceAgent(llm_service=llm_service)

def _log_audit(db: Session, case_id: str, action: str, actor: str, details: str = None):
    log = AuditLog(case_id=case_id, action=action, actor=actor, details=details)
    db.add(log)

@router.post("/cases/{case_id}/evidence/run")
def run_evidence(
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
        raise AppException(message="Intake result not found.", status_code=400, error_code="MISSING_INTAKE")

    policy = db.query(PolicyRequirement).filter(PolicyRequirement.case_id == case_id).first()
    if not policy or not policy.requirements_json:
        raise AppException(message="Policy requirements not found.", status_code=400, error_code="MISSING_POLICY")
        
    policy_reqs = json.loads(policy.requirements_json)
    if not policy_reqs:
        raise AppException(message="Policy requirements are empty.", status_code=400, error_code="EMPTY_POLICY")

    # Fetch Clinical Data from the same builder the workflow node uses, so both
    # paths assess a case against an identical evidence context.
    patient_evidence = build_patient_evidence(db, case_id)
    if not patient_evidence["clinical_documents"] and not patient_evidence["intake"]:
        raise AppException(message="No patient evidence/documents found.", status_code=400, error_code="MISSING_EVIDENCE")

    _log_audit(db, case_id, "EVIDENCE_AGENT_STARTED", "System")

    intake_dict = {
        "diagnosis": intake.diagnosis_extracted,
        "symptoms": intake.symptoms,
        "prior_treatments": intake.prior_treatments
    } if intake else {}

    state: PriorAuthGraphState = {
        "case_id": case_id,
        "intake_result": intake_dict,
        "payer_id": case_obj.payer_id,
        "procedure_id": case_obj.procedure_id,
        "policy_query": None,
        "policy_retrieved_evidence": [],
        "policy_requirements": policy_reqs,
        "policy_error": None,
        
        "patient_evidence": patient_evidence,
        "evidence_assessment": [],
        "missing_evidence": [],
        "evidence_status": "PENDING",
        "evidence_error": None,
        "evidence_revision": 1,
        "evidence_run_id": None
    }

    new_state = evidence_agent.run(state)
    
    # Audit log
    if new_state["evidence_status"] == "FAILED":
        _log_audit(db, case_id, "EVIDENCE_AGENT_FAILED", "System", new_state["evidence_error"])
    else:
        _log_audit(db, case_id, "EVIDENCE_ASSESSMENT_COMPLETED", "System", f"Status: {new_state['evidence_status']}")
        if new_state["missing_evidence"]:
            _log_audit(db, case_id, "EVIDENCE_MISSING", "System", f"{len(new_state['missing_evidence'])} items missing")
        if new_state["evidence_status"] == "REVIEW_REQUIRED":
            _log_audit(db, case_id, "EVIDENCE_REVIEW_REQUIRED", "System")

    # Persist Results (Revision tracking)
    existing_ev = db.query(EvidenceResult).filter(EvidenceResult.case_id == case_id).first()
    
    current_revision = 1
    if existing_ev:
        # Snapshot the old version
        old_rev = EvidenceRevision(
            case_id=case_id,
            revision_number=existing_ev.revision,
            evidence_status=existing_ev.evidence_status,
            assessment_json=existing_ev.assessment_json or "[]",
            missing_evidence_json=existing_ev.missing_evidence_json or "[]",
            created_at=datetime.now(timezone.utc).isoformat()
        )
        db.add(old_rev)
        current_revision = existing_ev.revision + 1
        db.delete(existing_ev)
        db.commit()

    run_id = f"EV-RUN-{uuid.uuid4().hex[:8]}"

    # Same flattening the graph node uses, so both paths persist one shape.
    linked_assessment = build_linked_assessments(policy_reqs, new_state["evidence_assessment"])

    db_ev = EvidenceResult(
        case_id=case_id,
        evidence_status=new_state["evidence_status"],
        assessment_json=json.dumps(linked_assessment),
        missing_evidence_json=json.dumps(new_state["missing_evidence"]),
        error=new_state["evidence_error"],
        revision=current_revision
    )
    db.add(db_ev)
    db.commit()

    return StandardResponse(
        success=True,
        message="Evidence assessment completed.",
        data={
            "case_id": case_id,
            "evidence_status": new_state["evidence_status"],
            "evidence_revision": current_revision,
            "evidence_run_id": run_id,
            "requirements": linked_assessment,
            "missing_evidence": new_state["missing_evidence"],
            "error": new_state["evidence_error"]
        },
        request_id=request_id
    )

@router.get("/cases/{case_id}/evidence")
def get_evidence(
    case_id: str,
    db: Session = Depends(deps.get_db)
):
    ev = db.query(EvidenceResult).filter(EvidenceResult.case_id == case_id).first()
    if not ev:
        from fastapi import HTTPException
        raise HTTPException(status_code=404, detail={"error": {"code": "NOT_FOUND"}})

    import json
    assessments = json.loads(ev.assessment_json) if ev.assessment_json else []

    # Resolve any raw UUIDs to their actual physical PDF document name or EHR history record,
    # while preserving `document_id` so the UI can open/view the underlying file directly.
    case_obj = db.query(Case).filter(Case.id == case_id).first()
    case_docs = []
    if case_obj:
        case_docs = db.query(Document).filter(
            (Document.case_id == case_id) |
            ((Document.patient_id == case_obj.patient_id) & (Document.case_id == None))
        ).all()
    docs_by_filename = {d.filename: d for d in case_docs if d.filename}

    for ass in assessments:
        for item in ass.get("evidence", []):
            sid = item.get("source_document_id")
            if sid and len(sid) == 36 and "-" in sid:
                d = db.query(Document).filter(Document.id == sid).first()
                if d and d.filename:
                    item["document_id"] = d.id
                    item["source_document_id"] = d.filename
                else:
                    ph = db.query(PatientHistory).filter(PatientHistory.id == sid).first()
                    if ph:
                        item["source_document_id"] = f"EHR: PatientHistory ({ph.record_type})"
            elif sid and sid in docs_by_filename:
                item["document_id"] = docs_by_filename[sid].id

    return {
        "case_id": case_id,
        "evidence_status": ev.evidence_status,
        "evidence_revision": ev.revision,
        "assessments": assessments,
        "supporting_evidence": [],
        "missing_evidence": json.loads(ev.missing_evidence_json) if ev.missing_evidence_json else [],
        "error": ev.error
    }

from pydantic import BaseModel
from fastapi import UploadFile, File, Form, HTTPException
from app.models.enums import DocumentType, DocumentStatus
from app.utils.document_parser import extract_text_from_bytes


class EvidenceUploadRequest(BaseModel):
    filename: str
    content: str
    doc_type: str = "CLINICAL_NOTE"
    requirement_id: Optional[str] = None
    document_date: Optional[str] = None
    body_part: Optional[str] = None


def _resolve_doc_type(value: str) -> DocumentType:
    try:
        return DocumentType(value)
    except ValueError:
        return DocumentType.OTHER


def _requirement_metadata(db: Session, case_id: str, requirement_id: Optional[str],
                          doc_type: Optional[str], body_part: Optional[str]):
    """Derive document metadata from the requirement that asked for the upload.

    This is what lets the user supply only the file: the requirement supplies the
    document type and body-part context, and the document stays bound to the
    requirement so the Evidence Agent re-checks exactly that item.
    """
    if not requirement_id:
        return _resolve_doc_type(doc_type or "CLINICAL_NOTE"), body_part

    requirement = find_requirement(db, case_id, requirement_id)
    if requirement is None:
        raise HTTPException(status_code=400, detail={"error": {
            "code": "UNKNOWN_REQUIREMENT",
            "message": f"Requirement '{requirement_id}' does not belong to this case.",
        }})

    resolved_type = resolve_document_type(doc_type) if doc_type else None
    if resolved_type in (None, DocumentType.OTHER):
        resolved_type = resolve_document_type(requirement.get("document_type"))
    return resolved_type, body_part or requirement.get("body_part")


def _resume_after_evidence(case_id: str) -> dict:
    """Re-run the Evidence Agent once new documentation has been supplied.

    Only the evidence gate is released here. Resuming any other gate would skip
    a human decision (for example firing the payer submission).
    """
    from app.workflows.graph import app_graph, resume_graph

    config = {"configurable": {"thread_id": case_id}}
    snapshot = app_graph.get_state(config)
    if not snapshot.next:
        return {
            "workflow_status": snapshot.values.get("workflow_status"),
            "current_stage": "COMPLETED",
            "evidence_reassessed": False,
            "message": "The document was saved, but the workflow has already finished.",
        }

    if snapshot.next[0] != "human_evidence_gate":
        return {
            "workflow_status": snapshot.values.get("workflow_status"),
            "evidence_status": snapshot.values.get("evidence_status"),
            "current_stage": snapshot.next[0],
            "evidence_reassessed": False,
            "message": (
                "The document was saved, but the workflow is not waiting for evidence "
                f"(it is at '{snapshot.next[0]}'), so the Evidence Agent was not re-run."
            ),
        }

    new_state = resume_graph(case_id)
    return {
        "workflow_status": new_state.values.get("workflow_status"),
        "evidence_status": new_state.values.get("evidence_status"),
        "current_stage": new_state.next[0] if new_state.next else "COMPLETED",
        "evidence_reassessed": True,
        "message": "Evidence uploaded and re-assessed.",
    }


@router.post("/cases/{case_id}/evidence/upload")
def upload_evidence(
    case_id: str,
    payload: EvidenceUploadRequest,
    db: Session = Depends(deps.get_db)
):
    """Adds supporting documentation supplied as plain text."""
    case_obj = db.query(Case).filter(Case.id == case_id).first()
    if not case_obj:
        raise HTTPException(status_code=404, detail={"error": {"code": "CASE_NOT_FOUND"}})

    if not payload.content or not payload.content.strip():
        raise HTTPException(status_code=400, detail={"error": {"code": "EMPTY_CONTENT"}})

    resolved_type, resolved_body_part = _requirement_metadata(
        db, case_id, payload.requirement_id, payload.doc_type, payload.body_part
    )

    doc = Document(
        case_id=case_id,
        patient_id=case_obj.patient_id,
        filename=payload.filename,
        file_path="inline",
        doc_type=resolved_type,
        status=DocumentStatus.EXTRACTED,
        extracted_text=payload.content,
        uploaded_by="HospitalStaff",
        requirement_id=payload.requirement_id,
        document_date=payload.document_date,
        body_part=resolved_body_part,
    )
    db.add(doc)
    
    _log_audit(
        db, case_id, "EVIDENCE_UPLOADED", "HospitalStaff",
        f"Filename: {payload.filename}"
        + (f" | Requirement: {payload.requirement_id}" if payload.requirement_id else "")
    )
    db.commit()
    db.refresh(doc)
    
    result = _resume_after_evidence(case_id)

    # Verify if the provided evidence satisfied the requirement
    matched = False
    match_reason = None
    er = None
    if payload.requirement_id:
        er = db.query(EvidenceResult).filter(EvidenceResult.case_id == case_id).first()
        if er and er.assessment_json:
            try:
                assessments = json.loads(er.assessment_json)
                for ass in assessments:
                    if ass.get("requirement_id") == payload.requirement_id:
                        if ass.get("status") == "MET":
                            matched = True
                        else:
                            match_reason = ass.get("missing_evidence") or ass.get("reason")
                        break
            except Exception as e:
                logger.error(f"Error checking assessment: {e}")
    else:
        matched = (result.get("evidence_status") == "COMPLETE")

    if not matched:
        logger.info(f"Evidence {payload.filename} did not meet criteria for {payload.requirement_id}. Discarding.")
        try:
            db.delete(doc)
            _log_audit(
                db, case_id, "EVIDENCE_UPLOAD_REJECTED", "HospitalStaff",
                f"Evidence '{payload.filename}' rejected for requirement '{payload.requirement_id}': Criteria not satisfied. Discarded."
            )
            db.commit()
        except Exception as cleanup_err:
            logger.warning(f"Failed to cleanup rejected evidence: {cleanup_err}")

        # Enrich assessment in DB so GET /evidence returns rejected_upload even on page reload
        try:
            if er and er.assessment_json:
                assessments = json.loads(er.assessment_json)
                for ass in assessments:
                    if ass.get("requirement_id") == payload.requirement_id:
                        ass["rejected_upload"] = {
                            "filename": payload.filename,
                            "reason": match_reason or "Document does not satisfy policy criteria."
                        }
                        break
                er.assessment_json = json.dumps(assessments)
                db.commit()
        except Exception as enrich_err:
            logger.warning(f"Failed to enrich assessment_json with rejection info: {enrich_err}")

        return {
            "case_id": case_id,
            "upload_id": None,
            "matched": False,
            "filename": payload.filename,
            **result,
            "message": f"Documentation '{payload.filename}' did not meet the criteria for '{payload.requirement_id}' and was not saved to the patient record.",
            "reason": match_reason or "Evidence does not satisfy policy criteria.",
        }

    # Document matched successfully! Clear previous rejection if any, and keep it saved in DB
    try:
        if er and er.assessment_json:
            assessments = json.loads(er.assessment_json)
            for ass in assessments:
                if ass.get("requirement_id") == payload.requirement_id:
                    ass.pop("rejected_upload", None)
                    break
            er.assessment_json = json.dumps(assessments)
            db.commit()
    except Exception as clean_err:
        logger.warning(f"Failed to clear rejection info on match: {clean_err}")

    _log_audit(
        db, case_id, "EVIDENCE_UPLOAD_VERIFIED", "HospitalStaff",
        f"Evidence '{payload.filename}' verified and matched requirement '{payload.requirement_id}'."
    )
    db.commit()

    return {
        "case_id": case_id,
        "upload_id": doc.id,
        "matched": True,
        "message": f"Evidence verified! Requirement '{payload.requirement_id}' is MET.",
        **result,
    }


@router.post("/cases/{case_id}/evidence/upload-file")
async def upload_evidence_file(
    case_id: str,
    file: UploadFile = File(...),
    doc_type: str = Form("CLINICAL_NOTE"),
    requirement_id: Optional[str] = Form(None),
    document_date: Optional[str] = Form(None),
    body_part: Optional[str] = Form(None),
    db: Session = Depends(deps.get_db)
):
    """Adds supporting documentation supplied as a PDF/DOC/DOCX/TXT file."""
    import os
    import uuid as _uuid

    case_obj = db.query(Case).filter(Case.id == case_id).first()
    if not case_obj:
        raise HTTPException(status_code=404, detail={"error": {"code": "CASE_NOT_FOUND"}})

    resolved_type, resolved_body_part = _requirement_metadata(
        db, case_id, requirement_id, doc_type, body_part
    )

    ext = file.filename.split('.')[-1].lower()
    if ext not in ("pdf", "doc", "docx", "txt"):
        raise HTTPException(status_code=400, detail={"error": {
            "code": "UNSUPPORTED_FILE_TYPE", "message": f"Unsupported format: {ext}"
        }})

    file_bytes = await file.read()
    if not file_bytes:
        raise HTTPException(status_code=400, detail={"error": {"code": "EMPTY_FILE"}})

    backend_dir = os.path.dirname(os.path.dirname(os.path.dirname(os.path.dirname(
        os.path.dirname(os.path.abspath(__file__))))))
    doc_dir = os.path.join(backend_dir, "data", "documents")
    os.makedirs(doc_dir, exist_ok=True)
    file_path = os.path.join(doc_dir, f"{_uuid.uuid4()}_{file.filename.replace(' ', '_')}")
    with open(file_path, "wb") as f:
        f.write(file_bytes)

    # Extract real text from the uploaded file bytes
    try:
        extracted_text = extract_text_from_bytes(file_bytes, file.filename)
        status = DocumentStatus.EXTRACTED
    except Exception as exc:
        logger.warning(f"Could not extract text from {file.filename}: {exc}")
        extracted_text = ""
        status = DocumentStatus.EXTRACTION_FAILED

    doc = Document(
        case_id=case_id,
        patient_id=case_obj.patient_id,
        filename=file.filename,
        file_path=file_path,
        doc_type=resolved_type,
        status=status,
        extracted_text=extracted_text,
        uploaded_by="HospitalStaff",
        requirement_id=requirement_id,
        document_date=document_date,
        body_part=resolved_body_part,
    )
    db.add(doc)
    _log_audit(
        db, case_id, "EVIDENCE_UPLOADED", "HospitalStaff",
        f"Filename: {file.filename}"
        + (f" | Requirement: {requirement_id}" if requirement_id else "")
    )
    db.commit()
    db.refresh(doc)

    # Also run DocumentExtractionService for full extraction metadata (e.g., page info)
    try:
        from app.services.document_extractor import DocumentExtractionService
        extraction_service = DocumentExtractionService()
        extraction_service.process_document(db, doc.id)
        db.refresh(doc)
    except Exception as exc:
        logger.warning(f"DocumentExtractionService metadata parsing: {exc}")

    result = _resume_after_evidence(case_id)

    # Verify if the uploaded document actually satisfied the requirement
    matched = False
    match_reason = None
    if requirement_id:
        er = db.query(EvidenceResult).filter(EvidenceResult.case_id == case_id).first()
        if er and er.assessment_json:
            try:
                assessments = json.loads(er.assessment_json)
                for ass in assessments:
                    if ass.get("requirement_id") == requirement_id:
                        if ass.get("status") == "MET":
                            matched = True
                        else:
                            match_reason = ass.get("missing_evidence") or ass.get("reason")
                        break
            except Exception as e:
                logger.error(f"Error checking assessment: {e}")
    else:
        matched = (result.get("evidence_status") == "COMPLETE")

    if not matched:
        # Document did NOT satisfy the requirement: discard from DB so only matching files remain
        logger.info(
            f"Uploaded document {file.filename} did not meet criteria for {requirement_id}. Discarding from DB."
        )
        try:
            db.delete(doc)
            _log_audit(
                db, case_id, "EVIDENCE_UPLOAD_REJECTED", "HospitalStaff",
                f"File '{file.filename}' rejected for requirement '{requirement_id}': Criteria not satisfied. Discarded."
            )
            db.commit()
            if os.path.exists(file_path):
                try:
                    os.remove(file_path)
                except Exception:
                    pass
        except Exception as cleanup_err:
            logger.warning(f"Failed to cleanup rejected document: {cleanup_err}")

        # Enrich assessment in DB so GET /evidence returns rejected_upload even on page reload
        try:
            if er and er.assessment_json:
                assessments = json.loads(er.assessment_json)
                for ass in assessments:
                    if ass.get("requirement_id") == requirement_id:
                        ass["rejected_upload"] = {
                            "filename": file.filename,
                            "reason": match_reason or "Document does not satisfy policy criteria."
                        }
                        break
                er.assessment_json = json.dumps(assessments)
                db.commit()
        except Exception as enrich_err:
            logger.warning(f"Failed to enrich assessment_json with rejection info: {enrich_err}")

        return {
            "case_id": case_id,
            "upload_id": None,
            "matched": False,
            "filename": file.filename,
            **result,
            "message": f"Document '{file.filename}' did not meet the criteria for '{requirement_id}' and was not saved to the patient record. Please upload the correct document.",
            "reason": match_reason or "Document does not satisfy policy criteria.",
        }

    # Document matched successfully! Clear previous rejection if any, and keep it saved in DB
    try:
        if er and er.assessment_json:
            assessments = json.loads(er.assessment_json)
            for ass in assessments:
                if ass.get("requirement_id") == requirement_id:
                    ass.pop("rejected_upload", None)
                    break
            er.assessment_json = json.dumps(assessments)
            db.commit()
    except Exception as clean_err:
        logger.warning(f"Failed to clear rejection info on match: {clean_err}")

    _log_audit(
        db, case_id, "EVIDENCE_UPLOAD_VERIFIED", "HospitalStaff",
        f"File '{file.filename}' verified and matched requirement '{requirement_id}'."
    )
    db.commit()

    return {
        "case_id": case_id,
        "upload_id": doc.id,
        "matched": True,
        "message": f"Evidence verified! Document '{file.filename}' satisfies requirement '{requirement_id}' and is saved to the patient record.",
        **result,
    }
