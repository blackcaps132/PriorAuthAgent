import os
import json
import logging
from datetime import datetime, timezone
from typing import Dict, Any, Optional
from sqlalchemy.orm import Session

from app.models.domain import Case, Payer, Procedure, Patient

logger = logging.getLogger(__name__)

FEE_SCHEDULE_PATH = os.path.join(
    os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))),
    "data",
    "benefit_fee_schedule.json"
)


def _load_schedule() -> Dict[str, Any]:
    try:
        if os.path.exists(FEE_SCHEDULE_PATH):
            with open(FEE_SCHEDULE_PATH, "r", encoding="utf-8") as f:
                return json.load(f)
    except Exception as exc:
        logger.warning(f"Failed to read benefit_fee_schedule.json ({exc}); using built-in defaults.")
    return {"procedures": {}, "payers": {}}


def fetch_benefit_and_fee_schedule(case_id: str, db: Session) -> Dict[str, Any]:
    """
    Simulates a real-world hospital Revenue Cycle integration:
      1. Contracted Payer Fee Schedule lookup (Procedure + Payer -> Allowed Amount)
      2. Real-Time EDI 271 Eligibility & Benefit Accumulator lookup (Payer + Patient -> Deductible, Copay, Coinsurance, OOP Max)
    """
    schedule = _load_schedule()
    procedures_cfg = schedule.get("procedures", {})
    payers_cfg = schedule.get("payers", {})

    case_obj = db.query(Case).filter(Case.id == case_id).first()
    payer_id = case_obj.payer_id if case_obj else "_default"
    procedure_id = (case_obj.procedure_id if case_obj and case_obj.procedure_id else "_default")

    payer_db = db.query(Payer).filter(Payer.id == payer_id).first() if case_obj else None
    proc_db = db.query(Procedure).filter(Procedure.id == procedure_id).first() if (case_obj and case_obj.procedure_id) else None
    patient_db = db.query(Patient).filter(Patient.id == case_obj.patient_id).first() if case_obj else None

    proc_entry = procedures_cfg.get(procedure_id) or procedures_cfg.get("_default") or {
        "code": proc_db.code if proc_db else "99999",
        "name": proc_db.name if proc_db else "Medical Procedure",
        "base_allowed_amount": 550.00,
        "fee_schedule_code": "FS-STD-2026",
        "service_category": "Outpatient Medical Service",
    }

    payer_entry = payers_cfg.get(payer_id) or payers_cfg.get("_default") or {
        "name": payer_db.name if payer_db else "Commercial Insurance",
        "plan_name": "Standard Commercial Plan",
        "rate_multiplier": 1.0,
        "deductible_remaining": 150.00,
        "copay": 25.00,
        "coinsurance_rate": 0.20,
        "out_of_pocket_max": 3000.00,
        "remaining_out_of_pocket_max": 2500.00,
        "in_network": True,
    }

    base_allowed = float(proc_entry.get("base_allowed_amount", 550.00))
    multiplier = float(payer_entry.get("rate_multiplier", 1.0))
    negotiated_allowed = round(base_allowed * multiplier, 2)

    inputs = {
        "allowed_amount": negotiated_allowed,
        "deductible_remaining": float(payer_entry.get("deductible_remaining", 150.00)),
        "copay": float(payer_entry.get("copay", 25.00)),
        "coinsurance_rate": float(payer_entry.get("coinsurance_rate", 0.20)),
        "out_of_pocket_max": float(payer_entry.get("out_of_pocket_max", 3000.00)),
        "remaining_out_of_pocket_max": float(
            payer_entry.get("remaining_out_of_pocket_max", payer_entry.get("out_of_pocket_max", 3000.00))
        ),
        "in_network": bool(payer_entry.get("in_network", True)),
    }

    metadata = {
        "edi_trace_id": f"EDI271-{case_id.replace('PA-', '')}",
        "fee_schedule_code": proc_entry.get("fee_schedule_code", "FS-STD-2026"),
        "service_category": proc_entry.get("service_category", "Diagnostic / Medical Service"),
        "plan_name": payer_entry.get("plan_name", "Commercial Plan"),
        "payer_id": payer_id,
        "payer_name": payer_db.name if payer_db else payer_entry.get("name", payer_id),
        "procedure_id": procedure_id,
        "procedure_name": proc_db.name if proc_db else proc_entry.get("name", procedure_id),
        "procedure_code": proc_db.code if proc_db else proc_entry.get("code", "N/A"),
        "patient_name": f"{patient_db.first_name} {patient_db.last_name}" if patient_db else (case_obj.patient_id if case_obj else "Patient"),
        "synced_at": datetime.now(timezone.utc).isoformat(),
    }

    return {
        "inputs": inputs,
        "metadata": metadata,
    }
