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
from app.models.domain import Case, Submission, InsurerDecision, AuditLog

# Setup SQLite in-file DB for isolated testing to avoid WinError 32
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
    pat = patient.create(db, obj_in=PatientCreate(first_name="Phase16", last_name="Test", dob="1990-01-01"))
    pay = payer.create(db, obj_in=PayerCreate(name="Aetna"))
    proc = procedure.create(db, obj_in=ProcedureCreate(code="CPT-16", name="Phase16 Proc"))

    c = case.create(db, obj_in=CaseCreate(patient_id=pat.id, payer_id=pay.id, procedure_id=proc.id))
    
    # Create submission
    sub = Submission(
        id="SUB-001",
        case_id=c.id,
        payer_id=pay.id,
        procedure_id=proc.id,
        submission_status="SUBMITTED",
        recipient="test@test.com",
        subject="TEST",
        message_id="sub-msg-123",
        packet_revision=1,
        submitted_by="Tester",
        submitted_at="2026-09-28T00:00:00"
    )
    db.add(sub)
    db.commit()
    
    c_id = c.id
    db.close()
    return c_id

# ---------------------------------------------------------
# Test Cases (as specified in prompt)
# ---------------------------------------------------------

def mock_email(monkeypatch, body: str):
    import app.api.v1.endpoints.insurer_response
    app.api.v1.endpoints.insurer_response.email_service.get_email = lambda msg_id: {
        "subject": "Mock Subject",
        "body": body
    }

def test_1_valid_approved(shared_case, monkeypatch):
    case_id = shared_case
    db = TestingSessionLocal()
    c = db.query(Case).filter(Case.id == case_id).first()
    
    body = f"""
Case-ID: {case_id}
Payer-ID: {c.payer_id}
Procedure-ID: {c.procedure_id}
Decision: APPROVED
Authorization-Number: AUTH-001
Decision-Date: 2026-09-28
    """
    mock_email(monkeypatch, body)
    
    res = client.post(f"/api/v1/cases/{case_id}/insurer-email/process", json={"message_id": "MSG-001"})
    assert res.status_code == 200
    assert res.json()["data"]["status"] == "APPROVED"
    
    # Test 11: GET decision matches
    res_get = client.get(f"/api/v1/cases/{case_id}/insurer-decision")
    assert res_get.status_code == 200
    data = res_get.json()["data"]
    assert data["status"] == "APPROVED"
    assert data["authorization_number"] == "AUTH-001"
    
def test_2_valid_denied(shared_case, monkeypatch):
    case_id = shared_case
    db = TestingSessionLocal()
    c = db.query(Case).filter(Case.id == case_id).first()
    
    body = f"""
Case-ID: {case_id}
Payer-ID: {c.payer_id}
Procedure-ID: {c.procedure_id}
Decision: DENIED
Denial-Code: DEN-002
Denial-Reason: Not medically necessary.
Decision-Date: 2026-09-28
    """
    mock_email(monkeypatch, body)
    
    res = client.post(f"/api/v1/cases/{case_id}/insurer-email/process", json={"message_id": "MSG-002"})
    assert res.status_code == 200
    assert res.json()["data"]["status"] == "DENIED"
    
    res_get = client.get(f"/api/v1/cases/{case_id}/insurer-decision")
    data = res_get.json()["data"]
    assert data["status"] == "DENIED"
    assert data["denial_code"] == "DEN-002"
    assert data["denial_reason"] == "Not medically necessary."

def test_3_case_id_mismatch(shared_case, monkeypatch):
    case_id = shared_case
    body = f"""
Case-ID: WRONG-CASE-ID
Decision: APPROVED
Authorization-Number: AUTH-001
    """
    mock_email(monkeypatch, body)
    res = client.post(f"/api/v1/cases/{case_id}/insurer-email/process", json={"message_id": "MSG-003"})
    assert res.status_code == 200
    assert res.json()["data"]["status"] == "UNRECOGNIZED"
    assert "Case-ID mismatch" in res.json()["data"]["error"]

def test_4_payer_mismatch(shared_case, monkeypatch):
    case_id = shared_case
    db = TestingSessionLocal()
    c = db.query(Case).filter(Case.id == case_id).first()
    
    body = f"""
Case-ID: {case_id}
Payer-ID: WRONG-PAYER
Procedure-ID: {c.procedure_id}
Decision: APPROVED
Authorization-Number: AUTH-001
    """
    mock_email(monkeypatch, body)
    res = client.post(f"/api/v1/cases/{case_id}/insurer-email/process", json={"message_id": "MSG-004"})
    assert res.status_code == 200
    assert res.json()["data"]["status"] == "UNRECOGNIZED"
    assert "Payer mismatch" in res.json()["data"]["error"]

def test_5_procedure_mismatch(shared_case, monkeypatch):
    case_id = shared_case
    db = TestingSessionLocal()
    c = db.query(Case).filter(Case.id == case_id).first()
    
    body = f"""
Case-ID: {case_id}
Payer-ID: {c.payer_id}
Procedure-ID: WRONG-PROC
Decision: APPROVED
Authorization-Number: AUTH-001
    """
    mock_email(monkeypatch, body)
    res = client.post(f"/api/v1/cases/{case_id}/insurer-email/process", json={"message_id": "MSG-005"})
    assert res.status_code == 200
    assert res.json()["data"]["status"] == "UNRECOGNIZED"
    assert "Procedure mismatch" in res.json()["data"]["error"]

def test_7_idempotency(shared_case, monkeypatch):
    # Already processed MSG-001 in test 1
    case_id = shared_case
    res = client.post(f"/api/v1/cases/{case_id}/insurer-email/process", json={"message_id": "MSG-001"})
    assert res.status_code == 200
    assert res.json()["message"] == "Email already processed"
    assert res.json()["data"]["status"] == "APPROVED"

def test_8_malformed(shared_case, monkeypatch):
    case_id = shared_case
    body = "Just some random text without key value pairs."
    mock_email(monkeypatch, body)
    res = client.post(f"/api/v1/cases/{case_id}/insurer-email/process", json={"message_id": "MSG-008"})
    assert res.status_code == 200
    assert res.json()["data"]["status"] == "UNRECOGNIZED"
    assert "Unknown decision" in res.json()["data"]["error"]

def test_12_audit_events(shared_case):
    db = TestingSessionLocal()
    logs = db.query(AuditLog).filter(AuditLog.case_id == shared_case).all()
    actions = [log.action for log in logs]
    
    assert "INSURER_EMAIL_RECEIVED" in actions
    assert "INSURER_EMAIL_PARSED" in actions
    assert "INSURER_DECISION_APPROVED" in actions
    assert "INSURER_DECISION_DENIED" in actions
    assert "INSURER_EMAIL_UNRECOGNIZED" in actions
    assert "INSURER_EMAIL_DUPLICATE" in actions
