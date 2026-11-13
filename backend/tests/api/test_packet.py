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
from app.models.domain import IntakeResult, PolicyRequirement, EvidenceResult
from app.schemas.packet_schema import PacketAgentExtraction, MedicalNecessityLetter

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
def setup_packet_cases():
    db = TestingSessionLocal()
    pat = patient.create(db, obj_in=PatientCreate(first_name="Pack", last_name="Test", dob="1990-01-01"))
    pay = payer.create(db, obj_in=PayerCreate(name="PayerPack"))
    proc = procedure.create(db, obj_in=ProcedureCreate(code="PROC-PACK", name="Pack Proc"))
    
    # CASE 1: Complete and Valid
    c1 = case.create(db, obj_in=CaseCreate(patient_id=pat.id, payer_id=pay.id, procedure_id=proc.id))
    db.add(IntakeResult(case_id=c1.id, diagnosis_code="D123"))
    db.add(PolicyRequirement(case_id=c1.id, requirements_json=json.dumps([{"requirement_id": "R1", "description": "R1Desc"}])))
    db.add(EvidenceResult(case_id=c1.id, evidence_status="COMPLETE", assessment_json=json.dumps([
        {"requirement_id": "R1", "status": "MET", "evidence": [{"source_id": "DOC-1"}]}
    ]), missing_evidence_json="[]"))
    
    # CASE 2: Incomplete (Missing Evidence)
    c2 = case.create(db, obj_in=CaseCreate(patient_id=pat.id, payer_id=pay.id, procedure_id=proc.id))
    db.add(IntakeResult(case_id=c2.id))
    db.add(PolicyRequirement(case_id=c2.id, requirements_json="[]"))
    db.add(EvidenceResult(case_id=c2.id, evidence_status="INCOMPLETE", assessment_json="[]", missing_evidence_json=json.dumps([
        {"requirement_id": "R2", "description": "Missing stuff"}
    ])))

    db.commit()
    
    ids = {"complete": c1.id, "incomplete": c2.id}
    db.close()
    yield ids
    
    engine.dispose()
    if os.path.exists(test_db_path):
        os.remove(test_db_path)

def test_packet_agent_complete(setup_packet_cases, monkeypatch):
    import app.api.v1.endpoints.packet
    
    def mock_llm(*args, **kwargs):
        return PacketAgentExtraction(
            letter=MedicalNecessityLetter(
                patient_information="Patient x",
                requested_procedure="Proc x",
                diagnosis_clinical_indication="Diag x",
                relevant_clinical_history="Hist x",
                policy_requirement_alignment="Align x",
                medical_necessity_explanation="Nec x",
                warning_label="DRAFT" # Guardrail fixes this
            )
        )
    monkeypatch.setattr(app.api.v1.endpoints.packet.llm_service, "generate_structured", mock_llm)
    
    case_id = setup_packet_cases["complete"]
    res = client.post(f"/api/v1/cases/{case_id}/packet/run")
    assert res.status_code == 200
    data = res.json()["data"]
    
    # Test 13: COMPLETE evidence results in DRAFT_READY
    assert data["packet_status"] == "DRAFT_READY"
    assert data["validation"]["valid"] is True
    
    # Test 10: Letter validation
    letter = data["packet"]["medical_necessity_letter"]
    assert letter["warning_label"] == "DRAFT — REQUIRES HUMAN REVIEW"
    
    # Tests 6, 7, 8: Requirements and source preservation
    assert len(data["packet"]["supporting_documents"]) == 1
    assert data["packet"]["supporting_documents"][0]["document_id"] == "DOC-1"
    assert "R1" in data["packet"]["supporting_documents"][0]["supports_requirements"]

def test_packet_agent_incomplete(setup_packet_cases, monkeypatch):
    import app.api.v1.endpoints.packet
    
    def mock_llm(*args, **kwargs):
        return PacketAgentExtraction(
            letter=MedicalNecessityLetter(
                patient_information="x", requested_procedure="x", diagnosis_clinical_indication="x",
                relevant_clinical_history="x", policy_requirement_alignment="x", medical_necessity_explanation="x"
            )
        )
    monkeypatch.setattr(app.api.v1.endpoints.packet.llm_service, "generate_structured", mock_llm)
    
    case_id = setup_packet_cases["incomplete"]
    res = client.post(f"/api/v1/cases/{case_id}/packet/run")
    assert res.status_code == 200
    data = res.json()["data"]
    
    # Test 14: INCOMPLETE evidence results in an appropriately flagged packet
    assert data["packet_status"] == "INCOMPLETE"
    
    # Test 16: Validation logic warns about missing evidence
    assert len(data["validation"]["warnings"]) > 0
    assert "pieces of evidence are missing" in data["validation"]["warnings"][0]
