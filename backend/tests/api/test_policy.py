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
from app.models.domain import IntakeResult, PolicyRequirement
from app.schemas.policy_schema import PolicyAgentExtraction, PolicyRequirementItem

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
def setup_mock_cases():
    db = TestingSessionLocal()
    
    pat = patient.create(db, obj_in=PatientCreate(first_name="Test", last_name="Guy", dob="1990-01-01"))
    pay_a = payer.create(db, obj_in=PayerCreate(name="PayerA"))
    pay_b = payer.create(db, obj_in=PayerCreate(name="PayerB"))
    proc_1 = procedure.create(db, obj_in=ProcedureCreate(code="PROC1", name="Proc 1"))
    proc_2 = procedure.create(db, obj_in=ProcedureCreate(code="PROC2", name="Proc 2"))
    
    # 1. Perfect Case (Payer A, Proc 1)
    case_perf = case.create(db, obj_in=CaseCreate(patient_id=pat.id, payer_id=pay_a.id, procedure_id=proc_1.id))
    intake_perf = IntakeResult(case_id=case_perf.id, procedure_extracted="Proc 1", diagnosis_extracted="Diag", diagnosis_code="D1")
    db.add(intake_perf)
    
    # 2. Uncertain Case (Payer B, Proc 2)
    case_unc = case.create(db, obj_in=CaseCreate(patient_id=pat.id, payer_id=pay_b.id, procedure_id=proc_2.id))
    intake_unc = IntakeResult(case_id=case_unc.id, procedure_extracted="Proc 2", diagnosis_extracted="Diag", diagnosis_code="D2")
    db.add(intake_unc)
    
    # 3. Mismatch Handling Case
    case_err = case.create(db, obj_in=CaseCreate(patient_id=pat.id, payer_id=pay_b.id, procedure_id=proc_1.id))
    intake_err = IntakeResult(case_id=case_err.id, procedure_extracted="Proc 1")
    db.add(intake_err)
    
    db.commit()
    
    ids = {
        "perfect": case_perf.id,
        "uncertain": case_unc.id,
        "error": case_err.id,
        "payer_a": pay_a.id,
        "payer_b": pay_b.id,
        "proc_1": proc_1.id,
        "proc_2": proc_2.id
    }
    db.close()
    
    yield ids
    
    engine.dispose()
    if os.path.exists(test_db_path):
        os.remove(test_db_path)


# Mock ChromaDB
class MockKB:
    def search_policy(self, query, payer_id, procedure_id, top_k=3):
        # TEST 2 & 3: Strict Isolation Verification
        # If Payer A is requested, we strictly only return chunks if it's Payer A
        if payer_id == "PAYER_NOT_FOUND": return []
        
        # We simulate the exact return of ChromaDB where metadata inherently matches
        if "PROC1" in query and "PayerA" in query: # Just a dummy heuristic for tests
            pass 
        
        if procedure_id == "error_trigger":
            return []
            
        return [{
            "text": f"Must have {procedure_id} rules for {payer_id}",
            "metadata": {
                "payer_id": payer_id,
                "procedure_id": procedure_id,
                "policy_document_id": "TEST_DOC",
                "page_number": 1,
                "section": "Sec1",
                "effective_date": "2024"
            }
        }]

def mock_llm_generate(*args, **kwargs):
    prompt = kwargs.get("prompt", "")
    
    # If the evidence is empty, LLM should uncertainty
    if "[]" in prompt or "error_trigger" in prompt:
        return PolicyAgentExtraction(
            policy_status="POLICY_UNCERTAIN",
            policy_requirements=[],
            policy_error="No evidence found."
        )
        
    if "hallucinate" in prompt:
        # LLM tries to return wrong payer (Test 6 rejection)
        return PolicyAgentExtraction(
            policy_status="COMPLETED",
            policy_requirements=[
                PolicyRequirementItem(
                    requirement_id="REQ-1", payer_id="WRONG_PAYER", procedure_id="WRONG_PROC", description="x", requirement_type="OTHER", mandatory=True, evidence_expected="x", source_document="x", source_page=1, source_section="x", effective_date="x"
                )
            ],
            policy_error=None
        )
        
    # Extract payer/proc from prompt for accurate mock return
    payer_id = "PAYERA" if "PAYERA" in prompt else "PAYERB"
    proc_id = "PROC1" if "PROC1" in prompt else "PROC2"
    
    return PolicyAgentExtraction(
        policy_status="COMPLETED",
        policy_requirements=[
            PolicyRequirementItem(
                requirement_id="REQ-1",
                payer_id=kwargs.get("payer_id", "mocked_payer"), # Usually we'd extract from prompt
                procedure_id=kwargs.get("proc_id", "mocked_proc"),
                description="Needs X-Ray",
                requirement_type="IMAGING",
                mandatory=True,
                evidence_expected="X-Ray Image",
                source_document="TEST_DOC",
                source_page=1,
                source_section="Sec1",
                effective_date="2024"
            )
        ],
        policy_error=None
    )


def test_policy_perfect(setup_mock_cases, monkeypatch):
    import app.api.v1.endpoints.policy
    monkeypatch.setattr(app.api.v1.endpoints.policy.policy_kb, "search_policy", MockKB().search_policy)
    
    # Mock LLM dynamically extracting payer from state
    def dynamic_mock(*args, **kwargs):
        return PolicyAgentExtraction(
            policy_status="COMPLETED",
            policy_requirements=[PolicyRequirementItem(
                requirement_id="REQ-1", payer_id=setup_mock_cases["payer_a"], procedure_id=setup_mock_cases["proc_1"], 
                description="Test", requirement_type="OTHER", mandatory=True, evidence_expected="x", source_document="x", source_page=1, source_section="x", effective_date="x"
            )],
            policy_error=None
        )
    monkeypatch.setattr(app.api.v1.endpoints.policy.llm_service, "generate_structured", dynamic_mock)

    case_id = setup_mock_cases["perfect"]
    res = client.post(f"/api/v1/cases/{case_id}/policy/run")
    assert res.status_code == 200, res.text
    
    data = res.json()["data"]
    assert data["policy_status"] == "COMPLETED"
    assert len(data["requirements"]) == 1
    assert data["requirements"][0]["payer_id"] == setup_mock_cases["payer_a"]
    assert data["requirements"][0]["procedure_id"] == setup_mock_cases["proc_1"]
    
    # Test 4: Preserves evidence
    assert len(data["evidence"]) == 1
    assert data["evidence"][0]["source_document"] == "TEST_DOC"


def test_policy_uncertain_and_review(setup_mock_cases, monkeypatch):
    import app.api.v1.endpoints.policy
    
    # Force uncertain response
    def uncertain_mock(*args, **kwargs):
        return PolicyAgentExtraction(policy_status="POLICY_UNCERTAIN", policy_requirements=[], policy_error="Confusing.")
    monkeypatch.setattr(app.api.v1.endpoints.policy.llm_service, "generate_structured", uncertain_mock)
    monkeypatch.setattr(app.api.v1.endpoints.policy.policy_kb, "search_policy", MockKB().search_policy)

    case_id = setup_mock_cases["uncertain"]
    res = client.post(f"/api/v1/cases/{case_id}/policy/run")
    assert res.json()["data"]["policy_status"] == "POLICY_UNCERTAIN"
    
    # TEST 12: Human APPROVE
    rev_res = client.post(f"/api/v1/cases/{case_id}/policy/review", json={"decision": "APPROVE", "reviewer_id": "Human1"})
    assert rev_res.status_code == 200
    assert rev_res.json()["data"]["policy_status"] == "COMPLETED"


def test_policy_reject_unsupported(setup_mock_cases, monkeypatch):
    import app.api.v1.endpoints.policy
    
    # Force hallucinated payer_id in LLM return (TEST 6: Reject unsupported)
    def hall_mock(*args, **kwargs):
        return PolicyAgentExtraction(
            policy_status="COMPLETED",
            policy_requirements=[PolicyRequirementItem(
                requirement_id="REQ-1", payer_id="FAKE_PAYER", procedure_id="FAKE_PROC", 
                description="Test", requirement_type="OTHER", mandatory=True, evidence_expected="x", source_document="x", source_page=1, source_section="x", effective_date="x"
            )],
            policy_error=None
        )
    monkeypatch.setattr(app.api.v1.endpoints.policy.llm_service, "generate_structured", hall_mock)
    monkeypatch.setattr(app.api.v1.endpoints.policy.policy_kb, "search_policy", MockKB().search_policy)

    case_id = setup_mock_cases["error"]
    res = client.post(f"/api/v1/cases/{case_id}/policy/run")
    assert res.status_code == 200
    
    # The requirement should be filtered out by post-validation guardrail because payer_id didn't match case's payer_id
    data = res.json()["data"]
    assert len(data["requirements"]) == 0
