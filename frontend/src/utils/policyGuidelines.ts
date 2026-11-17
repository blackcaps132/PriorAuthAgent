export interface PolicyRequirementRule {
  id: string;
  category: 'DIAGNOSIS' | 'CONSERVATIVE_THERAPY' | 'IMAGING' | 'SEVERITY' | 'FUNCTIONAL' | 'INTERVENTION';
  title: string;
  description: string;
  mandatory: boolean;
  typicalEvidence: string;
}

export interface PolicyGuideline {
  payerId: string;
  payerName: string;
  procedureId: string;
  procedureName: string;
  cptCode: string;
  policyId: string;
  effectiveDate: string;
  region: string;
  overview: string;
  requirements: PolicyRequirementRule[];
  requiredDocuments: string[];
}

export const POLICY_GUIDELINES: PolicyGuideline[] = [
  // ==========================================
  // PAYER_001: HealthFirst (Commercial, National)
  // ==========================================
  {
    payerId: 'PAYER_001',
    payerName: 'HealthFirst',
    procedureId: 'PROC_001',
    procedureName: 'MRI Knee',
    cptCode: '73221',
    policyId: 'POL-HF-KNEE-001',
    effectiveDate: '2024-01-01',
    region: 'National',
    overview: 'Prior authorization clinical guidelines for magnetic resonance imaging of the knee joint.',
    requirements: [
      {
        id: 'REQ-MRI-KNEE-01',
        category: 'DIAGNOSIS',
        title: 'Clinical Diagnosis',
        description: 'Confirmed clinical diagnosis of internal derangement of the knee (e.g., meniscal tear, ACL tear, mechanical locking).',
        mandatory: true,
        typicalEvidence: 'Physical examination with positive McMurray, Lachman, or joint-line tenderness.'
      },
      {
        id: 'REQ-MRI-KNEE-02',
        category: 'CONSERVATIVE_THERAPY',
        title: 'Conservative Treatment Duration',
        description: 'Documented failure of conservative management (physical therapy, NSAIDs, activity modification) for at least 6 weeks.',
        mandatory: true,
        typicalEvidence: 'Progress notes or physical therapy discharge summary with dates.'
      },
      {
        id: 'REQ-MRI-KNEE-03',
        category: 'IMAGING',
        title: 'Prerequisite Radiographs',
        description: 'Weight-bearing X-ray performed within the past 6 months to rule out fracture or advanced joint space loss.',
        mandatory: true,
        typicalEvidence: 'Weight-bearing AP/lateral knee X-ray report.'
      }
    ],
    requiredDocuments: ['Orthopedic/PCP Clinical Notes', 'Physical Therapy Progress Notes', 'Knee Plain X-ray Report']
  },
  {
    payerId: 'PAYER_001',
    payerName: 'HealthFirst',
    procedureId: 'PROC_002',
    procedureName: 'MRI Lumbar Spine',
    cptCode: '72148',
    policyId: 'POL-HF-SPINE-002',
    effectiveDate: '2024-01-01',
    region: 'National',
    overview: 'Clinical criteria for advanced diagnostic imaging of the lumbar spine.',
    requirements: [
      {
        id: 'REQ-MRI-SPINE-01',
        category: 'DIAGNOSIS',
        title: 'Neurologic Symptoms / Red Flags',
        description: 'Documented neurological deficit (radiculopathy, motor weakness, reflex asymmetry) OR cauda equina red flags.',
        mandatory: true,
        typicalEvidence: 'Neurological physical exam documenting dermatomal pain radiating below the knee.'
      },
      {
        id: 'REQ-MRI-SPINE-02',
        category: 'CONSERVATIVE_THERAPY',
        title: 'Conservative Spine Therapy',
        description: 'Minimum 6 weeks of structured conservative treatment (supervised PT, NSAIDs, or analgesics).',
        mandatory: true,
        typicalEvidence: 'Physical therapy clinical notes documenting lack of symptomatic improvement.'
      }
    ],
    requiredDocuments: ['Spine/Neurology Examination Note', 'Supervised Physical Therapy Records']
  },
  {
    payerId: 'PAYER_001',
    payerName: 'HealthFirst',
    procedureId: 'PROC_003',
    procedureName: 'CT Chest',
    cptCode: '71250',
    policyId: 'POL-HF-CHEST-003',
    effectiveDate: '2024-01-01',
    region: 'National',
    overview: 'Coverage criteria for computed tomography of the thorax without contrast.',
    requirements: [
      {
        id: 'REQ-CT-CHEST-01',
        category: 'DIAGNOSIS',
        title: 'Clinical Indications',
        description: 'Evaluation of solitary pulmonary nodule >8mm OR unresolved pneumonia persisting after 4 weeks of treatment.',
        mandatory: true,
        typicalEvidence: 'Pulmonology or primary care clinical note documenting refractory symptoms.'
      },
      {
        id: 'REQ-CT-CHEST-02',
        category: 'IMAGING',
        title: 'Prior Abnormal Radiography',
        description: 'Abnormal plain chest radiograph requiring cross-sectional characterization.',
        mandatory: true,
        typicalEvidence: 'Chest X-ray report identifying parenchymal opacity or indeterminate nodule.'
      }
    ],
    requiredDocuments: ['Clinical Progress Note', 'Chest Radiograph Report']
  },
  {
    payerId: 'PAYER_001',
    payerName: 'HealthFirst',
    procedureId: 'PROC_004',
    procedureName: 'Knee Replacement',
    cptCode: '27447',
    policyId: 'POL-HF-TKA-004',
    effectiveDate: '2024-01-01',
    region: 'National',
    overview: 'Medical necessity guidelines for total knee arthroplasty (TKA).',
    requirements: [
      {
        id: 'REQ-TKA-01',
        category: 'SEVERITY',
        title: 'Radiographic Joint Severity',
        description: 'Severe osteoarthritis confirmed by weight-bearing radiographs (Kellgren-Lawrence grade 3 or 4).',
        mandatory: true,
        typicalEvidence: 'Standing bilateral knee X-ray report noting joint space collapse.'
      },
      {
        id: 'REQ-TKA-02',
        category: 'FUNCTIONAL',
        title: 'Daily Functional Impairment',
        description: 'Daily unremitting pain interfering with activities of daily living (ADLs) refractory to medical management.',
        mandatory: true,
        typicalEvidence: 'Surgical consult note detailing functional mobility limitations.'
      }
    ],
    requiredDocuments: ['Orthopedic Surgical Evaluation', 'Standing Knee Radiographs']
  },
  {
    payerId: 'PAYER_001',
    payerName: 'HealthFirst',
    procedureId: 'PROC_005',
    procedureName: 'Physical Therapy',
    cptCode: '97110',
    policyId: 'POL-HF-PT-005',
    effectiveDate: '2024-01-01',
    region: 'National',
    overview: 'Benefit criteria for outpatient therapeutic physical therapy.',
    requirements: [
      {
        id: 'REQ-PT-01',
        category: 'DIAGNOSIS',
        title: 'Physician Prescription',
        description: 'Active signed prescription and treatment order from referring physician.',
        mandatory: true,
        typicalEvidence: 'Signed medical prescription order with treatment frequency.'
      },
      {
        id: 'REQ-PT-02',
        category: 'FUNCTIONAL',
        title: 'Objective Functional Deficit',
        description: 'Documented functional deficit limiting normal daily activities, occupational tasks, or gait.',
        mandatory: true,
        typicalEvidence: 'Physical therapy baseline evaluation with measured range of motion.'
      }
    ],
    requiredDocuments: ['Physician Prescription Order', 'Physical Therapy Initial Evaluation']
  },

  // ==========================================
  // PAYER_002: CarePlus (Medicare Advantage, West)
  // ==========================================
  {
    payerId: 'PAYER_002',
    payerName: 'CarePlus',
    procedureId: 'PROC_001',
    procedureName: 'MRI Knee',
    cptCode: '73221',
    policyId: 'POL-CP-KNEE-001',
    effectiveDate: '2024-01-01',
    region: 'West',
    overview: 'CarePlus Medicare Advantage criteria for knee magnetic resonance imaging.',
    requirements: [
      {
        id: 'REQ-MRI-KNEE-01',
        category: 'DIAGNOSIS',
        title: 'Suspected Ligamentous / Meniscal Injury',
        description: 'Suspected ligamentous or meniscal tear with documented positive physical exam signs.',
        mandatory: true,
        typicalEvidence: 'Documented joint line tenderness or positive stress test.'
      },
      {
        id: 'REQ-MRI-KNEE-02',
        category: 'CONSERVATIVE_THERAPY',
        title: 'Physical Therapy Duration (4 Weeks)',
        description: 'Minimum 4 weeks of formal physical therapy completed with persisting functional impairment.',
        mandatory: true,
        typicalEvidence: 'Physical therapy notes demonstrating completed sessions.'
      }
    ],
    requiredDocuments: ['Clinic Progress Note', 'Physical Therapy Records']
  },
  {
    payerId: 'PAYER_002',
    payerName: 'CarePlus',
    procedureId: 'PROC_002',
    procedureName: 'MRI Lumbar Spine',
    cptCode: '72148',
    policyId: 'POL-CP-SPINE-002',
    effectiveDate: '2024-01-01',
    region: 'West',
    overview: 'CarePlus criteria for diagnostic imaging of lumbar spinal stenosis and radiculopathy.',
    requirements: [
      {
        id: 'REQ-MRI-SPINE-01',
        category: 'DIAGNOSIS',
        title: 'Neurologic Deficit or Red Flags',
        description: 'Documentation of progressive neurological deficit or severe intractable radicular pain.',
        mandatory: true,
        typicalEvidence: 'Neurology or physiatry consultation report.'
      },
      {
        id: 'REQ-MRI-SPINE-02',
        category: 'CONSERVATIVE_THERAPY',
        title: 'Conservative Management (8 Weeks)',
        description: 'Minimum 8 weeks of physical therapy and pharmacological management with documented failure.',
        mandatory: true,
        typicalEvidence: 'Physical therapy records covering 8 weeks.'
      }
    ],
    requiredDocuments: ['Specialist Clinical Note', '8-Week PT Summary']
  },
  {
    payerId: 'PAYER_002',
    payerName: 'CarePlus',
    procedureId: 'PROC_003',
    procedureName: 'CT Chest',
    cptCode: '71250',
    policyId: 'POL-CP-CHEST-003',
    effectiveDate: '2024-01-01',
    region: 'West',
    overview: 'CarePlus Medicare guidelines for thoracic computed tomography.',
    requirements: [
      {
        id: 'REQ-CT-CHEST-01',
        category: 'DIAGNOSIS',
        title: 'Indications & Nodule Criteria',
        description: 'Evaluation of solitary pulmonary nodule >8mm OR unresolved pneumonia after 4 weeks.',
        mandatory: true,
        typicalEvidence: 'Pulmonology clinical notes.'
      },
      {
        id: 'REQ-CT-CHEST-02',
        category: 'IMAGING',
        title: 'Prior Abnormal Chest X-Ray',
        description: 'Abnormal chest X-ray findings requiring further characterization.',
        mandatory: true,
        typicalEvidence: 'Radiology plain film report.'
      }
    ],
    requiredDocuments: ['Clinical Note', 'Chest X-Ray Report']
  },
  {
    payerId: 'PAYER_002',
    payerName: 'CarePlus',
    procedureId: 'PROC_004',
    procedureName: 'Knee Replacement',
    cptCode: '27447',
    policyId: 'POL-CP-TKA-004',
    effectiveDate: '2024-01-01',
    region: 'West',
    overview: 'CarePlus clinical requirements for total knee arthroplasty in Medicare members.',
    requirements: [
      {
        id: 'REQ-TKA-01',
        category: 'SEVERITY',
        title: 'Severe Radiographic Osteoarthritis',
        description: 'Severe osteoarthritis confirmed by X-ray (Kellgren-Lawrence grade 3 or 4).',
        mandatory: true,
        typicalEvidence: 'Standing knee radiograph report.'
      },
      {
        id: 'REQ-TKA-02',
        category: 'FUNCTIONAL',
        title: 'Daily ADL Limitation',
        description: 'Daily pain that significantly interferes with activities of daily living.',
        mandatory: true,
        typicalEvidence: 'Orthopedic surgical consultation.'
      }
    ],
    requiredDocuments: ['Orthopedic Evaluation', 'Standing Knee X-Ray']
  },
  {
    payerId: 'PAYER_002',
    payerName: 'CarePlus',
    procedureId: 'PROC_005',
    procedureName: 'Physical Therapy',
    cptCode: '97110',
    policyId: 'POL-CP-PT-005',
    effectiveDate: '2024-01-01',
    region: 'West',
    overview: 'CarePlus coverage rules for therapeutic physical therapy services.',
    requirements: [
      {
        id: 'REQ-PT-01',
        category: 'DIAGNOSIS',
        title: 'Prescription Order',
        description: 'Active signed prescription from referring physician.',
        mandatory: true,
        typicalEvidence: 'Signed physician prescription.'
      },
      {
        id: 'REQ-PT-02',
        category: 'FUNCTIONAL',
        title: 'Documented Functional Deficit',
        description: 'Documented functional deficit limiting normal daily activities.',
        mandatory: true,
        typicalEvidence: 'Physical therapy intake assessment.'
      }
    ],
    requiredDocuments: ['Prescription Note', 'PT Intake Evaluation']
  },

  // ==========================================
  // PAYER_003: SecureHealth (Commercial, East)
  // ==========================================
  {
    payerId: 'PAYER_003',
    payerName: 'SecureHealth',
    procedureId: 'PROC_001',
    procedureName: 'MRI Knee',
    cptCode: '73221',
    policyId: 'POL-SH-KNEE-001',
    effectiveDate: '2024-01-01',
    region: 'East',
    overview: 'SecureHealth prior authorization criteria for knee MRI in commercial plans.',
    requirements: [
      {
        id: 'REQ-MRI-KNEE-01',
        category: 'DIAGNOSIS',
        title: 'Internal Derangement Diagnosis',
        description: 'Confirmed diagnosis of internal derangement of knee (e.g., meniscal tear, ACL tear).',
        mandatory: true,
        typicalEvidence: 'Clinical progress note documenting positive McMurray or Lachman test.'
      },
      {
        id: 'REQ-MRI-KNEE-02',
        category: 'CONSERVATIVE_THERAPY',
        title: 'Conservative Treatment (6 Weeks)',
        description: 'Failure of conservative treatment (PT, NSAIDs) for at least 6 weeks.',
        mandatory: true,
        typicalEvidence: 'Physical therapy clinical records.'
      },
      {
        id: 'REQ-MRI-KNEE-03',
        category: 'IMAGING',
        title: 'Weight-Bearing X-Ray',
        description: 'Weight-bearing X-ray performed within the last 6 months.',
        mandatory: true,
        typicalEvidence: 'Standing knee X-ray report.'
      }
    ],
    requiredDocuments: ['Clinical Progress Note', 'PT Attendance Records', 'Knee Plain X-Ray']
  },
  {
    payerId: 'PAYER_003',
    payerName: 'SecureHealth',
    procedureId: 'PROC_002',
    procedureName: 'MRI Lumbar Spine',
    cptCode: '72148',
    policyId: 'POL-SH-SPINE-002',
    effectiveDate: '2024-01-01',
    region: 'East',
    overview: 'SecureHealth coverage guidelines for lumbar spinal advanced imaging.',
    requirements: [
      {
        id: 'REQ-MRI-SPINE-01',
        category: 'DIAGNOSIS',
        title: 'Red Flags or Neurologic Deficit',
        description: 'Documentation of red flag symptoms (e.g. cauda equina syndrome, progressive neurologic deficit) OR failure of conservative treatment.',
        mandatory: true,
        typicalEvidence: 'Neurology exam note.'
      },
      {
        id: 'REQ-MRI-SPINE-02',
        category: 'CONSERVATIVE_THERAPY',
        title: 'Conservative Therapy (6 Weeks)',
        description: 'Minimum 6 weeks of structured conservative therapy.',
        mandatory: true,
        typicalEvidence: 'Supervised physical therapy records.'
      }
    ],
    requiredDocuments: ['Neurology Note', 'PT Attendance Summary']
  },
  {
    payerId: 'PAYER_003',
    payerName: 'SecureHealth',
    procedureId: 'PROC_003',
    procedureName: 'CT Chest',
    cptCode: '71250',
    policyId: 'POL-SH-CHEST-003',
    effectiveDate: '2024-01-01',
    region: 'East',
    overview: 'SecureHealth guidelines for thoracic computed tomography.',
    requirements: [
      {
        id: 'REQ-CT-CHEST-01',
        category: 'DIAGNOSIS',
        title: 'Pulmonary Indications',
        description: 'Evaluation of solitary pulmonary nodule >8mm OR unresolved pneumonia after 4 weeks.',
        mandatory: true,
        typicalEvidence: 'Clinical progress note.'
      },
      {
        id: 'REQ-CT-CHEST-02',
        category: 'IMAGING',
        title: 'Prior Abnormal X-Ray',
        description: 'Abnormal chest X-ray findings requiring further characterization.',
        mandatory: true,
        typicalEvidence: 'Chest X-ray report.'
      }
    ],
    requiredDocuments: ['Pulmonology Note', 'Radiology Report']
  },
  {
    payerId: 'PAYER_003',
    payerName: 'SecureHealth',
    procedureId: 'PROC_004',
    procedureName: 'Knee Replacement',
    cptCode: '27447',
    policyId: 'POL-SH-TKA-004',
    effectiveDate: '2024-01-01',
    region: 'East',
    overview: 'SecureHealth criteria for total knee arthroplasty.',
    requirements: [
      {
        id: 'REQ-TKA-01',
        category: 'SEVERITY',
        title: 'Advanced Osteoarthritis (KL 3 or 4)',
        description: 'Severe osteoarthritis confirmed by X-ray (Kellgren-Lawrence grade 3 or 4).',
        mandatory: true,
        typicalEvidence: 'Standing knee radiograph report.'
      },
      {
        id: 'REQ-TKA-02',
        category: 'FUNCTIONAL',
        title: 'Daily Functional Impairment',
        description: 'Daily pain that interferes with activities of daily living (ADLs).',
        mandatory: true,
        typicalEvidence: 'Surgical evaluation note.'
      }
    ],
    requiredDocuments: ['Orthopedic Evaluation', 'Standing Knee X-Ray']
  },
  {
    payerId: 'PAYER_003',
    payerName: 'SecureHealth',
    procedureId: 'PROC_005',
    procedureName: 'Physical Therapy',
    cptCode: '97110',
    policyId: 'POL-SH-PT-005',
    effectiveDate: '2024-01-01',
    region: 'East',
    overview: 'SecureHealth policy for therapeutic exercise and physical rehabilitation.',
    requirements: [
      {
        id: 'REQ-PT-01',
        category: 'DIAGNOSIS',
        title: 'Prescription Order',
        description: 'Active prescription from referring provider.',
        mandatory: true,
        typicalEvidence: 'Signed medical prescription.'
      },
      {
        id: 'REQ-PT-02',
        category: 'FUNCTIONAL',
        title: 'Functional Deficit Limitation',
        description: 'Documented functional deficit limiting normal daily activities.',
        mandatory: true,
        typicalEvidence: 'Physical therapy evaluation note.'
      }
    ],
    requiredDocuments: ['Physician Prescription', 'Initial PT Assessment']
  },

  // ==========================================
  // PAYER_004: MediChoice (Medicaid MCO, South)
  // ==========================================
  {
    payerId: 'PAYER_004',
    payerName: 'MediChoice',
    procedureId: 'PROC_001',
    procedureName: 'MRI Knee',
    cptCode: '73221',
    policyId: 'POL-MC-KNEE-001',
    effectiveDate: '2024-01-01',
    region: 'South',
    overview: 'MediChoice Medicaid guidelines for diagnostic knee imaging.',
    requirements: [
      {
        id: 'REQ-MRI-KNEE-01',
        category: 'DIAGNOSIS',
        title: 'Positive Clinical Findings',
        description: 'Suspected ligamentous or meniscal injury with positive clinical exam findings.',
        mandatory: true,
        typicalEvidence: 'Exam note showing joint line tenderness or instability.'
      },
      {
        id: 'REQ-MRI-KNEE-02',
        category: 'CONSERVATIVE_THERAPY',
        title: 'Physical Therapy (4 Weeks)',
        description: '4 weeks of physical therapy completed without adequate functional recovery.',
        mandatory: true,
        typicalEvidence: 'Therapy attendance records.'
      }
    ],
    requiredDocuments: ['Clinical Note', 'Physical Therapy Documentation']
  },
  {
    payerId: 'PAYER_004',
    payerName: 'MediChoice',
    procedureId: 'PROC_002',
    procedureName: 'MRI Lumbar Spine',
    cptCode: '72148',
    policyId: 'POL-MC-SPINE-002',
    effectiveDate: '2024-01-01',
    region: 'South',
    overview: 'MediChoice Medicaid guidelines for spinal diagnostic imaging.',
    requirements: [
      {
        id: 'REQ-MRI-SPINE-01',
        category: 'DIAGNOSIS',
        title: 'Red Flags / Radiculopathy',
        description: 'Documentation of red flag symptoms (e.g., cauda equina, progressive neurologic deficit) OR failure of conservative treatment.',
        mandatory: true,
        typicalEvidence: 'Physician neurological evaluation.'
      },
      {
        id: 'REQ-MRI-SPINE-02',
        category: 'CONSERVATIVE_THERAPY',
        title: 'Conservative Therapy (6 Weeks)',
        description: '6 weeks of conservative therapy and medical management.',
        mandatory: true,
        typicalEvidence: 'Clinical progress notes.'
      }
    ],
    requiredDocuments: ['Specialist Note', 'Conservative Therapy Records']
  },
  {
    payerId: 'PAYER_004',
    payerName: 'MediChoice',
    procedureId: 'PROC_003',
    procedureName: 'CT Chest',
    cptCode: '71250',
    policyId: 'POL-MC-CHEST-003',
    effectiveDate: '2024-01-01',
    region: 'South',
    overview: 'MediChoice policy for thoracic computed tomography.',
    requirements: [
      {
        id: 'REQ-CT-CHEST-01',
        category: 'DIAGNOSIS',
        title: 'Clinical Indications',
        description: 'Evaluation of solitary pulmonary nodule >8mm OR unresolved pneumonia after 4 weeks.',
        mandatory: true,
        typicalEvidence: 'Clinical progress note.'
      },
      {
        id: 'REQ-CT-CHEST-02',
        category: 'IMAGING',
        title: 'Abnormal Chest Radiograph',
        description: 'Abnormal chest X-ray findings requiring further characterization.',
        mandatory: true,
        typicalEvidence: 'X-Ray report.'
      }
    ],
    requiredDocuments: ['Clinical Note', 'Chest X-Ray Report']
  },
  {
    payerId: 'PAYER_004',
    payerName: 'MediChoice',
    procedureId: 'PROC_004',
    procedureName: 'Knee Replacement',
    cptCode: '27447',
    policyId: 'POL-MC-TKA-004',
    effectiveDate: '2024-01-01',
    region: 'South',
    overview: 'MediChoice clinical guidelines for total knee joint arthroplasty.',
    requirements: [
      {
        id: 'REQ-TKA-01',
        category: 'SEVERITY',
        title: 'Severe Radiographic OA',
        description: 'Severe osteoarthritis confirmed by X-ray (Kellgren-Lawrence grade 3 or 4).',
        mandatory: true,
        typicalEvidence: 'Standing knee radiograph report.'
      },
      {
        id: 'REQ-TKA-02',
        category: 'FUNCTIONAL',
        title: 'ADL Interference',
        description: 'Daily pain that interferes with activities of daily living (ADLs).',
        mandatory: true,
        typicalEvidence: 'Orthopedic surgical consultation.'
      }
    ],
    requiredDocuments: ['Surgical Evaluation', 'Standing X-Ray']
  },
  {
    payerId: 'PAYER_004',
    payerName: 'MediChoice',
    procedureId: 'PROC_005',
    procedureName: 'Physical Therapy',
    cptCode: '97110',
    policyId: 'POL-MC-PT-005',
    effectiveDate: '2024-01-01',
    region: 'South',
    overview: 'MediChoice Medicaid therapeutic rehabilitation guidelines.',
    requirements: [
      {
        id: 'REQ-PT-01',
        category: 'DIAGNOSIS',
        title: 'Prescription Order',
        description: 'Active prescription from referring provider.',
        mandatory: true,
        typicalEvidence: 'Signed physician prescription.'
      },
      {
        id: 'REQ-PT-02',
        category: 'FUNCTIONAL',
        title: 'Functional Deficit',
        description: 'Documented functional deficit limiting normal daily activities.',
        mandatory: true,
        typicalEvidence: 'PT initial evaluation.'
      }
    ],
    requiredDocuments: ['Physician Prescription', 'PT Intake Evaluation']
  },

  // ==========================================
  // PAYER_005: PrimeCare (Commercial, National)
  // ==========================================
  {
    payerId: 'PAYER_005',
    payerName: 'PrimeCare',
    procedureId: 'PROC_001',
    procedureName: 'MRI Knee',
    cptCode: '73221',
    policyId: 'POL-PC-KNEE-001',
    effectiveDate: '2024-01-01',
    region: 'National',
    overview: 'PrimeCare Commercial Prior Authorization Policy for knee joint MRI.',
    requirements: [
      {
        id: 'REQ-MRI-KNEE-01',
        category: 'DIAGNOSIS',
        title: 'Suspected Internal Derangement',
        description: 'Suspected ligamentous or meniscal injury with positive clinical exam findings.',
        mandatory: true,
        typicalEvidence: 'Exam note documenting joint line pain or effusion.'
      },
      {
        id: 'REQ-MRI-KNEE-02',
        category: 'CONSERVATIVE_THERAPY',
        title: 'Physical Therapy (4 Weeks)',
        description: '4 weeks of physical therapy completed.',
        mandatory: true,
        typicalEvidence: 'Physical therapy clinical notes.'
      }
    ],
    requiredDocuments: ['Clinical Note', 'Physical Therapy Documentation']
  },
  {
    payerId: 'PAYER_005',
    payerName: 'PrimeCare',
    procedureId: 'PROC_002',
    procedureName: 'MRI Lumbar Spine',
    cptCode: '72148',
    policyId: 'POL-PC-SPINE-002',
    effectiveDate: '2024-01-01',
    region: 'National',
    overview: 'PrimeCare criteria for diagnostic spinal magnetic resonance imaging.',
    requirements: [
      {
        id: 'REQ-MRI-SPINE-01',
        category: 'DIAGNOSIS',
        title: 'Red Flags / Neurologic Deficit',
        description: 'Documentation of red flag symptoms (e.g., cauda equina syndrome, progressive neurologic deficit) OR failure of conservative treatment.',
        mandatory: true,
        typicalEvidence: 'Neurology exam report.'
      },
      {
        id: 'REQ-MRI-SPINE-02',
        category: 'CONSERVATIVE_THERAPY',
        title: 'Conservative Therapy (6 Weeks)',
        description: '6 weeks of conservative therapy and pharmacological management.',
        mandatory: true,
        typicalEvidence: 'Clinical progress notes.'
      }
    ],
    requiredDocuments: ['Specialist Note', 'PT Attendance Records']
  },
  {
    payerId: 'PAYER_005',
    payerName: 'PrimeCare',
    procedureId: 'PROC_003',
    procedureName: 'CT Chest',
    cptCode: '71250',
    policyId: 'POL-PC-CHEST-003',
    effectiveDate: '2024-01-01',
    region: 'National',
    overview: 'PrimeCare coverage guidelines for chest CT without contrast material.',
    requirements: [
      {
        id: 'REQ-CT-CHEST-01',
        category: 'DIAGNOSIS',
        title: 'Clinical Indications',
        description: 'Evaluation of solitary pulmonary nodule >8mm OR unresolved pneumonia after 4 weeks.',
        mandatory: true,
        typicalEvidence: 'Clinical progress note.'
      },
      {
        id: 'REQ-CT-CHEST-02',
        category: 'IMAGING',
        title: 'Abnormal Chest Radiograph',
        description: 'Abnormal chest X-ray findings requiring further characterization.',
        mandatory: true,
        typicalEvidence: 'Radiology report.'
      }
    ],
    requiredDocuments: ['Clinical Progress Note', 'Chest Radiograph Report']
  },
  {
    payerId: 'PAYER_005',
    payerName: 'PrimeCare',
    procedureId: 'PROC_004',
    procedureName: 'Knee Replacement',
    cptCode: '27447',
    policyId: 'POL-PC-TKA-004',
    effectiveDate: '2024-01-01',
    region: 'National',
    overview: 'PrimeCare medical necessity criteria for total knee replacement surgery.',
    requirements: [
      {
        id: 'REQ-TKA-01',
        category: 'SEVERITY',
        title: 'Severe Radiographic Osteoarthritis',
        description: 'Severe osteoarthritis confirmed by X-ray (Kellgren-Lawrence grade 3 or 4).',
        mandatory: true,
        typicalEvidence: 'Standing knee radiograph report.'
      },
      {
        id: 'REQ-TKA-02',
        category: 'FUNCTIONAL',
        title: 'Daily Functional Impairment',
        description: 'Daily pain that interferes with activities of daily living (ADLs).',
        mandatory: true,
        typicalEvidence: 'Orthopedic surgical consultation.'
      },
      {
        id: 'REQ-TKA-03',
        category: 'INTERVENTION',
        title: 'Prior Injections Requirement',
        description: 'Failed intra-articular corticosteroid injection documentation.',
        mandatory: true,
        typicalEvidence: 'Procedure note documenting failed steroid or viscosupplementation injection.'
      }
    ],
    requiredDocuments: ['Orthopedic Evaluation', 'Standing Knee X-Ray', 'Injection Procedure Note']
  },
  {
    payerId: 'PAYER_005',
    payerName: 'PrimeCare',
    procedureId: 'PROC_005',
    procedureName: 'Physical Therapy',
    cptCode: '97110',
    policyId: 'POL-PC-PT-005',
    effectiveDate: '2024-01-01',
    region: 'National',
    overview: 'PrimeCare coverage rules for outpatient physical therapy.',
    requirements: [
      {
        id: 'REQ-PT-01',
        category: 'DIAGNOSIS',
        title: 'Prescription Order',
        description: 'Active prescription from referring provider.',
        mandatory: true,
        typicalEvidence: 'Signed physician prescription.'
      },
      {
        id: 'REQ-PT-02',
        category: 'FUNCTIONAL',
        title: 'Functional Deficit Limitation',
        description: 'Documented functional deficit limiting normal daily activities.',
        mandatory: true,
        typicalEvidence: 'Physical therapy evaluation note.'
      }
    ],
    requiredDocuments: ['Physician Prescription', 'Initial PT Assessment']
  },

  // ==========================================
  // PAYER_006: Aetna (Commercial, National)
  // Specialized Bulletin: Extremity MRI
  // ==========================================
  {
    payerId: 'PAYER_006',
    payerName: 'Aetna',
    procedureId: 'PROC_001',
    procedureName: 'MRI Knee',
    cptCode: '73221',
    policyId: 'POL-AETNA-CPB-0129',
    effectiveDate: '2024-03-15',
    region: 'Commercial',
    overview: 'Aetna Clinical Policy Bulletin (CPB 0129) for extremity MRI and joint imaging.',
    requirements: [
      {
        id: 'REQ-AETNA-01',
        category: 'DIAGNOSIS',
        title: 'Traumatic or Degenerative Derangement',
        description: 'Inability to fully extend knee, true locking, or failure of 6 weeks conservative therapy for suspected tear.',
        mandatory: true,
        typicalEvidence: 'Orthopedic exam note documenting range of motion deficit.'
      },
      {
        id: 'REQ-AETNA-02',
        category: 'IMAGING',
        title: 'Recent Plain Radiographs (90 Days)',
        description: 'Plain radiographs within 90 days demonstrating no advanced bone pathology.',
        mandatory: true,
        typicalEvidence: 'Radiology report.'
      }
    ],
    requiredDocuments: ['Physician Exam Note', 'Radiology Report', 'Physical Therapy Records']
  },

  // ==========================================
  // PAYER_007: Aetna Spine (Commercial, National)
  // Specialized Bulletin: Spine Imaging
  // ==========================================
  {
    payerId: 'PAYER_007',
    payerName: 'Aetna Spine',
    procedureId: 'PROC_002',
    procedureName: 'MRI Lumbar Spine',
    cptCode: '72148',
    policyId: 'POL-AETNA-CPB-0016',
    effectiveDate: '2024-02-01',
    region: 'Commercial',
    overview: 'Aetna Clinical Policy Bulletin (CPB 0016) for diagnostic back and spine imaging.',
    requirements: [
      {
        id: 'REQ-AETNA-SPINE-01',
        category: 'DIAGNOSIS',
        title: 'Radiculopathy or Spinal Stenosis',
        description: 'Objective signs of nerve root compression or spinal canal narrowing.',
        mandatory: true,
        typicalEvidence: 'Documented dermatomal sensory deficit or positive straight leg raise.'
      },
      {
        id: 'REQ-AETNA-SPINE-02',
        category: 'CONSERVATIVE_THERAPY',
        title: 'Formal Conservative Care (6 Weeks)',
        description: 'Comprehensive conservative management including medication and supervised physical therapy.',
        mandatory: true,
        typicalEvidence: 'Physical therapy attendance records.'
      }
    ],
    requiredDocuments: ['Neurological/Orthopedic Examination Note', 'Conservative Therapy Documentation']
  }
];

export function getPoliciesForPayerAndProcedure(payerId?: string, procedureId?: string): PolicyGuideline[] {
  return POLICY_GUIDELINES.filter(p => {
    if (payerId && p.payerId !== payerId) return false;
    if (procedureId && p.procedureId !== procedureId) return false;
    return true;
  });
}
