export interface PatientTimelineEvent {
  id: string;
  date: string;
  type: 'DIAGNOSIS' | 'CONSERVATIVE_THERAPY' | 'IMAGING' | 'SPECIALIST_CONSULT' | 'INTERVENTION';
  title: string;
  description: string;
  duration?: string;
  outcome?: string;
  facility?: string;
  status: 'COMPLETED' | 'IN_PROGRESS' | 'FAILED' | 'SATISFIED' | 'VERIFIED';
}

export interface PatientDocumentRecord {
  id: string;
  filename: string;
  docType: string;
  date: string;
  requirementId?: string;
  summary: string;
  bodyPart?: string;
  uploadedBy?: string;
  fullContent?: string;
}

export const DEFAULT_PATIENT_EMAIL = 'ayushjai@maqsoftware.com';

export interface PatientProfile {
  id: string;
  mrn: string;
  name: string;
  firstName: string;
  lastName: string;
  dob: string;
  age: number;
  gender: 'Male' | 'Female';
  email?: string;
  memberId: string;
  primaryInsurance: string;
  insurancePayerId: string;
  policyNumber: string;
  pcp: {
    name: string;
    npi: string;
    clinic: string;
    phone: string;
  };
  condition: string;
  icd10: string;
  registeredProcedureId: string;
  registeredProcedureName: string;
  cptCode: string;
  timelineEvents: PatientTimelineEvent[];
  documents: PatientDocumentRecord[];
}

export const PATIENT_PROFILES: Record<string, PatientProfile> = {
  'PATIENT_01_KNEE_PERFECT': {
    id: 'PATIENT_01_KNEE_PERFECT',
    mrn: '10048201',
    name: 'John PerfectKnee',
    firstName: 'John',
    lastName: 'PerfectKnee',
    dob: '1980-01-01',
    age: 46,
    gender: 'Male',
    memberId: 'HF-88201-01',
    primaryInsurance: 'HealthFirst Commercial Platinum PPO',
    insurancePayerId: 'PAYER_001',
    policyNumber: 'GRP-9921-HF',
    pcp: {
      name: 'Dr. Gregory House, MD',
      npi: '1982736450',
      clinic: 'Metropolitan Orthopedic & Sports Medicine',
      phone: '(555) 234-5678'
    },
    condition: 'Internal Derangement of Right Knee, Suspected Meniscal Tear',
    icd10: 'M23.20 - Derangement of meniscus, unspecified knee',
    registeredProcedureId: 'PROC_001',
    registeredProcedureName: 'MRI Knee (Without Contrast)',
    cptCode: '73221',
    timelineEvents: [
      {
        id: 'evt-01-diag',
        date: '2026-06-01',
        type: 'DIAGNOSIS',
        title: 'Initial Clinical Orthopedic Consultation',
        description: 'Patient presented with severe right knee mechanical popping, joint catching, and localized joint-line tenderness following an athletic hyperextension incident. Positive McMurray sign.',
        facility: 'Metropolitan Sports Medicine Center',
        status: 'COMPLETED'
      },
      {
        id: 'evt-01-pt',
        date: '2026-06-15',
        type: 'CONSERVATIVE_THERAPY',
        title: 'Supervised Physical Therapy & NSAID Regimen',
        description: 'Completed 8 weeks (16 sessions) of focused quadriceps strengthening, closed kinetic chain hamstring rehab, and oral Meloxicam 15mg daily.',
        duration: '8 weeks',
        outcome: 'Persisting joint instability, functional catching during ambulation, failed conservative trial',
        facility: 'Peak Performance Physical Therapy',
        status: 'FAILED'
      },
      {
        id: 'evt-01-img',
        date: '2026-08-01',
        type: 'IMAGING',
        title: 'Weight-Bearing Bilateral Knee Radiographs',
        description: 'Weight-bearing AP, lateral, and sunrise views of right knee. Findings: Mild medial compartment joint space narrowing, no acute cortical fracture or osteochondral defect.',
        facility: 'St. Jude Imaging Institute',
        status: 'SATISFIED'
      }
    ],
    documents: [
      {
        id: 'doc-01-xray',
        filename: 'pat01_xray_knee.pdf',
        docType: 'X-Ray Radiology Report',
        date: '2026-08-01',
        requirementId: 'REQ-MRI-KNEE-03',
        summary: 'Weight-bearing plain radiograph of right knee confirming absence of acute fractures with mild joint space narrowing.',
        bodyPart: 'Right Knee',
        uploadedBy: 'Radiology PACS'
      },
      {
        id: 'doc-01-pt',
        filename: 'Intake_Patient_01_Knee_Perfect.pdf',
        docType: 'Clinical Intake & Progress Note',
        date: '2026-06-01',
        requirementId: 'REQ-MRI-KNEE-01',
        summary: 'Orthopedic clinic intake note documenting positive McMurray sign, locking, and 8-week conservative physical therapy documentation.',
        bodyPart: 'Right Knee',
        uploadedBy: 'Dr. Gregory House, MD'
      }
    ]
  },

  'PATIENT_02_KNEE_MISSING': {
    id: 'PATIENT_02_KNEE_MISSING',
    mrn: '10048202',
    name: 'Jane MissingKnee',
    firstName: 'Jane',
    lastName: 'MissingKnee',
    dob: '1985-05-05',
    age: 41,
    gender: 'Female',
    memberId: 'HF-77402-02',
    primaryInsurance: 'HealthFirst Commercial Plan',
    insurancePayerId: 'PAYER_001',
    policyNumber: 'GRP-9921-HF',
    pcp: {
      name: 'Dr. Allison Cameron, MD',
      npi: '1445678901',
      clinic: 'Westside Primary Care & Urgent Care',
      phone: '(555) 345-6789'
    },
    condition: 'Internal Derangement of Left Knee, ACL Tear',
    icd10: 'M23.30 - Other derangements of meniscus',
    registeredProcedureId: 'PROC_001',
    registeredProcedureName: 'MRI Knee (Without Contrast)',
    cptCode: '73221',
    timelineEvents: [
      {
        id: 'evt-02-diag',
        date: '2026-07-01',
        type: 'DIAGNOSIS',
        title: 'Orthopedic Clinical Exam — Left Knee Derangement',
        description: 'Patient presented with sudden left knee giving-way during recreational soccer. Positive Lachman test and joint effusion on examination.',
        facility: 'Westside Primary Care',
        status: 'COMPLETED'
      },
      {
        id: 'evt-02-pt',
        date: '2026-07-05',
        type: 'CONSERVATIVE_THERAPY',
        title: 'Outpatient Physical Therapy & NSAID Protocol',
        description: 'Completed 8 weeks of progressive range of motion and neuromuscular re-education with Ibuprofen 800mg TID.',
        duration: '8 weeks',
        outcome: 'Persistent anterior knee laxity and pain during weight-bearing',
        facility: 'ActiveLife Physical Therapy',
        status: 'FAILED'
      },
      {
        id: 'evt-02-gap',
        date: '2026-08-25',
        type: 'IMAGING',
        title: 'Weight-Bearing X-Ray Pending',
        description: 'Required weight-bearing knee X-ray not yet uploaded in patient locker. Flagged as missing clinical prerequisite by Policy Engine.',
        status: 'IN_PROGRESS'
      }
    ],
    documents: [
      {
        id: 'doc-02-intake',
        filename: 'Intake_Patient_02_Knee_Missing.pdf',
        docType: 'Clinical Intake Note',
        date: '2026-07-01',
        requirementId: 'REQ-MRI-KNEE-01',
        summary: 'Clinical note documenting ACL tear suspicion, positive Lachman, and 8 weeks conservative PT trial.',
        bodyPart: 'Left Knee',
        uploadedBy: 'Dr. Allison Cameron, MD'
      }
    ]
  },

  'PATIENT_03_SPINE_PERFECT': {
    id: 'PATIENT_03_SPINE_PERFECT',
    mrn: '10048203',
    name: 'Robert PerfectSpine',
    firstName: 'Robert',
    lastName: 'PerfectSpine',
    dob: '1975-03-10',
    age: 51,
    gender: 'Male',
    memberId: 'CP-66103-03',
    primaryInsurance: 'CarePlus Medicare Advantage Senior Select',
    insurancePayerId: 'PAYER_002',
    policyNumber: 'CP-MA-4412',
    pcp: {
      name: 'Dr. James Wilson, MD',
      npi: '1778901234',
      clinic: 'Comprehensive Spine & Pain Center',
      phone: '(555) 456-7890'
    },
    condition: 'Lumbar Spinal Stenosis with Progressive Neurologic Deficit',
    icd10: 'M48.06 - Spinal stenosis, lumbar region',
    registeredProcedureId: 'PROC_002',
    registeredProcedureName: 'MRI Lumbar Spine (Without Contrast)',
    cptCode: '72148',
    timelineEvents: [
      {
        id: 'evt-03-diag',
        date: '2026-07-01',
        type: 'DIAGNOSIS',
        title: 'Neurological Consultation — Radiculopathy & Red Flags',
        description: 'Documentation of progressive lower extremity weakness (L4-L5 motor deficit 4/5), saddle paresthesia screening, and bilateral neurogenic claudication.',
        facility: 'Spine & Neuroscience Specialists',
        status: 'COMPLETED'
      },
      {
        id: 'evt-03-pt',
        date: '2026-07-10',
        type: 'CONSERVATIVE_THERAPY',
        title: 'Conservative Lumbar Stabilization & Epidural Steroid',
        description: 'Completed 8 weeks of specialized McKenzie lumbar extension physical therapy along with Gabapentin 300mg TID and oral prednisone taper.',
        duration: '8 weeks',
        outcome: 'Severe unremitting radicular pain refractory to conservative spine therapy',
        facility: 'Apex Physiatry Center',
        status: 'FAILED'
      },
      {
        id: 'evt-03-ptdoc',
        date: '2026-09-01',
        type: 'CONSERVATIVE_THERAPY',
        title: '8-Week Physical Therapy Discharge Attestation',
        description: 'Formal PT records signed by licensed physical therapist confirming 16 attended sessions with objective functional decline.',
        facility: 'Apex Physiatry Center',
        status: 'SATISFIED'
      }
    ],
    documents: [
      {
        id: 'doc-03-pt',
        filename: 'pat03_pt_notes.pdf',
        docType: 'Physical Therapy Discharge Summary',
        date: '2026-09-01',
        requirementId: 'REQ-MRI-SPINE-02',
        summary: '8-week completed PT records demonstrating lack of functional recovery and intractable radicular symptoms.',
        bodyPart: 'Lumbar Spine',
        uploadedBy: 'Apex Physiatry Center'
      },
      {
        id: 'doc-03-note',
        filename: 'Intake_Patient_03_Spine_Perfect.pdf',
        docType: 'Neurology Consultation Note',
        date: '2026-07-01',
        requirementId: 'REQ-MRI-SPINE-01',
        summary: 'Documented progressive motor weakness, reflex asymmetry, and radicular dermatomal distribution.',
        bodyPart: 'Lumbar Spine',
        uploadedBy: 'Dr. James Wilson, MD'
      }
    ]
  },

  'PATIENT_04_SPINE_MISSING': {
    id: 'PATIENT_04_SPINE_MISSING',
    mrn: '10048204',
    name: 'Mary MissingSpine',
    firstName: 'Mary',
    lastName: 'MissingSpine',
    dob: '1982-11-20',
    age: 44,
    gender: 'Female',
    memberId: 'CP-55204-04',
    primaryInsurance: 'CarePlus Medicare Advantage',
    insurancePayerId: 'PAYER_002',
    policyNumber: 'CP-MA-4412',
    pcp: {
      name: 'Dr. Robert Chase, MD',
      npi: '1667890123',
      clinic: 'University Neurological Associates',
      phone: '(555) 567-8901'
    },
    condition: 'Progressive Neurologic Deficit in Lumbar Spine',
    icd10: 'M54.5 - Low back pain with radiculopathy',
    registeredProcedureId: 'PROC_002',
    registeredProcedureName: 'MRI Lumbar Spine (Without Contrast)',
    cptCode: '72148',
    timelineEvents: [
      {
        id: 'evt-04-diag',
        date: '2026-07-01',
        type: 'DIAGNOSIS',
        title: 'Spine Neurological Evaluation',
        description: 'Progressive lower extremity numbness radiating to right foot. Positive straight leg raise test at 40 degrees.',
        facility: 'University Neurological Clinic',
        status: 'COMPLETED'
      },
      {
        id: 'evt-04-gap',
        date: '2026-08-01',
        type: 'CONSERVATIVE_THERAPY',
        title: 'Formal Physical Therapy Records Missing',
        description: 'CarePlus policy POL-CP-SPINE-002 mandates 8 weeks of supervised physical therapy documentation before advanced imaging.',
        status: 'IN_PROGRESS'
      }
    ],
    documents: [
      {
        id: 'doc-04-intake',
        filename: 'Intake_Patient_04_Spine_Missing.pdf',
        docType: 'Spine Specialist Note',
        date: '2026-07-01',
        requirementId: 'REQ-MRI-SPINE-01',
        summary: 'Physician note describing lumbar neurological deficit and recommendation for MRI.',
        bodyPart: 'Lumbar Spine',
        uploadedBy: 'Dr. Robert Chase, MD'
      }
    ]
  },

  'PATIENT_05_CHEST_PERFECT': {
    id: 'PATIENT_05_CHEST_PERFECT',
    mrn: '10048205',
    name: 'David PerfectChest',
    firstName: 'David',
    lastName: 'PerfectChest',
    dob: '1965-08-15',
    age: 61,
    gender: 'Male',
    memberId: 'HF-44305-05',
    primaryInsurance: 'HealthFirst Commercial PPO',
    insurancePayerId: 'PAYER_001',
    policyNumber: 'GRP-9921-HF',
    pcp: {
      name: 'Dr. Eric Foreman, MD',
      npi: '1556789012',
      clinic: 'Pulmonary & Critical Care Associates',
      phone: '(555) 678-9012'
    },
    condition: 'Unresolved Pneumonia & Suspected Pulmonary Nodule',
    icd10: 'J18.9 - Pneumonia, unspecified organism',
    registeredProcedureId: 'PROC_003',
    registeredProcedureName: 'CT Chest (Without Contrast)',
    cptCode: '71250',
    timelineEvents: [
      {
        id: 'evt-05-diag',
        date: '2026-08-01',
        type: 'DIAGNOSIS',
        title: 'Initial Respiratory Presentation',
        description: 'Persistent productive cough, pleuritic chest pain, and low-grade pyrexia refractory to 5-week course of Levofloxacin and Amoxicillin-Clavulanate.',
        facility: 'Metropolitan Pulmonary Center',
        status: 'COMPLETED'
      },
      {
        id: 'evt-05-img',
        date: '2026-09-10',
        type: 'IMAGING',
        title: 'Chest Radiograph — PA and Lateral Views',
        description: 'Persistent right middle lobe opacity measuring approximately 12mm with focal consolidation, requiring high-resolution CT characterization.',
        facility: 'St. Jude Imaging Institute',
        status: 'SATISFIED'
      }
    ],
    documents: [
      {
        id: 'doc-05-xray',
        filename: 'pat05_chest_xray.pdf',
        docType: 'Chest X-Ray Radiology Report',
        date: '2026-09-10',
        requirementId: 'REQ-CT-CHEST-02',
        summary: 'Radiology report documenting persistent pulmonary infiltrate and recommendation for chest CT.',
        bodyPart: 'Chest / Lungs',
        uploadedBy: 'Radiology PACS'
      },
      {
        id: 'doc-05-intake',
        filename: 'Intake_Patient_05_Chest_Perfect.pdf',
        docType: 'Pulmonology Clinical Note',
        date: '2026-08-01',
        requirementId: 'REQ-CT-CHEST-01',
        summary: 'Clinical history of 5-week unresolved pneumonia despite dual antibiotic therapy.',
        bodyPart: 'Chest / Lungs',
        uploadedBy: 'Dr. Eric Foreman, MD'
      }
    ]
  },

  'PATIENT_06_CHEST_MISSING': {
    id: 'PATIENT_06_CHEST_MISSING',
    mrn: '10048206',
    name: 'Susan MissingChest',
    firstName: 'Susan',
    lastName: 'MissingChest',
    dob: '1970-02-28',
    age: 56,
    gender: 'Female',
    memberId: 'HF-33406-06',
    primaryInsurance: 'HealthFirst Commercial Plan',
    insurancePayerId: 'PAYER_001',
    policyNumber: 'GRP-9921-HF',
    pcp: {
      name: 'Dr. Lisa Cuddy, MD',
      npi: '1223456789',
      clinic: 'Bay Area Internal Medicine',
      phone: '(555) 789-0123'
    },
    condition: 'Solitary Pulmonary Nodule > 8mm',
    icd10: 'R91.1 - Solitary pulmonary nodule',
    registeredProcedureId: 'PROC_003',
    registeredProcedureName: 'CT Chest (Without Contrast)',
    cptCode: '71250',
    timelineEvents: [
      {
        id: 'evt-06-diag',
        date: '2026-09-01',
        type: 'DIAGNOSIS',
        title: 'Pulmonary Evaluation for Solitary Nodule',
        description: 'Patient referral following incidental finding of lung density. High clinical suspicion requiring diagnostic confirmation.',
        facility: 'Bay Area Internal Medicine',
        status: 'COMPLETED'
      },
      {
        id: 'evt-06-gap',
        date: '2026-09-05',
        type: 'IMAGING',
        title: 'Prerequisite Chest X-Ray Report Required',
        description: 'Missing previous chest radiograph demonstrating pulmonary abnormality.',
        status: 'IN_PROGRESS'
      }
    ],
    documents: [
      {
        id: 'doc-06-intake',
        filename: 'Intake_Patient_06_Chest_Missing.pdf',
        docType: 'Clinical Progress Note',
        date: '2026-09-01',
        requirementId: 'REQ-CT-CHEST-01',
        summary: 'Intake documentation of solitary pulmonary nodule >8mm.',
        bodyPart: 'Chest / Lungs',
        uploadedBy: 'Dr. Lisa Cuddy, MD'
      }
    ]
  },

  'PATIENT_07_SURGERY_PERFECT': {
    id: 'PATIENT_07_SURGERY_PERFECT',
    mrn: '10048207',
    name: 'James PerfectSurgery',
    firstName: 'James',
    lastName: 'PerfectSurgery',
    dob: '1955-12-05',
    age: 71,
    gender: 'Male',
    memberId: 'PC-22507-07',
    primaryInsurance: 'PrimeCare Commercial Choice',
    insurancePayerId: 'PAYER_005',
    policyNumber: 'PC-COMM-8811',
    pcp: {
      name: 'Dr. Chris Taub, MD',
      npi: '1334567890',
      clinic: 'St. Luke Joint Reconstruction Center',
      phone: '(555) 890-1234'
    },
    condition: 'Severe Kellgren-Lawrence Grade 4 Knee Osteoarthritis',
    icd10: 'M17.11 - Unilateral primary osteoarthritis, right knee',
    registeredProcedureId: 'PROC_004',
    registeredProcedureName: 'Total Knee Arthroplasty (Knee Replacement)',
    cptCode: '27447',
    timelineEvents: [
      {
        id: 'evt-07-diag',
        date: '2026-01-01',
        type: 'DIAGNOSIS',
        title: 'Advanced Osteoarthritis Assessment',
        description: 'Severe bone-on-bone right knee arthritis causing severe daily pain, inability to climb stairs, and severe flexion contracture.',
        facility: 'St. Luke Joint Reconstruction Center',
        status: 'COMPLETED'
      },
      {
        id: 'evt-07-inj',
        date: '2026-05-01',
        type: 'INTERVENTION',
        title: 'Intra-articular Corticosteroid Injection',
        description: 'Ultrasound-guided Triamcinolone 40mg injection into right knee synovial space. Failed to yield lasting symptomatic relief.',
        facility: 'St. Luke Outpatient Surgery Clinic',
        status: 'FAILED'
      },
      {
        id: 'evt-07-xray',
        date: '2026-06-01',
        type: 'IMAGING',
        title: 'Standing 3-View Knee Radiographs',
        description: 'Bilateral weight-bearing AP, lateral, and Merchant views confirming Kellgren-Lawrence Grade 4 tricompartmental osteoarthritis with subchondral sclerosis and osteophytes.',
        facility: 'Advanced Orthopedic Imaging',
        status: 'SATISFIED'
      }
    ],
    documents: [
      {
        id: 'doc-07-xray',
        filename: 'pat07_surgery_xray.pdf',
        docType: 'Radiology Report',
        date: '2026-06-01',
        requirementId: 'REQ-TKA-01',
        summary: 'Standing X-ray confirming Kellgren-Lawrence grade 4 end-stage osteoarthritis.',
        bodyPart: 'Right Knee',
        uploadedBy: 'Advanced Orthopedic Imaging'
      },
      {
        id: 'doc-07-intake',
        filename: 'Intake_Patient_07_Surgery_Perfect.pdf',
        docType: 'Surgical Consultation Note',
        date: '2026-01-01',
        requirementId: 'REQ-TKA-02',
        summary: 'Orthopedic surgical consultation documenting daily severe impairment of ADLs and failed steroid injections.',
        bodyPart: 'Right Knee',
        uploadedBy: 'Dr. Chris Taub, MD'
      }
    ]
  },

  'PATIENT_08_SURGERY_MISSING': {
    id: 'PATIENT_08_SURGERY_MISSING',
    mrn: '10048208',
    name: 'Linda MissingSurgery',
    firstName: 'Linda',
    lastName: 'MissingSurgery',
    dob: '1960-04-18',
    age: 66,
    gender: 'Female',
    memberId: 'PC-11608-08',
    primaryInsurance: 'PrimeCare Commercial Choice',
    insurancePayerId: 'PAYER_005',
    policyNumber: 'PC-COMM-8811',
    pcp: {
      name: 'Dr. Lawrence Kutner, MD',
      npi: '1889012345',
      clinic: 'Valley Orthopedic Specialists',
      phone: '(555) 901-2345'
    },
    condition: 'Kellgren-Lawrence Grade 3 Knee Osteoarthritis',
    icd10: 'M17.12 - Unilateral primary osteoarthritis, left knee',
    registeredProcedureId: 'PROC_004',
    registeredProcedureName: 'Total Knee Arthroplasty (Knee Replacement)',
    cptCode: '27447',
    timelineEvents: [
      {
        id: 'evt-08-diag',
        date: '2026-02-01',
        type: 'DIAGNOSIS',
        title: 'Knee Osteoarthritis Consultation',
        description: 'Documented chronic left knee joint pain interfering with daily walking, housework, and recreational activities.',
        facility: 'Valley Orthopedic Clinic',
        status: 'COMPLETED'
      },
      {
        id: 'evt-08-xray',
        date: '2026-07-01',
        type: 'IMAGING',
        title: 'Weight-Bearing Knee Radiograph',
        description: 'Confirmed Kellgren-Lawrence Grade 3 joint space narrowing and marginal osteophyte formation.',
        facility: 'Valley Imaging Associates',
        status: 'SATISFIED'
      },
      {
        id: 'evt-08-gap',
        date: '2026-07-15',
        type: 'INTERVENTION',
        title: 'Intra-articular Injection Trial Missing',
        description: 'PrimeCare policy REQ-TKA-03 requires documented failure of intra-articular corticosteroid or viscosupplementation.',
        status: 'IN_PROGRESS'
      }
    ],
    documents: [
      {
        id: 'doc-08-xray',
        filename: 'pat08_surgery_xray.pdf',
        docType: 'Radiology Report',
        date: '2026-07-01',
        requirementId: 'REQ-TKA-01',
        summary: 'Standing X-ray confirming Kellgren-Lawrence grade 3 osteoarthritis.',
        bodyPart: 'Left Knee',
        uploadedBy: 'Valley Imaging Associates'
      },
      {
        id: 'doc-08-intake',
        filename: 'Intake_Patient_08_Surgery_Missing.pdf',
        docType: 'Clinical Progress Note',
        date: '2026-02-01',
        requirementId: 'REQ-TKA-02',
        summary: 'Documentation of daily pain interfering with activities of daily living.',
        bodyPart: 'Left Knee',
        uploadedBy: 'Dr. Lawrence Kutner, MD'
      }
    ]
  },

  'PATIENT_09_PT_PERFECT': {
    id: 'PATIENT_09_PT_PERFECT',
    mrn: '10048209',
    name: 'Michael PerfectPT',
    firstName: 'Michael',
    lastName: 'PerfectPT',
    dob: '1990-09-25',
    age: 36,
    gender: 'Male',
    memberId: 'SH-99709-09',
    primaryInsurance: 'SecureHealth Commercial Choice',
    insurancePayerId: 'PAYER_003',
    policyNumber: 'SH-PPO-3321',
    pcp: {
      name: 'Dr. Martha Masters, MD',
      npi: '1990123456',
      clinic: 'Sports Medicine & Physical Rehab Center',
      phone: '(555) 012-3456'
    },
    condition: 'Post-Traumatic Functional Shoulder Impairment',
    icd10: 'M75.10 - Rotator cuff tear, unspecified shoulder',
    registeredProcedureId: 'PROC_005',
    registeredProcedureName: 'Physical Therapy (CPT 97110)',
    cptCode: '97110',
    timelineEvents: [
      {
        id: 'evt-09-diag',
        date: '2026-09-01',
        type: 'DIAGNOSIS',
        title: 'Initial Functional Evaluation',
        description: 'Documented functional deficit in shoulder elevation (<90 degrees) and inability to lift objects weighing over 5 lbs.',
        facility: 'Sports Medicine & Physical Rehab',
        status: 'COMPLETED'
      },
      {
        id: 'evt-09-rx',
        date: '2026-09-10',
        type: 'INTERVENTION',
        title: 'Physician Prescription & PT Referral Filed',
        description: 'Formal written physical therapy order from referring orthopedic specialist specifying 12 sessions of therapeutic exercise.',
        facility: 'Sports Medicine & Physical Rehab',
        status: 'SATISFIED'
      }
    ],
    documents: [
      {
        id: 'doc-09-rx',
        filename: 'pat09_prescription.pdf',
        docType: 'Physical Therapy Prescription',
        date: '2026-09-10',
        requirementId: 'REQ-PT-01',
        summary: 'Signed medical prescription for physical therapy (CPT 97110) from Dr. Martha Masters, MD.',
        bodyPart: 'Right Shoulder',
        uploadedBy: 'Dr. Martha Masters, MD'
      },
      {
        id: 'doc-09-intake',
        filename: 'Intake_Patient_09_PT_Perfect.pdf',
        docType: 'Physical Therapy Intake Note',
        date: '2026-09-01',
        requirementId: 'REQ-PT-02',
        summary: 'Clinical documentation of functional deficit limiting normal daily activities.',
        bodyPart: 'Right Shoulder',
        uploadedBy: 'Dr. Martha Masters, MD'
      }
    ]
  },

  'PATIENT_10_PT_MISSING': {
    id: 'PATIENT_10_PT_MISSING',
    mrn: '10048210',
    name: 'Sarah MissingPT',
    firstName: 'Sarah',
    lastName: 'MissingPT',
    dob: '1995-01-14',
    age: 31,
    gender: 'Female',
    memberId: 'SH-88810-10',
    primaryInsurance: 'SecureHealth Commercial Choice',
    insurancePayerId: 'PAYER_003',
    policyNumber: 'SH-PPO-3321',
    pcp: {
      name: 'Dr. Remy Hadley, MD',
      npi: '1112345678',
      clinic: 'Downtown Health & Wellness Associates',
      phone: '(555) 123-4567'
    },
    condition: 'Cervical Spine Functional Deficit & Myofascial Pain',
    icd10: 'M54.2 - Cervicalgia',
    registeredProcedureId: 'PROC_005',
    registeredProcedureName: 'Physical Therapy (CPT 97110)',
    cptCode: '97110',
    timelineEvents: [
      {
        id: 'evt-10-diag',
        date: '2026-09-05',
        type: 'DIAGNOSIS',
        title: 'Initial Physical Medicine Consultation',
        description: 'Persistent cervical spine stiffness and tension limiting computer work and neck rotation to 30 degrees.',
        facility: 'Downtown Health & Wellness',
        status: 'COMPLETED'
      },
      {
        id: 'evt-10-gap',
        date: '2026-09-12',
        type: 'INTERVENTION',
        title: 'Physician Prescription Order Pending',
        description: 'SecureHealth policy REQ-PT-01 mandates an active signed physical prescription from referring physician before authorizing treatment sessions.',
        status: 'IN_PROGRESS'
      }
    ],
    documents: [
      {
        id: 'doc-10-intake',
        filename: 'Intake_Patient_10_PT_Missing.pdf',
        docType: 'Clinical Progress Note',
        date: '2026-09-05',
        requirementId: 'REQ-PT-02',
        summary: 'Documented functional cervical limitation and daily work interference.',
        bodyPart: 'Cervical Spine',
        uploadedBy: 'Dr. Remy Hadley, MD'
      }
    ]
  }
};

export function getPatientProfile(patientId: string): PatientProfile | null {
  if (PATIENT_PROFILES[patientId]) {
    return PATIENT_PROFILES[patientId];
  }

  // Graceful fallback for dynamic or newly created patients
  const cleanId = patientId.replace(/_/g, ' ');
  const numericHash = Math.abs(
    patientId.split('').reduce((acc, ch) => ((acc << 5) - acc + ch.charCodeAt(0)) | 0, 0)
  );
  return {
    id: patientId,
    mrn: String((numericHash % 90000000) + 10000000),
    name: cleanId,
    firstName: cleanId.split(' ')[0] || cleanId,
    lastName: cleanId.split(' ').slice(1).join(' ') || '',
    dob: '1985-06-15',
    age: 41,
    gender: 'Male',
    memberId: `MBR-${patientId.slice(0, 8)}`,
    primaryInsurance: 'Commercial Health Plan',
    insurancePayerId: 'PAYER_001',
    policyNumber: 'POL-STANDARD-01',
    pcp: {
      name: 'Dr. Sarah Jenkins, MD',
      npi: '1982736450',
      clinic: 'Metropolitan Medical Center',
      phone: '(555) 234-5678'
    },
    condition: 'Musculoskeletal Evaluation',
    icd10: 'M25.50 - Pain in unspecified joint',
    registeredProcedureId: 'PROC_001',
    registeredProcedureName: 'Diagnostic Procedure',
    cptCode: '73221',
    timelineEvents: [
      {
        id: `evt-auto-${patientId}`,
        date: '2026-01-01',
        type: 'DIAGNOSIS',
        title: 'Initial Clinical Registration',
        description: `Electronic health record initialized for ${cleanId}.`,
        facility: 'Metropolitan Medical Center',
        status: 'COMPLETED'
      }
    ],
    documents: []
  };
}

export function getDocumentContent(doc: PatientDocumentRecord, patient: PatientProfile): string {
  if (doc.fullContent) return doc.fullContent;

  const fname = doc.filename.toLowerCase();
  const dtype = doc.docType.toLowerCase();

  if (fname.includes('xray') || fname.includes('x_ray') || dtype.includes('xray') || dtype.includes('radiology') || dtype.includes('x-ray')) {
    return `================================================================================
ST. JUDE REGIONAL RADIOLOGY & IMAGING INSTITUTE
DEPARTMENT OF DIAGNOSTIC RADIOLOGY
================================================================================
PATIENT NAME: ${patient.name}
MEDICAL RECORD NUMBER (MRN): ${patient.mrn}
DOB: ${patient.dob} (Age ${patient.age}) | GENDER: ${patient.gender}
DATE OF SERVICE: ${doc.date}
ACCESSION NO: RAD-${doc.id.toUpperCase()}
REFERRING PHYSICIAN: ${patient.pcp.name} (NPI: ${patient.pcp.npi})
PRIMARY INSURANCE: ${patient.primaryInsurance} (MEMBER ID: ${patient.memberId})
TARGET ANATOMICAL SITE: ${doc.bodyPart || 'Region of Clinical Interest'}
================================================================================

EXAMINATION PERFORMED:
DIAGNOSTIC PLAIN RADIOGRAPHY (STANDING WEIGHT-BEARING AP, LATERAL, AND OBLIQUE VIEWS)

CLINICAL INDICATION:
${patient.condition} (${patient.icd10}). Severe localized pain, persistent mechanical catching/instability, and refractory response to initial conservative therapy. Evaluate for osseous trauma, advanced joint degeneration, or loose bodies prior to prior authorization for advanced imaging.

COMPARISON:
No prior external radiographs available in PACS for longitudinal comparison.

TECHNIQUE:
Multiple standing weight-bearing and specialized non-weight-bearing projections obtained in digital format with high-resolution detector.

FINDINGS:
1. OSSEOUS STRUCTURES & ALIGNMENT:
   Normal bone mineralization. No acute fracture, traumatic dislocation, or aggressive osteolytic/osteoblastic lesion identified. No visible radiopaque foreign bodies.

2. ARTICULAR / JOINT SPACES:
   Mild-to-moderate asymmetrical joint space narrowing noted in the symptomatic compartment. Trace subchondral sclerosis without extensive subchondral cyst formation. Opposing articular margins appear intact.

3. SOFT TISSUES & EFFUSION:
   Mild-to-moderate joint effusion identified within the synovial capsule/recess. Surrounding periarticular fat planes are intact without evidence of focal soft tissue calcification.

IMPRESSION / CLINICAL CONCLUSION:
1. Radiographic findings consistent with ${patient.condition}.
2. Absence of acute osseous fracture or end-stage collapse. Joint effusion documented.
3. This examination satisfies the payer prerequisite imaging requirement (${doc.requirementId || 'REQUIRED_DIAGNOSTIC_IMAGING'}).
4. Given ongoing functional impairment despite conservative management, cross-sectional evaluation (MRI / CT) is clinically indicated and appropriate.

Attending Radiologist: Dr. Marcus Vance, MD (Board Certified Diagnostic Radiologist)
Electronically Authenticated & Finalized: ${doc.date} 15:45:00 EST
Status: FINAL / VERIFIED CLINICAL REPORT`;
  }

  if (fname.includes('pt_notes') || dtype.includes('physical therapy') || dtype.includes('rehab')) {
    return `================================================================================
PEAK PERFORMANCE REHABILITATION & PHYSIATRY
OUTPATIENT PHYSICAL THERAPY DISCHARGE & PROGRESS SUMMARY
================================================================================
PATIENT: ${patient.name} | MRN: ${patient.mrn}
DOB: ${patient.dob} (Age ${patient.age})
REFERRING PROVIDER: ${patient.pcp.name}
CLINICAL SPECIALIST: Alex Chen, PT, DPT (Lic #: PT-992014)
TREATMENT INTERVAL: 8 Consecutive Weeks (16 Completed Outpatient Sessions)
DATE OF SUMMARY: ${doc.date}
================================================================================

DIAGNOSIS & CLINICAL FOCUS:
${patient.condition} (${patient.icd10})

CONSERVATIVE THERAPY MODALITIES DELIVERED:
- Supervised therapeutic exercise (CPT 97110), 16 sessions.
- Closed-chain isometric and progressive resistance training.
- Neuromuscular re-education and proprioceptive stability training (CPT 97112).
- Manual therapy techniques, myofascial release, and passive stretch.
- Concurrent patient compliance with prescribed oral NSAID regimen.

OBJECTIVE FUNCTIONAL PROGRESSION:
- Baseline (Week 1): Pain 7/10 on visual analog scale. Significant functional deficit in daily ambulation, lifting, and weight-bearing activities.
- Week 4 (Midpoint): Pain fluctuating 6-7/10. Persistent mechanical catching and pain limiting exercise progression.
- Week 8 (Final): Pain remains 6/10. Patient has hit clinical plateau. Functional limitations persist during routine ADLs.

DISCHARGE CONCLUSION & CLINICAL ATTESTATION:
The patient has demonstrated excellent attendance and adherence, completing 8 full weeks of formal supervised physical therapy. Despite full compliance, conservative treatment has failed to achieve meaningful functional restoration. Non-operative conservative management is deemed exhausted.

RECOMMENDATION:
Advanced diagnostic imaging / orthopedic specialty intervention is warranted to evaluate underlying structural pathology.

Alex Chen, PT, DPT | Physical Therapy Clinical Director
Electronically Signed: ${doc.date} 17:00:00 EST`;
  }

  if (fname.includes('prescription')) {
    return `================================================================================
CLINICAL PRESCRIPTION & PHYSICAL THERAPY ORDER
================================================================================
ORDERING PHYSICIAN: ${patient.pcp.name} (NPI: ${patient.pcp.npi})
FACILITY: ${patient.pcp.clinic}
PHONE: ${patient.pcp.phone}
DATE OF ORDER: ${doc.date}

PATIENT INFORMATION:
Patient Name: ${patient.name} | DOB: ${patient.dob}
MRN: ${patient.mrn} | Primary Insurance: ${patient.primaryInsurance} (ID: ${patient.memberId})

ORDER SPECIFICATION:
Rx: Physical Therapy Evaluation and Treatment (CPT 97110)
Diagnosis: ${patient.condition} (ICD-10: ${patient.icd10})
Frequency: 2 to 3 sessions per week
Duration: 6 to 8 weeks
Goals: Pain alleviation, joint mobilization, neuromuscular re-education, restoration of functional ADLs.

CLINICAL JUSTIFICATION:
Patient has documented mechanical and functional limitations. Conservative therapeutic rehabilitation is prescribed as primary step therapy prior to invasive or surgical intervention.

Ordering Provider: ${patient.pcp.name}
Attestation: Electronically signed in accordance with state medical board regulations.`;
  }

  // Default Clinical Intake Note
  return `================================================================================
CLINICAL INTAKE & SPECIALTY CONSULTATION NOTE
================================================================================
FACILITY: ${patient.pcp.clinic}
ATTENDING PHYSICIAN: ${patient.pcp.name} (NPI: ${patient.pcp.npi})
DATE OF ENCOUNTER: ${doc.date}
PATIENT: ${patient.name} | MRN: ${patient.mrn} | DOB: ${patient.dob}
INSURANCE: ${patient.primaryInsurance} | MEMBER ID: ${patient.memberId}
================================================================================

CHIEF COMPLAINT:
${patient.condition}. Persistent localized pain and progressive functional impairment.

HISTORY OF PRESENT ILLNESS:
The patient presents for comprehensive evaluation regarding persistent musculoskeletal symptoms. Symptoms have been unremitting for greater than 8 weeks, significantly impairing activities of daily living and work performance. Conservative treatment measures including oral analgesics and activity pacing have provided insufficient relief.

CONSERVATIVE MANAGEMENT RECORD:
- Documented conservative therapy and pharmacological trials reviewed.
- Patient has demonstrated limited functional response to non-surgical treatment.

PHYSICAL EXAMINATION:
- Constitutional: Alert, oriented, in mild-to-moderate discomfort.
- Focused Musculoskeletal Exam (${doc.bodyPart || 'Region of Interest'}):
  * Inspection: No open wounds, erythema, or acute deformity.
  * Palpation: Moderate localized tenderness over anatomical margins.
  * Range of Motion: Restricted terminal motion secondary to pain.
  * Provocative Maneuvers: Positive localized discomfort reproducible on active stress testing.
- Neurological & Vascular: Distal pulses 2+ and symmetric. Neurological examination reveals intact sensation and motor function in adjacent dermatomes.

CLINICAL ASSESSMENT & PLAN:
1. Diagnosis: ${patient.condition} (${patient.icd10}).
2. Step Therapy Review: Conservative non-operative measures have been attempted without adequate symptom resolution.
3. Plan: Prior authorization initiated for ${patient.registeredProcedureName} (CPT ${patient.cptCode}).
4. Supporting Documentation: Clinical consultation records and prerequisite radiological findings attached to prior authorization dossier (${doc.requirementId || 'REQ_SUBMITTED'}).

Attending Physician: ${patient.pcp.name}
Electronically Signed & Certified: ${doc.date} 14:15:00 EST`;
}

