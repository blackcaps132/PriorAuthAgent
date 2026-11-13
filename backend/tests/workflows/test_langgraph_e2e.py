import pytest
import os
import tempfile
import json
from unittest.mock import MagicMock
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.main import app
from app.api.deps import get_db
from app.db.base_class import Base
from app.crud import patient, payer, procedure, case
from app.schemas.domain import PatientCreate, PayerCreate, ProcedureCreate, CaseCreate
from app.models.domain import Case, InsurerDecision

from app.workflows.graph import app_graph
from langgraph.types import Command
from langgraph.checkpoint.memory import MemorySaver

# For DB isolation
test_db_fd, test_db_path = tempfile.mkstemp(suffix=".db")
os.close(test_db_fd)
SQLALCHEMY_DATABASE_URL = f"sqlite:///{test_db_path}"

engine = create_engine(SQLALCHEMY_DATABASE_URL, connect_args={"check_same_thread": False})
TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)

@pytest.fixture(scope="module", autouse=True)
def setup_teardown():
    Base.metadata.create_all(bind=engine)
    
    # Overwrite the SessionLocal in nodes to use testing session
    import app.workflows.nodes
    app.workflows.nodes.SessionLocal = TestingSessionLocal
    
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
    pat = patient.create(db, obj_in=PatientCreate(first_name="Flow", last_name="Test", dob="1990-01-01"))
    pay = payer.create(db, obj_in=PayerCreate(name="Aetna"))
    proc = procedure.create(db, obj_in=ProcedureCreate(code="FLOW-001", name="Flow Proc"))
    c = case.create(db, obj_in=CaseCreate(patient_id=pat.id, payer_id=pay.id, procedure_id=proc.id))
    c_id = c.id
    db.close()
    return c_id

@pytest.fixture(autouse=True)
def mock_agents(monkeypatch):
    import app.workflows.nodes as nodes
    
    # Mock Intake
    mock_intake_res = MagicMock()
    mock_intake_res.diagnosis_extracted = "Test Diag"
    mock_intake_res.diagnosis_code = "D-1"
    mock_intake_res.procedure_extracted = "Test Proc"
    mock_intake_res.symptoms = []
    mock_intake_res.prior_treatments = []
    mock_intake_res.patient_name = "Test"
    mock_intake_res.payer_id = "Aetna"
    mock_intake_res.procedure_id = "FLOW-001"
    monkeypatch.setattr(nodes.intake_agent, "run", lambda db, cid: mock_intake_res)
    
    # Mock Policy
    def mock_policy_run(state):
        state["policy_status"] = "COMPLETED"
        state["policy_requirements"] = [{"req": 1}]
        state["policy_retrieved_evidence"] = []
        return state
    monkeypatch.setattr(nodes.policy_agent, "run", mock_policy_run)
    
    # Mock Packet
    def mock_packet_run(state):
        state["packet_status"] = "DRAFT_READY"
        state["medical_necessity_letter"] = {"content": "Letter"}
        state["packet_supporting_evidence"] = []
        state["packet_validation"] = []
        return state
    monkeypatch.setattr(nodes.packet_agent, "run", mock_packet_run)
    
    # Mock Status
    def mock_status_run(decision, i, p, e, d):
        if decision.decision_status == "APPROVED":
            return {"appeal_status": "NOT_REQUIRED"}
        else:
            return {"appeal_status": "DRAFT_READY", "draft": {"c": "test"}, "analysis": {}}
    monkeypatch.setattr(nodes.StatusAppealAgent, "process_decision", staticmethod(mock_status_run))
    
    # Mock Cost
    def mock_cost_run(i, c, a):
        return {
            "cost_status": "ESTIMATE_READY", 
            "estimate": {"patient_responsibility": 500},
            "calculation": {}
        }
    monkeypatch.setattr(nodes.CostEstimatorAgent, "calculate_estimate", staticmethod(mock_cost_run))
    
    # Mock Email
    monkeypatch.setattr(nodes.email_service, "send_email", lambda **kw: "MSG-123")


# --- Tests ---

def test_1_happy_path(shared_case, monkeypatch):
    """
    Test 1: Complete happy path.
    Clinical Note -> Intake -> Policy -> Evidence -> Packet -> Human Approve -> Submission -> Insurer Approve -> Cost -> Cost Human Approve -> COMPLETED
    """
    import app.workflows.nodes as nodes
    def mock_evidence_run(state):
        state["evidence_status"] = "COMPLETE" # directly complete
        return state
    monkeypatch.setattr(nodes.evidence_agent, "run", mock_evidence_run)
    
    config = {"configurable": {"thread_id": "test_1_happy"}}
    
    # 1. Start execution
    initial_state = {"case_id": shared_case}
    for event in app_graph.stream(initial_state, config):
        pass
        
    # Stopped at human_evidence_gate so staff can review verified requirements
    assert app_graph.get_state(config).next == ("human_evidence_gate",)
    
    # Staff clicks Send to Packet Agent
    for event in app_graph.stream(Command(resume="RESUME"), config):
        pass
        
    # Stopped at human_packet_review_gate
    assert app_graph.get_state(config).next == ("human_packet_review_gate",)
    
    # Human Approves Packet
    state = app_graph.get_state(config).values
    state["human_review_status"] = "APPROVED"
    app_graph.update_state(config, state)
    for event in app_graph.stream(Command(resume="APPROVE"), config):
        pass
        
    assert app_graph.get_state(config).next == ("human_submission_gate",)
    
    for event in app_graph.stream(Command(resume="SUBMIT"), config):
        pass

    # Stopped at wait_for_insurer_gate
    assert app_graph.get_state(config).next == ("wait_for_insurer_gate",)
    state = app_graph.get_state(config).values
    assert state["submission_status"] == "SUBMITTED"
    
    # Simulate Insurer Approval via DB insert
    db = TestingSessionLocal()
    db.add(InsurerDecision(case_id=shared_case, email_message_id="MSG-1", payer_id="Aetna", procedure_id="F", decision_status="APPROVED", received_at="2026-09-28", processed_at="2026-09-28"))
    db.commit()
    db.close()
    
    # Resume workflow after insurer email
    for event in app_graph.stream(Command(resume="INSURER_DECISION"), config):
        pass
        
    # Stopped at cost human review
    assert app_graph.get_state(config).next == ("human_cost_review_gate",)
    
    # Human Approves Cost
    state = app_graph.get_state(config).values
    state["cost_review_status"] = "APPROVED"
    app_graph.update_state(config, state)
    
    for event in app_graph.stream(Command(resume="APPROVE"), config):
        pass
        
    # Reached END
    assert len(app_graph.get_state(config).next) == 0

def test_2_missing_evidence(shared_case, monkeypatch):
    import app.workflows.nodes as nodes
    
    call_count = 0
    def mock_evidence_run(state):
        nonlocal call_count
        call_count += 1
        if call_count == 1:
            state["evidence_status"] = "INCOMPLETE"
        else:
            state["evidence_status"] = "COMPLETE"
        return state
    monkeypatch.setattr(nodes.evidence_agent, "run", mock_evidence_run)
    
    config = {"configurable": {"thread_id": "test_2_missing"}}
    initial_state = {"case_id": shared_case}
    
    for event in app_graph.stream(initial_state, config):
        pass
        
    # Halts at human_evidence_gate
    assert app_graph.get_state(config).next == ("human_evidence_gate",)
    
    # Resume after human uploads doc -> re-assesses evidence, then halts at human_evidence_gate with COMPLETE
    for event in app_graph.stream(Command(resume="UPLOADED"), config):
        pass
        
    assert app_graph.get_state(config).next == ("human_evidence_gate",)
    assert call_count == 2

    # Staff clicks Send to Packet Agent
    for event in app_graph.stream(Command(resume="RESUME"), config):
        pass
    assert app_graph.get_state(config).next == ("human_packet_review_gate",)

def test_3_packet_rejected(shared_case, monkeypatch):
    import app.workflows.nodes as nodes
    monkeypatch.setattr(nodes.evidence_agent, "run", lambda s: {**s, "evidence_status": "COMPLETE"})
    
    config = {"configurable": {"thread_id": "test_3_reject"}}
    for event in app_graph.stream({"case_id": shared_case}, config):
        pass

    assert app_graph.get_state(config).next == ("human_evidence_gate",)
    for event in app_graph.stream(Command(resume="RESUME"), config):
        pass
    assert app_graph.get_state(config).next == ("human_packet_review_gate",)
        
    state = app_graph.get_state(config).values
    state["human_review_status"] = "REJECTED"
    app_graph.update_state(config, state)
    
    for event in app_graph.stream(Command(resume="REJECT"), config):
        pass
        
    # Reached END via blocked
    assert len(app_graph.get_state(config).next) == 0

def test_5_insurer_denial_and_appeal(shared_case, monkeypatch):
    import app.workflows.nodes as nodes
    monkeypatch.setattr(nodes.evidence_agent, "run", lambda s: {**s, "evidence_status": "COMPLETE"})
    
    config = {"configurable": {"thread_id": "test_5_denial"}}
    for event in app_graph.stream({"case_id": shared_case}, config): pass
    for event in app_graph.stream(Command(resume="RESUME"), config): pass
        
    state = app_graph.get_state(config).values
    state["human_review_status"] = "APPROVED"
    app_graph.update_state(config, state)
    
    for event in app_graph.stream(Command(resume="APPROVE"), config): pass
    for event in app_graph.stream(Command(resume="SUBMIT"), config): pass
        
    # DB Denial
    db = TestingSessionLocal()
    db.add(InsurerDecision(case_id=shared_case, email_message_id="MSG-5", payer_id="Aetna", procedure_id="F", decision_status="DENIED", received_at="2026-09-29", processed_at="2026-09-29"))
    db.commit()
    db.close()
    
    for event in app_graph.stream(Command(resume="INSURER_DECISION"), config): pass
        
    # Halts at appeal review gate
    assert app_graph.get_state(config).next == ("human_appeal_review_gate",)
    
    state = app_graph.get_state(config).values
    state["appeal_review_status"] = "APPROVED"
    app_graph.update_state(config, state)
    
    for event in app_graph.stream(Command(resume="APPROVE"), config): pass
    
    # Goes to submission, then wait for insurer gate again
    assert app_graph.get_state(config).next == ("wait_for_insurer_gate",)
