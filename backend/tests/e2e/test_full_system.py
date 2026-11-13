import pytest
import os
import tempfile
from unittest.mock import MagicMock

from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.main import app
from app.db.base_class import Base
from app.crud import patient, payer, procedure, case
from app.schemas.domain import PatientCreate, PayerCreate, ProcedureCreate, CaseCreate
from app.models.domain import Case, Document, DocumentType, InsurerDecision
from app.workflows.state import PriorAuthGraphState
import app.workflows.nodes as nodes

# Mock LLM Service completely for predictable tests
class DeterministicMockLLM:
    def generate(self, prompt: str) -> str:
        return "Deterministic Mock Response"
        
    def generate_structured(self, prompt: str, schema=None, response_model=None, **kwargs):
        schema = schema or response_model
        # We check the schema type and return appropriate dummy data
        name = schema.__name__
        if name == "IntakeExtraction":
            return schema(
                patient_identifiers="Flow Test, 1990-01-01",
                procedure_extracted="Flow Proc",
                diagnosis="Osteoarthritis",
                diagnosis_code="M17.11",
                symptoms="Pain",
                duration="2 weeks",
                clinical_findings="Swelling",
                prior_treatments="None",
                treatment_response="None",
                physician_information="Dr. Smith",
                requested_date="2026-01-01",
                is_patient_mismatch=False,
                is_procedure_mismatch=False,
                mismatch_details=None,
                evidence_quotes={"diagnosis": "Patient has OA"}
            )
        elif name == "PolicyAgentExtraction":
            import app.schemas.policy_schema as ps
            return schema(
                policy_status="COMPLETED",
                policy_requirements=[ps.PolicyRequirementItem(requirement_id="R1", payer_id="P1", procedure_id="P1", description="R1 req", requirement_type="OTHER", mandatory=True, evidence_expected="", source_document="", source_page=0, source_section="", effective_date="")],
                policy_error=None
            )
        elif name == "EvidenceAgentExtraction":
            # For test_2_missing_evidence we can toggle this using a global or monkeypatch
            # But let's return MET for happy path by default, we'll patch it in specific tests
            return schema(assessments=[])
        elif name == "PacketAgentExtraction":
            import app.schemas.packet_schema as ps
            return schema(letter=ps.MedicalNecessityLetter(
                patient_information="Patient info",
                requested_procedure="Proc",
                diagnosis_clinical_indication="Diag",
                relevant_clinical_history="Hist",
                policy_requirement_alignment="Align",
                medical_necessity_explanation="Expl",
                warning_label="DRAFT — REQUIRES HUMAN REVIEW"
            ))
        elif name == "DenialAnalysis":
            return schema(missing_requirements=["Clinical Note"], suggested_evidence_sources=["Doctor"], arguments=["Patient needs it"])
        elif name == "AppealDraft":
            return schema(content="Dear Insurer, we appeal this denial.")
        
        # Fallback
        print(f"FALLBACK HIT FOR SCHEMA: {schema.__name__}")
        return schema()

test_db_fd, test_db_path = tempfile.mkstemp(suffix=".db")
os.close(test_db_fd)
SQLALCHEMY_DATABASE_URL = f"sqlite:///{test_db_path}"

engine = create_engine(SQLALCHEMY_DATABASE_URL, connect_args={"check_same_thread": False})
TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)

@pytest.fixture(scope="module", autouse=True)
def setup_test_db():
    Base.metadata.create_all(bind=engine)
    
    from app.api.deps import get_db
    app.dependency_overrides[get_db] = lambda: TestingSessionLocal()
    nodes.SessionLocal = TestingSessionLocal
    
    # Overwrite LLM
    nodes.llm_service = DeterministicMockLLM()
    nodes.intake_agent.llm_service = nodes.llm_service
    nodes.policy_agent.llm_service = nodes.llm_service
    nodes.evidence_agent.llm_service = nodes.llm_service
    nodes.packet_agent.llm_service = nodes.llm_service
    
    # Mock Policy KB class level to ensure it affects all instances
    from app.services.policy_kb import PolicyKnowledgeBase
    PolicyKnowledgeBase.search_policy = MagicMock(return_value=[{"text": "Mock Policy Requirement", "metadata": {"source_document": "mock_policy.pdf", "page": 1, "section": "A", "effective_date": "2026"}}])
    
    yield
    engine.dispose()
    if os.path.exists(test_db_path):
        try:
            os.remove(test_db_path)
        except Exception:
            pass

@pytest.fixture(scope="module")
def client():
    with TestClient(app) as c:
        yield c

@pytest.fixture(scope="module")
def setup_case_data():
    db = TestingSessionLocal()
    pat = patient.create(db, obj_in=PatientCreate(first_name="Flow", last_name="Test", dob="1990-01-01"))
    pay = payer.create(db, obj_in=PayerCreate(name="Aetna"))
    proc = procedure.create(db, obj_in=ProcedureCreate(code="FLOW-001", name="Flow Proc"))
    
    c = case.create(db, obj_in=CaseCreate(patient_id=pat.id, payer_id=pay.id, procedure_id=proc.id))
    
    # Add clinical note
    doc = Document(case_id=c.id, patient_id=pat.id, file_path="mock", doc_type=DocumentType.CLINICAL_NOTE, filename="note.txt", extracted_text="Patient has pain", uploaded_by="SYSTEM")
    db.add(doc)
    db.commit()
    
    c_id = c.id
    db.close()
    return c_id

def test_1_happy_path_e2e(client, setup_case_data):
    case_id = setup_case_data
    
    # Monkeypatch Evidence to return COMPLETE
    import app.schemas.evidence_schema as es
    original_generate = nodes.llm_service.generate_structured
    def mock_generate(prompt, schema=None, response_model=None, **kwargs):
        schema = schema or response_model
        if schema.__name__ == "PolicyAgentExtraction":
            import app.schemas.policy_schema as ps
            db = TestingSessionLocal()
            c = case.get(db, id=case_id)
            pay_id = c.payer_id
            proc_id = c.procedure_id
            db.close()
            return ps.PolicyAgentExtraction(
                policy_status="COMPLETED",
                policy_requirements=[ps.PolicyRequirementItem(requirement_id="R1", payer_id=pay_id, procedure_id=proc_id, description="R1 req", requirement_type="OTHER", mandatory=True, evidence_expected="", source_document="", source_page=0, source_section="", effective_date="")],
                policy_error=None
            )
        if schema.__name__ == "EvidenceAgentExtraction":
            db = TestingSessionLocal()
            from app.models.domain import Document
            docs = db.query(Document).filter(Document.case_id == case_id).all()
            doc_id = docs[-1].id if docs else "1"
            db.close()
            return es.EvidenceAgentExtraction(assessments=[
                es.RequirementAssessment(
                    requirement_id="R1",
                    requirement_description="R1 req",
                    status="MET",
                    evidence_found=True,
                    reason="Found",
                    confidence="HIGH",
                    evidence=[
                        es.EvidenceSourceItem(evidence_id="E1", quote="pain", source_type="CLINICAL_NOTE", source_id=doc_id, source_date="2026")
                    ]
                )
            ])
        return original_generate(prompt, schema)
    
    nodes.llm_service.generate_structured = mock_generate
    import app.api.v1.endpoints.intake as intake_api
    intake_api.intake_agent.llm_service.generate_structured = mock_generate
    
    # 1. Start Workflow
    import io
    files = {"file": ("note.txt", io.BytesIO(b"Patient has pain. OA diagnosis."), "text/plain")}
    client.post(f"/api/v1/cases/{case_id}/intake/upload", files=files)
    resp = client.post(f"/api/v1/cases/{case_id}/workflow/start")
    assert resp.status_code == 200
    
    # Workflow should halt at human_evidence_gate so staff can review
    resp = client.get(f"/api/v1/cases/{case_id}/workflow")
    assert resp.status_code == 200
    assert resp.json()["current_stage"] == "human_evidence_gate"
    assert resp.json()["human_action_required"] == True
    
    # Staff clicks "Send to Packet Agent" -> proceeds to packet review
    resp = client.post(f"/api/v1/cases/{case_id}/workflow/resume", json={"action": "RESUME", "actor_id": "TEST_USER"})
    assert resp.status_code == 200
    assert resp.json()["current_stage"] == "human_packet_review_gate"
    
    # 2. Approve Packet
    resp = client.post(f"/api/v1/cases/{case_id}/review", json={"action": "APPROVE", "reviewer_id": "TEST_USER"})
    assert resp.status_code == 200
    
    # Should halt at human_submission_gate
    resp = client.get(f"/api/v1/cases/{case_id}/workflow")
    assert resp.json()["current_stage"] == "human_submission_gate"
    
    # 3. Submit
    resp = client.post(f"/api/v1/cases/{case_id}/submit")
    assert resp.status_code == 200
    
    # Should halt at wait_for_insurer_gate
    resp = client.get(f"/api/v1/cases/{case_id}/workflow")
    assert resp.json()["current_stage"] == "wait_for_insurer_gate"
    
    # 4. Simulate Insurer Decision (directly insert into DB and resume graph)
    from app.models.domain import InsurerDecision
    from app.workflows.graph import app_graph
    from langgraph.types import Command
    db = TestingSessionLocal()
    decision = InsurerDecision(
        case_id=case_id,
        submission_id=None,
        email_message_id="MSG-100",
        payer_id="test",
        procedure_id="test",
        decision_status="APPROVED",
        authorization_number="AUTH-12345",
        decision_date="2026-01-01",
        raw_subject="Approved",
        received_at="2026-01-01",
        processed_at="2026-01-01"
    )
    db.add(decision)
    db.commit()
    db.close()
    
    # Update LangGraph state and resume past wait_for_insurer_gate
    config = {"configurable": {"thread_id": case_id}}
    app_graph.update_state(config, {
        "insurer_decision_status": "APPROVED",
        "insurer_authorization_number": "AUTH-12345",
        "insurer_email_message_id": "MSG-100",
        "cost_input": {
            "allowed_amount": 5000.0,
            "deductible_remaining": 500.0,
            "copay": 50.0,
            "coinsurance_rate": 0.2,
            "out_of_pocket_max": 6000.0,
            "in_network": True
        }
    })
    for _ in app_graph.stream(Command(resume="INSURER_RESPONDED"), config):
        pass
    
    # Should halt at human_cost_review_gate
    resp = client.get(f"/api/v1/cases/{case_id}/workflow")
    assert resp.json()["current_stage"] == "human_cost_review_gate"
    
    # 5. Approve Cost
    resp = client.post(f"/api/v1/cases/{case_id}/cost/review", json={"action": "APPROVE", "reviewer_id": "TEST_USER"})
    assert resp.status_code == 200
    
    # Should be COMPLETED
    resp = client.get(f"/api/v1/cases/{case_id}/workflow")
    assert resp.json()["current_stage"] == "COMPLETED"
    
    # Restore mock
    nodes.llm_service.generate_structured = original_generate

def test_2_missing_evidence_loop(client):
    # Setup new case
    db = TestingSessionLocal()
    pat = patient.create(db, obj_in=PatientCreate(first_name="Miss", last_name="Ev", dob="1990-01-01"))
    pay = payer.create(db, obj_in=PayerCreate(name="Aetna2"))
    proc = procedure.create(db, obj_in=ProcedureCreate(code="FLOW-002", name="Flow Proc 2"))
    c = case.create(db, obj_in=CaseCreate(patient_id=pat.id, payer_id=pay.id, procedure_id=proc.id))
    doc = Document(case_id=c.id, patient_id=pat.id, file_path="mock", doc_type=DocumentType.CLINICAL_NOTE, filename="note.txt", extracted_text="...", uploaded_by="SYSTEM")
    db.add(doc)
    db.commit()
    case_id = c.id
    db.close()
    
    # Monkeypatch Evidence to return INCOMPLETE first time, then COMPLETE
    import app.schemas.evidence_schema as es
    original_generate = nodes.llm_service.generate_structured
    call_count = {"count": 0}
    
    def mock_generate(prompt, schema=None, response_model=None, **kwargs):
        schema = schema or response_model
        if schema.__name__ == "PolicyAgentExtraction":
            import app.schemas.policy_schema as ps
            db = TestingSessionLocal()
            c = case.get(db, id=case_id)
            pay_id = c.payer_id
            proc_id = c.procedure_id
            db.close()
            return ps.PolicyAgentExtraction(
                policy_status="COMPLETED",
                policy_requirements=[ps.PolicyRequirementItem(requirement_id="R1", payer_id=pay_id, procedure_id=proc_id, description="R1 req", requirement_type="OTHER", mandatory=True, evidence_expected="", source_document="", source_page=0, source_section="", effective_date="")],
                policy_error=None
            )
        if schema.__name__ == "EvidenceAgentExtraction":
            db = TestingSessionLocal()
            from app.models.domain import Document
            docs = db.query(Document).filter(Document.case_id == case_id).all()
            doc_id = docs[-1].id if docs else "2"
            db.close()
            if call_count["count"] == 0:
                call_count["count"] += 1
                return es.EvidenceAgentExtraction(assessments=[
                    es.RequirementAssessment(
                        requirement_id="R1",
                        requirement_description="R1 req",
                        status="MISSING",
                        evidence_found=False,
                        reason="Needs imaging",
                        confidence="HIGH",
                        evidence=[]
                    )
                ])
            else:
                return es.EvidenceAgentExtraction(assessments=[
                    es.RequirementAssessment(
                        requirement_id="R1",
                        requirement_description="R1 req",
                        status="MET",
                        evidence_found=True,
                        reason="Found",
                        confidence="HIGH",
                        evidence=[
                            es.EvidenceSourceItem(evidence_id="E2", quote="Found imaging", source_type="CLINICAL_NOTE", source_id=doc_id, source_date="2026")
                        ]
                    )
                ])
        return original_generate(prompt, schema)
    
    nodes.llm_service.generate_structured = mock_generate
    import app.api.v1.endpoints.intake as intake_api
    intake_api.intake_agent.llm_service.generate_structured = mock_generate
    
    # Start workflow
    import io
    files = {"file": ("note.txt", io.BytesIO(b"Patient has pain. OA diagnosis."), "text/plain")}
    client.post(f"/api/v1/cases/{case_id}/intake/upload", files=files)
    client.post(f"/api/v1/cases/{case_id}/workflow/start")
    
    # Verify halted at human_evidence_gate
    resp = client.get(f"/api/v1/cases/{case_id}/workflow")
    assert resp.json()["current_stage"] == "human_evidence_gate"
    
    # Upload missing evidence
    resp = client.post(f"/api/v1/cases/{case_id}/evidence/upload", json={"filename": "imaging.txt", "content": "Found imaging", "doc_type": "CLINICAL_NOTE"})
    assert resp.status_code == 200
    
    # Verify evidence was reassessed and pauses at human_evidence_gate with COMPLETE
    resp = client.get(f"/api/v1/cases/{case_id}/workflow")
    assert resp.json()["current_stage"] == "human_evidence_gate"
    
    # Staff clicks "Send to Packet Agent" -> proceeds to packet review
    resp = client.post(f"/api/v1/cases/{case_id}/workflow/resume", json={"action": "RESUME", "actor_id": "TEST_USER"})
    assert resp.status_code == 200
    assert resp.json()["current_stage"] == "human_packet_review_gate"
    
    nodes.llm_service.generate_structured = original_generate

def test_3_policy_isolation(client):
    db = TestingSessionLocal()
    pay1 = payer.create(db, obj_in=PayerCreate(name="Payer1"))
    pay2 = payer.create(db, obj_in=PayerCreate(name="Payer2"))
    proc1 = procedure.create(db, obj_in=ProcedureCreate(code="PRC-1", name="Proc 1"))
    
    # We will mock the policy_kb directly to simulate what Chroma DB would return
    original_get = nodes.policy_kb.search_policy
    def mock_get_policy(query, payer_id, procedure_id, top_k=5):
        # Strictly isolate
        if payer_id == pay1.id and procedure_id == proc1.id:
            return [{"text": "Payer1 requires X", "metadata": {"payer_id": pay1.id, "procedure_id": proc1.id}}]
        if payer_id == pay2.id and procedure_id == proc1.id:
            return [{"text": "Payer2 requires Y", "metadata": {"payer_id": pay2.id, "procedure_id": proc1.id}}]
        return []
        
    nodes.policy_kb.search_policy = mock_get_policy
    
    # We also mock the LLM to return exactly the mock text
    original_generate = nodes.llm_service.generate_structured
    import app.schemas.policy_schema as ps
    def mock_generate(prompt, schema=None, response_model=None, **kwargs):
        schema = schema or response_model
        if "Payer1" in prompt:
            return ps.PolicyAgentExtraction(
                policy_status="COMPLETED",
                policy_requirements=[ps.PolicyRequirementItem(requirement_id="R1", payer_id=pay1.id, procedure_id=proc1.id, description="R1 req", requirement_type="OTHER", mandatory=True, evidence_expected="", source_document="", source_page=0, source_section="", effective_date="")],
                policy_error=None
            )
        else:
            return ps.PolicyAgentExtraction(
                policy_status="COMPLETED",
                policy_requirements=[ps.PolicyRequirementItem(requirement_id="R2", payer_id=pay2.id, procedure_id=proc1.id, description="R2 req", requirement_type="OTHER", mandatory=True, evidence_expected="", source_document="", source_page=0, source_section="", effective_date="")],
                policy_error=None
            )
    nodes.llm_service.generate_structured = mock_generate
    import app.api.v1.endpoints.intake as intake_api
    intake_api.intake_agent.llm_service.generate_structured = mock_generate
    
    try:
        # Query logic inside PolicyAgent
        state = {"case_id": "fake-case", "payer_id": pay1.id, "procedure_id": proc1.id, "intake_result": {}}
        result_state = nodes.policy_agent.run(state)
        # Ensure R1 is fetched and R2 is NOT
        assert result_state["policy_requirements"][0]["requirement_id"] == "R1"
    finally:
        nodes.policy_kb.search_policy = original_get
        nodes.llm_service.generate_structured = original_generate


