import os
import json
import logging
from datetime import datetime
from sqlalchemy.orm import Session

from app.models.domain import Case, Patient, Payer, Procedure, CostEstimate
from app.services.email_service import EmailService

logger = logging.getLogger(__name__)

DIRECTORY_PATH = os.path.join(
    os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))),
    "data",
    "patient_directory.json"
)

DEFAULT_FALLBACK_EMAIL = "ashish.kumar@maqsoftware.com"
email_service = EmailService()


def get_patient_email(patient_id: str) -> str:
    """Hot-reload resolution of patient email from data/patient_directory.json."""
    try:
        if os.path.exists(DIRECTORY_PATH):
            with open(DIRECTORY_PATH, "r", encoding="utf-8") as f:
                data = json.load(f)
                patients_map = data.get("patients", {})
                if patient_id in patients_map and patients_map[patient_id]:
                    return patients_map[patient_id].strip()
                default_email = data.get("_default_email")
                if default_email:
                    return default_email.strip()
    except Exception as exc:
        logger.warning(f"Failed to read patient_directory.json ({exc}); using fallback email.")

    return DEFAULT_FALLBACK_EMAIL


def format_currency(val) -> str:
    if val is None:
        return "$0.00"
    try:
        return f"${float(val):,.2f}"
    except (ValueError, TypeError):
        return f"${val}"


def generate_good_faith_estimate_email(
    case_id: str,
    patient_name: str,
    patient_dob: str,
    member_id: str = None,
    payer_name: str = "",
    procedure_name: str = "",
    auth_number: str = "",
    inputs: dict = None,
    calculation: dict = None,
    disclaimer: str = None
) -> tuple[str, str]:
    """Generates both a clean plain-text letter and a formatted HTML Good Faith Estimate."""
    now_str = datetime.now().strftime("%B %d, %Y")
    inputs = inputs or {}
    calculation = calculation or {}
    allowed_amt = format_currency(inputs.get("allowed_amount", 0))
    deductible_applied = format_currency(calculation.get("deductible_applied", 0))
    coinsurance_amt = format_currency(calculation.get("coinsurance_amount", 0))
    coinsurance_pct = f"{int(float(inputs.get('coinsurance_rate', 0.2)) * 100)}%"
    copay_amt = format_currency(calculation.get("copay", 0))
    patient_resp = format_currency(calculation.get("estimated_patient_responsibility", 0))
    deductible_rem = format_currency(inputs.get("deductible_remaining", 0))
    oop_rem = format_currency(inputs.get("remaining_out_of_pocket_max") or inputs.get("out_of_pocket_max", 0))
    in_network = "In-Network Provider" if inputs.get("in_network", True) else "Out-of-Network Provider"

    disclaimer_text = disclaimer or (
        "This Good Faith Estimate is based on your insurance plan's current benefit design and the approved "
        "prior authorization. Final patient responsibility may vary depending on actual services rendered."
    )

    # 1. Plain Text Version
    plain_text = f"""
GOOD FAITH ESTIMATE & PRIOR AUTHORIZATION NOTICE
MetroHealth Medical Center — Department of Patient Financial Services
Date: {now_str}
Reference Number: {case_id}

Dear {patient_name},

We are pleased to inform you that your insurance provider ({payer_name}) has approved the Prior Authorization request for your upcoming procedure: {procedure_name}.

PRIOR AUTHORIZATION DETAILS:
- Patient Name: {patient_name} (DOB: {patient_dob})
- Insurance Payer: {payer_name}
- Prior Authorization Number: {auth_number or 'Approved'}
- Procedure: {procedure_name}
- Network Status: {in_network}

ITEMIZED FINANCIAL RESPONSIBILITY:
1. Total Allowed Amount (Insurance Negotiated Rate): {allowed_amt}
2. Deductible Applied: {deductible_applied}
3. Coinsurance ({coinsurance_pct}): {coinsurance_amt}
4. Copay: {copay_amt}
----------------------------------------------------------------------
ESTIMATED PATIENT OUT-OF-POCKET RESPONSIBILITY: {patient_resp}
----------------------------------------------------------------------

Benefit Status:
- Remaining Deductible: {deductible_rem}
- Remaining Out-of-Pocket Maximum: {oop_rem}

If you have questions regarding your estimate, please contact Patient Financial Services at (800) 555-0199 or billing@metrohealth-care.org.
"""

    # 2. Modern, Responsive HTML Version (Matches Good Faith Estimate Card UI)
    html_body = f"""<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Good Faith Estimate</title>
</head>
<body style="margin: 0; padding: 24px; background-color: #f8fafc; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color: #1e293b;">
  <div style="max-width: 680px; margin: 0 auto; background: #ffffff; border-radius: 14px; border: 1px solid #e2e8f0; box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.05); overflow: hidden;">
    
    <!-- Top Header -->
    <div style="background-color: #0f766e; padding: 24px 32px; color: #ffffff;">
      <div style="display: flex; justify-content: space-between; align-items: center;">
        <div>
          <span style="display: inline-block; background-color: rgba(255, 255, 255, 0.2); color: #ffffff; font-size: 11px; font-weight: 700; letter-spacing: 0.05em; padding: 4px 10px; border-radius: 9999px; text-transform: uppercase; margin-bottom: 8px;">
            Good Faith Estimate
          </span>
          <h1 style="margin: 0; font-size: 24px; font-weight: 800; letter-spacing: -0.02em;">Patient Cost Estimate</h1>
          <p style="margin: 4px 0 0 0; font-size: 13px; color: #ccfbf1;">Generated on {now_str} &bull; Ref: <strong>{case_id}</strong></p>
        </div>
      </div>
    </div>

    <div style="padding: 32px;">
      
      <!-- Patient & Insurance Details Grid -->
      <table style="width: 100%; border-collapse: separate; border-spacing: 16px 0; margin-bottom: 24px;">
        <tr>
          <td style="width: 50%; vertical-align: top; background-color: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px; padding: 18px;">
            <p style="margin: 0 0 12px 0; font-size: 11px; font-weight: 700; color: #64748b; text-transform: uppercase; letter-spacing: 0.05em;">Patient Information</p>
            <table style="width: 100%; font-size: 13px;">
              <tr>
                <td style="color: #64748b; padding: 4px 0;">Name:</td>
                <td style="text-align: right; font-weight: 700; color: #0f172a; padding: 4px 0;">{patient_name}</td>
              </tr>
              <tr>
                <td style="color: #64748b; padding: 4px 0;">DOB:</td>
                <td style="text-align: right; font-weight: 500; color: #334155; padding: 4px 0;">{patient_dob}</td>
              </tr>
            </table>
          </td>
          <td style="width: 50%; vertical-align: top; background-color: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px; padding: 18px;">
            <p style="margin: 0 0 12px 0; font-size: 11px; font-weight: 700; color: #64748b; text-transform: uppercase; letter-spacing: 0.05em;">Insurance & Service Details</p>
            <table style="width: 100%; font-size: 13px;">
              <tr>
                <td style="color: #64748b; padding: 4px 0;">Payer:</td>
                <td style="text-align: right; font-weight: 700; color: #0f172a; padding: 4px 0;">{payer_name}</td>
              </tr>
              <tr>
                <td style="color: #64748b; padding: 4px 0;">Auth Number:</td>
                <td style="text-align: right; padding: 4px 0;">
                  <span style="background-color: #d1fae5; color: #047857; font-weight: 700; font-size: 12px; padding: 2px 8px; border-radius: 6px;">
                    {auth_number or 'APPROVED'}
                  </span>
                </td>
              </tr>
              <tr>
                <td style="color: #64748b; padding: 4px 0;">Procedure:</td>
                <td style="text-align: right; font-weight: 500; color: #334155; padding: 4px 0;">{procedure_name}</td>
              </tr>
            </table>
          </td>
        </tr>
      </table>

      <!-- Itemized Financial Breakdown Table -->
      <h3 style="margin: 0 0 12px 0; font-size: 14px; font-weight: 700; color: #0f172a; text-transform: uppercase; letter-spacing: 0.03em;">
        Itemized Financial Responsibility
      </h3>
      <div style="border: 1px solid #e2e8f0; border-radius: 10px; overflow: hidden; margin-bottom: 24px;">
        <table style="width: 100%; border-collapse: collapse; font-size: 14px;">
          <thead>
            <tr style="background-color: #f8fafc; border-bottom: 1px solid #e2e8f0; font-size: 11px; text-transform: uppercase; color: #64748b; letter-spacing: 0.05em;">
              <th style="padding: 12px 18px; text-align: left;">Description</th>
              <th style="padding: 12px 18px; text-align: right;">Amount</th>
            </tr>
          </thead>
          <tbody>
            <tr style="border-bottom: 1px solid #f1f5f9;">
              <td style="padding: 14px 18px; color: #475569;">Total Allowed Amount (Insurance Negotiated Rate)</td>
              <td style="padding: 14px 18px; text-align: right; font-weight: 500; color: #0f172a;">{allowed_amt}</td>
            </tr>
            <tr style="border-bottom: 1px solid #f1f5f9;">
              <td style="padding: 14px 18px; color: #475569;">Deductible Applied</td>
              <td style="padding: 14px 18px; text-align: right; font-weight: 700; color: #e11d48;">{deductible_applied}</td>
            </tr>
            <tr style="border-bottom: 1px solid #f1f5f9;">
              <td style="padding: 14px 18px; color: #475569;">Coinsurance ({coinsurance_pct})</td>
              <td style="padding: 14px 18px; text-align: right; font-weight: 500; color: #0f172a;">{coinsurance_amt}</td>
            </tr>
            <tr style="border-bottom: 1px solid #f1f5f9;">
              <td style="padding: 14px 18px; color: #475569;">Copay</td>
              <td style="padding: 14px 18px; text-align: right; font-weight: 500; color: #0f172a;">{copay_amt}</td>
            </tr>
          </tbody>
          <tfoot>
            <tr style="background-color: #f0fdfa; border-top: 2px solid #0f766e;">
              <td style="padding: 16px 18px; font-weight: 800; font-size: 13px; text-transform: uppercase; color: #0f766e; letter-spacing: 0.03em;">
                Estimated Patient Responsibility
              </td>
              <td style="padding: 16px 18px; text-align: right; font-weight: 800; font-size: 22px; color: #0f766e;">
                {patient_resp}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>

      <!-- Network and Benefit Badges -->
      <table style="width: 100%; border-collapse: collapse; margin-bottom: 0; font-size: 12px; color: #475569;">
        <tr>
          <td style="padding: 8px 12px; background: #ffffff; border: 1px solid #e2e8f0; border-radius: 8px; width: 33%; text-align: center;">
            <strong style="color: #047857;">&bull; {in_network}</strong>
          </td>
          <td style="width: 2%;"></td>
          <td style="padding: 8px 12px; background: #ffffff; border: 1px solid #e2e8f0; border-radius: 8px; width: 32%; text-align: center;">
            Deductible Remaining: <strong style="color: #0f172a;">{deductible_rem}</strong>
          </td>
          <td style="width: 2%;"></td>
          <td style="padding: 8px 12px; background: #ffffff; border: 1px solid #e2e8f0; border-radius: 8px; width: 33%; text-align: center;">
            OOP Max Remaining: <strong style="color: #0f172a;">{oop_rem}</strong>
          </td>
        </tr>
      </table>

    </div>

    <!-- Footer -->
    <div style="background-color: #f8fafc; border-top: 1px solid #e2e8f0; padding: 20px 32px; font-size: 12px; color: #94a3b8; text-align: center;">
      <p style="margin: 0 0 6px 0;">Clinical Care &bull; Department of Patient Financial Services &bull; (800) 555-0199</p>
      <p style="margin: 0;">This communication is confidential and intended solely for the recipient indicated above.</p>
    </div>

  </div>
</body>
</html>
"""

    return plain_text, html_body


def send_patient_cost_estimate(case_id: str, db: Session) -> dict:
    """Dispatches the Good Faith Estimate email to the patient for a case."""
    case_obj = db.query(Case).filter(Case.id == case_id).first()
    if not case_obj:
        raise ValueError(f"Case {case_id} not found.")

    patient_obj = db.query(Patient).filter(Patient.id == case_obj.patient_id).first()
    payer_obj = db.query(Payer).filter(Payer.id == case_obj.payer_id).first()
    proc_obj = db.query(Procedure).filter(Procedure.id == case_obj.procedure_id).first() if case_obj.procedure_id else None
    cost_obj = db.query(CostEstimate).filter(CostEstimate.case_id == case_id).first()

    if not cost_obj:
        raise ValueError(f"No CostEstimate found for case {case_id}.")

    inputs = json.loads(cost_obj.inputs_json) if cost_obj.inputs_json else {}
    calculation = json.loads(cost_obj.calculation_json) if cost_obj.calculation_json else {}

    patient_name = f"{patient_obj.first_name} {patient_obj.last_name}" if patient_obj else "Patient"
    patient_dob = patient_obj.dob if patient_obj else "N/A"
    member_id = case_obj.member_id or "N/A"
    payer_name = payer_obj.name if payer_obj else "Insurance"
    proc_name = proc_obj.name if proc_obj else "Medical Service"
    auth_number = cost_obj.authorization_number or "APPROVED"

    recipient_email = get_patient_email(case_obj.patient_id)
    subject = f"Good Faith Estimate - Prior Authorization Approved ({case_id})"

    plain_body, html_body = generate_good_faith_estimate_email(
        case_id=case_id,
        patient_name=patient_name,
        patient_dob=patient_dob,
        member_id=member_id,
        payer_name=payer_name,
        procedure_name=proc_name,
        auth_number=auth_number,
        inputs=inputs,
        calculation=calculation,
        disclaimer=getattr(cost_obj, "disclaimer", "Estimate — not a bill or guarantee")
    )

    message_id = email_service.send_email(
        recipient=recipient_email,
        subject=subject,
        body=plain_body,
        html_body=html_body
    )

    logger.info(f"Dispatched patient Good Faith Estimate for case {case_id} to {recipient_email} (MsgID: {message_id})")

    return {
        "case_id": case_id,
        "recipient_email": recipient_email,
        "message_id": message_id,
        "subject": subject,
        "sent_at": datetime.now().isoformat()
    }
