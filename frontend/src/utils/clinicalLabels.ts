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
    return found.name;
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
    return found.name;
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
    'NOT_STARTED': 'Not Started',
    'intake_node': 'Intake',
    'policy_node': 'Policy Check',
    'evidence_node': 'Evidence Check',
    'human_evidence_gate': 'Missing Docs',
    'packet_node': 'Drafting',
    'human_packet_review_gate': 'Draft Review',
    'human_submission_gate': 'Ready to Send',
    'submission_node': 'Submitted',
    'wait_for_insurer_gate': 'Awaiting Decision',
    'status_appeal_node': 'Appeal Analysis',
    'human_appeal_review_gate': 'Appeal Review',
    'appeal_submission_node': 'Appeal Sent',
    'cost_node': 'Cost Estimate',
    'cost_estimator_node': 'Cost Estimate',
    'human_cost_review_gate': 'Cost Review',
    'COMPLETED': 'Completed',
    'end_node': 'Completed'
  };
  return map[stage] || stage.replace(/_/g, ' ').toLowerCase().replace(/\b\w/g, c => c.toUpperCase());
}

export function getProcedureStandardFee(procedureId?: string | null): number {
  if (!procedureId) return 550;
  return PROCEDURE_MAP[procedureId]?.standardFee || 550;
}

const REQUIREMENT_LABELS: Record<string, string> = {
  'REQ-MRI-KNEE-01': 'Confirmed Knee Diagnosis',
  'REQ-MRI-KNEE-02': 'Conservative Treatment',
  'REQ-MRI-KNEE-03': 'Weight-Bearing X-Ray',
  'REQ-MRI-SPINE-01': 'Neurological Red Flags',
  'REQ-MRI-SPINE-02': 'Conservative Treatment',
  'REQ-CT-CHEST-01': 'Clinical Indications',
  'REQ-CT-CHEST-02': 'Prior Chest Imaging',
  'REQ-TKA-01': 'Radiographic Severity',
  'REQ-TKA-02': 'Persistent Symptoms',
  'REQ-TKA-03': 'Prior Joint Injections',
  'REQ-PT-01': 'Physician Prescription',
  'REQ-PT-02': 'Functional Deficit',
};

/**
 * Formats generic numbered policy requirement IDs (e.g., `REQ-MRI-KNEE-03`,
 * `PAYER_007-PROC_002-R01`) into clear, clinically meaningful requirement titles.
 */
export function formatRequirementLabel(requirementId?: string | null, description?: string | null): string {
  const key = (requirementId || '').trim().toUpperCase();
  if (key && REQUIREMENT_LABELS[key]) {
    return REQUIREMENT_LABELS[key];
  }

  const desc = (description || '').toLowerCase();
  if (desc) {
    if (desc.includes('cauda equina') || desc.includes('spinal cord') || desc.includes('red flag')) {
      return 'Neurological Red Flags';
    }
    if (desc.includes('radiculopathy') || desc.includes('nerve root')) {
      return 'Radiculopathy Exam Findings';
    }
    if (desc.includes('weight-bearing') && (desc.includes('x-ray') || desc.includes('xray') || desc.includes('radiograph'))) {
      return 'Weight-Bearing X-Ray';
    }
    if (desc.includes('chest') && (desc.includes('x-ray') || desc.includes('xray') || desc.includes('radiograph'))) {
      return 'Prior Chest X-Ray';
    }
    if (desc.includes('x-ray') || desc.includes('xray') || desc.includes('radiograph') || desc.includes('multi-view')) {
      return 'Prior X-Ray Imaging';
    }
    if (desc.includes('ct scan') || desc.includes('prior imaging')) {
      return 'Prior Imaging';
    }
    if (desc.includes('conservative') || desc.includes('physical therapy') || desc.includes('nsaid')) {
      return 'Conservative Treatment';
    }
    if (desc.includes('injection') || desc.includes('corticosteroid') || desc.includes('steroid')) {
      return 'Prior Joint Injections';
    }
    if (desc.includes('prescription') || desc.includes('referring provider') || desc.includes('referring physician')) {
      return 'Physician Prescription';
    }
    if (desc.includes('functional deficit') || desc.includes('daily activities')) {
      return 'Functional Deficit';
    }
    if (desc.includes('kellgren') || desc.includes('bone-on-bone') || desc.includes('osteoarthritis') || desc.includes('severity')) {
      return 'Radiographic Severity';
    }
    if (desc.includes('confirmed diagnosis') || desc.includes('internal derangement') || desc.includes('meniscal') || desc.includes('acl')) {
      return 'Confirmed Diagnosis';
    }
    if (desc.includes('hemoptysis') || desc.includes('pulmonary') || desc.includes('nodule') || desc.includes('indication')) {
      return 'Clinical Indications';
    }
    if (desc.includes('pain') || desc.includes('instability') || desc.includes('locking') || desc.includes('symptom')) {
      return 'Persistent Symptoms';
    }
  }

  return requirementId ? requirementId.replace(/_/g, ' ') : 'Policy Requirement';
}
