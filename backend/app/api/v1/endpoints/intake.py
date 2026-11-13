import os
import uuid
import json
from fastapi import APIRouter, Depends, Request, UploadFile, File, HTTPException
from sqlalchemy.orm import Session
from app.api import deps
from app.core.exceptions import AppException
from app.schemas.base import StandardResponse
from app.schemas.domain import IntakeResultResponse
from app.agents.intake_agent import IntakeAgent
from app.services.llm_service import LLMService
from app.models.domain import IntakeResult, Case, Document, Patient, Procedure, AuditLog
from app.models.enums import DocumentStatus, DocumentType
from app.utils.document_parser import extract_text_from_bytes

router = APIRouter()
llm_service = LLMService()
intake_agent = IntakeAgent(llm_service=llm_service)

# backend/app/api/v1/endpoints -> backend/data/documents
BACKEND_DIR = os.path.dirname(os.path.dirname(os.path.dirname(os.path.dirname(
    os.path.dirname(os.path.abspath(__file__))))))
DOCUMENT_DIR = os.path.join(BACKEND_DIR, "data", "documents")
ALLOWED_EXTENSIONS = ("pdf", "doc", "docx", "txt")

def _log_audit(db: Session, case_id: str, action: str, actor: str, details: str = None):
    log = AuditLog(case_id=case_id, action=action, actor=actor, details=details)
    db.add(log)
    db.commit()


def compute_missing_fields(result: IntakeResult) -> list:
    """Fields the Intake Agent could not find; never invented."""
    checks = {
        "diagnosis": result.diagnosis_extracted,
        "diagnosis_code": result.diagnosis_code,
        "procedure": result.procedure_extracted,
        "symptoms": result.symptoms,
        "duration": result.duration,
        "clinical_findings": result.clinical_findings,
        "prior_treatments": result.prior_treatments,
        "physician_information": result.physician_information,
    }
    return [
        name for name, value in checks.items()
        if not value or str(value).strip().lower() in ("unknown", "n/a", "none")
    ]

@router.post("/cases/{case_id}/intake/upload")
async def upload_clinical_note(
    case_id: str,
    file: UploadFile = File(...),
    db: Session = Depends(deps.get_db)
):
    case_obj = db.query(Case).filter(Case.id == case_id).first()
    if not case_obj:
        raise HTTPException(status_code=404, detail={"error": {"code": "CASE_NOT_FOUND", "message": "Case not found."}})
        
    ext = file.filename.split('.')[-1].lower()
    if ext not in ALLOWED_EXTENSIONS:
        return {
            "status": "FAILED",
            "error": {"code": "UNSUPPORTED_FILE_TYPE", "message": f"Unsupported format: {ext}"}
        }
        
    file_bytes = await file.read()
    if not file_bytes:
        return {
            "status": "FAILED",
            "error": {"code": "EMPTY_FILE", "message": "The uploaded file is empty."}
        }
        
    # Save document safely; the original file stays associated with the case
    # for traceability and audit purposes.
    os.makedirs(DOCUMENT_DIR, exist_ok=True)
    safe_filename = f"{uuid.uuid4()}_{file.filename.replace(' ', '_')}"
    file_path = os.path.join(DOCUMENT_DIR, safe_filename)
    
    with open(file_path, "wb") as f:
        f.write(file_bytes)
        
    _log_audit(db, case_id, "INTAKE_DOCUMENT_UPLOADED", "SYSTEM", f"Filename: {file.filename}")
    
    # Extract text
    _log_audit(db, case_id, "INTAKE_DOCUMENT_EXTRACTION_STARTED", "SYSTEM")
    extraction_error = None
    try:
        extracted_text = extract_text_from_bytes(file_bytes, file.filename)
        if not extracted_text or not extracted_text.strip():
            raise ValueError("No text could be extracted.")
        ext_status = DocumentStatus.EXTRACTED
    except Exception as e:
        ext_status = DocumentStatus.EXTRACTION_FAILED
        extracted_text = None
        extraction_error = str(e)
        
    doc = Document(
        case_id=case_id,
        patient_id=case_obj.patient_id,
        filename=file.filename,
        file_path=file_path,
        doc_type=DocumentType.CLINICAL_NOTE,
        uploaded_by="HospitalStaff",
        status=ext_status,
        extracted_text=extracted_text,
        extraction_metadata=json.dumps({"error": extraction_error}) if extraction_error else None
    )
    db.add(doc)
    db.commit()
    db.refresh(doc)
    
    if ext_status == DocumentStatus.EXTRACTION_FAILED:
        _log_audit(db, case_id, "INTAKE_DOCUMENT_EXTRACTION_FAILED", "SYSTEM", extraction_error)
        return {
            "case_id": case_id,
            "document_id": doc.id,
            "status": "FAILED",
            "extraction_status": "FAILED",
            "error": {
                "code": "INTAKE_EXTRACTION_FAILED",
                "message": "Unable to extract text from the uploaded document."
            }
        }
        
    _log_audit(db, case_id, "INTAKE_DOCUMENT_EXTRACTION_COMPLETED", "SYSTEM")
    
    # Run Intake Agent
    _log_audit(db, case_id, "INTAKE_AGENT_STARTED", "SYSTEM")
    try:
        intake_result = intake_agent.run(db, case_id, document_id=doc.id)
        _log_audit(db, case_id, "INTAKE_AGENT_COMPLETED", "SYSTEM")
        _log_audit(db, case_id, "INTAKE_RESULT_SAVED", "SYSTEM")
        
        if intake_result.is_patient_mismatch or intake_result.is_procedure_mismatch:
            _log_audit(db, case_id, "INTAKE_CONFLICT_DETECTED", "SYSTEM", intake_result.mismatch_details)
            _log_audit(db, case_id, "INTAKE_REVIEW_REQUIRED", "SYSTEM")

        # The Intake result lives in SQLite and intake_node reads it from there.
        # The graph thread is created exclusively by /workflow/start, because
        # writing state into a thread here would be attributed to a node and
        # would re-evaluate that node's routing.
        db.refresh(case_obj)

        return {
            "case_id": case_id,
            "document_id": doc.id,
            "file_name": file.filename,
            "file_type": ext,
            "document_type": "CLINICAL_NOTE",
            "upload_status": "UPLOADED",
            "extraction_status": "COMPLETED",
            "intake_status": "COMPLETED",
            "missing_fields": compute_missing_fields(intake_result),
            "has_conflicts": bool(intake_result.is_patient_mismatch or intake_result.is_procedure_mismatch)
        }
    except Exception as e:
        _log_audit(db, case_id, "INTAKE_AGENT_FAILED", "SYSTEM", str(e))
        return {
            "case_id": case_id,
            "document_id": doc.id,
            "status": "FAILED",
            "extraction_status": "COMPLETED",
            "intake_status": "FAILED",
            "error": {
                "code": "INTAKE_AGENT_FAILED",
                "message": str(e)
            }
        }

@router.post("/cases/{case_id}/intake/run", response_model=StandardResponse[IntakeResultResponse])
def run_intake(
    case_id: str,
    request: Request,
    db: Session = Depends(deps.get_db),
    request_id: str = Depends(deps.get_request_id)
):
    try:
        result = intake_agent.run(db, case_id)
        return StandardResponse(
            success=True,
            message="Intake process completed",
            data=IntakeResultResponse.model_validate(result),
            request_id=request_id
        )
    except ValueError as e:
        raise AppException(message=str(e), status_code=400, error_code="INTAKE_ERROR")

@router.get("/cases/{case_id}/intake")
def get_intake(
    case_id: str,
    db: Session = Depends(deps.get_db)
):
    case_obj = db.query(Case).filter(Case.id == case_id).first()
    if not case_obj:
        raise HTTPException(status_code=404, detail={"error": {"code": "NOT_FOUND"}})
        
    result = db.query(IntakeResult).filter(IntakeResult.case_id == case_id).first()
    
    if not result:
        # Check if there's a document but failed intake
        doc = db.query(Document).filter(Document.case_id == case_id).first()
        if doc:
            return {
                "case_id": case_id,
                "case": {
                    "patient_id": case_obj.patient_id,
                    "payer_id": case_obj.payer_id,
                    "procedure_id": case_obj.procedure_id
                },
                "document": {
                    "document_id": doc.id,
                    "file_name": doc.filename,
                    "file_type": doc.filename.split('.')[-1] if doc.filename else "unknown",
                    "document_type": doc.doc_type.value
                },
                "extraction_status": doc.status.value,
                "intake_status": "FAILED"
            }
        raise HTTPException(status_code=404, detail={"error": {"code": "NOT_FOUND"}})
        
    doc = db.query(Document).filter(Document.id == result.document_id).first() if result.document_id else None
    
    # Generate conflict array
    conflicts = []
    
    # Fetch real data for human-readable conflict messages
    patient_obj = db.query(Patient).filter(Patient.id == case_obj.patient_id).first()
    patient_display = f"{patient_obj.first_name} {patient_obj.last_name}, DOB: {patient_obj.dob}" if patient_obj else case_obj.patient_id
    
    if result.is_patient_mismatch:
        conflicts.append({
            "field": "patient",
            "case_form_value": patient_display,
            "extracted_value": result.patient_identifiers,
            "status": "CONFLICT",
            "requires_review": True
        })
    if result.is_procedure_mismatch:
        proc_obj = db.query(Procedure).filter(Procedure.id == case_obj.procedure_id).first() if case_obj.procedure_id else None
        proc_display = f"{proc_obj.name} ({proc_obj.code})" if proc_obj else "Not specified on the case form"
        
        conflicts.append({
            "field": "procedure",
            "case_form_value": proc_display,
            "extracted_value": result.procedure_extracted,
            "status": "CONFLICT",
            "requires_review": True
        })
        
    missing_fields = compute_missing_fields(result)
        
    return {
        "case_id": case_id,
        "case": {
            "patient_id": case_obj.patient_id,
            "payer_id": case_obj.payer_id,
            "procedure_id": case_obj.procedure_id,
            "member_id": case_obj.member_id,
            "provider_name": case_obj.provider_name
        },
        "document": {
            "document_id": doc.id if doc else "UNKNOWN",
            "file_name": doc.filename if doc else "UNKNOWN",
            "file_type": doc.filename.split('.')[-1] if doc and doc.filename else "UNKNOWN",
            "document_type": doc.doc_type.value if doc else "CLINICAL_NOTE"
        },
        "extraction_status": doc.status.value if doc else "UNKNOWN",
        "intake_status": "COMPLETED",
        "intake_result": {
            "patient_identifiers": result.patient_identifiers,
            "diagnosis_extracted": result.diagnosis_extracted,
            "diagnosis_code": result.diagnosis_code,
            "procedure_extracted": result.procedure_extracted,
            "symptoms": result.symptoms,
            "duration": result.duration,
            "prior_treatments": result.prior_treatments,
            "treatment_response": result.treatment_response,
            "clinical_findings": result.clinical_findings,
            "physician_information": result.physician_information,
            "requested_date": result.requested_date,
            "source_document_id": result.document_id,
            "evidence_quotes": json.loads(result.evidence_quotes_json) if result.evidence_quotes_json else {}
        },
        "missing_fields": missing_fields,
        "unclear_fields": [],
        "conflicts": conflicts,
        "error": None
    }
