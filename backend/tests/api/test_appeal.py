import pytest
import os
import tempfile
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
import json

from app.main import app
from app.api.deps import get_db
from app.db.base_class import Base
from app.crud import patient, payer, procedure, case
from app.schemas.domain import PatientCreate, PayerCreate, ProcedureCreate, CaseCreate
from app.models.domain import Case, InsurerDecision, Appeal, AuditLog

# Setup SQLite in-file DB for isolated testing
test_db_fd, test_db_path = tempfile.mkstemp(suffix=".db")
os.close(test_db_fd)
SQLALCHEMY_DATABASE_URL = f"sqlite:///{test_db_path}"

engine = create_engine(SQLALCHEMY_DATABASE_URL, connect_args={"check_same_thread": False})
TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)

def override_get_db():
    try:
        db = TestingSessionLocal()
        yield db
    finally:
        db.close()

app.dependency_overrides[get_db] = override_get_db
client = TestClient(app)

@pytest.fixture(scope="module", autouse=True)
def setup_teardown():
    Base.metadata.create_all(bind=engine)
    yield
    engine.dispose()
    if os.path.exists(test_db_path):
        try:
            os.remove(test_db_path)
        except:
            pass

@pytest.fixture(scope="module")
def shared_case():
    db = TestingSessionLocal()
    pat = patient.create(db, obj_in=PatientCreate(first_name="Appeal", last_name="Test", dob="1990-01-01"))
    pay = payer.create(db, obj_in=PayerCreate(name="Aetna"))
    proc = procedure.create(db, obj_in=ProcedureCreate(code="CPT-17", name="Appeal Proc"))

    c = case.create(db, obj_in=CaseCreate(patient_id=pat.id, payer_id=pay.id, procedure_id=proc.id))
    c_id = c.id
    db.close()
    return c_id


def test_1_approved_route(shared_case):
    db = TestingSessionLocal()
    # Add APPROVED decision
    dec = InsurerDecision(
        case_id=shared_case,
        email_message_id="msg-appr-1",
        payer_id="Aetna",
        procedure_id="CPT-17",
        decision_status="APPROVED",
        authorization_number="AUTH-999",
        received_at="2026-09-28T00:00:00",
        processed_at="2026-09-28T00:00:00"
    )
    db.add(dec)
    db.commit()
    db.close()

    res = client.post(f"/api/v1/cases/{shared_case}/status-appeal/run")
    assert res.status_code == 200
    assert res.json()["data"]["workflow_status"] == "APPROVED"
    assert res.json()["data"]["appeal_status"] == "NOT_REQUIRED"

def test_2_denied_route(shared_case, monkeypatch):
    db = TestingSessionLocal()
    # Overwrite decision to DENIED
    db.query(InsurerDecision).filter(InsurerDecision.case_id == shared_case).delete()
    
    dec = InsurerDecision(
        case_id=shared_case,
        email_message_id="msg-den-1",
        payer_id="Aetna",
        procedure_id="CPT-17",
        decision_status="DENIED",
        denial_code="MED-1",
        denial_reason="Not documented.",
        received_at="2026-09-28T00:00:00",
        processed_at="2026-09-28T00:00:00"
    )
    db.add(dec)
    db.commit()
    db.close()

    # Mock LLM for Appeal
    from app.agents.status_appeal_agent import AppealAnalysisExtraction, RelatedRequirement
    mock_extr = AppealAnalysisExtraction(
        related_requirements=[RelatedRequirement(requirement_id="REQ-1", description="Doc", status="MISSING")],
        additional_evidence_needed=["Doctor Note"],
        appeal_rationale="Patient needs it."
    )
    import app.agents.status_appeal_agent
    monkeypatch.setattr(app.agents.status_appeal_agent.llm_service, "generate_structured", lambda **kwargs: mock_extr)

    res = client.post(f"/api/v1/cases/{shared_case}/status-appeal/run")
    assert res.status_code == 200
    assert res.json()["data"]["appeal_status"] == "REQUIRES_ADDITIONAL_EVIDENCE"
    
    # Check GET Appeal
    res_get = client.get(f"/api/v1/cases/{shared_case}/appeal")
    assert res_get.status_code == 200
    assert res_get.json()["data"]["denial"]["code"] == "MED-1"
    assert "Patient needs it" in res_get.json()["data"]["draft"]["content"]

def test_3_review_gate(shared_case):
    # Edit
    res_edit = client.post(f"/api/v1/cases/{shared_case}/appeal/review", json={
        "action": "EDIT",
        "reviewer_id": "USER-1",
        "changes": {"content": "Edited appeal content"}
    })
    assert res_edit.status_code == 200
    assert res_edit.json()["data"]["review_status"] == "EDITED"

    res_get = client.get(f"/api/v1/cases/{shared_case}/appeal")
    assert res_get.json()["data"]["draft"]["content"] == "Edited appeal content"

    # Approve
    res_appr = client.post(f"/api/v1/cases/{shared_case}/appeal/review", json={
        "action": "APPROVE",
        "reviewer_id": "USER-1"
    })
    assert res_appr.status_code == 200
    assert res_appr.json()["data"]["appeal_status"] == "APPROVED_FOR_SUBMISSION"

def test_4_submission(shared_case, monkeypatch):
    import app.api.v1.endpoints.appeal
    monkeypatch.setattr(app.api.v1.endpoints.appeal.email_service, "send_email", lambda *a, **kw: "msg-appeal-999")
    
    res = client.post(f"/api/v1/cases/{shared_case}/appeal/submit")
    assert res.status_code == 200
    assert res.json()["data"]["appeal_status"] == "SUBMITTED"
    assert res.json()["data"]["message_id"] == "msg-appeal-999"
