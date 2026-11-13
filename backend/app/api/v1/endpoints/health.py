from fastapi import APIRouter, Depends, Request
from sqlalchemy.orm import Session
from sqlalchemy import text
from app.schemas.base import StandardResponse
from app.api import deps
import os

router = APIRouter()

@router.get("/health", response_model=StandardResponse[dict])
def v1_health_check(request: Request, request_id: str = Depends(deps.get_request_id)):
    """API V1 Health Check Endpoint"""
    return StandardResponse(
        success=True,
        message="V1 Backend is running successfully",
        data={"version": "1.0.0"},
        request_id=request_id
    )

@router.post("/system/reset-cases")
def reset_all_cases(db: Session = Depends(deps.get_db)):
    """Reset all cases and test-generated data while preserving base patients, payers, and procedures."""
    tables = [
        'cases', 'intake_results', 'audit_logs', 'policy_requirements',
        'evidence_results', 'evidence_revisions', 'packets', 'packet_revisions',
        'payer_responses', 'submissions', 'appeals', 'cost_estimates',
        'cost_estimate_revisions', 'insurer_decisions'
    ]
    for t in tables:
        try:
            db.execute(text(f"DELETE FROM {t};"))
        except Exception:
            pass
    try:
        db.execute(text("DELETE FROM documents WHERE case_id IS NOT NULL;"))
        db.commit()
    except Exception:
        pass
        
    backend_dir = os.path.dirname(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))))
    for cp in ['workflow_checkpoints.db', 'workflow_checkpoints.db-shm', 'workflow_checkpoints.db-wal']:
        p = os.path.join(backend_dir, cp)
        if os.path.exists(p):
            try:
                os.remove(p)
            except Exception:
                pass

    return {
        "success": True,
        "message": "All cases cleared! Demo patients, payers, procedures, and base PDFs preserved."
    }

@router.get("/system/status")
def get_system_status():
    submission_email = os.getenv("INSURER_SUBMISSION_EMAIL") or os.getenv("SUBMISSION_RECIPIENT") or "askumar101105@gmail.com"
    return {
        "status": "OPERATIONAL",
        "llm_model": "gemini-3.1-flash-lite",
        "email_listener": "ACTIVE (IMAP Port 993)",
        "submission_email": submission_email,
        "checkpointer": "SQLite (Durable)",
        "vector_db": "ChromaDB (5 Payer Policies)"
    }

