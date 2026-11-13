import pytest
import os
import tempfile
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from app.main import app
from app.api.deps import get_db
from app.db.base_class import Base
from app.crud import patient, payer, procedure, case
from app.schemas.domain import PatientCreate, PayerCreate, ProcedureCreate, CaseCreate
from app.models.enums import DocumentType

test_db_fd, test_db_path = tempfile.mkstemp(suffix=".db")
os.close(test_db_fd)
SQLALCHEMY_DATABASE_URL = f"sqlite:///{test_db_path}"
engine = create_engine(SQLALCHEMY_DATABASE_URL, connect_args={"check_same_thread": False})
TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)

Base.metadata.create_all(bind=engine)

def override_get_db():
    try:
        db = TestingSessionLocal()
        yield db
    finally:
        db.close()

app.dependency_overrides[get_db] = override_get_db
client = TestClient(app)

@pytest.fixture(scope="module")
def setup_mock_case():
    db = TestingSessionLocal()
    pat = patient.create(db, obj_in=PatientCreate(first_name="Mock", last_name="Patient", dob="2000-01-01"))
    pay = payer.create(db, obj_in=PayerCreate(name="HealthFirst"))
    proc = procedure.create(db, obj_in=ProcedureCreate(code="0001", name="Test Procedure"))
    mock_case = case.create(db, obj_in=CaseCreate(patient_id=pat.id, payer_id=pay.id, procedure_id=proc.id))
    
    case_id_str = mock_case.id
    db.close()
    
    yield {"case_id": case_id_str}
    
    engine.dispose()
    if os.path.exists(test_db_path):
        os.remove(test_db_path)

def test_upload_document(setup_mock_case):
    case_id = setup_mock_case["case_id"]
    
    # Create a dummy file
    file_content = b"Test clinical note content"
    files = {"file": ("test_note.txt", file_content, "text/plain")}
    data = {
        "document_type": DocumentType.CLINICAL_NOTE.value,
        "uploaded_by": "Dr. Smith"
    }
    
    response = client.post(
        f"/api/v1/cases/{case_id}/documents",
        files=files,
        data=data
    )
    
    assert response.status_code == 200, response.text
    resp_data = response.json()
    assert resp_data["success"] is True
    assert resp_data["data"]["filename"] == "test_note.txt"
    assert resp_data["data"]["doc_type"] == DocumentType.CLINICAL_NOTE.value
    assert resp_data["data"]["uploaded_by"] == "Dr. Smith"

def test_upload_document_invalid_extension(setup_mock_case):
    case_id = setup_mock_case["case_id"]
    file_content = b"Some content"
    files = {"file": ("test.exe", file_content, "application/octet-stream")}
    data = {"document_type": DocumentType.OTHER.value}
    
    response = client.post(f"/api/v1/cases/{case_id}/documents", files=files, data=data)
    assert response.status_code == 400
    assert response.json()["error_code"] == "INVALID_FILE_TYPE"

def test_get_case_documents(setup_mock_case):
    case_id = setup_mock_case["case_id"]
    response = client.get(f"/api/v1/cases/{case_id}/documents")
    assert response.status_code == 200
    resp_data = response.json()
    assert resp_data["success"] is True
    assert len(resp_data["data"]) >= 1
    assert resp_data["data"][0]["case_id"] == case_id
