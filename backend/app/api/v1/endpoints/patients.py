from fastapi import APIRouter, Depends, Request
from sqlalchemy.orm import Session
from typing import List
from app.api import deps
from app.crud import patient
from app.schemas.domain import PatientCreate, PatientResponse
from app.schemas.base import StandardResponse
from app.core.exceptions import AppException
from app.services.patient_email_service import get_patient_email

router = APIRouter()


def _serialize_patient(db_patient) -> PatientResponse:
    """Serialize a Patient ORM object and enrich it with its directory email."""
    res = PatientResponse.model_validate(db_patient)
    res.email = get_patient_email(db_patient.id)
    return res


@router.post("/", response_model=StandardResponse[PatientResponse])
def create_patient(
    patient_in: PatientCreate,
    request: Request,
    db: Session = Depends(deps.get_db),
    request_id: str = Depends(deps.get_request_id)
):
    db_patient = patient.create(db, obj_in=patient_in)
    return StandardResponse(
        success=True,
        message="Patient created successfully",
        data=_serialize_patient(db_patient),
        request_id=request_id
    )

@router.get("/", response_model=StandardResponse[List[PatientResponse]])
def get_patients(
    request: Request,
    skip: int = 0,
    limit: int = 100,
    db: Session = Depends(deps.get_db),
    request_id: str = Depends(deps.get_request_id)
):
    patients = patient.get_multi(db, skip=skip, limit=limit)
    return StandardResponse(
        success=True,
        message="Patients retrieved successfully",
        data=[_serialize_patient(p) for p in patients],
        request_id=request_id
    )

@router.get("/{patient_id}", response_model=StandardResponse[PatientResponse])
def get_patient(
    patient_id: str,
    request: Request,
    db: Session = Depends(deps.get_db),
    request_id: str = Depends(deps.get_request_id)
):
    db_patient = patient.get(db, id=patient_id)
    if not db_patient:
        raise AppException(message="Patient not found", status_code=404, error_code="NOT_FOUND")
    return StandardResponse(
        success=True,
        message="Patient retrieved successfully",
        data=_serialize_patient(db_patient),
        request_id=request_id
    )
