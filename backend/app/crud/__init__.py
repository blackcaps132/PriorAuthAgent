from app.crud.base import CRUDBase
from app.models.domain import Patient, Payer, Procedure, Case, Document, IntakeResult, PolicyRequirement, EvidenceResult, Packet, PayerResponse, Appeal, CostEstimate, AuditLog
from app.schemas.domain import PatientCreate, PayerCreate, ProcedureCreate, CaseCreate, CaseUpdate
from pydantic import BaseModel

# Initialize generic CRUD instances for all models
patient = CRUDBase[Patient, PatientCreate, BaseModel](Patient)
payer = CRUDBase[Payer, PayerCreate, BaseModel](Payer)
procedure = CRUDBase[Procedure, ProcedureCreate, BaseModel](Procedure)
case = CRUDBase[Case, CaseCreate, CaseUpdate](Case)
document = CRUDBase[Document, BaseModel, BaseModel](Document)
intake_result = CRUDBase[IntakeResult, BaseModel, BaseModel](IntakeResult)
policy_requirement = CRUDBase[PolicyRequirement, BaseModel, BaseModel](PolicyRequirement)
evidence_result = CRUDBase[EvidenceResult, BaseModel, BaseModel](EvidenceResult)
packet = CRUDBase[Packet, BaseModel, BaseModel](Packet)
payer_response = CRUDBase[PayerResponse, BaseModel, BaseModel](PayerResponse)
appeal = CRUDBase[Appeal, BaseModel, BaseModel](Appeal)
cost_estimate = CRUDBase[CostEstimate, BaseModel, BaseModel](CostEstimate)
audit_log = CRUDBase[AuditLog, BaseModel, BaseModel](AuditLog)
