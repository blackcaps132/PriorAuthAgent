"""Builds the clinical context the Evidence Agent reasons over.

A policy requirement declares *where* its evidence must come from
(``evidence_source``), so the context is assembled as three clearly separated
buckets rather than one undifferentiated blob of text:

``intake``
    The current clinical note, as extracted by the Intake Agent.
``patient_history``
    Intake records from the patient's earlier cases - prior checkups,
    treatments, durations and outcomes.
``clinical_documents``
    Supporting report metadata plus extracted text, including any document
    uploaded to satisfy a specific ``requirement_id``.

Both the LangGraph node and the REST endpoint build their context here so a
case looks identical whichever path produced it.
"""

import json
import logging
from typing import Any, Dict, List, Optional, Set

from sqlalchemy.orm import Session

from app.models.domain import Case, Document, IntakeResult, PolicyRequirement
from app.models.enums import DocumentType

logger = logging.getLogger(__name__)

# Bounds on the clinical context handed to the Evidence Agent. Without these the
# prompt grows with every document ever uploaded for a patient and eventually
# exceeds the model's context/rate limits.
MAX_EVIDENCE_DOCUMENTS = 10
MAX_EVIDENCE_CHARS_PER_DOCUMENT = 4000
MAX_HISTORY_RECORDS = 10

INTAKE_SOURCE_PREFIX = "INTAKE"
HISTORY_SOURCE_PREFIX = "HISTORY"


def _enum_value(value: Any) -> Any:
    return getattr(value, "value", value)


def _intake_payload(intake: IntakeResult) -> Dict[str, Any]:
    return {
        "procedure": intake.procedure_extracted,
        "diagnosis": intake.diagnosis_extracted,
        "diagnosis_code": intake.diagnosis_code,
        "symptoms": intake.symptoms,
        "duration": intake.duration,
        "clinical_findings": intake.clinical_findings,
        "prior_treatments": intake.prior_treatments,
        "treatment_response": intake.treatment_response,
        "physician_information": intake.physician_information,
        "requested_date": intake.requested_date,
    }


def build_patient_evidence(db: Session, case_id: str) -> Dict[str, Any]:
    """Assemble the three evidence buckets for a case."""
    from app.models.domain import PatientHistory
    case_obj = db.query(Case).filter(Case.id == case_id).first()
    patient_id = case_obj.patient_id if case_obj else None

    # --- Current clinical information (Intake Agent output) ---
    intake = db.query(IntakeResult).filter(IntakeResult.case_id == case_id).first()
    intake_bucket: Dict[str, Any] = {}
    if intake:
        intake_bucket = {
            "source_id": f"{INTAKE_SOURCE_PREFIX}:{case_id}",
            "source_type": "INTAKE",
            "case_id": case_id,
            **_intake_payload(intake),
        }

    # --- Relevant history from the patient database ---
    history: List[Dict[str, Any]] = []
    if patient_id:
        ph_records = (
            db.query(PatientHistory)
            .filter(PatientHistory.patient_id == patient_id)
            .order_by(PatientHistory.id.asc())
            .all()
        )
        for record in ph_records:
            history.append({
                "source_id": f"{HISTORY_SOURCE_PREFIX}:{record.id}",
                "source_type": "PATIENT_HISTORY",
                "record_type": record.record_type,
                "description": record.description,
                "start_date": record.start_date,
                "end_date": record.end_date,
                "duration": record.duration,
                "outcome": record.outcome,
            })

    # --- Supporting clinical documents ---
    query = db.query(Document)
    if patient_id:
        query = query.filter(
            (Document.patient_id == patient_id) &
            ((Document.case_id == None) | (Document.case_id == case_id))
        )
    else:
        query = query.filter(Document.case_id == case_id)

    documents = query.order_by(Document.created_at.desc()).all()
    documents.sort(key=lambda d: (
        0 if d.case_id == case_id else (1 if d.case_id is None else 2),
        0 if d.requirement_id is not None else 1,
        0 if d.doc_type != DocumentType.CLINICAL_NOTE else 1,
    ))
    selected = documents[:MAX_EVIDENCE_DOCUMENTS]

    if len(documents) > len(selected):
        logger.info(
            "Evidence context using %s of %s documents for patient %s (capped)",
            len(selected), len(documents), patient_id or "unknown",
        )

    from app.utils.document_parser import resolve_document_file_path
    import os

    clinical_documents = []
    for doc in selected:
        text = doc.extracted_text or ""
        if (not text or text.strip() == "Metadata only; actual physical file stored.") and (doc.file_path or doc.filename):
            real_path = resolve_document_file_path(doc.file_path or "", doc.filename)
            if real_path and os.path.exists(real_path):
                try:
                    import pymupdf
                    pdf_doc = pymupdf.open(real_path)
                    text = "".join(p.get_text() for p in pdf_doc).strip()
                    if text:
                        doc.extracted_text = text
                        db.commit()
                except Exception as parse_err:
                    logger.warning(f"Failed to auto-extract text for {doc.filename}: {parse_err}")

        clinical_documents.append({
            "source_id": doc.id,
            "source_type": "CLINICAL_DOCUMENT",
            "document_id": doc.id,
            "requirement_id": doc.requirement_id,
            "document_type": _enum_value(doc.doc_type),
            "document_date": doc.document_date,
            "body_part": doc.body_part,
            "filename": doc.filename,
            "file_reference": doc.file_path,
            "case_id": doc.case_id,
            "extracted_text": text[:MAX_EVIDENCE_CHARS_PER_DOCUMENT] if text else "Clinical report on file.",
            "date": str(doc.created_at) if getattr(doc, "created_at", None) else "Unknown"
        })

    return {
        "intake": intake_bucket,
        "patient_history": history,
        "clinical_documents": clinical_documents,
    }


def collect_valid_source_ids(patient_evidence: Dict[str, Any]) -> Set[str]:
    """Every source ID the Evidence Agent is allowed to cite.

    Citations outside this set are treated as hallucinations and stripped.
    """
    source_ids: Set[str] = set()

    intake = patient_evidence.get("intake") or {}
    if intake.get("source_id"):
        source_ids.add(intake["source_id"])

    for bucket in ("patient_history", "clinical_documents"):
        for item in patient_evidence.get(bucket) or []:
            if item.get("source_id"):
                source_ids.add(item["source_id"])

    return source_ids


def find_requirement(db: Session, case_id: str, requirement_id: str) -> Optional[Dict[str, Any]]:
    """Return the case's policy requirement with this ID, or None."""
    policy = db.query(PolicyRequirement).filter(PolicyRequirement.case_id == case_id).first()
    if not policy or not policy.requirements_json:
        return None
    try:
        requirements = json.loads(policy.requirements_json)
    except (TypeError, ValueError):
        return None

    for req in requirements:
        if req.get("requirement_id") == requirement_id:
            return req
    return None


def resolve_document_type(value: Any, default: DocumentType = DocumentType.OTHER) -> DocumentType:
    """Coerce a document-type string into the enum, falling back to OTHER."""
    if isinstance(value, DocumentType):
        return value
    if not value:
        return default
    try:
        return DocumentType(value)
    except ValueError:
        logger.warning("Unknown document type '%s'; storing as %s", value, default.value)
        return default
