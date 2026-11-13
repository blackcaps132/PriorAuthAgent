import pytest
import os
import tempfile
from unittest.mock import MagicMock
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from app.main import app
from app.api.deps import get_db
from app.db.base_class import Base
from app.crud import patient, payer, procedure, case
from app.schemas.domain import PatientCreate, PayerCreate, ProcedureCreate, CaseCreate
from app.models.domain import Document
from app.models.enums import DocumentType, DocumentStatus
from app.schemas.intake_schema import IntakeExtraction

# Dependency injection for test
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
def setup_mock_data():
    db = TestingSessionLocal()
    
    # 1. Base Setup
    pat = patient.create(db, obj_in=PatientCreate(first_name="Mock", last_name="Patient", dob="2000-01-01"))
    pay = payer.create(db, obj_in=PayerCreate(name="HealthFirst"))
    proc = procedure.create(db, obj_in=ProcedureCreate(code="MRI1", name="MRI Knee"))
    mock_case = case.create(db, obj_in=CaseCreate(patient_id=pat.id, payer_id=pay.id, procedure_id=proc.id))
    
    # 2. Perfect Clinical Note
    doc_perfect = Document(
        case_id=mock_case.id,
        patient_id=pat.id,
        file_path="dummy1.txt",
        filename="dummy1.txt",
        doc_type=DocumentType.CLINICAL_NOTE,
        uploaded_by="System",
        status=DocumentStatus.EXTRACTED,
        extracted_text="Patient Mock Patient (2000-01-01) requests MRI Knee. Diagnosis: Knee Pain (M25.561). Symptoms: 3 months of severe pain. Failed 6 weeks of NSAIDs and PT."
    )
    db.add(doc_perfect)
    
    # 3. Patient Mismatch Case
    pat_m = patient.create(db, obj_in=PatientCreate(first_name="Wrong", last_name="Guy", dob="1999-01-01"))
    mock_case_mismatch = case.create(db, obj_in=CaseCreate(patient_id=pat_m.id, payer_id=pay.id, procedure_id=proc.id))
    doc_mismatch = Document(
        case_id=mock_case_mismatch.id,
        patient_id=pat_m.id,
        file_path="dummy2.txt",
        filename="dummy2.txt",
        doc_type=DocumentType.CLINICAL_NOTE,
        uploaded_by="System",
        status=DocumentStatus.EXTRACTED,
        extracted_text="Patient Mock Patient requests MRI Knee." # Wrong patient in text!
    )
    db.add(doc_mismatch)
    
    # 4. Procedure Mismatch Case
    mock_case_proc_mismatch = case.create(db, obj_in=CaseCreate(patient_id=pat.id, payer_id=pay.id, procedure_id=proc.id))
    doc_proc_mismatch = Document(
        case_id=mock_case_proc_mismatch.id,
        patient_id=pat.id,
        file_path="dummy3.txt",
        filename="dummy3.txt",
        doc_type=DocumentType.CLINICAL_NOTE,
        uploaded_by="System",
        status=DocumentStatus.EXTRACTED,
        extracted_text="Patient Mock Patient (2000-01-01) requests CT Chest." # Wrong procedure!
    )
    db.add(doc_proc_mismatch)
    
    # 5. Missing Fields Case
    mock_case_missing = case.create(db, obj_in=CaseCreate(patient_id=pat.id, payer_id=pay.id, procedure_id=proc.id))
    doc_missing = Document(
        case_id=mock_case_missing.id,
        patient_id=pat.id,
        file_path="dummy4.txt",
        filename="dummy4.txt",
        doc_type=DocumentType.CLINICAL_NOTE,
        uploaded_by="System",
        status=DocumentStatus.EXTRACTED,
        extracted_text="Patient Mock Patient requests MRI Knee."
    )
    db.add(doc_missing)
    
    db.commit()
    
    # Extract IDs
    ids = {
        "perfect": mock_case.id,
        "mismatch": mock_case_mismatch.id,
        "proc_mismatch": mock_case_proc_mismatch.id,
        "missing": mock_case_missing.id
    }
    db.close()
    
    yield ids
    
    engine.dispose()
    if os.path.exists(test_db_path):
        os.remove(test_db_path)

def mock_llm_generate(*args, **kwargs):
    prompt = kwargs.get("prompt", "")
    
    if "Wrong Guy" in prompt:
        # Patient mismatch path
        return IntakeExtraction(
            patient_identifiers="Mock Patient",
            procedure_extracted="MRI Knee",
            diagnosis="Knee Pain",
            diagnosis_code="M25.561",
            symptoms=None, duration=None, clinical_findings=None, prior_treatments=None, treatment_response=None, physician_information=None, requested_date=None,
            is_patient_mismatch=True,
            is_procedure_mismatch=False,
            mismatch_details="Note mentions Mock Patient, case is Wrong Guy",
            evidence_quotes={"patient_identifiers": "Patient Mock Patient"}
        )
    elif "CT Chest" in prompt:
        return IntakeExtraction(
            patient_identifiers="Mock Patient",
            procedure_extracted="CT Chest",
            diagnosis="Knee Pain",
            diagnosis_code="M25.561",
            symptoms=None, duration=None, clinical_findings=None, prior_treatments=None, treatment_response=None, physician_information=None, requested_date=None,
            is_patient_mismatch=False,
            is_procedure_mismatch=True,
            mismatch_details="Note requests CT Chest, case is for MRI Knee",
            evidence_quotes={"procedure_extracted": "requests CT Chest"}
        )
    elif "3 months of severe pain" not in prompt: # The missing fields case text doesn't have it
        return IntakeExtraction(
            patient_identifiers="Mock Patient",
            procedure_extracted="MRI Knee",
            diagnosis=None,
            diagnosis_code=None,
            symptoms=None,
            duration=None,
            clinical_findings=None,
            prior_treatments=None,
            treatment_response=None,
            physician_information=None,
            requested_date=None,
            is_patient_mismatch=False,
            is_procedure_mismatch=False,
            mismatch_details=None,
            evidence_quotes={}
        )
    else:
        # Perfect
        return IntakeExtraction(
            patient_identifiers="Mock Patient (2000-01-01)",
            procedure_extracted="MRI Knee",
            diagnosis="Knee Pain",
            diagnosis_code="M25.561",
            symptoms="severe pain",
            duration="3 months",
            clinical_findings="None",
            prior_treatments="NSAIDs and PT for 6 weeks",
            treatment_response="Failed",
            physician_information="Unknown",
            requested_date="Unknown",
            is_patient_mismatch=False,
            is_procedure_mismatch=False,
            mismatch_details=None,
            evidence_quotes={"symptoms": "3 months of severe pain"}
        )


def test_intake_perfect(setup_mock_data, monkeypatch):
    import app.api.v1.endpoints.intake
    monkeypatch.setattr(app.api.v1.endpoints.intake.llm_service, "generate_structured", mock_llm_generate)
    
    case_id = setup_mock_data["perfect"]
    res = client.post(f"/api/v1/cases/{case_id}/intake/run")
    assert res.status_code == 200, res.text
    data = res.json()["data"]
    
    assert data["procedure_extracted"] == "MRI Knee"
    assert data["diagnosis_code"] == "M25.561"
    assert data["is_patient_mismatch"] is False
    assert data["is_procedure_mismatch"] is False

def test_intake_patient_mismatch(setup_mock_data, monkeypatch):
    import app.api.v1.endpoints.intake
    monkeypatch.setattr(app.api.v1.endpoints.intake.llm_service, "generate_structured", mock_llm_generate)
    
    case_id = setup_mock_data["mismatch"]
    res = client.post(f"/api/v1/cases/{case_id}/intake/run")
    assert res.status_code == 200
    data = res.json()["data"]
    
    assert data["is_patient_mismatch"] is True
    assert "Wrong Guy" in data["mismatch_details"]

def test_intake_procedure_mismatch(setup_mock_data, monkeypatch):
    import app.api.v1.endpoints.intake
    monkeypatch.setattr(app.api.v1.endpoints.intake.llm_service, "generate_structured", mock_llm_generate)
    
    case_id = setup_mock_data["proc_mismatch"]
    res = client.post(f"/api/v1/cases/{case_id}/intake/run")
    assert res.status_code == 200
    data = res.json()["data"]
    
    assert data["is_procedure_mismatch"] is True
    assert "CT Chest" in data["mismatch_details"]

def test_intake_missing_fields(setup_mock_data, monkeypatch):
    import app.api.v1.endpoints.intake
    monkeypatch.setattr(app.api.v1.endpoints.intake.llm_service, "generate_structured", mock_llm_generate)
    
    case_id = setup_mock_data["missing"]
    res = client.post(f"/api/v1/cases/{case_id}/intake/run")
    assert res.status_code == 200
    data = res.json()["data"]
    
    assert data["is_patient_mismatch"] is False
    assert data["diagnosis_extracted"] is None
    assert data["symptoms"] is None
