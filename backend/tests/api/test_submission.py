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
from app.models.domain import Packet, Submission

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
def setup_sub_cases():
    db = TestingSessionLocal()
    pat = patient.create(db, obj_in=PatientCreate(first_name="Sub", last_name="Test", dob="1990-01-01"))
    pay = payer.create(db, obj_in=PayerCreate(name="PayerSub"))
    proc = procedure.create(db, obj_in=ProcedureCreate(code="PROC-SUB", name="Sub Proc"))
    
    # CASE 1: Approved and Ready
    c1 = case.create(db, obj_in=CaseCreate(patient_id=pat.id, payer_id=pay.id, procedure_id=proc.id))
    db.add(Packet(case_id=c1.id, packet_status="DRAFT_READY", human_review_status="APPROVED", workflow_status="READY_FOR_SUBMISSION", validation_json="{\"valid\": true}"))
    
    # CASE 2: Unapproved (Draft)
    c2 = case.create(db, obj_in=CaseCreate(patient_id=pat.id, payer_id=pay.id, procedure_id=proc.id))
    db.add(Packet(case_id=c2.id, packet_status="DRAFT_READY", human_review_status="PENDING", workflow_status="WAITING_FOR_HUMAN_REVIEW", validation_json="{\"valid\": true}"))
    
    # CASE 3: Rejected
    c3 = case.create(db, obj_in=CaseCreate(patient_id=pat.id, payer_id=pay.id, procedure_id=proc.id))
    db.add(Packet(case_id=c3.id, packet_status="DRAFT_READY", human_review_status="REJECTED", workflow_status="BLOCKED", validation_json="{\"valid\": true}"))
    
    # CASE 4: Edited
    c4 = case.create(db, obj_in=CaseCreate(patient_id=pat.id, payer_id=pay.id, procedure_id=proc.id))
    db.add(Packet(case_id=c4.id, packet_status="DRAFT_READY", human_review_status="EDITED", workflow_status="WAITING_FOR_HUMAN_REVIEW", validation_json="{\"valid\": true}"))
    
    db.commit()
    
    ids = {"ready": c1.id, "unapproved": c2.id, "rejected": c3.id, "edited": c4.id}
    db.close()
    yield ids
    
    engine.dispose()
    if os.path.exists(test_db_path):
        os.remove(test_db_path)

def test_submission_approved_ready(setup_sub_cases, monkeypatch):
    import app.api.v1.endpoints.submission
    # Mock Email Service
    mock_send = MagicMock(return_value="mock-msg-123")
    monkeypatch.setattr(app.api.v1.endpoints.submission.email_service, "send_email", mock_send)
    
    case_id = setup_sub_cases["ready"]
    res = client.post(f"/api/v1/cases/{case_id}/submit", json={"submitted_by": "test-user"})
    
    # Test 1, 5, 6, 7, 8
    assert res.status_code == 200
    data = res.json()["data"]
    assert data["submission_status"] == "SUBMITTED"
    assert "SUB-" in data["submission_id"]
    assert data["message_id"] == "mock-msg-123"
    assert data["workflow_status"] == "SUBMITTED"
    
    # Test 9: Duplicate submission returns existing
    res2 = client.post(f"/api/v1/cases/{case_id}/submit", json={"submitted_by": "test-user"})
    assert res2.status_code == 200
    assert res2.json()["data"]["submission_id"] == data["submission_id"]

def test_submission_unapproved(setup_sub_cases):
    # Test 2
    case_id = setup_sub_cases["unapproved"]
    res = client.post(f"/api/v1/cases/{case_id}/submit", json={"submitted_by": "test-user"})
    assert res.status_code == 400
    assert "must be approved" in res.json()["message"]

def test_submission_rejected(setup_sub_cases):
    # Test 3
    case_id = setup_sub_cases["rejected"]
    res = client.post(f"/api/v1/cases/{case_id}/submit", json={"submitted_by": "test-user"})
    assert res.status_code == 400

def test_submission_edited(setup_sub_cases):
    # Test 4
    case_id = setup_sub_cases["edited"]
    res = client.post(f"/api/v1/cases/{case_id}/submit", json={"submitted_by": "test-user"})
    assert res.status_code == 400

def test_simulator_approve(setup_sub_cases, monkeypatch):
    import app.api.v1.endpoints.simulator
    mock_send = MagicMock()
    monkeypatch.setattr(app.api.v1.endpoints.simulator.email_service, "send_email", mock_send)
    
    # Test 11, 13, 16
    case_id = setup_sub_cases["ready"] # Already submitted in test 1
    res = client.post(f"/api/v1/simulator/cases/{case_id}/approve", json={"authorization_number": "AUTH-123"})
    assert res.status_code == 200
    
    data = res.json()["data"]
    assert data["decision"] == "APPROVED"
    assert data["authorization_number"] == "AUTH-123"
    
    # Verify email was constructed
    mock_send.assert_called_once()
    args, kwargs = mock_send.call_args
    assert "APPROVED" in args[1] # subject
    assert "Authorization-Number: AUTH-123" in args[2] # body

def test_simulator_deny(setup_sub_cases, monkeypatch):
    import app.api.v1.endpoints.simulator
    mock_send = MagicMock()
    monkeypatch.setattr(app.api.v1.endpoints.simulator.email_service, "send_email", mock_send)
    
    # Test 12, 14, 17
    case_id = setup_sub_cases["ready"]
    res = client.post(f"/api/v1/simulator/cases/{case_id}/deny", json={"denial_code": "D-456", "denial_reason": "No Xray"})
    assert res.status_code == 200
    
    data = res.json()["data"]
    assert data["decision"] == "DENIED"
    assert data["denial_code"] == "D-456"
    
    mock_send.assert_called_once()
    args, kwargs = mock_send.call_args
    assert "DENIED" in args[1]
    assert "Denial-Code: D-456" in args[2]

def test_simulator_unsubmitted(setup_sub_cases):
    # Try to approve a case that hasn't been submitted
    case_id = setup_sub_cases["unapproved"]
    res = client.post(f"/api/v1/simulator/cases/{case_id}/approve", json={})
    assert res.status_code == 400
    assert "not been submitted" in res.json()["message"]
