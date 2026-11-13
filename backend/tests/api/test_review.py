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
from app.models.domain import Packet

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
def setup_review_cases():
    db = TestingSessionLocal()
    pat = patient.create(db, obj_in=PatientCreate(first_name="Rev", last_name="Test", dob="1990-01-01"))
    pay = payer.create(db, obj_in=PayerCreate(name="PayerRev"))
    proc = procedure.create(db, obj_in=ProcedureCreate(code="PROC-REV", name="Rev Proc"))
    
    # CASE 1: Valid for Approval
    c1 = case.create(db, obj_in=CaseCreate(patient_id=pat.id, payer_id=pay.id, procedure_id=proc.id))
    db.add(Packet(case_id=c1.id, packet_status="DRAFT_READY", human_review_status="PENDING", workflow_status="WAITING_FOR_HUMAN_REVIEW", packet_json="{\"submission\": {\"test\": 1}}", validation_json="{\"valid\": true}"))
    
    # CASE 2: Invalid (Cannot be approved)
    c2 = case.create(db, obj_in=CaseCreate(patient_id=pat.id, payer_id=pay.id, procedure_id=proc.id))
    db.add(Packet(case_id=c2.id, packet_status="INCOMPLETE", human_review_status="PENDING", workflow_status="WAITING_FOR_HUMAN_REVIEW", validation_json="{\"valid\": false}"))
    
    db.commit()
    
    ids = {"valid": c1.id, "invalid": c2.id}
    db.close()
    yield ids
    
    engine.dispose()
    if os.path.exists(test_db_path):
        os.remove(test_db_path)

def test_review_approve(setup_review_cases):
    case_id = setup_review_cases["valid"]
    res = client.post(f"/api/v1/cases/{case_id}/review", json={
        "decision": "APPROVE",
        "reviewer_id": "dr-smith",
        "comment": "Looks good"
    })
    assert res.status_code == 200
    data = res.json()["data"]
    
    # Test 6, 8: APPROVE changes status
    assert data["human_review_status"] == "APPROVED"
    assert data["workflow_status"] == "READY_FOR_SUBMISSION"

def test_review_reject(setup_review_cases):
    case_id = setup_review_cases["valid"]
    # Re-using the same case just testing endpoint
    res = client.post(f"/api/v1/cases/{case_id}/review", json={
        "decision": "REJECT",
        "reviewer_id": "dr-smith",
        "comment": "Missing things"
    })
    assert res.status_code == 200
    data = res.json()["data"]
    
    # Test 10, 11: REJECT blocks workflow
    assert data["human_review_status"] == "REJECTED"
    assert data["workflow_status"] == "BLOCKED"

def test_review_edit_allowed(setup_review_cases):
    case_id = setup_review_cases["valid"]
    res = client.post(f"/api/v1/cases/{case_id}/review", json={
        "decision": "EDIT",
        "reviewer_id": "dr-smith",
        "changes": {
            "submission": {"test": 2} # Allowed change
        }
    })
    assert res.status_code == 200
    data = res.json()["data"]
    
    # Test 12, 14: Edit increments revision and keeps in review
    assert data["human_review_status"] == "EDITED"
    assert data["packet_revision"] > 1
    assert data["workflow_status"] == "WAITING_FOR_HUMAN_REVIEW"

def test_review_edit_restricted(setup_review_cases):
    case_id = setup_review_cases["valid"]
    res = client.post(f"/api/v1/cases/{case_id}/review", json={
        "decision": "EDIT",
        "reviewer_id": "dr-smith",
        "changes": {
            "payer_id": "HACKED" # Restricted
        }
    })
    # Test 15: restricted fields block edit
    assert res.status_code == 400

def test_review_approve_invalid(setup_review_cases):
    case_id = setup_review_cases["invalid"]
    res = client.post(f"/api/v1/cases/{case_id}/review", json={
        "decision": "APPROVE",
        "reviewer_id": "dr-smith"
    })
    # Test 19: Approval on failed validation is rejected
    assert res.status_code == 400
    assert "cannot be approved" in res.json()["message"]
