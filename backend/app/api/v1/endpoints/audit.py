from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from typing import List, Dict, Any

from app.api import deps
from app.models.domain import AuditLog, Case

router = APIRouter()

@router.get("/cases/{case_id}/audit")
def get_audit(case_id: str, db: Session = Depends(deps.get_db)):
    case_obj = db.query(Case).filter(Case.id == case_id).first()
    if not case_obj:
        raise HTTPException(status_code=404, detail={"error": {"code": "CASE_NOT_FOUND"}})
        
    logs = db.query(AuditLog).filter(AuditLog.case_id == case_id).order_by(AuditLog.created_at.asc()).all()
    
    events = []
    for log in logs:
        events.append({
            "event_id": str(log.id),
            "event_type": log.action,
            "actor": log.actor,
            "timestamp": str(log.created_at),
            "metadata": {"details": log.details} if log.details else {}
        })
        
    return {
        "case_id": case_id,
        "events": events
    }

@router.get("/audit")
def get_all_audit(
    limit: int = 150,
    db: Session = Depends(deps.get_db)
):
    logs = db.query(AuditLog).order_by(AuditLog.created_at.desc()).limit(limit).all()
    events = []
    for log in logs:
        events.append({
            "event_id": str(log.id),
            "case_id": log.case_id,
            "event_type": log.action,
            "actor": log.actor,
            "timestamp": str(log.created_at),
            "metadata": {"details": log.details} if log.details else {}
        })
    return {
        "total": len(events),
        "events": events
    }

