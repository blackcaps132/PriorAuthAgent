from pydantic import BaseModel, Field
from typing import Optional

class SubmissionRequest(BaseModel):
    submitted_by: str = Field(description="ID of the user submitting the request")

class SimulatorApproveRequest(BaseModel):
    authorization_number: Optional[str] = Field("AUTH-SIM-001", description="Synthetic auth number")
    valid_until: Optional[str] = Field("2027-01-01", description="Synthetic valid until date")

class SimulatorDenyRequest(BaseModel):
    denial_code: Optional[str] = Field("SIM-001", description="Synthetic denial code")
    denial_reason: Optional[str] = Field("Required documentation was not sufficient.", description="Synthetic denial reason")

class SimulatorMoreInfoRequest(BaseModel):
    denial_code: Optional[str] = Field("SIM-INFO-001", description="Synthetic information-request code")
    denial_reason: Optional[str] = Field(
        "Additional clinical documentation is required before a determination can be made.",
        description="What the payer is asking for",
    )
