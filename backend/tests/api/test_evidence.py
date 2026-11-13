import pytest
import os
import tempfile
import json
from unittest.mock import MagicMock
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from app.main import app
from app.api.deps import get_db
from app.db.base_class import Base
from app.crud import patient, payer, procedure, case
from app.schemas.domain import PatientCreate, PayerCreate, ProcedureCreate, CaseCreate
from app.models.domain import IntakeResult, PolicyRequirement, Document
from app.models.enums import DocumentType, DocumentStatus
from app.schemas.evidence_schema import EvidenceAgentExtraction, RequirementAssessment, EvidenceSourceItem

# DB Override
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
def setup_evidence_cases():
    db = TestingSessionLocal()
    pat = patient.create(db, obj_in=PatientCreate(first_name="Ev", last_name="Test", dob="1990-01-01"))
    pay = payer.create(db, obj_in=PayerCreate(name="PayerEv"))
    proc = procedure.create(db, obj_in=ProcedureCreate(code="PROC-EV", name="Ev Proc"))
    
    # CASE 1: Perfect complete match
    c1 = case.create(db, obj_in=CaseCreate(patient_id=pat.id, payer_id=pay.id, procedure_id=proc.id))
    db.add(IntakeResult(case_id=c1.id))
    db.add(PolicyRequirement(case_id=c1.id, requirements_json=json.dumps([
        {"requirement_id": "REQ-1", "description": "Needs MRI", "mandatory": True, "source_document": "Policy.pdf"}
    ])))
    db.add(Document(id="DOC-1", case_id=c1.id, patient_id=pat.id, file_path="x", filename="note.txt", doc_type=DocumentType.CLINICAL_NOTE, uploaded_by="Test", status=DocumentStatus.EXTRACTED, extracted_text="Patient needs MRI."))
    
    # CASE 2: Missing mandatory (INCOMPLETE)
    c2 = case.create(db, obj_in=CaseCreate(patient_id=pat.id, payer_id=pay.id, procedure_id=proc.id))
    db.add(IntakeResult(case_id=c2.id))
    db.add(PolicyRequirement(case_id=c2.id, requirements_json=json.dumps([
        {"requirement_id": "REQ-2", "description": "Needs Xray", "mandatory": True, "source_document": "Policy.pdf"}
    ])))
    db.add(Document(id="DOC-2", case_id=c2.id, patient_id=pat.id, file_path="x", filename="note.txt", doc_type=DocumentType.CLINICAL_NOTE, uploaded_by="Test", status=DocumentStatus.EXTRACTED, extracted_text="No mention of Xray."))
    
    # CASE 3: Unclear (REVIEW_REQUIRED) + Hallucination Check
    c3 = case.create(db, obj_in=CaseCreate(patient_id=pat.id, payer_id=pay.id, procedure_id=proc.id))
    db.add(IntakeResult(case_id=c3.id))
    db.add(PolicyRequirement(case_id=c3.id, requirements_json=json.dumps([
        {"requirement_id": "REQ-3", "description": "Maybe CT", "mandatory": True, "source_document": "Policy.pdf"}
    ])))
    db.add(Document(id="DOC-3", case_id=c3.id, patient_id=pat.id, file_path="x", filename="note.txt", doc_type=DocumentType.CLINICAL_NOTE, uploaded_by="Test", status=DocumentStatus.EXTRACTED, extracted_text="Patient might need CT."))
    
    db.commit()
    
    ids = {"complete": c1.id, "incomplete": c2.id, "review": c3.id}
    db.close()
    yield ids
    
    engine.dispose()
    if os.path.exists(test_db_path):
        os.remove(test_db_path)

def test_evidence_agent_complete(setup_evidence_cases, monkeypatch):
    import app.api.v1.endpoints.evidence
    
    def mock_llm(*args, **kwargs):
        return EvidenceAgentExtraction(
            assessments=[RequirementAssessment(
                requirement_id="REQ-1", requirement_description="Needs MRI", status="MET", evidence_found=True,
                evidence=[EvidenceSourceItem(evidence_id="1", quote="Needs MRI", source_type="CLINICAL_NOTE", source_id="DOC-1", source_date="2024")],
                reason="Found", confidence="HIGH"
            )]
        )
    monkeypatch.setattr(app.api.v1.endpoints.evidence.llm_service, "generate_structured", mock_llm)
    
    case_id = setup_evidence_cases["complete"]
    res = client.post(f"/api/v1/cases/{case_id}/evidence/run")
    assert res.status_code == 200
    data = res.json()["data"]
    
    assert data["evidence_status"] == "COMPLETE"
    assert len(data["assessment"]) == 1
    assert data["assessment"][0]["assessment"]["status"] == "MET"
    assert data["assessment"][0]["policy"]["source_document"] == "Policy.pdf" # Test 12 linked

def test_evidence_agent_incomplete(setup_evidence_cases, monkeypatch):
    import app.api.v1.endpoints.evidence
    
    def mock_llm(*args, **kwargs):
        return EvidenceAgentExtraction(
            assessments=[RequirementAssessment(
                requirement_id="REQ-2", requirement_description="Needs Xray", status="MISSING", evidence_found=False,
                evidence=[], reason="Not Found", confidence="HIGH"
            )]
        )
    monkeypatch.setattr(app.api.v1.endpoints.evidence.llm_service, "generate_structured", mock_llm)
    
    case_id = setup_evidence_cases["incomplete"]
    res = client.post(f"/api/v1/cases/{case_id}/evidence/run")
    assert res.status_code == 200
    data = res.json()["data"]
    
    assert data["evidence_status"] == "INCOMPLETE" # Test 10 hierarchy (Missing Mandatory)
    assert len(data["missing_evidence"]) == 1
    assert data["missing_evidence"][0]["requirement_id"] == "REQ-2"

def test_evidence_agent_hallucination_guardrail(setup_evidence_cases, monkeypatch):
    import app.api.v1.endpoints.evidence
    
    def mock_llm(*args, **kwargs):
        return EvidenceAgentExtraction(
            assessments=[
                # Valid Requirement, but hallucinated source_id
                RequirementAssessment(
                    requirement_id="REQ-3", requirement_description="Maybe CT", status="MET", evidence_found=True,
                    evidence=[EvidenceSourceItem(evidence_id="1", quote="Needs CT", source_type="CLINICAL_NOTE", source_id="FAKE-DOC", source_date="2024")],
                    reason="Found in fake doc", confidence="HIGH"
                ),
                # Invalid Requirement hallucinated by LLM
                RequirementAssessment(
                    requirement_id="REQ-FAKE", requirement_description="Fake", status="MET", evidence_found=True,
                    evidence=[], reason="Fake", confidence="LOW"
                )
            ]
        )
    monkeypatch.setattr(app.api.v1.endpoints.evidence.llm_service, "generate_structured", mock_llm)
    
    case_id = setup_evidence_cases["review"]
    res = client.post(f"/api/v1/cases/{case_id}/evidence/run")
    assert res.status_code == 200
    data = res.json()["data"]
    
    # 1. Invalid requirement (REQ-FAKE) should be completely stripped
    assert len(data["assessment"]) == 1 
    assert data["assessment"][0]["requirement_id"] == "REQ-3"
    
    # 2. Valid requirement had a fake source ID, so the evidence should be stripped
    assert len(data["assessment"][0]["assessment"]["evidence"]) == 0
    
    # 3. Because evidence was stripped, the status should downgrade from MET to UNCLEAR
    assert data["assessment"][0]["assessment"]["status"] == "UNCLEAR"
    
    # 4. Which correctly triggers REVIEW_REQUIRED overall
    assert data["evidence_status"] == "REVIEW_REQUIRED"
