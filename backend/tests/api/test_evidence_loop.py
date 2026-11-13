import pytest
import os
import tempfile
import json
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from app.main import app
from app.api.deps import get_db
from app.db.base_class import Base
from app.crud import patient, payer, procedure, case, document
from app.schemas.domain import PatientCreate, PayerCreate, ProcedureCreate, CaseCreate
from app.models.domain import Case, IntakeResult, PolicyRequirement, Document, EvidenceResult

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
def setup_loop_case():
    db = TestingSessionLocal()
    pat = patient.create(db, obj_in=PatientCreate(first_name="Loop", last_name="Test", dob="1990-01-01"))
    pay = payer.create(db, obj_in=PayerCreate(name="PayerLoop"))
    proc = procedure.create(db, obj_in=ProcedureCreate(code="PROC-LOOP", name="Loop Proc"))
    
    c = case.create(db, obj_in=CaseCreate(patient_id=pat.id, payer_id=pay.id, procedure_id=proc.id))
    
    # 1. Intake
    db.add(IntakeResult(case_id=c.id, diagnosis_extracted="knee pain"))
    
    # 2. Policy Requirements
    policy = [
        {"requirement_id": "REQ-001", "description": "Documented knee pain", "mandatory": True},
        {"requirement_id": "REQ-002", "description": "Conservative treatment attempted", "mandatory": True}
    ]
    db.add(PolicyRequirement(case_id=c.id, requirements_json=json.dumps(policy)))
    db.commit()
    
    case_id = c.id
    db.close()
    
    yield case_id
    
    engine.dispose()
    if os.path.exists(test_db_path):
        os.remove(test_db_path)


def test_1_all_requirements_met(setup_loop_case, monkeypatch):
    case_id = setup_loop_case
    db = TestingSessionLocal()
    c = db.query(Case).filter(Case.id == case_id).first()
    # Add a document that covers both
    doc = document.create(db, obj_in={"case_id": case_id, "patient_id": c.patient_id, "filename": "doc1.pdf", "file_path": "mock/path.pdf", "doc_type": "CLINICAL_NOTE", "uploaded_by": "test"})
    doc.extracted_text = "Patient has knee pain. Tried PT for 6 weeks."
    db.commit()
    doc_id = doc.id
    db.close()

    # Mock the LLM to return MET for both
    from app.schemas.evidence_schema import EvidenceAgentExtraction, RequirementAssessment, EvidenceSourceItem
    mock_extraction = EvidenceAgentExtraction(assessments=[
        RequirementAssessment(requirement_id="REQ-001", requirement_description="Documented knee pain", status="MET", evidence_found=True, confidence="HIGH", reason="Found pain", evidence=[EvidenceSourceItem(evidence_id="1", quote="knee pain", source_type="Note", source_id=doc_id, source_date="None")]),
        RequirementAssessment(requirement_id="REQ-002", requirement_description="Conservative treatment", status="MET", evidence_found=True, confidence="HIGH", reason="Found PT", evidence=[EvidenceSourceItem(evidence_id="2", quote="Tried PT", source_type="Note", source_id=doc_id, source_date="None")])
    ])
    
    import app.api.v1.endpoints.evidence
    monkeypatch.setattr(app.api.v1.endpoints.evidence.llm_service, "generate_structured", lambda **kwargs: mock_extraction)
    
    res = client.post(f"/api/v1/cases/{case_id}/evidence/run")
    assert res.status_code == 200
    data = res.json()["data"]
    
    assert data["evidence_status"] == "COMPLETE"
    assert len(data["missing_evidence"]) == 0
    assert data["evidence_revision"] == 1


def test_2_missing_evidence(setup_loop_case, monkeypatch):
    case_id = setup_loop_case
    db = TestingSessionLocal()
    c = db.query(Case).filter(Case.id == case_id).first()
    # Clear old documents, add one that only covers REQ-001
    db.query(Document).filter(Document.case_id == case_id).delete()
    db.query(EvidenceResult).filter(EvidenceResult.case_id == case_id).delete()
    doc = document.create(db, obj_in={"case_id": case_id, "patient_id": c.patient_id, "filename": "doc2.pdf", "file_path": "mock/path2.pdf", "doc_type": "CLINICAL_NOTE", "uploaded_by": "test"})
    doc.extracted_text = "Patient has knee pain."
    db.commit()
    doc_id = doc.id
    db.close()

    # Mock LLM returning 1 MET, 1 MISSING
    from app.schemas.evidence_schema import EvidenceAgentExtraction, RequirementAssessment, EvidenceSourceItem
    mock_extraction = EvidenceAgentExtraction(assessments=[
        RequirementAssessment(requirement_id="REQ-001", requirement_description="Documented knee pain", status="MET", evidence_found=True, confidence="HIGH", reason="Found pain", evidence=[EvidenceSourceItem(evidence_id="1", quote="knee pain", source_type="Note", source_id=doc_id, source_date="None")]),
        RequirementAssessment(requirement_id="REQ-002", requirement_description="Conservative treatment", status="MISSING", evidence_found=False, confidence="HIGH", reason="No PT mentioned", evidence=[])
    ])
    import app.api.v1.endpoints.evidence
    monkeypatch.setattr(app.api.v1.endpoints.evidence.llm_service, "generate_structured", lambda **kwargs: mock_extraction)
    
    res = client.post(f"/api/v1/cases/{case_id}/evidence/run")
    assert res.status_code == 200
    data = res.json()["data"]
    
    assert data["evidence_status"] == "INCOMPLETE"
    assert len(data["missing_evidence"]) == 1
    assert data["missing_evidence"][0]["requirement_id"] == "REQ-002"
    assert data["evidence_revision"] == 1


def test_3_upload_missing_document(setup_loop_case, monkeypatch):
    case_id = setup_loop_case
    db = TestingSessionLocal()
    c = db.query(Case).filter(Case.id == case_id).first()
    
    # Upload new document
    doc2 = document.create(db, obj_in={"case_id": case_id, "patient_id": c.patient_id, "filename": "doc3.pdf", "file_path": "mock/path3.pdf", "doc_type": "CLINICAL_NOTE", "uploaded_by": "test"})
    doc2.extracted_text = "Tried PT for 6 weeks."
    db.commit()
    doc2_id = doc2.id
    db.close()

    doc1 = db.query(Document).filter(Document.filename == "doc2.pdf").first()
    doc1_id = doc1.id if doc1 else "mock"

    # Mock LLM returning MET for both using different docs
    from app.schemas.evidence_schema import EvidenceAgentExtraction, RequirementAssessment, EvidenceSourceItem
    # In reality doc_id for REQ-001 is from the first doc, doc2_id for REQ-002
    mock_extraction = EvidenceAgentExtraction(assessments=[
        RequirementAssessment(requirement_id="REQ-001", requirement_description="Documented knee pain", status="MET", evidence_found=True, confidence="HIGH", reason="Found pain", evidence=[EvidenceSourceItem(evidence_id="1", quote="knee pain", source_type="Note", source_id=doc1_id, source_date="None")]),
        RequirementAssessment(requirement_id="REQ-002", requirement_description="Conservative treatment", status="MET", evidence_found=True, confidence="HIGH", reason="Found PT", evidence=[EvidenceSourceItem(evidence_id="2", quote="Tried PT", source_type="Note", source_id=doc2_id, source_date="None")])
    ])
    import app.api.v1.endpoints.evidence
    monkeypatch.setattr(app.api.v1.endpoints.evidence.llm_service, "generate_structured", lambda **kwargs: mock_extraction)
    
    res = client.post(f"/api/v1/cases/{case_id}/evidence/run")
    assert res.status_code == 200
    data = res.json()["data"]
    
    assert data["evidence_status"] == "COMPLETE"
    assert data["evidence_revision"] == 2 # Revision incremented!

    # Test 5: Traceability
    reqs = data["requirements"]
    req2 = next(r for r in reqs if r["requirement_id"] == "REQ-002")
    assert req2["evidence"][0]["source_document_id"] == doc2_id


def test_4_new_document_still_does_not_satisfy(setup_loop_case, monkeypatch):
    case_id = setup_loop_case
    db = TestingSessionLocal()
    c = db.query(Case).filter(Case.id == case_id).first()
    # Add unrelated doc
    doc3 = document.create(db, obj_in={"case_id": case_id, "patient_id": c.patient_id, "filename": "doc4.pdf", "file_path": "mock/path4.pdf", "doc_type": "CLINICAL_NOTE", "uploaded_by": "test"})
    doc3.extracted_text = "Patient has a headache."
    db.commit()
    db.close()

    # Mock LLM still returning MISSING for REQ-002
    from app.schemas.evidence_schema import EvidenceAgentExtraction, RequirementAssessment, EvidenceSourceItem
    mock_extraction = EvidenceAgentExtraction(assessments=[
        RequirementAssessment(requirement_id="REQ-001", requirement_description="Documented knee pain", status="MET", evidence_found=True, confidence="HIGH", reason="Found pain", evidence=[EvidenceSourceItem(evidence_id="1", quote="knee pain", source_type="Note", source_id="mock", source_date="None")]),
        RequirementAssessment(requirement_id="REQ-002", requirement_description="Conservative treatment", status="MISSING", evidence_found=False, confidence="HIGH", reason="No PT mentioned", evidence=[])
    ])
    import app.api.v1.endpoints.evidence
    monkeypatch.setattr(app.api.v1.endpoints.evidence.llm_service, "generate_structured", lambda **kwargs: mock_extraction)
    
    res = client.post(f"/api/v1/cases/{case_id}/evidence/run")
    assert res.status_code == 200
    data = res.json()["data"]
    
    assert data["evidence_status"] == "INCOMPLETE"
    assert data["evidence_revision"] == 3
