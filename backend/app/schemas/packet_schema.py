from pydantic import BaseModel, Field
from typing import List, Optional, Dict, Any

class MedicalNecessityLetter(BaseModel):
    patient_information: str = Field(description="Summary of patient details")
    requested_procedure: str = Field(description="Procedure requested")
    diagnosis_clinical_indication: str = Field(description="Diagnosis and indication")
    relevant_clinical_history: str = Field(description="Clinical history and prior treatments")
    policy_requirement_alignment: str = Field(description="How the evidence aligns with policy requirements")
    medical_necessity_explanation: str = Field(description="Draft explanation of why it is medically necessary")
    warning_label: str = Field(default="DRAFT — REQUIRES HUMAN REVIEW", description="Must explicitly state this is a draft.")

class PacketAgentExtraction(BaseModel):
    """LLM output specifically for generating the Medical Necessity Letter narrative"""
    letter: MedicalNecessityLetter = Field(description="The structured medical necessity letter draft.")
