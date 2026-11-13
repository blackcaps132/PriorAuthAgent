import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from app.main import app
from app.api.deps import get_db
from app.db.base_class import Base
from app.crud import patient, payer, procedure
from app.schemas.domain import PatientCreate, PayerCreate, ProcedureCreate
import os
import tempfile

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
    
    # Mock Patient
    pat = patient.create(db, obj_in=PatientCreate(first_name="Mock", last_name="Patient", dob="2000-01-01"))
    
    # Mock Payer
    pay = payer.create(db, obj_in=PayerCreate(name="HealthFirst"))
    
    # Mock Procedure
    proc = procedure.create(db, obj_in=ProcedureCreate(code="0001", name="Test Procedure"))
    
    # Create fake policy file for validation check
    policy_dir = os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(__file__))), "data", "policies")
    os.makedirs(policy_dir, exist_ok=True)
    fake_policy = os.path.join(policy_dir, f"{pay.id}_HealthFirst.md")
    with open(fake_policy, "w") as f:
        f.write("# Mock Policy")
        
    # Extract IDs before closing session to avoid detached instance errors
    pat_id_str = pat.id
    pay_id_str = pay.id
    proc_id_str = proc.id
    
    db.close()
    
    yield {"pat_id": pat_id_str, "pay_id": pay_id_str, "proc_id": proc_id_str, "policy_path": fake_policy}
    
    # Teardown
    if os.path.exists(fake_policy):
        os.remove(fake_policy)
    
    # Also clean up the temporary database file
    engine.dispose()
    if os.path.exists(test_db_path):
        os.remove(test_db_path)

def test_create_case(setup_mock_data):
    response = client.post(
        "/api/v1/cases/",
        json={
            "patient_id": setup_mock_data["pat_id"],
            "payer_id": setup_mock_data["pay_id"],
            "procedure_id": setup_mock_data["proc_id"]
        }
    )
    assert response.status_code == 200, response.text
    data = response.json()
    assert data["success"] is True
    assert data["data"]["patient_id"] == setup_mock_data["pat_id"]
    assert data["data"]["status"] == "DRAFT"
    
def test_create_case_invalid_patient(setup_mock_data):
    response = client.post(
        "/api/v1/cases/",
        json={
            "patient_id": "INVALID",
            "payer_id": setup_mock_data["pay_id"],
            "procedure_id": setup_mock_data["proc_id"]
        }
    )
    assert response.status_code == 404
    assert response.json()["error_code"] == "PATIENT_NOT_FOUND"

def test_create_case_missing_policy(setup_mock_data):
    # Temporarily remove policy file to test validation
    os.remove(setup_mock_data["policy_path"])
    
    response = client.post(
        "/api/v1/cases/",
        json={
            "patient_id": setup_mock_data["pat_id"],
            "payer_id": setup_mock_data["pay_id"],
            "procedure_id": setup_mock_data["proc_id"]
        }
    )
    assert response.status_code == 400
    assert response.json()["error_code"] == "POLICY_NOT_FOUND"
    
    # Put it back just in case
    with open(setup_mock_data["policy_path"], "w") as f:
        f.write("# Mock Policy")
