from pydantic import BaseModel, Field
from typing import Optional, Dict

class IntakeExtraction(BaseModel):
    patient_identifiers: Optional[str] = Field(description="Name, DOB, or other identifying details of the patient in the note.")
    procedure_extracted: Optional[str] = Field(description="The requested procedure identified in the note.")
    diagnosis: Optional[str] = Field(description="The primary diagnosis or reason for request.")
    diagnosis_code: Optional[str] = Field(description="ICD-10 or other explicit diagnosis code.")
    symptoms: Optional[str] = Field(description="Symptoms reported by the patient.")
    duration: Optional[str] = Field(description="How long the symptoms have been present.")
    clinical_findings: Optional[str] = Field(description="Relevant physical exam or clinical findings.")
    prior_treatments: Optional[str] = Field(description="Treatments already tried (e.g., NSAIDs, PT, rest).")
    treatment_response: Optional[str] = Field(description="How the patient responded to prior treatments.")
    physician_information: Optional[str] = Field(description="Name or details of the treating physician.")
    requested_date: Optional[str] = Field(description="Date the procedure was requested.")
    
    is_patient_mismatch: bool = Field(description="True if the patient in the note does NOT match the patient on the case.")
    is_procedure_mismatch: bool = Field(description="True if the procedure in the note does NOT match the procedure on the case.")
    mismatch_details: Optional[str] = Field(description="Explanation if there is a mismatch.")
    
    evidence_quotes: Dict[str, str] = Field(
        description="A dictionary mapping the field names to exact quotes from the text that support the extracted value."
    )
