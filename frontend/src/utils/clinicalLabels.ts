export interface ClinicalEntity {
  id: string;
  name: string;
  code?: string;
  dob?: string;
  description?: string;
}

export const PATIENT_MAP: Record<string, { name: string; dob?: string; condition?: string }> = {
  'PATIENT_01_KNEE_PERFECT': { name: 'John PerfectKnee', dob: '1980-01-01', condition: 'Knee Osteoarthritis' },
  'PATIENT_02_KNEE_MISSING': { name: 'Jane MissingKnee', dob: '1985-05-05', condition: 'Knee Osteoarthritis' },
  'PATIENT_03_SPINE_PERFECT': { name: 'Robert PerfectSpine', dob: '1975-03-10', condition: 'Lumbar Spinal Stenosis' },
  'PATIENT_04_SPINE_MISSING': { name: 'Mary MissingSpine', dob: '1982-11-20', condition: 'Lumbar Spinal Stenosis' },
  'PATIENT_05_CHEST_PERFECT': { name: 'David PerfectChest', dob: '1965-08-15', condition: 'Thoracic Evaluation' },
  'PATIENT_06_CHEST_MISSING': { name: 'Susan MissingChest', dob: '1970-02-28', condition: 'Thoracic Evaluation' },
  'PATIENT_07_SURGERY_PERFECT': { name: 'James PerfectSurgery', dob: '1955-12-05', condition: 'Joint Replacement' },
  'PATIENT_08_SURGERY_MISSING': { name: 'Linda MissingSurgery', dob: '1960-04-18', condition: 'Joint Replacement' },
  'PATIENT_09_PT_PERFECT': { name: 'Michael PerfectPT', dob: '1990-09-25', condition: 'Rehabilitation' },
  'PATIENT_10_PT_MISSING': { name: 'Sarah MissingPT', dob: '1995-01-14', condition: 'Rehabilitation' }
};

export const PAYER_MAP: Record<string, { name: string; type: string }> = {
  'PAYER_001': { name: 'HealthFirst', type: 'Commercial' },
  'PAYER_002': { name: 'CarePlus', type: 'Medicare Advantage' },
  'PAYER_003': { name: 'SecureHealth', type: 'Commercial' },
  'PAYER_004': { name: 'MediChoice', type: 'Medicaid MCO' },
  'PAYER_005': { name: 'PrimeCare', type: 'Commercial' },
  'PAYER_006': { name: 'Aetna', type: 'Commercial' },
  'PAYER_007': { name: 'Aetna Spine', type: 'Commercial' }
};

export const PROCEDURE_MAP: Record<string, { name: string; code: string; standardFee: number }> = {
  'PROC_001': { name: 'MRI Knee', code: '73221', standardFee: 650 },
  'PROC_002': { name: 'MRI Lumbar Spine', code: '72148', standardFee: 850 },
  'PROC_003': { name: 'CT Chest', code: '71250', standardFee: 450 },
  'PROC_004': { name: 'Knee Replacement', code: '27447', standardFee: 15800 },
  'PROC_005': { name: 'Physical Therapy', code: '97110', standardFee: 220 }
};

export function formatPatientLabel(patientId?: string | null): string {
  if (!patientId) return 'Unknown Patient';
  const found = PATIENT_MAP[patientId];
  if (found) {
    return `${found.name} (${patientId})`;
  }
  return patientId.replace(/_/g, ' ');
}

export function formatPatientShort(patientId?: string | null): string {
  if (!patientId) return 'Unknown Patient';
  const found = PATIENT_MAP[patientId];
  if (found) {
    return found.name;
  }
  return patientId.replace(/_/g, ' ');
}

export function formatPayerLabel(payerId?: string | null): string {
  if (!payerId) return 'Unknown Payer';
  const found = PAYER_MAP[payerId];
  if (found) {
    return `${found.name} (${payerId})`;
  }
  return payerId;
}

export function formatProcedureLabel(procedureId?: string | null): string {
  if (!procedureId) return 'Not Specified';
  const found = PROCEDURE_MAP[procedureId];
  if (found) {
    return `${found.name} (CPT ${found.code})`;
  }
  return procedureId;
}

export function formatStageLabel(stage?: string | null): string {
  if (!stage) return 'Draft';
  const map: Record<string, string> = {
    'intake_node': 'Intake Extraction',
    'policy_node': 'Policy Matching',
    'evidence_node': 'Evidence Evaluation',
    'human_evidence_gate': 'Evidence Review Gate',
    'packet_node': 'Packet Compilation',
    'human_packet_review_gate': 'Packet Review Gate',
    'submission_node': 'Submitted to Payer',
    'wait_for_insurer_gate': 'Awaiting Payer Decision',
    'status_appeal_node': 'Appeal Evaluation',
    'human_appeal_review_gate': 'Appeal Review Gate',
    'appeal_submission_node': 'Appeal Submitted',
    'cost_node': 'Cost Estimation',
    'human_cost_review_gate': 'Cost Notice Gate',
    'end_node': 'Completed'
  };
  return map[stage] || stage.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
}

export function getProcedureStandardFee(procedureId?: string | null): number {
  if (!procedureId) return 550;
  return PROCEDURE_MAP[procedureId]?.standardFee || 550;
}
