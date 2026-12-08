import base64
import mimetypes
import os
import uuid
import pymupdf
from fastapi import APIRouter, Depends, Request, UploadFile, File, Form
from fastapi.responses import FileResponse, Response
from sqlalchemy.orm import Session
from typing import List, Optional
from app.api import deps
from app.crud import document, case
from app.schemas.domain import DocumentCreate, DocumentResponse
from app.schemas.base import StandardResponse
from app.core.exceptions import AppException
from app.models.enums import DocumentType
from app.services.document_extractor import DocumentExtractionService
from app.services.evidence_context import find_requirement, resolve_document_type
from app.utils.document_parser import resolve_document_file_path

router = APIRouter()

# backend/app/api/v1/endpoints -> backend/data/documents
BACKEND_DIR = os.path.dirname(os.path.dirname(os.path.dirname(os.path.dirname(
    os.path.dirname(os.path.abspath(__file__))))))
UPLOAD_DIR = os.path.join(BACKEND_DIR, "data", "documents")
ALLOWED_EXTENSIONS = {".pdf", ".txt", ".doc", ".docx"}
MAX_FILE_SIZE = 10 * 1024 * 1024  # 10 MB

extraction_service = DocumentExtractionService()


def _find_requirement(db: Session, case_id: str, requirement_id: str) -> dict:
    """Look up the policy requirement an upload is meant to satisfy."""
    requirement = find_requirement(db, case_id, requirement_id)
    if requirement is None:
        raise AppException(
            message=f"Requirement '{requirement_id}' is not available on this case.",
            status_code=400,
            error_code="UNKNOWN_REQUIREMENT",
        )
    return requirement


@router.post("/cases/{case_id}/documents", response_model=StandardResponse[DocumentResponse])
async def upload_document(
    case_id: str,
    request: Request,
    file: UploadFile = File(...),
    document_type: Optional[DocumentType] = Form(None),
    uploaded_by: str = Form("HospitalStaff"),
    requirement_id: Optional[str] = Form(None),
    document_date: Optional[str] = Form(None),
    body_part: Optional[str] = Form(None),
    db: Session = Depends(deps.get_db),
    request_id: str = Depends(deps.get_request_id)
):
    # 1. Validate Case and Patient
    db_case = case.get(db, id=case_id)
    if not db_case:
        raise AppException(message="Case not found", status_code=404, error_code="CASE_NOT_FOUND")

    # 1a. When the upload answers a missing-evidence request, the requirement itself
    # supplies the metadata so the user only has to provide the file.
    resolved_type = document_type
    if requirement_id:
        requirement = _find_requirement(db, case_id, requirement_id)
        if resolved_type is None:
            resolved_type = resolve_document_type(requirement.get("document_type"))
        if body_part is None:
            body_part = requirement.get("body_part")

    if resolved_type is None:
        raise AppException(
            message="document_type is required unless a requirement_id is supplied.",
            status_code=400,
            error_code="MISSING_DOCUMENT_TYPE",
        )

    # 2. Validate File Extension
    ext = os.path.splitext(file.filename)[1].lower()
    if ext not in ALLOWED_EXTENSIONS:
        raise AppException(message="Invalid file type. Allowed: PDF, DOC, DOCX, TXT", status_code=400, error_code="INVALID_FILE_TYPE")

    # 3. Read and Validate Size
    content = await file.read()
    if not content:
        raise AppException(message="The uploaded file is empty", status_code=400, error_code="EMPTY_FILE")
    if len(content) > MAX_FILE_SIZE:
        raise AppException(message="File size exceeds 10MB limit", status_code=400, error_code="FILE_TOO_LARGE")
        
    # 4. Generate Safe Path and Save File
    safe_filename = f"{uuid.uuid4()}_{file.filename.replace(' ', '_')}"
    file_path = os.path.join(UPLOAD_DIR, safe_filename)
    
    os.makedirs(UPLOAD_DIR, exist_ok=True)
    with open(file_path, "wb") as f:
        f.write(content)
        
    # 5. Save Metadata in DB
    doc_in = DocumentCreate(
        case_id=db_case.id,
        patient_id=db_case.patient_id,
        filename=file.filename,
        file_path=file_path,
        doc_type=resolved_type,
        uploaded_by=uploaded_by,
        requirement_id=requirement_id,
        document_date=document_date,
        body_part=body_part,
    )
    db_doc = document.create(db, obj_in=doc_in)

    # 6. Extract text so the document is immediately usable as evidence.
    extraction_service.process_document(db, db_doc.id)
    db.refresh(db_doc)
    
    return StandardResponse(
        success=True,
        message="Document uploaded successfully",
        data=DocumentResponse.model_validate(db_doc),
        request_id=request_id
    )

@router.get("/cases/{case_id}/documents", response_model=StandardResponse[List[DocumentResponse]])
def get_case_documents(
    case_id: str,
    request: Request,
    db: Session = Depends(deps.get_db),
    request_id: str = Depends(deps.get_request_id)
):
    from app.models.domain import Document, Case
    case_obj = db.query(Case).filter(Case.id == case_id).first()
    if case_obj:
        docs = db.query(Document).filter(
            (Document.case_id == case_id) |
            ((Document.patient_id == case_obj.patient_id) & (Document.case_id == None))
        ).all()
    else:
        docs = db.query(Document).filter(Document.case_id == case_id).all()
    
    return StandardResponse(
        success=True,
        message="Documents retrieved successfully",
        data=[DocumentResponse.model_validate(d) for d in docs],
        request_id=request_id
    )

@router.get("/documents/{document_id}", response_model=StandardResponse[DocumentResponse])
def get_document(
    document_id: str,
    request: Request,
    db: Session = Depends(deps.get_db),
    request_id: str = Depends(deps.get_request_id)
):
    db_doc = document.get(db, id=document_id)
    if not db_doc:
        raise AppException(message="Document not found", status_code=404, error_code="NOT_FOUND")
        
    return StandardResponse(
        success=True,
        message="Document retrieved successfully",
        data=DocumentResponse.model_validate(db_doc),
        request_id=request_id
    )


@router.get("/documents/{document_id}/file")
def view_document_file(
    document_id: str,
    db: Session = Depends(deps.get_db),
):
    """Stream the actual stored document (or extracted text fallback) inline for browser viewing."""
    db_doc = document.get(db, id=document_id)
    if not db_doc:
        raise AppException(message="Document not found", status_code=404, error_code="NOT_FOUND")

    real_path = resolve_document_file_path(db_doc.file_path, db_doc.filename)
    if real_path and os.path.exists(real_path):
        media_type, _ = mimetypes.guess_type(db_doc.filename or real_path)
        if not media_type:
            ext = os.path.splitext(db_doc.filename or real_path)[1].lower()
            media_type = {
                ".pdf": "application/pdf",
                ".txt": "text/plain; charset=utf-8",
                ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
                ".doc": "application/msword",
            }.get(ext, "application/octet-stream")
        safe_name = (db_doc.filename or os.path.basename(real_path)).replace('"', '')
        return FileResponse(
            path=real_path,
            media_type=media_type,
            headers={"Content-Disposition": f'inline; filename="{safe_name}"'},
        )

    if db_doc.extracted_text:
        safe_name = (db_doc.filename or f"{document_id}.txt").replace('"', '')
        return Response(
            content=db_doc.extracted_text,
            media_type="text/plain; charset=utf-8",
            headers={"Content-Disposition": f'inline; filename="{safe_name}.txt"'},
        )

    raise AppException(message="Document file not found on disk", status_code=404, error_code="FILE_NOT_FOUND")


@router.get("/documents/{document_id}/preview")
def preview_document_readonly(
    document_id: str,
    db: Session = Depends(deps.get_db),
):
    """Render stored PDF pages as read-only PNG images (or read-only text) so browser PDF editing tools are never exposed."""
    db_doc = document.get(db, id=document_id)
    if not db_doc:
        raise AppException(message="Document not found", status_code=404, error_code="NOT_FOUND")

    real_path = resolve_document_file_path(db_doc.file_path, db_doc.filename)
    ext = os.path.splitext(db_doc.filename or real_path or "")[1].lower()

    if real_path and os.path.exists(real_path) and ext == ".pdf":
        pages = []
        pdf_doc = pymupdf.open(real_path)
        try:
            matrix = pymupdf.Matrix(2, 2)
            for page in pdf_doc:
                png_bytes = page.get_pixmap(matrix=matrix).tobytes("png")
                b64 = base64.b64encode(png_bytes).decode("ascii")
                pages.append(f"data:image/png;base64,{b64}")
        finally:
            pdf_doc.close()
        return {
            "document_id": db_doc.id,
            "filename": db_doc.filename,
            "format": "images",
            "page_count": len(pages),
            "pages": pages,
        }

    if real_path and os.path.exists(real_path) and ext == ".txt":
        with open(real_path, "r", encoding="utf-8", errors="replace") as f:
            text_content = f.read()
        return {
            "document_id": db_doc.id,
            "filename": db_doc.filename,
            "format": "text",
            "text": text_content,
        }

    if db_doc.extracted_text:
        return {
            "document_id": db_doc.id,
            "filename": db_doc.filename,
            "format": "text",
            "text": db_doc.extracted_text,
        }

    raise AppException(message="Document preview unavailable", status_code=404, error_code="FILE_NOT_FOUND")


@router.post("/patients/{patient_id}/documents", response_model=StandardResponse[DocumentResponse])
async def upload_patient_document(
    patient_id: str,
    request: Request,
    file: UploadFile = File(...),
    document_type: Optional[DocumentType] = Form(DocumentType.CLINICAL_NOTE),
    uploaded_by: str = Form("HospitalStaff"),
    requirement_id: Optional[str] = Form(None),
    document_date: Optional[str] = Form(None),
    body_part: Optional[str] = Form(None),
    db: Session = Depends(deps.get_db),
    request_id: str = Depends(deps.get_request_id)
):
    from app.crud import patient as patient_crud
    db_patient = patient_crud.get(db, id=patient_id)
    if not db_patient:
        raise AppException(message="Patient not found", status_code=404, error_code="PATIENT_NOT_FOUND")

    ext = os.path.splitext(file.filename)[1].lower()
    if ext not in ALLOWED_EXTENSIONS:
        raise AppException(message="Invalid file type. Allowed: PDF, DOC, DOCX, TXT", status_code=400, error_code="INVALID_FILE_TYPE")

    content = await file.read()
    if not content:
        raise AppException(message="The uploaded file is empty", status_code=400, error_code="EMPTY_FILE")
    if len(content) > MAX_FILE_SIZE:
        raise AppException(message="File size exceeds 10MB limit", status_code=400, error_code="FILE_TOO_LARGE")

    safe_filename = f"{uuid.uuid4()}_{file.filename.replace(' ', '_')}"
    file_path = os.path.join(UPLOAD_DIR, safe_filename)
    os.makedirs(UPLOAD_DIR, exist_ok=True)
    with open(file_path, "wb") as f:
        f.write(content)

    doc_in = DocumentCreate(
        case_id=None,
        patient_id=db_patient.id,
        filename=file.filename,
        file_path=file_path,
        doc_type=document_type,
        uploaded_by=uploaded_by,
        requirement_id=requirement_id,
        document_date=document_date,
        body_part=body_part,
    )
    db_doc = document.create(db, obj_in=doc_in)
    extraction_service.process_document(db, db_doc.id)
    db.refresh(db_doc)

    return StandardResponse(
        success=True,
        message="Patient document uploaded successfully",
        data=DocumentResponse.model_validate(db_doc),
        request_id=request_id
    )


@router.get("/patients/{patient_id}/documents", response_model=StandardResponse[List[DocumentResponse]])
def get_patient_documents(
    patient_id: str,
    request: Request,
    db: Session = Depends(deps.get_db),
    request_id: str = Depends(deps.get_request_id)
):
    from app.models.domain import Document
    docs = db.query(Document).filter(Document.patient_id == patient_id).all()
    return StandardResponse(
        success=True,
        message="Patient documents retrieved successfully",
        data=[DocumentResponse.model_validate(d) for d in docs],
        request_id=request_id
    )
