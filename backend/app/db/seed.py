import os
import json
import uuid
from sqlalchemy.orm import Session
from app.db.session import SessionLocal, engine
from app.db.base_class import Base
from app.crud import payer, procedure
from app.schemas.domain import PayerCreate, ProcedureCreate
from app.models.domain import Payer, Procedure, Patient, PatientHistory, Document
from app.models.enums import DocumentType, DocumentStatus

from fpdf import FPDF

# Paths
BACKEND_DIR = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
PROJECT_ROOT = os.path.dirname(BACKEND_DIR)
POLICY_DIR = os.path.join(PROJECT_ROOT, "data", "policies")
DOC_DIR = os.path.join(PROJECT_ROOT, "data", "documents")
os.makedirs(POLICY_DIR, exist_ok=True)
os.makedirs(DOC_DIR, exist_ok=True)


PAYERS = [
    {"id": "PAYER_001", "name": "HealthFirst", "effective_date": "2024-01-01", "metadata": {"region": "National", "type": "Commercial"}},
    {"id": "PAYER_002", "name": "CarePlus", "effective_date": "2024-01-01", "metadata": {"region": "West", "type": "Medicare Advantage"}},
    {"id": "PAYER_003", "name": "SecureHealth", "effective_date": "2024-01-01", "metadata": {"region": "East", "type": "Commercial"}},
    {"id": "PAYER_004", "name": "MediChoice", "effective_date": "2024-01-01", "metadata": {"region": "South", "type": "Medicaid MCO"}},
    {"id": "PAYER_005", "name": "PrimeCare", "effective_date": "2024-01-01", "metadata": {"region": "National", "type": "Commercial"}}
]

PROCEDURES = [
    {"id": "PROC_001", "code": "73221", "name": "MRI Knee", "description": "Magnetic resonance imaging, joint of lower extremity; without contrast"},
    {"id": "PROC_002", "code": "72148", "name": "MRI Lumbar Spine", "description": "Magnetic resonance imaging, spinal canal and contents, lumbar; without contrast"},
    {"id": "PROC_003", "code": "71250", "name": "CT Chest", "description": "Computed tomography, thorax; without contrast material"},
    {"id": "PROC_004", "code": "27447", "name": "Knee Replacement", "description": "Arthroplasty, knee, condyle and plateau"},
    {"id": "PROC_005", "code": "97110", "name": "Physical Therapy", "description": "Therapeutic procedure, 1 or more areas, each 15 minutes"}
]

# Policy Content Generation Logic
def generate_policy_markdown(payer_data, procedures):
    md_content = f"# {payer_data['name']} Prior Authorization Policy\n\n"
    md_content += f"**Effective Date:** {payer_data['effective_date']}\n"
    md_content += f"**Region:** {payer_data['metadata']['region']}\n\n"
    
    for proc in procedures:
        md_content += f"## {proc['id']} - {proc['name']} (CPT {proc['code']})\n\n"
        pid = payer_data["id"]
        
        # Highly realistic, procedure-specific requirements
        if proc["code"] == "73221": # MRI Knee
            if pid in ("PAYER_001", "PAYER_003"):
                md_content += "### REQ-MRI-KNEE-01 - Diagnosis\n- **Requirement**: Confirmed diagnosis of internal derangement of knee (e.g., meniscal tear, ACL tear).\n\n"
                md_content += "### REQ-MRI-KNEE-02 - Conservative Treatment\n- **Requirement**: Failure of conservative treatment (PT, NSAIDs) for at least 6 weeks.\n\n"
                md_content += "### REQ-MRI-KNEE-03 - Imaging Prerequisite\n- **Requirement**: Weight-bearing X-ray performed within the last 6 months.\n\n"
            else:
                md_content += "### REQ-MRI-KNEE-01 - Diagnosis\n- **Requirement**: Suspected ligamentous or meniscal injury with positive clinical exam findings.\n\n"
                md_content += "### REQ-MRI-KNEE-02 - Conservative Treatment\n- **Requirement**: 4 weeks of physical therapy completed.\n\n"
                
        elif proc["code"] == "72148": # MRI Lumbar Spine
            md_content += "### REQ-MRI-SPINE-01 - Red Flags\n- **Requirement**: Documentation of red flag symptoms (e.g., cauda equina syndrome, progressive neurologic deficit) OR failure of conservative treatment.\n\n"
            if pid == "PAYER_002":
                md_content += "### REQ-MRI-SPINE-02 - Conservative Treatment\n- **Requirement**: 8 weeks of physical therapy and pharmacological management.\n\n"
            else:
                md_content += "### REQ-MRI-SPINE-02 - Conservative Treatment\n- **Requirement**: 6 weeks of conservative therapy.\n\n"

        elif proc["code"] == "71250": # CT Chest
            md_content += "### REQ-CT-CHEST-01 - Indications\n- **Requirement**: Evaluation of solitary pulmonary nodule >8mm OR unresolved pneumonia after 4 weeks.\n\n"
            md_content += "### REQ-CT-CHEST-02 - Prior Imaging\n- **Requirement**: Abnormal chest X-ray findings requiring further characterization.\n\n"

        elif proc["code"] == "27447": # Knee Replacement
            md_content += "### REQ-TKA-01 - Severity\n- **Requirement**: Severe osteoarthritis confirmed by X-ray (Kellgren-Lawrence grade 3 or 4).\n\n"
            md_content += "### REQ-TKA-02 - Symptoms\n- **Requirement**: Daily pain that interferes with activities of daily living (ADLs).\n\n"
            if pid == "PAYER_005":
                md_content += "### REQ-TKA-03 - Prior Injections\n- **Requirement**: Failed intra-articular corticosteroid injection.\n\n"

        elif proc["code"] == "97110": # Physical Therapy
            md_content += "### REQ-PT-01 - Prescription\n- **Requirement**: Active prescription from referring provider.\n\n"
            md_content += "### REQ-PT-02 - Functional Deficit\n- **Requirement**: Documented functional deficit limiting normal daily activities.\n\n"
            
    return md_content


def generate_pdf(text, filename):
    filepath = os.path.join(DOC_DIR, filename)
    pdf = FPDF()
    pdf.add_page()
    pdf.set_font("Arial", size=12)
    for line in text.split('\n'):
        pdf.cell(200, 10, txt=line.encode('latin-1', 'replace').decode('latin-1'), ln=1)
    pdf.output(filepath)
    return filepath


def seed_database():
    # Setup DB
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    
    try:
        # 1. Payers & Procedures
        for p_data in PAYERS:
            existing = db.query(Payer).filter(Payer.id == p_data["id"]).first()
            if not existing:
                db_payer = Payer(id=p_data["id"], name=p_data["name"], effective_date=p_data["effective_date"], metadata_json=json.dumps(p_data["metadata"]))
                db.add(db_payer)
        for proc_data in PROCEDURES:
            existing = db.query(Procedure).filter(Procedure.id == proc_data["id"]).first()
            if not existing:
                db_proc = Procedure(id=proc_data["id"], code=proc_data["code"], name=proc_data["name"], description=proc_data["description"])
                db.add(db_proc)
        db.commit()

        # 2. Policies
        for p_data in PAYERS:
            content = generate_policy_markdown(p_data, PROCEDURES)
            file_path = os.path.join(POLICY_DIR, f"{p_data['id']}_{p_data['name'].replace(' ', '_')}.md")
            with open(file_path, "w", encoding="utf-8") as f:
                f.write(content)

        # 3. 10 Curated Demo Patients (2 for each Procedure)
        
        # --- PROC_001 (MRI Knee) ---
        # Patient 01 (Perfect)
        pid = "PATIENT_01_KNEE_PERFECT"
        if not db.query(Patient).filter(Patient.id == pid).first():
            db.add(Patient(id=pid, first_name="John", last_name="PerfectKnee", dob="1980-01-01"))
            db.add_all([
                PatientHistory(patient_id=pid, record_type="DIAGNOSIS", description="Internal derangement of right knee, suspected meniscal tear", start_date="2026-06-01"),
                PatientHistory(patient_id=pid, record_type="TREATMENT", description="Physical therapy and NSAIDs", start_date="2026-06-01", duration="8 weeks", outcome="Failed to improve")
            ])
            pdf_path = generate_pdf("RADIOLOGY REPORT\nDate: 2026-08-01\nExam: X-Ray Right Knee\nFindings: Mild osteoarthritis. No fracture. Joint effusion present.\nConclusion: Recommend MRI for suspected meniscal pathology.", "pat01_xray_knee.pdf")
            db.add(Document(id=str(uuid.uuid4()), patient_id=pid, file_path=pdf_path, filename="pat01_xray_knee.pdf", doc_type=DocumentType.XRAY_REPORT, requirement_id="REQ-MRI-KNEE-03", uploaded_by="system", document_date="2026-08-01", body_part="Right Knee"))
            
        # Patient 02 (Missing X-Ray)
        pid = "PATIENT_02_KNEE_MISSING"
        if not db.query(Patient).filter(Patient.id == pid).first():
            db.add(Patient(id=pid, first_name="Jane", last_name="MissingKnee", dob="1985-05-05"))
            db.add_all([
                PatientHistory(patient_id=pid, record_type="DIAGNOSIS", description="Internal derangement of left knee, ACL tear", start_date="2026-07-01"),
                PatientHistory(patient_id=pid, record_type="TREATMENT", description="Physical therapy", start_date="2026-07-01", duration="8 weeks", outcome="No improvement")
            ])

        # --- PROC_002 (MRI Lumbar Spine) ---
        # Patient 03 (Perfect)
        pid = "PATIENT_03_SPINE_PERFECT"
        if not db.query(Patient).filter(Patient.id == pid).first():
            db.add(Patient(id=pid, first_name="Robert", last_name="PerfectSpine", dob="1975-03-10"))
            db.add_all([
                PatientHistory(patient_id=pid, record_type="DIAGNOSIS", description="Progressive neurologic deficit, cauda equina syndrome", start_date="2026-07-01"),
                PatientHistory(patient_id=pid, record_type="TREATMENT", description="Physical therapy and pharmacological management", start_date="2026-07-01", duration="8 weeks", outcome="Failed")
            ])
            pdf_path = generate_pdf("PT NOTES\nCompleted 8 weeks of PT for lumbar spine.\nNo improvement.", "pat03_pt_notes.pdf")
            db.add(Document(id=str(uuid.uuid4()), patient_id=pid, file_path=pdf_path, filename="pat03_pt_notes.pdf", doc_type=DocumentType.CLINICAL_NOTE, requirement_id="REQ-MRI-SPINE-02", uploaded_by="system", document_date="2026-09-01"))
            
        # Patient 04 (Missing PT proof)
        pid = "PATIENT_04_SPINE_MISSING"
        if not db.query(Patient).filter(Patient.id == pid).first():
            db.add(Patient(id=pid, first_name="Mary", last_name="MissingSpine", dob="1982-11-20"))
            db.add_all([
                PatientHistory(patient_id=pid, record_type="DIAGNOSIS", description="Progressive neurologic deficit in lumbar spine", start_date="2026-07-01")
            ])

        # --- PROC_003 (CT Chest) ---
        # Patient 05 (Perfect)
        pid = "PATIENT_05_CHEST_PERFECT"
        if not db.query(Patient).filter(Patient.id == pid).first():
            db.add(Patient(id=pid, first_name="David", last_name="PerfectChest", dob="1965-08-15"))
            db.add_all([
                PatientHistory(patient_id=pid, record_type="DIAGNOSIS", description="Unresolved pneumonia after 5 weeks of treatment", start_date="2026-08-01")
            ])
            pdf_path = generate_pdf("RADIOLOGY REPORT\nChest X-Ray shows abnormal findings requiring further characterization.", "pat05_chest_xray.pdf")
            db.add(Document(id=str(uuid.uuid4()), patient_id=pid, file_path=pdf_path, filename="pat05_chest_xray.pdf", doc_type=DocumentType.XRAY_REPORT, requirement_id="REQ-CT-CHEST-02", uploaded_by="system", document_date="2026-09-10"))

        # Patient 06 (Missing Prior X-Ray)
        pid = "PATIENT_06_CHEST_MISSING"
        if not db.query(Patient).filter(Patient.id == pid).first():
            db.add(Patient(id=pid, first_name="Susan", last_name="MissingChest", dob="1970-02-28"))
            db.add_all([
                PatientHistory(patient_id=pid, record_type="DIAGNOSIS", description="Solitary pulmonary nodule >8mm", start_date="2026-09-01")
            ])

        # --- PROC_004 (Knee Replacement) ---
        # Patient 07 (Perfect)
        pid = "PATIENT_07_SURGERY_PERFECT"
        if not db.query(Patient).filter(Patient.id == pid).first():
            db.add(Patient(id=pid, first_name="James", last_name="PerfectSurgery", dob="1955-12-05"))
            db.add_all([
                PatientHistory(patient_id=pid, record_type="DIAGNOSIS", description="Severe osteoarthritis. Daily pain interfering with ADLs.", start_date="2026-01-01"),
                PatientHistory(patient_id=pid, record_type="TREATMENT", description="Intra-articular corticosteroid injection", start_date="2026-05-01", outcome="Failed")
            ])
            pdf_path = generate_pdf("RADIOLOGY REPORT\nKnee X-Ray: Kellgren-Lawrence grade 4 severe osteoarthritis.", "pat07_surgery_xray.pdf")
            db.add(Document(id=str(uuid.uuid4()), patient_id=pid, file_path=pdf_path, filename="pat07_surgery_xray.pdf", doc_type=DocumentType.XRAY_REPORT, requirement_id="REQ-TKA-01", uploaded_by="system", document_date="2026-06-01"))
            
        # Patient 08 (Missing Injection)
        pid = "PATIENT_08_SURGERY_MISSING"
        if not db.query(Patient).filter(Patient.id == pid).first():
            db.add(Patient(id=pid, first_name="Linda", last_name="MissingSurgery", dob="1960-04-18"))
            db.add_all([
                PatientHistory(patient_id=pid, record_type="DIAGNOSIS", description="Severe osteoarthritis with daily pain limiting ADLs.", start_date="2026-02-01")
            ])
            pdf_path = generate_pdf("RADIOLOGY REPORT\nKnee X-Ray: Kellgren-Lawrence grade 3 osteoarthritis.", "pat08_surgery_xray.pdf")
            db.add(Document(id=str(uuid.uuid4()), patient_id=pid, file_path=pdf_path, filename="pat08_surgery_xray.pdf", doc_type=DocumentType.XRAY_REPORT, requirement_id="REQ-TKA-01", uploaded_by="system", document_date="2026-07-01"))

        # --- PROC_005 (Physical Therapy) ---
        # Patient 09 (Perfect)
        pid = "PATIENT_09_PT_PERFECT"
        if not db.query(Patient).filter(Patient.id == pid).first():
            db.add(Patient(id=pid, first_name="Michael", last_name="PerfectPT", dob="1990-09-25"))
            db.add_all([
                PatientHistory(patient_id=pid, record_type="DIAGNOSIS", description="Documented functional deficit limiting normal daily activities.", start_date="2026-09-01")
            ])
            pdf_path = generate_pdf("PRESCRIPTION\nProvider: Dr. Smith\nOrder: Evaluate and treat with physical therapy.", "pat09_prescription.pdf")
            db.add(Document(id=str(uuid.uuid4()), patient_id=pid, file_path=pdf_path, filename="pat09_prescription.pdf", doc_type=DocumentType.CLINICAL_NOTE, requirement_id="REQ-PT-01", uploaded_by="system", document_date="2026-09-10"))

        # Patient 10 (Missing Prescription)
        pid = "PATIENT_10_PT_MISSING"
        if not db.query(Patient).filter(Patient.id == pid).first():
            db.add(Patient(id=pid, first_name="Sarah", last_name="MissingPT", dob="1995-01-14"))
            db.add_all([
                PatientHistory(patient_id=pid, record_type="DIAGNOSIS", description="Functional deficit limiting normal daily activities.", start_date="2026-09-05")
            ])

        db.commit()
        print("Database seeded with realistic policies, patients, histories, and PDF files.")
        
    finally:
        db.close()

if __name__ == "__main__":
    seed_database()
