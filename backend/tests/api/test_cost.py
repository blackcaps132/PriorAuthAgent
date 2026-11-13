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
from app.models.domain import Case, InsurerDecision, CostEstimate, CostEstimateRevision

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
    pat = patient.create(db, obj_in=PatientCreate(first_name="Cost", last_name="Test", dob="1990-01-01"))
    pay = payer.create(db, obj_in=PayerCreate(name="Aetna"))
    proc = procedure.create(db, obj_in=ProcedureCreate(code="CPT-18", name="Cost Proc"))

    c = case.create(db, obj_in=CaseCreate(patient_id=pat.id, payer_id=pay.id, procedure_id=proc.id))
    c_id = c.id
    db.close()
    return c_id

# ----------------- TESTS -----------------

def test_3_pending_decision(shared_case):
    # No decision yet
    res = client.post(f"/api/v1/cases/{shared_case}/cost/run", json={"inputs": {}})
    assert res.status_code == 200
    assert res.json()["data"]["cost_status"] == "NOT_ELIGIBLE"

def test_2_denied_case(shared_case):
    db = TestingSessionLocal()
    dec = InsurerDecision(
        case_id=shared_case,
        email_message_id="msg-denied-18",
        payer_id="Aetna",
        procedure_id="CPT-18",
        decision_status="DENIED",
        received_at="2026-09-28T00:00:00",
        processed_at="2026-09-28T00:00:00"
    )
    db.add(dec)
    db.commit()
    db.close()

    res = client.post(f"/api/v1/cases/{shared_case}/cost/run", json={"inputs": {}})
    assert res.json()["data"]["cost_status"] == "NOT_ELIGIBLE"

def test_1_approved_case_ready(shared_case):
    db = TestingSessionLocal()
    db.query(InsurerDecision).filter(InsurerDecision.case_id == shared_case).delete()
    dec = InsurerDecision(
        case_id=shared_case,
        email_message_id="msg-appr-18",
        payer_id="Aetna",
        procedure_id="CPT-18",
        decision_status="APPROVED",
        authorization_number="AUTH-18",
        received_at="2026-09-28T00:00:00",
        processed_at="2026-09-28T00:00:00"
    )
    db.add(dec)
    db.commit()
    db.close()

    inputs = {
        "allowed_amount": 2000,
        "deductible_remaining": 500,
        "copay": 50,
        "coinsurance_rate": 0.20,
        "out_of_pocket_max": 3000,
        "in_network": True
    }
    res = client.post(f"/api/v1/cases/{shared_case}/cost/run", json={"inputs": inputs})
    assert res.json()["data"]["cost_status"] == "ESTIMATE_READY"
    # Deductible: 500
    # Remaining: 1500
    # Coinsurance: 300
    # Copay: 50
    # Total: 850
    assert res.json()["data"]["estimate"]["patient_responsibility"] == 850

def test_4_missing_allowed_amount(shared_case):
    inputs = {
        "deductible_remaining": 500,
        "copay": 50,
        "coinsurance_rate": 0.20,
        "out_of_pocket_max": 3000,
        "in_network": True
    }
    res = client.post(f"/api/v1/cases/{shared_case}/cost/run", json={"inputs": inputs})
    assert res.json()["data"]["cost_status"] == "ESTIMATE_UNAVAILABLE"
    assert "allowed_amount" in res.json()["data"]["missing_inputs"]

def test_5_missing_deductible(shared_case):
    inputs = {
        "allowed_amount": 2000,
        "copay": 50,
        "coinsurance_rate": 0.20,
        "out_of_pocket_max": 3000,
        "in_network": True
    }
    res = client.post(f"/api/v1/cases/{shared_case}/cost/run", json={"inputs": inputs})
    assert res.json()["data"]["cost_status"] == "ESTIMATE_UNAVAILABLE"
    assert "deductible_remaining" in res.json()["data"]["missing_inputs"]

def test_6_negative_value(shared_case):
    inputs = {
        "allowed_amount": -2000,
        "deductible_remaining": 500,
        "copay": 50,
        "coinsurance_rate": 0.20,
        "out_of_pocket_max": 3000,
        "in_network": True
    }
    res = client.post(f"/api/v1/cases/{shared_case}/cost/run", json={"inputs": inputs})
    assert res.json()["data"]["cost_status"] == "VALIDATION_ERROR"
    assert "negative" in res.json()["data"]["error"]

def test_7_invalid_coinsurance(shared_case):
    inputs = {
        "allowed_amount": 2000,
        "deductible_remaining": 500,
        "copay": 50,
        "coinsurance_rate": 1.20,
        "out_of_pocket_max": 3000,
        "in_network": True
    }
    res = client.post(f"/api/v1/cases/{shared_case}/cost/run", json={"inputs": inputs})
    assert res.json()["data"]["cost_status"] == "VALIDATION_ERROR"
    assert "between 0 and 1" in res.json()["data"]["error"]

def test_8_oop_maximum(shared_case):
    inputs = {
        "allowed_amount": 20000,
        "deductible_remaining": 500,
        "copay": 50,
        "coinsurance_rate": 0.20,
        "out_of_pocket_max": 1000, # Very low OOP max
        "in_network": True
    }
    res = client.post(f"/api/v1/cases/{shared_case}/cost/run", json={"inputs": inputs})
    assert res.json()["data"]["cost_status"] == "ESTIMATE_READY"
    # Deductible: 500. Remainder: 19500. Coinsurance: 3900. Copay: 50.
    # Total raw = 4450. Capped at 1000.
    assert res.json()["data"]["estimate"]["patient_responsibility"] == 1000

def test_9_human_approves(shared_case):
    res = client.post(f"/api/v1/cases/{shared_case}/cost/review", json={
        "action": "APPROVE",
        "reviewer_id": "USER-1"
    })
    assert res.json()["data"]["review_status"] == "APPROVED"
    assert res.json()["data"]["workflow_status"] == "COMPLETED"

def test_10_human_rejects(shared_case):
    # Reset to ready state
    inputs = {
        "allowed_amount": 2000,
        "deductible_remaining": 500,
        "copay": 50,
        "coinsurance_rate": 0.20,
        "out_of_pocket_max": 3000,
        "in_network": True
    }
    client.post(f"/api/v1/cases/{shared_case}/cost/run", json={"inputs": inputs})
    
    res = client.post(f"/api/v1/cases/{shared_case}/cost/review", json={
        "action": "REJECT",
        "reviewer_id": "USER-1"
    })
    assert res.json()["data"]["review_status"] == "REJECTED"
    assert res.json()["data"]["workflow_status"] == "BLOCKED"

def test_11_human_edits(shared_case):
    # Reset
    inputs = {
        "allowed_amount": 2000,
        "deductible_remaining": 500,
        "copay": 50,
        "coinsurance_rate": 0.20,
        "out_of_pocket_max": 3000,
        "in_network": True
    }
    client.post(f"/api/v1/cases/{shared_case}/cost/run", json={"inputs": inputs})
    
    res = client.post(f"/api/v1/cases/{shared_case}/cost/review", json={
        "action": "EDIT",
        "reviewer_id": "USER-1",
        "changes": {"copay": 100}
    })
    assert res.json()["data"]["review_status"] == "EDITED"
    assert res.json()["data"]["workflow_status"] == "REVIEW_REQUIRED"
    
    # Check updated estimate (Deductible 500 + coinsurance 300 + new copay 100 = 900)
    res_get = client.get(f"/api/v1/cases/{shared_case}/cost")
    assert res_get.json()["data"]["estimate"]["patient_responsibility"] == 900
    
    # Check revision history via DB
    db = TestingSessionLocal()
    revs = db.query(CostEstimateRevision).filter(CostEstimateRevision.case_id == shared_case).all()
    assert len(revs) >= 1
    db.close()

def test_13_react_contract(shared_case):
    res = client.get(f"/api/v1/cases/{shared_case}/cost")
    data = res.json()["data"]
    assert "status" in data
    assert "authorization" in data
    assert "cost_estimate" in data
    assert "estimate" in data
    assert "review" in data
    assert "disclaimer" in data
    assert "Estimate — not a bill" in data["disclaimer"]
