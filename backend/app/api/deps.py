from fastapi import Request
from typing import Generator
from app.db.session import SessionLocal

def get_request_id(request: Request) -> str:
    """Dependency to retrieve the current request ID"""
    return getattr(request.state, "request_id", "unknown")

def get_db() -> Generator:
    """Dependency to provide a database session"""
    try:
        db = SessionLocal()
        yield db
    finally:
        db.close()
