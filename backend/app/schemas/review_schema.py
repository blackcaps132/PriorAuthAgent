from pydantic import BaseModel, Field
from typing import Optional, Dict, Any, List

class ReviewRequest(BaseModel):
    decision: str = Field(description="APPROVE, REJECT, or EDIT")
    reviewer_id: str = Field(description="ID of the reviewer")
    comment: Optional[str] = Field(None, description="Optional comment")
    changes: Optional[Dict[str, Any]] = Field(None, description="Only for EDIT decision. The modified packet data.")

class RevisionHistoryItem(BaseModel):
    revision: int
    created_by: str
    created_at: str
    action: str
    comment: Optional[str] = None
