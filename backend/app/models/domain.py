from sqlalchemy import String, ForeignKey, Enum, Text, Float, Boolean, Integer
from sqlalchemy.orm import Mapped, mapped_column, relationship
from typing import List, Optional
from app.db.base_class import Base
from app.models.enums import CaseStatus, DocumentStatus, DocumentType

class Patient(Base):
    __tablename__ = "patients"
    first_name: Mapped[str] = mapped_column(String)
    last_name: Mapped[str] = mapped_column(String)
    dob: Mapped[str] = mapped_column(String)
    cases: Mapped[List["Case"]] = relationship(back_populates="patient", cascade="all, delete-orphan")
    documents: Mapped[List["Document"]] = relationship(back_populates="patient")
    history: Mapped[List["PatientHistory"]] = relationship(back_populates="patient", cascade="all, delete-orphan")

class PatientHistory(Base):
    __tablename__ = "patient_history"
    patient_id: Mapped[str] = mapped_column(ForeignKey("patients.id"))
    record_type: Mapped[str] = mapped_column(String) # DIAGNOSIS, TREATMENT, SYMPTOM, CONSULTATION
    description: Mapped[str] = mapped_column(Text)
    start_date: Mapped[Optional[str]] = mapped_column(String, nullable=True)
    end_date: Mapped[Optional[str]] = mapped_column(String, nullable=True)
    duration: Mapped[Optional[str]] = mapped_column(String, nullable=True)
    outcome: Mapped[Optional[str]] = mapped_column(String, nullable=True)
    
    patient: Mapped["Patient"] = relationship(back_populates="history")

class Payer(Base):
    __tablename__ = "payers"
    name: Mapped[str] = mapped_column(String)
    effective_date: Mapped[str] = mapped_column(String, nullable=True)
    status: Mapped[str] = mapped_column(String, default="ACTIVE")
    metadata_json: Mapped[str] = mapped_column(Text, nullable=True)
    cases: Mapped[List["Case"]] = relationship(back_populates="payer")

class Procedure(Base):
    __tablename__ = "procedures"
    code: Mapped[str] = mapped_column(String, unique=True, index=True)
    name: Mapped[str] = mapped_column(String)
    description: Mapped[str] = mapped_column(Text, nullable=True)
    cases: Mapped[List["Case"]] = relationship(back_populates="procedure")

def generate_case_id() -> str:
    import random
    import string
    chars = string.ascii_uppercase + string.digits
    return "PA-" + "".join(random.choice(chars) for _ in range(6))

class Case(Base):
    __tablename__ = "cases"
    id: Mapped[str] = mapped_column(String, primary_key=True, default=generate_case_id, index=True)
    patient_id: Mapped[str] = mapped_column(ForeignKey("patients.id"))
    payer_id: Mapped[str] = mapped_column(ForeignKey("payers.id"))
    # Optional at case-creation time: the requested procedure may only be known
    # from the clinical note, in which case the Intake Agent resolves it.
    procedure_id: Mapped[Optional[str]] = mapped_column(ForeignKey("procedures.id"), nullable=True)
    member_id: Mapped[Optional[str]] = mapped_column(String, nullable=True)
    provider_name: Mapped[Optional[str]] = mapped_column(String, nullable=True)
    provider_npi: Mapped[Optional[str]] = mapped_column(String, nullable=True)
    status: Mapped[CaseStatus] = mapped_column(Enum(CaseStatus), default=CaseStatus.DRAFT)
    
    patient: Mapped["Patient"] = relationship(back_populates="cases")
    payer: Mapped["Payer"] = relationship(back_populates="cases")
    procedure: Mapped["Procedure"] = relationship(back_populates="cases")
    
    documents: Mapped[List["Document"]] = relationship(back_populates="case")
    intake_result: Mapped[Optional["IntakeResult"]] = relationship(back_populates="case", uselist=False)
    policy_requirement: Mapped[Optional["PolicyRequirement"]] = relationship(back_populates="case", uselist=False)
    evidence_result: Mapped[Optional["EvidenceResult"]] = relationship(back_populates="case", uselist=False)
    packet: Mapped[Optional["Packet"]] = relationship(back_populates="case", uselist=False)
    payer_response: Mapped[Optional["PayerResponse"]] = relationship(back_populates="case", uselist=False)
    appeal: Mapped[Optional["Appeal"]] = relationship(back_populates="case", uselist=False)
    cost_estimate: Mapped[Optional["CostEstimate"]] = relationship(back_populates="case", uselist=False)
    audit_logs: Mapped[List["AuditLog"]] = relationship(back_populates="case")

class Document(Base):
    __tablename__ = "documents"
    case_id: Mapped[Optional[str]] = mapped_column(ForeignKey("cases.id"), nullable=True)
    patient_id: Mapped[str] = mapped_column(ForeignKey("patients.id"))
    file_path: Mapped[str] = mapped_column(String)
    filename: Mapped[str] = mapped_column(String)
    doc_type: Mapped[DocumentType] = mapped_column(Enum(DocumentType))
    uploaded_by: Mapped[str] = mapped_column(String)
    status: Mapped[DocumentStatus] = mapped_column(Enum(DocumentStatus), default=DocumentStatus.UPLOADED)
    extracted_text: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    extraction_metadata: Mapped[Optional[str]] = mapped_column(Text, nullable=True)

    # Set when the document was uploaded to satisfy a specific policy requirement,
    # so the Evidence Agent can re-check exactly that requirement.
    requirement_id: Mapped[Optional[str]] = mapped_column(String, nullable=True, index=True)
    document_date: Mapped[Optional[str]] = mapped_column(String, nullable=True)
    body_part: Mapped[Optional[str]] = mapped_column(String, nullable=True)
    
    case: Mapped["Case"] = relationship(back_populates="documents")
    patient: Mapped["Patient"] = relationship(back_populates="documents")

class IntakeResult(Base):
    __tablename__ = "intake_results"
    case_id: Mapped[str] = mapped_column(ForeignKey("cases.id"), unique=True)
    document_id: Mapped[Optional[str]] = mapped_column(ForeignKey("documents.id"), nullable=True)
    
    patient_identifiers: Mapped[Optional[str]] = mapped_column(String, nullable=True)
    procedure_extracted: Mapped[Optional[str]] = mapped_column(String, nullable=True)
    diagnosis_extracted: Mapped[Optional[str]] = mapped_column(String, nullable=True)
    diagnosis_code: Mapped[Optional[str]] = mapped_column(String, nullable=True)
    symptoms: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    duration: Mapped[Optional[str]] = mapped_column(String, nullable=True)
    clinical_findings: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    prior_treatments: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    treatment_response: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    physician_information: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    requested_date: Mapped[Optional[str]] = mapped_column(String, nullable=True)
    
    is_patient_mismatch: Mapped[bool] = mapped_column(Boolean, default=False)
    is_procedure_mismatch: Mapped[bool] = mapped_column(Boolean, default=False)
    mismatch_details: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    
    evidence_quotes_json: Mapped[Optional[str]] = mapped_column(Text, nullable=True)

    case: Mapped["Case"] = relationship(back_populates="intake_result")
    document: Mapped[Optional["Document"]] = relationship()

class PolicyRequirement(Base):
    __tablename__ = "policy_requirements"
    case_id: Mapped[str] = mapped_column(ForeignKey("cases.id"), unique=True)
    policy_status: Mapped[str] = mapped_column(String, default="PENDING")
    payer_id: Mapped[Optional[str]] = mapped_column(String, nullable=True)
    procedure_id: Mapped[Optional[str]] = mapped_column(String, nullable=True)
    requirements_json: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    evidence_json: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    error: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    reviewer_id: Mapped[Optional[str]] = mapped_column(String, nullable=True)
    reviewer_comment: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    
    case: Mapped["Case"] = relationship(back_populates="policy_requirement")

class EvidenceResult(Base):
    __tablename__ = "evidence_results"
    case_id: Mapped[str] = mapped_column(ForeignKey("cases.id"), unique=True)
    evidence_status: Mapped[str] = mapped_column(String, default="PENDING")
    assessment_json: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    missing_evidence_json: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    error: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    revision: Mapped[int] = mapped_column(Integer, default=1)
    case: Mapped["Case"] = relationship(back_populates="evidence_result")

class EvidenceRevision(Base):
    __tablename__ = "evidence_revisions"
    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    case_id: Mapped[str] = mapped_column(ForeignKey("cases.id"))
    revision_number: Mapped[int] = mapped_column(Integer)
    evidence_status: Mapped[str] = mapped_column(String)
    assessment_json: Mapped[str] = mapped_column(Text)
    missing_evidence_json: Mapped[str] = mapped_column(Text)
    created_at: Mapped[str] = mapped_column(String)
    
    case: Mapped["Case"] = relationship()

class Packet(Base):
    __tablename__ = "packets"
    case_id: Mapped[str] = mapped_column(ForeignKey("cases.id"), unique=True)
    packet_status: Mapped[str] = mapped_column(String, default="PENDING")
    packet_json: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    validation_json: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    error: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    
    # Phase 14 Human Review Tracking
    human_review_status: Mapped[str] = mapped_column(String, default="PENDING")
    workflow_status: Mapped[str] = mapped_column(String, default="WAITING_FOR_HUMAN_REVIEW")
    reviewer_id: Mapped[Optional[str]] = mapped_column(String, nullable=True)
    review_comment: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    packet_revision: Mapped[int] = mapped_column(Integer, default=1)
    
    case: Mapped["Case"] = relationship(back_populates="packet")

class PacketRevision(Base):
    __tablename__ = "packet_revisions"
    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    case_id: Mapped[str] = mapped_column(ForeignKey("cases.id"))
    revision_number: Mapped[int] = mapped_column(Integer)
    created_by: Mapped[str] = mapped_column(String)
    action: Mapped[str] = mapped_column(String) # GENERATED, EDITED
    comment: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    packet_json: Mapped[str] = mapped_column(Text)
    
    case: Mapped["Case"] = relationship()

class PayerResponse(Base):
    __tablename__ = "payer_responses"
    case_id: Mapped[str] = mapped_column(ForeignKey("cases.id"), unique=True)
    decision: Mapped[str] = mapped_column(String)
    reason: Mapped[str] = mapped_column(Text, nullable=True)
    case: Mapped["Case"] = relationship(back_populates="payer_response")

class Submission(Base):
    __tablename__ = "submissions"
    id: Mapped[str] = mapped_column(String, primary_key=True)
    case_id: Mapped[str] = mapped_column(ForeignKey("cases.id"))
    payer_id: Mapped[Optional[str]] = mapped_column(String, nullable=True)
    procedure_id: Mapped[Optional[str]] = mapped_column(String, nullable=True)
    submission_status: Mapped[str] = mapped_column(String, default="PENDING")
    channel: Mapped[str] = mapped_column(String, default="EMAIL")
    recipient: Mapped[str] = mapped_column(String)
    subject: Mapped[str] = mapped_column(String)
    message_id: Mapped[str] = mapped_column(String)
    packet_revision: Mapped[int] = mapped_column(Integer)
    submitted_by: Mapped[str] = mapped_column(String)
    submitted_at: Mapped[str] = mapped_column(String)
    
    case: Mapped["Case"] = relationship()

class Appeal(Base):
    __tablename__ = "appeals"
    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    case_id: Mapped[str] = mapped_column(ForeignKey("cases.id"), unique=True)
    appeal_status: Mapped[str] = mapped_column(String, default="PENDING")
    
    analysis_json: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    supporting_evidence_json: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    draft_content: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    
    review_status: Mapped[str] = mapped_column(String, default="PENDING")
    review_comment: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    reviewer_id: Mapped[Optional[str]] = mapped_column(String, nullable=True)
    reviewed_at: Mapped[Optional[str]] = mapped_column(String, nullable=True)
    
    revision: Mapped[int] = mapped_column(Integer, default=1)
    # Number of completed appeal cycles; used to enforce the appeal loop limit.
    cycle_count: Mapped[int] = mapped_column(Integer, default=0)
    original_submission_id: Mapped[Optional[str]] = mapped_column(String, nullable=True)
    appeal_submission_id: Mapped[Optional[str]] = mapped_column(String, nullable=True)
    
    case: Mapped["Case"] = relationship(back_populates="appeal")


class CostEstimate(Base):
    __tablename__ = "cost_estimates"
    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    case_id: Mapped[str] = mapped_column(ForeignKey("cases.id"), unique=True)
    cost_status: Mapped[str] = mapped_column(String, default="PENDING")
    authorization_number: Mapped[Optional[str]] = mapped_column(String, nullable=True)
    estimated_at: Mapped[Optional[str]] = mapped_column(String, nullable=True)
    
    inputs_json: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    calculation_json: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    estimate_json: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    error_message: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    
    review_status: Mapped[str] = mapped_column(String, default="PENDING")
    review_comment: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    reviewer_id: Mapped[Optional[str]] = mapped_column(String, nullable=True)
    reviewed_at: Mapped[Optional[str]] = mapped_column(String, nullable=True)
    
    revision: Mapped[int] = mapped_column(Integer, default=1)
    
    case: Mapped["Case"] = relationship(back_populates="cost_estimate")


class CostEstimateRevision(Base):
    __tablename__ = "cost_estimate_revisions"
    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    case_id: Mapped[str] = mapped_column(ForeignKey("cases.id"))
    revision_number: Mapped[int] = mapped_column(Integer)
    created_by: Mapped[str] = mapped_column(String)
    action: Mapped[str] = mapped_column(String)
    comment: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    inputs_json: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    calculation_json: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    estimate_json: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    created_at: Mapped[str] = mapped_column(String)
    
    case: Mapped["Case"] = relationship()

class AuditLog(Base):
    __tablename__ = "audit_logs"
    case_id: Mapped[Optional[str]] = mapped_column(ForeignKey("cases.id"), nullable=True)
    action: Mapped[str] = mapped_column(String)
    actor: Mapped[str] = mapped_column(String)
    details: Mapped[str] = mapped_column(Text, nullable=True)
    case: Mapped[Optional["Case"]] = relationship(back_populates="audit_logs")

class InsurerDecision(Base):
    __tablename__ = "insurer_decisions"
    case_id: Mapped[str] = mapped_column(ForeignKey("cases.id"))
    submission_id: Mapped[Optional[str]] = mapped_column(String, nullable=True)
    email_message_id: Mapped[str] = mapped_column(String, unique=True)
    payer_id: Mapped[str] = mapped_column(String)
    procedure_id: Mapped[str] = mapped_column(String)
    decision_status: Mapped[str] = mapped_column(String) # APPROVED, DENIED, UNRECOGNIZED
    authorization_number: Mapped[Optional[str]] = mapped_column(String, nullable=True)
    denial_code: Mapped[Optional[str]] = mapped_column(String, nullable=True)
    denial_reason: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    decision_date: Mapped[Optional[str]] = mapped_column(String, nullable=True)
    raw_subject: Mapped[Optional[str]] = mapped_column(String, nullable=True)
    received_at: Mapped[str] = mapped_column(String)
    processed_at: Mapped[str] = mapped_column(String)
    processing_error: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    
    case: Mapped["Case"] = relationship()
