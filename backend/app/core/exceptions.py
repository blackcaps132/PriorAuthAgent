from fastapi import Request
from fastapi.responses import JSONResponse
from app.schemas.base import ErrorResponse
import logging

logger = logging.getLogger(__name__)

class AppException(Exception):
    def __init__(self, message: str, status_code: int = 400, error_code: str = "BAD_REQUEST", details: dict = None):
        super().__init__(message)
        self.message = message
        self.status_code = status_code
        self.error_code = error_code
        self.details = details

async def app_exception_handler(request: Request, exc: AppException):
    logger.error(f"AppException: {exc.message} - details: {exc.details}")
    request_id = getattr(request.state, "request_id", None)
    
    return JSONResponse(
        status_code=exc.status_code,
        content=ErrorResponse(
            success=False,
            message=exc.message,
            error_code=exc.error_code,
            details=exc.details,
            request_id=request_id
        ).model_dump()
    )

async def unhandled_exception_handler(request: Request, exc: Exception):
    logger.error(f"Unhandled Exception: {exc}", exc_info=True)
    request_id = getattr(request.state, "request_id", None)
    
    return JSONResponse(
        status_code=500,
        content=ErrorResponse(
            success=False,
            message="An unexpected error occurred.",
            error_code="INTERNAL_SERVER_ERROR",
            request_id=request_id
        ).model_dump()
    )
