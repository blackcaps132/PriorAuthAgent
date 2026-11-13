import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from app.db.base_class import Base
from app.models import domain
from app.crud import patient, payer, procedure, case
from app.schemas.domain import PatientCreate, PayerCreate, ProcedureCreate, CaseCreate, CaseUpdate
from app.models.enums import CaseStatus

SQLALCHEMY_DATABASE_URL = "sqlite:///:memory:"
engine = create_engine(SQLALCHEMY_DATABASE_URL, connect_args={"check_same_thread": False})
TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)

@pytest.fixture(scope="module")
def db():
    Base.metadata.create_all(bind=engine)
    db = TestingSessionLocal()
    yield db
    db.close()
    Base.metadata.drop_all(bind=engine)

def test_crud_patient(db):
    patient_in = PatientCreate(first_name="John", last_name="Doe", dob="1980-01-01")
    patient_obj = patient.create(db, obj_in=patient_in)
    assert patient_obj.id is not None
    assert patient_obj.first_name == "John"
    
    fetched = patient.get(db, id=patient_obj.id)
    assert fetched.id == patient_obj.id

def test_crud_case(db):
    patient_in = PatientCreate(first_name="Jane", last_name="Smith", dob="1990-01-01")
    patient_obj = patient.create(db, obj_in=patient_in)
    
    payer_in = PayerCreate(name="HealthCorp")
    payer_obj = payer.create(db, obj_in=payer_in)
    
    procedure_in = ProcedureCreate(code="MRI001", name="Knee MRI")
    procedure_obj = procedure.create(db, obj_in=procedure_in)
    
    case_in = CaseCreate(patient_id=patient_obj.id, payer_id=payer_obj.id, procedure_id=procedure_obj.id)
    case_obj = case.create(db, obj_in=case_in)
    
    assert case_obj.id is not None
    assert case_obj.status == CaseStatus.DRAFT
    
    # Update status
    case_up = CaseUpdate(status=CaseStatus.INTAKE_COMPLETED)
    case_updated = case.update(db, db_obj=case_obj, obj_in=case_up)
    
    assert case_updated.status == CaseStatus.INTAKE_COMPLETED
