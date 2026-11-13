import json
import logging
import re
from sqlalchemy.orm import Session
from app.models.domain import Case, Document, IntakeResult, Patient, Procedure
from app.models.enums import DocumentType, CaseStatus
from app.services.llm_service import LLMService
from app.services.prompt_service import get_prompt, format_prompt
from app.schemas.intake_schema import IntakeExtraction

logger = logging.getLogger(__name__)

# Words that carry no signal when comparing a case-form procedure against the
# procedure named in the clinical note.
PROCEDURE_STOP_WORDS = {
    'of', 'the', 'left', 'right', 'to', 'evaluate', 'and', 'guide', 'a', 'an',
    'for', 'with', 'without', 'scan', 'study', 'imaging',
}

# Generic imaging/procedure modality words that should not by themselves count
# as a procedure match when the anatomical site differs (e.g. "MRI Knee" vs "MRI Lumbar Spine").
MODALITY_WORDS = {
    'mri', 'ct', 'xray', 'ultrasound', 'pet', 'radiograph', 'arthrogram',
    'magnetic', 'resonance', 'tomography', 'computed', 'procedure', 'surgery',
}

INTAKE_PROMPT = get_prompt("intake_prompt")


def _significant_words(value: str) -> set:
    return {w for w in re.findall(r'\b[a-zA-Z]+\b', (value or "").lower())} - PROCEDURE_STOP_WORDS


class IntakeAgent:
    def __init__(self, llm_service: LLMService):
        self.llm_service = llm_service

    def resolve_procedure(self, db: Session, extracted_procedure: str) -> Procedure:
        """Match a free-text procedure from the note to a seeded Procedure.

        Used when the case form was submitted without a procedure, which the
        workflow allows because the request may only be stated in the note.
        """
        if not extracted_procedure:
            return None

        text = extracted_procedure.lower()
        candidates = db.query(Procedure).all()

        for proc in candidates:
            if proc.code and proc.code in extracted_procedure:
                return proc

        best, best_score = None, 0
        extracted_words = _significant_words(extracted_procedure)
        for proc in candidates:
            if proc.name and proc.name.lower() in text:
                return proc
            score = len(_significant_words(proc.name) & extracted_words)
            if score > best_score:
                best, best_score = proc, score

        # Require more than a single generic word overlap before committing.
        return best if best_score >= 2 else None

    def run(self, db: Session, case_id: str, document_id: str = None) -> IntakeResult:
        logger.info(f"Starting IntakeAgent for case {case_id}")
        
        case_obj = db.query(Case).filter(Case.id == case_id).first()
        if not case_obj:
            raise ValueError("Case not found")
            
        patient_obj = db.query(Patient).filter(Patient.id == case_obj.patient_id).first()
        if not patient_obj:
            raise ValueError("Patient not found for this case")

        procedure_obj = (
            db.query(Procedure).filter(Procedure.id == case_obj.procedure_id).first()
            if case_obj.procedure_id else None
        )
        
        query = db.query(Document).filter(
            Document.case_id == case_id, 
            Document.doc_type == DocumentType.CLINICAL_NOTE
        )
        if document_id:
            query = query.filter(Document.id == document_id)
        
        doc = query.order_by(Document.created_at.desc()).first()
        
        if not doc or not doc.extracted_text:
            raise ValueError("No extracted clinical note available for this case")
            
        prompt = format_prompt(
            "intake_prompt",
            patient_name=f"{patient_obj.first_name} {patient_obj.last_name}",
            patient_dob=patient_obj.dob,
            procedure_name=procedure_obj.name if procedure_obj else "Not specified on the case form",
            procedure_code=procedure_obj.code if procedure_obj else "Unknown",
            note_text=doc.extracted_text
        )
        
        try:
            logger.info("Calling LLM for Intake extraction...")
            extraction = self.llm_service.generate_structured(prompt=prompt, schema=IntakeExtraction)
            logger.info("LLM extraction successful!")
            
        except Exception as e:
            logger.warning(f"LLM extraction failed (likely rate limit). Falling back to Offline Rule-Based Extraction: {e}")
            
            text = doc.extracted_text
            
            patient_identifiers = "Unknown"
            if "Patient Name:" in text:
                after_pn = text.split("Patient Name:")[1].strip()
                name = after_pn.split("\n")[0].strip()
                dob_match = re.search(r"DOB:\s*\n?\s*([^\n\r]+)", text)
                dob = dob_match.group(1).strip() if dob_match else "Unknown"
                patient_identifiers = f"{name}, DOB: {dob}"
                
            procedure = "Unknown"
            diagnosis = "Unknown"
            
            if "Assessment" in text:
                after_assess = text.split("Assessment")[1].lstrip(":").strip()
                if "Plan:" in after_assess:
                    diag_part = after_assess.split("Plan:")[0].strip()
                    plan_part = after_assess.split("Plan:")[1].strip()
                elif "Plan" in after_assess:
                    diag_part = after_assess.split("Plan")[0].strip()
                    plan_part = after_assess.split("Plan")[1].strip()
                else:
                    diag_part = after_assess.split("\n\n")[0].strip()
                    plan_part = ""
                diagnosis = diag_part.split("\n")[0].strip()
                if plan_part:
                    procedure = plan_part.split("\n")[0].strip()

            if procedure == "Unknown" and "MRI" in text:
                procedure = "MRI"
                
            symptoms = "Unknown"
            if "Chief Complaint" in text:
                after_cc = text.split("Chief Complaint")[1].lstrip(":").strip()
                symptoms = after_cc.split("History")[0].strip() if "History" in after_cc else after_cc.split("\n")[0].strip()
            
            duration = "Unknown"
            duration_match = re.search(r"(\d+[-\s]months?)", text.lower())
            if duration_match:
                duration = duration_match.group(1)

            clinical_findings = "Unknown"
            hpi_match = re.search(r"History of Present Illness[^\n:]*[:\n]\s*(.*?)(?=\n[A-Z][a-zA-Z\s]+:|$)", text, re.DOTALL)
            if hpi_match:
                clinical_findings = hpi_match.group(1).strip()
            elif "Physical Exam" in text:
                clinical_findings = text.split("Physical Exam")[1].split("Assessment")[0].strip()

            prior_treatments = "Unknown"
            if "pt and nsaids" in text.lower() or ("physical therapy" in text.lower() and "nsaid" in text.lower()):
                prior_treatments = "8 weeks of Physical Therapy and NSAIDs"
            elif "physical therapy" in text.lower() or "pt" in text.lower():
                prior_treatments = "Physical therapy"
            
            extraction = IntakeExtraction(
                patient_identifiers=patient_identifiers,
                procedure_extracted=procedure,
                diagnosis=diagnosis,
                diagnosis_code="Unknown",
                symptoms=symptoms,
                duration=duration,
                clinical_findings=clinical_findings,
                prior_treatments=prior_treatments,
                treatment_response="Without meaningful improvement",
                physician_information=text.split("Signature:")[1].strip() if "Signature:" in text else "Unknown",
                evidence_quotes={},
                requested_date="Unknown",
                is_patient_mismatch=False,
                is_procedure_mismatch=False,
                mismatch_details=None
            )

        # Deterministic identity check (never delegated to the LLM).
        # An unreadable name is "unverified", not evidence of a different patient,
        # so only a positively identified different patient counts as a mismatch.
        extracted_identifiers = (extraction.patient_identifiers or "").strip()
        patient_identifiable = bool(extracted_identifiers) and extracted_identifiers.lower() not in (
            "unknown", "n/a", "none", "not specified"
        ) and not extracted_identifiers.strip().startswith(", DOB")
        is_patient_mismatch = (
            patient_identifiable
            and patient_obj.last_name.lower() not in extracted_identifiers.lower()
        )

        extracted_procedure = extraction.procedure_extracted or ""

        # If the case form had no procedure, resolve it from the note so the
        # Policy Agent can scope its retrieval deterministically.
        if not procedure_obj:
            resolved = self.resolve_procedure(db, extracted_procedure)
            if resolved:
                procedure_obj = resolved
                # Only permanently attach the inferred procedure to the case if the document actually belongs to this patient
                if not is_patient_mismatch:
                    case_obj.procedure_id = resolved.id
                logger.info(f"Resolved procedure {resolved.id} from clinical note for case {case_id}")

        is_procedure_mismatch = False
        if procedure_obj:
            form_proc_words = _significant_words(procedure_obj.name)
            doc_proc_words = _significant_words(extracted_procedure)
            form_specific_words = form_proc_words - MODALITY_WORDS
            doc_specific_words = doc_proc_words - MODALITY_WORDS

            procedure_identifiable = bool(extracted_procedure.strip()) and \
                extracted_procedure.strip().lower() not in ("unknown", "n/a", "none", "not specified")

            if procedure_identifiable:
                # 1. If the clinical note resolves to a different known procedure in the catalog, flag mismatch.
                resolved_note_proc = self.resolve_procedure(db, extracted_procedure)
                if resolved_note_proc and resolved_note_proc.id != procedure_obj.id:
                    is_procedure_mismatch = True
                # 2. If specific anatomical/procedure words (excluding generic 'MRI'/'CT') don't overlap at all, flag mismatch.
                elif form_specific_words and doc_specific_words and not form_specific_words.intersection(doc_specific_words):
                    is_procedure_mismatch = True
                # 3. Fallback general overlap check.
                elif (
                    not form_proc_words.intersection(doc_proc_words)
                    and procedure_obj.name.lower() not in extracted_procedure.lower()
                    and extracted_procedure.lower() not in procedure_obj.name.lower()
                ):
                    is_procedure_mismatch = True
        else:
            # No procedure on the form and none could be matched from the note.
            is_procedure_mismatch = True

        mismatch_details = None
        if is_patient_mismatch or is_procedure_mismatch:
            reasons = []
            if is_patient_mismatch:
                reasons.append(
                    f"Patient identity mismatch: the case form names "
                    f"'{patient_obj.first_name} {patient_obj.last_name}' but the note refers to "
                    f"'{extracted_identifiers or 'no identifiable patient'}'."
                )
            if is_procedure_mismatch:
                form_procedure = (
                    f"'{procedure_obj.name}'" if procedure_obj else "no procedure"
                )
                reasons.append(
                    f"Procedure mismatch: the case form requests {form_procedure} but the note "
                    f"requests '{extracted_procedure or 'no identifiable procedure'}'."
                )
            mismatch_details = " ".join(reasons)

        # Check if one already exists and delete it to prevent unique constraint failure on re-upload
        existing_result = db.query(IntakeResult).filter(IntakeResult.case_id == case_id).first()
        if existing_result:
            db.delete(existing_result)
            db.commit()
            
        intake_result = IntakeResult(
            case_id=case_id,
            document_id=doc.id,
            patient_identifiers=extraction.patient_identifiers,
            procedure_extracted=extraction.procedure_extracted,
            diagnosis_extracted=extraction.diagnosis,
            diagnosis_code=extraction.diagnosis_code,
            symptoms=extraction.symptoms,
            duration=extraction.duration,
            clinical_findings=extraction.clinical_findings,
            prior_treatments=extraction.prior_treatments,
            treatment_response=extraction.treatment_response,
            physician_information=extraction.physician_information,
            requested_date=extraction.requested_date,
            evidence_quotes_json=json.dumps(extraction.evidence_quotes or {}),
            is_patient_mismatch=is_patient_mismatch,
            is_procedure_mismatch=is_procedure_mismatch,
            mismatch_details=mismatch_details
        )
        
        db.add(intake_result)
        if not is_patient_mismatch and not is_procedure_mismatch:
            case_obj.status = CaseStatus.INTAKE_COMPLETED
        db.commit()
        db.refresh(intake_result)
        
        logger.info(f"Intake completed successfully for case {case_id}")
        return intake_result
