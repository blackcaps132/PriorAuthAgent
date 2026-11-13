from pydantic import BaseModel, ConfigDict
from typing import Generic, TypeVar, Optional, Any
from uuid import UUID

T = TypeVar("T")

class BaseSchema(BaseModel):
    model_config = ConfigDict(from_attributes=True)

class StandardResponse(BaseModel, Generic[T]):
    success: bool = True
    message: Optional[str] = None
    data: Optional[T] = None
    request_id: Optional[str] = None

class ErrorResponse(BaseModel):
    success: bool = False
    message: str
    error_code: str
    details: Optional[Any] = None
    request_id: Optional[str] = None
