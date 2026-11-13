"""Covers the policy -> evidence -> upload -> re-check contract.

The Policy Agent authors a stable ``requirement_id`` with an explicit
``evidence_source``; the Evidence Agent assesses each requirement against that
source; a missing report is requested against its ``requirement_id`` and the
upload is bound back to it.
"""

import json
import os
import tempfile

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.agents.evidence_agent import EvidenceAgent
from app.agents.policy_agent import PolicyAgent
from app.api.deps import get_db
from app.crud import case, patient, payer, procedure
from app.db.base_class import Base
from app.main import app
from app.models.domain import Document, PolicyRequirement
from app.models.enums import DocumentStatus, DocumentType
from app.schemas.domain import CaseCreate, PatientCreate, PayerCreate, ProcedureCreate
from app.schemas.evidence_schema import (
    EvidenceAgentExtraction,
    EvidenceSourceItem,
    RequirementAssessment,
)
from app.schemas.policy_schema import PolicyAgentExtraction, PolicyRequirementItem
from app.services.evidence_context import build_patient_evidence, collect_valid_source_ids
from app.services.policy_kb import parse_requirement_blocks

POLICY_DIR = os.path.join(
    os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))),
    "data", "policies",
)

test_db_fd, test_db_path = tempfile.mkstemp(suffix=".db")
os.close(test_db_fd)
engine = create_engine(f"sqlite:///{test_db_path}", connect_args={"check_same_thread": False})
TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
Base.metadata.create_all(bind=engine)


def override_get_db():
    db = TestingSessionLocal()
    try:
        yield db
    finally:
        db.close()


app.dependency_overrides[get_db] = override_get_db
client = TestClient(app)


XRAY_REQUIREMENT = {
    "requirement_id": "PAYER_001-PROC_001-R03",
    "description": "Recent X-ray (within 6 months) required.",
    "mandatory": True,
    "evidence_source": "CLINICAL_DOCUMENT",
    "requirement_type": "IMAGING",
    "document_type": "XRAY_REPORT",
    "document_recency": "6 months",
    "body_part": "knee",
    "source_document": "PAYER_001_HealthFirst.md",
}

INTAKE_REQUIREMENT = {
    "requirement_id": "PAYER_001-PROC_001-R01",
    "description": "Must have an approved ICD-10 code demonstrating medical necessity.",
    "mandatory": True,
    "evidence_source": "INTAKE",
    "requirement_type": "CLINICAL_CRITERIA",
    "source_document": "PAYER_001_HealthFirst.md",
}


@pytest.fixture(scope="module")
def mock_case():
    db = TestingSessionLocal()
    pat = patient.create(db, obj_in=PatientCreate(first_name="Req", last_name="Map", dob="1980-05-05"))
    pay = payer.create(db, obj_in=PayerCreate(name="HealthFirst"))
    proc = procedure.create(db, obj_in=ProcedureCreate(code="PROC_001", name="MRI Knee"))
    c = case.create(db, obj_in=CaseCreate(patient_id=pat.id, payer_id=pay.id, procedure_id=proc.id))

    db.add(PolicyRequirement(
        case_id=c.id,
        requirements_json=json.dumps([INTAKE_REQUIREMENT, XRAY_REQUIREMENT]),
    ))
    db.commit()
    ids = {"case_id": c.id, "patient_id": pat.id}
    db.close()

    yield ids

    engine.dispose()
    if os.path.exists(test_db_path):
        os.remove(test_db_path)


# --- Policy content -------------------------------------------------------

def test_shipped_policies_declare_stable_requirement_ids():
    """Every shipped policy authors IDs and a valid evidence source."""
    seen = set()
    files = [f for f in os.listdir(POLICY_DIR) if f.startswith("PAYER_") and f.endswith(".md")]
    assert files, "no payer policies found"

    for filename in files:
        with open(os.path.join(POLICY_DIR, filename), encoding="utf-8") as handle:
            requirements = parse_requirement_blocks(handle.read())

        assert requirements, f"{filename} has no authored requirement blocks"
        for req in requirements:
            assert req["requirement_id"] not in seen, f"duplicate ID {req['requirement_id']}"
            seen.add(req["requirement_id"])
            assert req["evidence_source"] in ("INTAKE", "PATIENT_HISTORY", "CLINICAL_DOCUMENT")
            assert req["description"]
            # A document requirement must say which document satisfies it.
            if req["evidence_source"] == "CLINICAL_DOCUMENT":
                assert req["document_type"], f"{req['requirement_id']} names no document type"


def test_parse_requirement_blocks_reads_all_attributes():
    text = (
        "## PROC_001 - MRI Knee\n"
        "### PAYER_001-PROC_001-R03 - Imaging Prerequisite\n"
        "- **Requirement**: Recent X-ray (within 6 months) required.\n"
        "- **Evidence Source**: CLINICAL_DOCUMENT\n"
        "- **Requirement Type**: IMAGING\n"
        "- **Mandatory**: false\n"
        "- **Document Type**: XRAY_REPORT\n"
        "- **Document Recency**: 6 months\n"
        "- **Body Part**: knee\n"
    )
    req = parse_requirement_blocks(text)[0]

    assert req["requirement_id"] == "PAYER_001-PROC_001-R03"
    assert req["evidence_source"] == "CLINICAL_DOCUMENT"
    assert req["document_type"] == "XRAY_REPORT"
    assert req["document_recency"] == "6 months"
    assert req["body_part"] == "knee"
    assert req["mandatory"] is False


# --- Policy Agent ---------------------------------------------------------

class _StubKB:
    def __init__(self, text):
        self.text = text

    def search_policy(self, query, payer_id, procedure_id, top_k=5):
        return [{
            "text": self.text,
            "metadata": {
                "payer_id": payer_id,
                "procedure_id": procedure_id,
                "policy_document_id": "PAYER_001_HealthFirst.md",
                "page_number": 1,
                "section": "Procedure PROC_001",
                "effective_date": "2024-01-01",
            },
        }]


POLICY_TEXT = (
    "## PROC_001 - MRI Knee\n"
    "### PAYER_001-PROC_001-R01 - Diagnosis Requirement\n"
    "- **Requirement**: Must have an approved ICD-10 code.\n"
    "- **Evidence Source**: INTAKE\n"
    "- **Requirement Type**: CLINICAL_CRITERIA\n"
    "- **Mandatory**: true\n"
    "### PAYER_001-PROC_001-R03 - Imaging Prerequisite\n"
    "- **Requirement**: Recent X-ray (within 6 months) required.\n"
    "- **Evidence Source**: CLINICAL_DOCUMENT\n"
    "- **Requirement Type**: IMAGING\n"
    "- **Mandatory**: true\n"
    "- **Document Type**: XRAY_REPORT\n"
)


def _policy_state():
    return {
        "case_id": "case-1",
        "payer_id": "PAYER_001",
        "procedure_id": "PROC_001",
        "intake_result": {"diagnosis_extracted": "Knee OA", "diagnosis_code": "M17.11"},
    }


def test_policy_agent_keeps_authored_ids_when_model_renames_them():
    """A renamed or re-flagged requirement from the model must not win."""
    class RenamingLLM:
        def generate_structured(self, prompt, schema):
            return PolicyAgentExtraction(
                policy_status="COMPLETED",
                policy_requirements=[PolicyRequirementItem(
                    requirement_id="REQ-001",  # invented, not authored
                    payer_id="PAYER_001", procedure_id="PROC_001",
                    description="Something else", requirement_type="OTHER",
                    mandatory=False, evidence_expected="x", evidence_source="INTAKE",
                    source_document="x", source_page=1, source_section="x", effective_date="x",
                )],
                policy_error=None,
            )

    agent = PolicyAgent(llm_service=RenamingLLM(), kb=_StubKB(POLICY_TEXT))
    state = agent.run(_policy_state())

    ids = [r["requirement_id"] for r in state["policy_requirements"]]
    assert ids == ["PAYER_001-PROC_001-R01", "PAYER_001-PROC_001-R03"]
    assert "REQ-001" not in ids

    by_id = {r["requirement_id"]: r for r in state["policy_requirements"]}
    # Authored metadata survives the model's contradicting output.
    assert by_id["PAYER_001-PROC_001-R01"]["evidence_source"] == "INTAKE"
    assert by_id["PAYER_001-PROC_001-R03"]["evidence_source"] == "CLINICAL_DOCUMENT"
    assert by_id["PAYER_001-PROC_001-R03"]["document_type"] == "XRAY_REPORT"
    assert by_id["PAYER_001-PROC_001-R01"]["mandatory"] is True


def test_policy_agent_offline_fallback_produces_identical_ids():
    """The offline path must yield the same IDs as the LLM path."""
    class BrokenLLM:
        def generate_structured(self, prompt, schema):
            raise RuntimeError("no API key")

    agent = PolicyAgent(llm_service=BrokenLLM(), kb=_StubKB(POLICY_TEXT))
    state = agent.run(_policy_state())

    assert state["policy_status"] == "COMPLETED"
    assert [r["requirement_id"] for r in state["policy_requirements"]] == [
        "PAYER_001-PROC_001-R01", "PAYER_001-PROC_001-R03",
    ]


# --- Evidence Agent -------------------------------------------------------

def _evidence_state(policy_reqs, patient_evidence):
    return {
        "case_id": "case-1",
        "policy_requirements": policy_reqs,
        "patient_evidence": patient_evidence,
    }


def test_intake_sourced_requirement_can_be_met():
    """Regression: intake citations were stripped as hallucinations."""
    patient_evidence = {
        "intake": {
            "source_id": "INTAKE:case-1",
            "source_type": "INTAKE",
            "diagnosis_code": "M17.11",
        },
        "patient_history": [],
        "clinical_documents": [],
    }

    class IntakeCitingLLM:
        def generate_structured(self, prompt, schema):
            return EvidenceAgentExtraction(assessments=[RequirementAssessment(
                requirement_id="PAYER_001-PROC_001-R01",
                requirement_description=INTAKE_REQUIREMENT["description"],
                status="MET", evidence_found=True,
                evidence=[EvidenceSourceItem(
                    evidence_id="E1", quote="M17.11", source_type="INTAKE",
                    source_id="INTAKE:case-1", source_date="2024",
                )],
                reason="ICD-10 code present", confidence="HIGH",
            )])

    agent = EvidenceAgent(llm_service=IntakeCitingLLM())
    state = agent.run(_evidence_state([INTAKE_REQUIREMENT], patient_evidence))

    assessment = state["evidence_assessment"][0]
    assert assessment["status"] == "MET"
    assert assessment["evidence"][0]["source_id"] == "INTAKE:case-1"
    assert state["evidence_status"] == "COMPLETE"


def test_document_requirement_is_missing_without_the_report():
    """A note mentioning an X-ray is not the X-ray report."""
    patient_evidence = {
        "intake": {"source_id": "INTAKE:case-1", "source_type": "INTAKE"},
        "patient_history": [],
        "clinical_documents": [{
            "source_id": "DOC-NOTE",
            "source_type": "CLINICAL_DOCUMENT",
            "document_type": "CLINICAL_NOTE",
            "requirement_id": None,
            "extracted_text": "X-ray of the knee was performed last month.",
        }],
    }

    class OverEagerLLM:
        def generate_structured(self, prompt, schema):
            return EvidenceAgentExtraction(assessments=[RequirementAssessment(
                requirement_id="PAYER_001-PROC_001-R03",
                requirement_description=XRAY_REQUIREMENT["description"],
                status="MET", evidence_found=True,
                evidence=[EvidenceSourceItem(
                    evidence_id="E1", quote="X-ray of the knee was performed last month.",
                    source_type="CLINICAL_NOTE", source_id="DOC-NOTE", source_date="2024",
                )],
                reason="Mentioned in note", confidence="HIGH",
            )])

    agent = EvidenceAgent(llm_service=OverEagerLLM())
    state = agent.run(_evidence_state([XRAY_REQUIREMENT], patient_evidence))

    assert state["evidence_assessment"][0]["status"] == "MISSING"
    assert state["evidence_status"] == "INCOMPLETE"

    missing = state["missing_evidence"][0]
    assert missing["requirement_id"] == "PAYER_001-PROC_001-R03"
    assert missing["requested_document"]["document_type"] == "XRAY_REPORT"
    assert missing["requested_document"]["body_part"] == "knee"


def test_document_requirement_met_once_report_is_linked():
    patient_evidence = {
        "intake": {"source_id": "INTAKE:case-1", "source_type": "INTAKE"},
        "patient_history": [],
        "clinical_documents": [{
            "source_id": "DOC-XRAY",
            "source_type": "CLINICAL_DOCUMENT",
            "document_type": "XRAY_REPORT",
            "requirement_id": "PAYER_001-PROC_001-R03",
            "filename": "knee_xray.pdf",
            "extracted_text": "Knee X-ray shows joint space narrowing.",
        }],
    }

    class CitingLLM:
        def generate_structured(self, prompt, schema):
            return EvidenceAgentExtraction(assessments=[RequirementAssessment(
                requirement_id="PAYER_001-PROC_001-R03",
                requirement_description=XRAY_REQUIREMENT["description"],
                status="MET", evidence_found=True,
                evidence=[EvidenceSourceItem(
                    evidence_id="E1", quote="Knee X-ray shows joint space narrowing.",
                    source_type="CLINICAL_DOCUMENT", source_id="DOC-XRAY", source_date="2024",
                )],
                reason="Report on file", confidence="HIGH",
            )])

    agent = EvidenceAgent(llm_service=CitingLLM())
    state = agent.run(_evidence_state([XRAY_REQUIREMENT], patient_evidence))

    assert state["evidence_assessment"][0]["status"] == "MET"
    assert state["evidence_status"] == "COMPLETE"
    assert state["missing_evidence"] == []


def test_unassessed_requirement_is_not_silently_passed():
    patient_evidence = {
        "intake": {"source_id": "INTAKE:case-1", "source_type": "INTAKE"},
        "patient_history": [],
        "clinical_documents": [],
    }

    class SilentLLM:
        def generate_structured(self, prompt, schema):
            return EvidenceAgentExtraction(assessments=[])

    agent = EvidenceAgent(llm_service=SilentLLM())
    state = agent.run(_evidence_state([INTAKE_REQUIREMENT], patient_evidence))

    assert state["evidence_assessment"][0]["status"] == "UNCLEAR"
    assert state["evidence_status"] == "REVIEW_REQUIRED"


def test_offline_fallback_requests_the_missing_report():
    patient_evidence = {
        "intake": {"source_id": "INTAKE:case-1", "source_type": "INTAKE", "diagnosis_code": "M17.11"},
        "patient_history": [],
        "clinical_documents": [],
    }

    class BrokenLLM:
        def generate_structured(self, prompt, schema):
            raise RuntimeError("no API key")

    agent = EvidenceAgent(llm_service=BrokenLLM())
    state = agent.run(_evidence_state([XRAY_REQUIREMENT], patient_evidence))

    assert state["evidence_assessment"][0]["status"] == "MISSING"
    assert state["missing_evidence"][0]["requested_document"]["document_type"] == "XRAY_REPORT"


# --- Upload linking -------------------------------------------------------

def test_upload_binds_document_to_requirement(mock_case):
    """The user supplies only the file; the requirement supplies the metadata."""
    case_id = mock_case["case_id"]

    response = client.post(
        f"/api/v1/cases/{case_id}/documents",
        files={"file": ("knee_xray.txt", b"Knee X-ray shows joint space narrowing.", "text/plain")},
        data={"requirement_id": "PAYER_001-PROC_001-R03", "document_date": "2024-06-01"},
    )
    assert response.status_code == 200, response.text
    data = response.json()["data"]

    assert data["requirement_id"] == "PAYER_001-PROC_001-R03"
    # Derived from the requirement, not supplied by the caller.
    assert data["doc_type"] == "XRAY_REPORT"
    assert data["body_part"] == "knee"
    assert data["document_date"] == "2024-06-01"


def test_upload_rejects_requirement_from_another_case(mock_case):
    case_id = mock_case["case_id"]
    response = client.post(
        f"/api/v1/cases/{case_id}/documents",
        files={"file": ("x.txt", b"content", "text/plain")},
        data={"requirement_id": "PAYER_999-PROC_009-R99"},
    )
    assert response.status_code == 400
    assert response.json()["error_code"] == "UNKNOWN_REQUIREMENT"


def test_linked_document_reaches_the_evidence_context(mock_case):
    """The uploaded report must surface as a citable source."""
    db = TestingSessionLocal()
    try:
        evidence = build_patient_evidence(db, mock_case["case_id"])
    finally:
        db.close()

    xrays = [d for d in evidence["clinical_documents"] if d["document_type"] == "XRAY_REPORT"]
    assert xrays, "uploaded X-ray is absent from the evidence context"
    assert xrays[0]["requirement_id"] == "PAYER_001-PROC_001-R03"
    assert xrays[0]["file_reference"]
    assert xrays[0]["source_id"] in collect_valid_source_ids(evidence)


def test_patient_history_is_separated_from_the_current_note(mock_case):
    db = TestingSessionLocal()
    try:
        evidence = build_patient_evidence(db, mock_case["case_id"])
    finally:
        db.close()

    assert set(evidence) == {"intake", "patient_history", "clinical_documents"}
    # Prior-case records only; this case's own note is never duplicated here.
    assert all(h["case_id"] != mock_case["case_id"] for h in evidence["patient_history"])
