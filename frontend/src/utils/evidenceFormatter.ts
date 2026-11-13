export interface EvidenceSourceInfo {
  label: string;
  badge: string;
  isEHR: boolean;
}

/**
 * Transforms raw document IDs, storage filenames with UUID prefixes, and database
 * references into clean, human-readable, professional names for healthcare reviewers.
 *
 * Examples:
 * - "17108fb2-..._Intake_Patient_03_Spine_Perfect.pdf" -> "Clinical Intake Note (Intake_Patient_03_Spine_Perfect.pdf)"
 * - "EHR: b6f9c36f-... (PatientHistory)" -> "Electronic Health Record (EHR History & Diagnosis)"
 * - "972c4743-..._2_Upload_For_Patient_04_Spine_PT.pdf" -> "Physical Therapy Records (2_Upload_For_Patient_04_Spine_PT.pdf)"
 * - "c1f14115-..._1_Upload_For_Patient_02_Knee_Xray.pdf" -> "Radiology X-Ray Report (1_Upload_For_Patient_02_Knee_Xray.pdf)"
 */
export function formatEvidenceSource(rawSource?: string, sourceType?: string): EvidenceSourceInfo {
  if (!rawSource) {
    return { label: 'Patient Clinical Record', badge: 'RECORD', isEHR: false };
  }
  const rawStr = String(rawSource).trim();
  const lower = rawStr.toLowerCase();

  // 1. EHR / Longitudinal Patient Database History
  if (
    lower.includes('patienthistory') ||
    lower.includes('history:') ||
    lower.startsWith('ehr:') ||
    lower === 'patient_history' ||
    (sourceType && sourceType.toUpperCase().includes('HISTORY'))
  ) {
    return {
      label: 'Electronic Health Record (EHR History & Diagnosis)',
      badge: 'EHR DATABASE',
      isEHR: true,
    };
  }

  // 2. Strip leading UUID prefix if present (e.g. 17108fb2-10f7-4180-aa95-f12db01ee344_...)
  const clean = rawStr.replace(/^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}_/, '');
  const cleanLower = clean.toLowerCase();

  // 3. Clinical Intake Notes
  if (cleanLower.includes('intake_') || cleanLower.includes('intake note') || cleanLower.startsWith('intake:')) {
    return {
      label: `Clinical Intake Note (${clean})`,
      badge: 'CLINICAL NOTE',
      isEHR: false,
    };
  }

  // 4. Physical Therapy Prescriptions
  if (cleanLower.includes('prescription')) {
    return {
      label: `Physical Therapy Prescription (${clean})`,
      badge: 'PRESCRIPTION',
      isEHR: false,
    };
  }

  // 5. Physical Therapy Notes / Conservative Management
  if (
    cleanLower.includes('pt_notes') ||
    cleanLower.includes('spine_pt') ||
    cleanLower.includes('_pt.') ||
    cleanLower.includes('physical_therapy') ||
    cleanLower.includes('therapy')
  ) {
    return {
      label: `Physical Therapy Records (${clean})`,
      badge: 'PHYSICAL THERAPY',
      isEHR: false,
    };
  }

  // 6. Chest Radiology
  if (cleanLower.includes('chest')) {
    return {
      label: `Chest Radiology Report (${clean})`,
      badge: 'CHEST RADIOLOGY',
      isEHR: false,
    };
  }

  // 7. General Radiology / X-Rays
  if (cleanLower.includes('xray') || cleanLower.includes('x-ray')) {
    return {
      label: `Radiology X-Ray Report (${clean})`,
      badge: 'X-RAY REPORT',
      isEHR: false,
    };
  }

  // 8. Injections / Interventional / Surgery
  if (cleanLower.includes('injection')) {
    return {
      label: `Steroid Injection Procedure Record (${clean})`,
      badge: 'INJECTION RECORD',
      isEHR: false,
    };
  }
  if (cleanLower.includes('surgery') || cleanLower.includes('operative')) {
    return {
      label: `Surgical / Operative Report (${clean})`,
      badge: 'SURGERY RECORD',
      isEHR: false,
    };
  }

  // 9. Standard PDF / Document files
  if (cleanLower.endsWith('.pdf') || cleanLower.endsWith('.docx') || cleanLower.endsWith('.doc')) {
    return {
      label: `Clinical Document (${clean})`,
      badge: 'ATTACHED RECORD',
      isEHR: false,
    };
  }

  // 10. Fallback for raw UUIDs
  if (/^[0-9a-fA-F-]{32,38}$/.test(clean)) {
    return {
      label: 'Electronic Health Record (EHR)',
      badge: 'EHR DATABASE',
      isEHR: true,
    };
  }

  return {
    label: clean,
    badge: 'DOCUMENT',
    isEHR: false,
  };
}
