import pytest
import os
import tempfile
from fpdf import FPDF
from docx import Document as DocxDocument
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from app.db.base_class import Base
from app.models.domain import Document
from app.models.enums import DocumentType, DocumentStatus
from app.services.document_extractor import DocumentExtractionService

@pytest.fixture(scope="module")
def db_session():
    # Setup in-memory DB just for service tests
    engine = create_engine("sqlite:///:memory:", connect_args={"check_same_thread": False})
    TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
    Base.metadata.create_all(bind=engine)
    db = TestingSessionLocal()
    yield db
    db.close()

@pytest.fixture(scope="module")
def synthetic_files():
    temp_dir = tempfile.mkdtemp()
    
    # 1. TXT
    txt_path = os.path.join(temp_dir, "test.txt")
    with open(txt_path, "w") as f:
        f.write("This is a test TXT document.")
        
    # 2. PDF
    pdf_path = os.path.join(temp_dir, "test.pdf")
    pdf = FPDF()
    pdf.add_page()
    pdf.set_font("Arial", size=12)
    pdf.cell(200, 10, txt="This is a test PDF document on page 1.", ln=True)
    pdf.add_page()
    pdf.cell(200, 10, txt="This is page 2.", ln=True)
    pdf.output(pdf_path)
    
    # 3. DOCX
    docx_path = os.path.join(temp_dir, "test.docx")
    doc = DocxDocument()
    doc.add_paragraph("This is a test DOCX document.")
    doc.save(docx_path)
    
    yield {"txt": txt_path, "pdf": pdf_path, "docx": docx_path, "dir": temp_dir}
    
    # Teardown
    os.remove(txt_path)
    os.remove(pdf_path)
    os.remove(docx_path)
    os.rmdir(temp_dir)

def create_mock_db_doc(db, file_path):
    doc = Document(
        case_id="mock_case",
        patient_id="mock_patient",
        file_path=file_path,
        filename=os.path.basename(file_path),
        doc_type=DocumentType.CLINICAL_NOTE,
        uploaded_by="System"
    )
    db.add(doc)
    db.commit()
    db.refresh(doc)
    return doc

def test_extract_txt(db_session, synthetic_files):
    db_doc = create_mock_db_doc(db_session, synthetic_files["txt"])
    service = DocumentExtractionService()
    result = service.process_document(db_session, db_doc.id)
    
    assert result.extraction_status == DocumentStatus.EXTRACTED.value
    assert "This is a test TXT document." in result.extracted_text
    
    db_session.refresh(db_doc)
    assert db_doc.status == DocumentStatus.EXTRACTED
    assert db_doc.extracted_text == result.extracted_text

def test_extract_pdf(db_session, synthetic_files):
    db_doc = create_mock_db_doc(db_session, synthetic_files["pdf"])
    service = DocumentExtractionService()
    result = service.process_document(db_session, db_doc.id)
    
    assert result.extraction_status == DocumentStatus.EXTRACTED.value
    assert "page 1" in result.extracted_text
    assert "page 2" in result.extracted_text
    assert len(result.page_information) == 2
    
    db_session.refresh(db_doc)
    assert db_doc.status == DocumentStatus.EXTRACTED

def test_extract_docx(db_session, synthetic_files):
    db_doc = create_mock_db_doc(db_session, synthetic_files["docx"])
    service = DocumentExtractionService()
    result = service.process_document(db_session, db_doc.id)
    
    assert result.extraction_status == DocumentStatus.EXTRACTED.value
    assert "This is a test DOCX document." in result.extracted_text
    
    db_session.refresh(db_doc)
    assert db_doc.status == DocumentStatus.EXTRACTED

def test_extraction_failure(db_session):
    # Non-existent file
    db_doc = create_mock_db_doc(db_session, "/path/to/nowhere.pdf")
    service = DocumentExtractionService()
    result = service.process_document(db_session, db_doc.id)
    
    assert result.extraction_status == DocumentStatus.EXTRACTION_FAILED.value
    assert "Physical file not found" in result.extraction_error
    
    db_session.refresh(db_doc)
    assert db_doc.status == DocumentStatus.EXTRACTION_FAILED
