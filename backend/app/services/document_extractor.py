import os
import logging
import json
from typing import Optional, List
from pydantic import BaseModel
from sqlalchemy.orm import Session
from app.models.domain import Document
from app.models.enums import DocumentStatus

# Extraction Libraries
try:
    import pymupdf  # PyMuPDF
except ImportError:  # pragma: no cover - import guard
    pymupdf = None

try:
    import docx
except ImportError:  # pragma: no cover - import guard
    docx = None

logger = logging.getLogger(__name__)

class PageInfo(BaseModel):
    page_number: int
    text: str

class DocumentExtractionResult(BaseModel):
    document_id: str
    extracted_text: str
    extraction_status: str
    extraction_error: Optional[str] = None
    page_information: List[PageInfo] = []

class DocumentExtractionService:
    def __init__(self):
        if not pymupdf or not docx:
            logger.warning("Extraction libraries not fully installed.")

    def process_document(self, db: Session, document_id: str) -> DocumentExtractionResult:
        doc = db.query(Document).filter(Document.id == document_id).first()
        if not doc:
            raise ValueError(f"Document with id {document_id} not found.")

        file_path = doc.file_path
        if not os.path.exists(file_path):
            error_msg = f"Physical file not found at {file_path}"
            return self._handle_failure(db, doc, error_msg)

        ext = os.path.splitext(file_path)[1].lower()

        try:
            if ext == ".pdf":
                result = self._extract_pdf(doc.id, file_path)
            elif ext == ".docx":
                result = self._extract_docx(doc.id, file_path)
            elif ext in (".txt", ".doc"):
                result = self._extract_txt(doc.id, file_path)
            else:
                return self._handle_failure(db, doc, f"Unsupported file extension: {ext}")

            if not result.extracted_text.strip():
                return self._handle_failure(db, doc, "No text could be extracted from the document.")

            # Success Path: Update Document Record
            doc.extracted_text = result.extracted_text
            doc.extraction_metadata = json.dumps([p.model_dump() for p in result.page_information])
            doc.status = DocumentStatus.EXTRACTED
            db.commit()
            
            logger.info(f"Successfully extracted text for document {doc.id}")
            return result

        except Exception as e:
            logger.error(f"Extraction failed for document {doc.id}", exc_info=True)
            return self._handle_failure(db, doc, str(e))

    def _handle_failure(self, db: Session, doc: Document, error_message: str) -> DocumentExtractionResult:
        doc.status = DocumentStatus.EXTRACTION_FAILED
        doc.extraction_metadata = json.dumps({"error": error_message})
        db.commit()
        
        logger.error(f"Document {doc.id} marked as EXTRACTION_FAILED. Error: {error_message}")
        
        return DocumentExtractionResult(
            document_id=doc.id,
            extracted_text="",
            extraction_status=DocumentStatus.EXTRACTION_FAILED.value,
            extraction_error=error_message
        )

    def _extract_pdf(self, doc_id: str, file_path: str) -> DocumentExtractionResult:
        if not pymupdf:
            raise ImportError("PyMuPDF is not installed")
            
        page_info_list = []
        full_text = []
        
        with pymupdf.open(file_path) as reader:
            for i, page in enumerate(reader):
                text = page.get_text() or ""
                page_info_list.append(PageInfo(page_number=i+1, text=text))
                full_text.append(text)
                
        return DocumentExtractionResult(
            document_id=doc_id,
            extracted_text="\n\n".join(full_text),
            extraction_status=DocumentStatus.EXTRACTED.value,
            page_information=page_info_list
        )

    def _extract_docx(self, doc_id: str, file_path: str) -> DocumentExtractionResult:
        if not docx:
            raise ImportError("python-docx is not installed")
            
        doc = docx.Document(file_path)
        full_text = "\n".join([para.text for para in doc.paragraphs])
        
        return DocumentExtractionResult(
            document_id=doc_id,
            extracted_text=full_text,
            extraction_status=DocumentStatus.EXTRACTED.value,
            page_information=[PageInfo(page_number=1, text=full_text)] # DOCX parsing doesn't easily yield physical page numbers
        )

    def _extract_txt(self, doc_id: str, file_path: str) -> DocumentExtractionResult:
        with open(file_path, "r", encoding="utf-8", errors="ignore") as f:
            full_text = f.read()
            
        return DocumentExtractionResult(
            document_id=doc_id,
            extracted_text=full_text,
            extraction_status=DocumentStatus.EXTRACTED.value,
            page_information=[PageInfo(page_number=1, text=full_text)]
        )
