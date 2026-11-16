# Prior Authorization Agent: Frontend Feature Implementation Roadmap

This document outlines the detailed technical specifications and phased implementation roadmap for the 6 approved UI enhancements. 

> **Scope Note:** This roadmap strictly contains only the requested features. All features are designed to integrate with the **existing backend models and endpoints** without requiring database schema migrations.

---

## Logical Execution Order

```
┌────────────────────────────────────────────────────────────┐
│ Phase 1: High-Impact Ergonomic & Utility Upgrades          │
│   1. Copy-to-Clipboard & Print/Export Shortcuts            │
│   2. Sticky Case Context Header (Case Detail)              │
└────────────────────────────┬───────────────────────────────┘
                             │
┌────────────────────────────▼───────────────────────────────┐
│ Phase 2: Global Navigation & Omnibar                       │
│   3. Universal Command Bar / Quick Search (Cmd+K / Ctrl+K) │
└────────────────────────────┬───────────────────────────────┘
                             │
┌────────────────────────────▼───────────────────────────────┐
│ Phase 3: Clinical & Policy Views                           │
│   4. Patient 360 & Longitudinal History View (/patients)   │
│   5. Payer Rules & Clinical Policy Explorer (/policies)    │
└────────────────────────────┬───────────────────────────────┘
                             │
┌────────────────────────────▼───────────────────────────────┐
│ Phase 4: Operational Intelligence                          │
│   6. Performance & Operational Analytics (/analytics)      │
└────────────────────────────────────────────────────────────┘
```

---

## Feature 1: Copy-to-Clipboard & Print / Export Shortcuts

### Priority: Step 1 (Immediate Quick Win)
### Scope: Reusable utility controls across Case Detail, Case Lists, and Packet panels.

### 1. Technical Purpose
Clinicians and administrative staff constantly copy identifiers (`Case ID`, `Auth #`, `NPI`, `Member ID`) into external EHRs (Epic, Cerner) and payer portals. A single-click copy button with visual confirmation, alongside a clean browser-based printable PDF export, removes repetitive friction.

### 2. Implementation Details
* **Component to create:** `src/components/CopyButton.tsx`
  * Props: `text: string`, `label?: string`, `className?: string`, `iconSize?: number`.
  * Behavior: Copies text using `navigator.clipboard.writeText(text)` and swaps the icon from `Copy` to `Check` for 1.5 seconds with an accessible tooltip ("Copied!").
* **Print Styles:**
  * Add print-specific CSS media queries in `src/index.css` (`@media print`):
    * Hide navigation sidebar, top search bar, stepper buttons, and interactive review action bars (`.no-print` or `print:hidden`).
    * Expand panels to 100% width, remove card drop-shadows, and force clean high-contrast text (`print:text-black`, `print:border-slate-300`).
* **Placement Areas:**
  * `CaseDetail.tsx`: Header (Case ID, Patient ID, Member ID).
  * `PacketPanel.tsx`: "Print / Download Prior Auth Packet" button trigger (`window.print()`).
  * `CostPanel.tsx` / `InsurerDecisionPanel.tsx`: Authorization Number copy button.

### 3. Acceptance Criteria
1. Clicking copy triggers feedback without page layout shift.
2. Gracefully falls back if clipboard permissions are restricted in iframe/unsecured contexts.
3. Clicking "Print Packet" produces a clean, paginated, monochrome-friendly print preview without UI navigation artifacts.

---

## Feature 2: Sticky Case Context Header

### Priority: Step 2 (Core Ergonomic Improvement)
### Scope: `src/pages/CaseDetail.tsx`

### 1. Technical Purpose
`CaseDetail.tsx` has long scrollable sections (Intake notes, policy tables, evidence checklists, audit logs). Clinicians lose patient context (Name, DOB, Payer, Case ID) and have to scroll back to the top to take primary actions.

### 2. Implementation Details
* **Component Location:** Wrap or place at the top of `src/pages/CaseDetail.tsx`.
* **Behavior:**
  * Use CSS sticky positioning: `sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-slate-200 px-6 py-3 transition-all`.
  * Compact two-row or single-row flex layout displaying:
    1. **Patient Mini-Badge:** `Jane Doe` · `DOB: 1982-04-12` · `ID: PT-1002`.
    2. **Case & Payer Badge:** `Case: PA-847291` · `Payer: Aetna Better Health` · `CPT: 27447 (TKA)`.
    3. **Status Pill:** Current workflow status badge with indicator color.
    4. **Action Cluster (Right-aligned):** 
       * Primary contextual action button based on stage (e.g., `"Approve & Sign"`, `"Submit to Payer"`, `"Re-run Verification"`).
       * Fast jump dropdown or mini-stepper to scroll straight to sections (`Intake`, `Policy`, `Evidence`, `Packet`, `Decision`).
* **State Source:**
  * Reads directly from the existing `summary` and `workflow` state inside `CaseDetail.tsx` (`summary.patient`, `summary.request`, `workflow.current_stage`, `workflow.human_action_required`).

### 3. Acceptance Criteria
1. Persists seamlessly as the user scrolls through any tab panel.
2. Does not obstruct tab content or navigation dropdowns.
3. Primary action button reflects the current gate status (disabled when background AI is running; highlighted when human intervention is needed).

---

## Feature 3: Universal Command Bar / Quick Search (`Cmd + K` / `Ctrl + K`)

### Priority: Step 3 (Global Navigation Accelerator)
### Scope: Global (`src/components/Layout.tsx` & new `src/components/CommandPalette.tsx`)

### 1. Technical Feasibility & Architecture
* **Is this feasible with current setup?** **Yes.** It is a pure client-side modal component that caches data from existing endpoints (`/cases` and `/cases/form-options`). No new backend required.
* **Component to create:** `src/components/CommandPalette.tsx`.

### 2. Implementation Details
* **Keyboard Listener:**
  * Global window hook listening for `(e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k'`.
  * Also opens when clicking a search pill in the top header: `[ Search cases, patients, payers... (Ctrl+K) ]`.
  * `Escape` key closes the palette.
* **Data Ingestion:**
  * Uses data from existing API endpoints:
    * `GET /cases`: Retrieves active cases with patient IDs, payer IDs, procedure IDs, and statuses.
    * `GET /cases/form-options`: Retrieves patient full names, DOBs, payer names, and procedure names/CPT codes.
  * Memoizes an in-memory searchable index:
    ```typescript
    interface SearchIndexItem {
      id: string; // e.g. "PA-928192" or "PT-1002"
      type: 'CASE' | 'PATIENT' | 'ACTION' | 'PAGE';
      title: string; // "Jane Doe" or "PA-847291"
      subtitle: string; // "Aetna · CPT 27447 · Total Knee Arthroplasty"
      targetUrl: string; // "/cases/PA-847291"
      badge?: string; // "Pending Review"
    }
    ```
* **Search Categorization in Modal:**
  * **Recent / Active Cases:** Direct jump to `/cases/:id`.
  * **Patients:** Direct jump to `/patients/:id` or auto-filter on Case List.
  * **Quick Navigation:** "Go to Pending Review", "View Appeals", "System Health".
* **Keyboard Navigation:**
  * `ArrowDown` / `ArrowUp` to highlight results; `Enter` to navigate; auto-focus on input mount.

### 3. Acceptance Criteria
1. Opens instantly on `Cmd+K` (macOS) and `Ctrl+K` (Windows/Linux).
2. Typing "Knee", "Aetna", "Jane", or a Case ID filters results with zero lag (<10ms).
3. Clicking an item or pressing Enter routes to the destination and closes the modal.

---

## Feature 4: Patient 360 & Longitudinal History View (`/patients` & `/patients/:id`)

### Priority: Step 4 (Dedicated Clinical Entity View)
### Scope: New routes `src/pages/Patients/PatientList.tsx` and `src/pages/Patients/PatientDetail.tsx`.

### 1. Technical Feasibility & Backend Mapping
* **Current Backend Endpoints Already Available:**
  * `GET /patients` (Returns list of all `PatientResponse`).
  * `GET /patients/{id}` (Returns single patient with profile details).
  * `GET /cases` (Filtered by `patient_id` to show full PA history).
  * `GET /cases/form-options` (Contains patient list with EHR-inferred `registered_procedure_ids`).
  * Database model `PatientHistory` has `record_type` (`DIAGNOSIS`, `TREATMENT`, `SYMPTOM`, `CONSULTATION`), `description`, `start_date`, `end_date`, `duration`, and `outcome`.

### 2. Implementation Details
* **Route Configuration in `App.tsx`:**
  * Add `/patients` (Patient Directory) and `/patients/:id` (Patient 360 Profile).
  * Add "Patients" link in `Layout.tsx` sidebar navigation.
* **Screen 1: Patient Directory (`/patients`):**
  * Data Table with search by Name, DOB, MRN.
  * Columns: `Patient Name`, `DOB`, `Active Cases Count`, `Primary Condition / Registered Procedure`, `Action (View Chart)`.
* **Screen 2: Patient 360 Detail (`/patients/:id`):**
  * **Header Card:** Patient Demographic Summary (Full Name, DOB, Age, Gender, MRN, Insurance Carrier).
  * **Section A: Prior Authorization History:**
    * Chronological list of all past and current PA requests for this patient.
    * Status badges (Approved, Denied, In Review), Payer, and Procedure.
  * **Section B: Longitudinal Medical & Step-Therapy Timeline:**
    * Visual timeline rendering records from `PatientHistory`:
      * *Treatments Tried & Failed:* e.g. "Physical Therapy - 8 Weeks (Outcome: Refractory pain)", "Oral NSAIDs - 6 Months".
      * *Diagnostic Workup:* e.g. "Weight-bearing X-ray (Severe joint space narrowing)".
    * This directly informs clinicians whether the patient satisfies payer step-therapy rules.
  * **Section C: Document Repository:**
    * List of clinical notes, lab reports, and imaging documents tied to this patient across all cases.

### 3. Acceptance Criteria
1. Clicking a patient from the Case Detail or Omnibar navigates to their profile.
2. Displays all historical cases tied to that patient.
3. Shows step-therapy records with start/end dates and clinical outcomes.

---

## Feature 5: Payer Rules & Clinical Policy Explorer (`/policies` or `/guidelines`)

### Priority: Step 5 (Pre-Submission Clinical Guideline Engine)
### Scope: New route `src/pages/PolicyExplorer.tsx`.

### 1. Technical Purpose
Clinicians frequently ask: *"What does Blue Cross require before approving an MRI?"* or *"What is the step therapy for a Total Knee Arthroplasty under Aetna?"*. Today, they only see this after creating and running a case. This view gives them an on-demand clinical guideline search engine.

### 2. Technical Feasibility & Backend Mapping
* **Current Backend Endpoints Available:**
  * `GET /cases/form-options`: Returns all available payers (`Aetna`, `BCBS`, `UnitedHealthcare`, `Cigna`, etc.) and procedures (`PROC_001` to `PROC_005`, CPT codes, descriptions).
  * `GET /cases/{case_id}/policy`: Exposes existing policy requirements structure and evaluation rules.
  * Static guideline rule matrices from `app/agents/policy_agent.py` and database `PolicyRequirement` templates.

### 3. Implementation Details
* **Route Configuration in `App.tsx`:**
  * Route: `/policies`.
  * Sidebar link: `Policy Explorer` (icon: `BookOpen` or `FileCheck`).
* **Layout & UI Components:**
  * **Top Filter Bar:**
    * Payer Selector Dropdown (e.g., Aetna Better Health, BCBS Illinois, UHC).
    * Procedure / CPT Search (e.g., CPT 27447 - Knee Arthroplasty, CPT 72148 - Lumbar Spine MRI).
  * **Policy Specification Sheet:**
    * **Policy Header:** Policy ID (e.g., `POL-BCBS-TKA-001`), Effective Date, Last Reviewed.
    * **Mandatory Clinical Criteria Checklist:**
      * Minimum conservative therapy duration (e.g. "Conservative therapy >= 12 weeks").
      * Required Diagnostic Imaging (e.g. "X-ray or MRI within past 6 months showing Kellgren-Lawrence Grade III/IV").
      * Functional Deficit Requirements (e.g. "Documented ADL limitation").
    * **Contraindications & Exclusions:**
      * Conditions that cause automatic denial.
    * **Required Attachments Checklist:**
      * "Operative report from prior arthroscopy (if applicable)", "Physical therapy completion discharge summary".
  * **Interactive "Pre-Flight Checklist" Playground:**
    * Allows a nurse to quickly check off items to see if a hypothetical patient would qualify before submitting a prior auth.

### 4. Acceptance Criteria
1. Selecting a payer and procedure instantly loads the clinical necessity criteria.
2. Criteria checklist clearly marks mandatory vs optional evidentiary items.
3. Provides a "Start Case with this Policy" shortcut that pre-populates the New Case form.

---

## Feature 6: Prior Auth Performance & Operational Analytics (`/analytics`)

### Priority: Step 6 (Executive & Operational Intelligence)
### Scope: New route `src/pages/Analytics.tsx`.

### 1. Technical Purpose
Equips clinical supervisors and healthcare executives with real-time visibility into AI automation performance, straight-through processing rates, payer friction, and denial trends.

### 2. Technical Feasibility & Backend Mapping
* **Backend Data Sources (Client-side Aggregated from Existing Endpoints):**
  * `GET /cases`: Provides all cases with status, insurer decision, cost estimate, and timestamps.
  * `GET /cases/{case_id}/workflow`: Exposes whether human action was required (`human_action_required`).
  * `GET /audit`: Provides timestamps for stage transitions to calculate Turnaround Time (TAT).

### 3. Implementation Details
* **Route Configuration in `App.tsx`:**
  * Route: `/analytics`.
  * Sidebar link: `Analytics` (icon: `BarChart3` or `TrendingUp`).
* **Dashboard Widgets:**
  1. **Executive KPI Ribbon:**
     * **Straight-Through Processing (STP) Rate:** `%` of cases that flowed from Intake to Submission with zero human gates.
     * **First-Pass Approval Rate:** `%` of initial submissions approved without entering the appeal workflow.
     * **Average Turnaround Time (TAT):** Average hours from case creation to payer decision.
     * **Active Appeal Win Rate:** `%` of appeals resolved as `APPROVED`.
  2. **Payer Adjudication Matrix (Comparison Table):**
     * Columns: `Payer Name`, `Total Cases`, `Approval Rate (%)`, `Avg Response Time`, `Top Denial Code`.
  3. **Top Denial Root Causes:**
     * Ranked bar chart or horizontal breakdown showing why cases were denied (e.g., `CO-197: Incomplete Conservative Therapy`, `Missing Radiologist Notes`).
  4. **Volume & Workflow Throughput Funnel:**
     * Flowchart or funnel showing drop-off / volume across:
       `Intake Extracted ➔ Policy Matched ➔ Evidence Satisfied ➔ Submitted ➔ Approved / Denied`.
  5. **Financial Value Realized:**
     * Total procedure values submitted vs patient out-of-pocket savings calculated by the Cost Estimation agent.

### 4. Acceptance Criteria
1. Computes statistics reliably across existing historical cases without throwing null-reference errors.
2. Supports filtering by date range (e.g., "Last 7 Days", "Last 30 Days", "All Time").
3. Visuals maintain the healthcare aesthetic (clean cards, subtle grid lines, no gaudy colors).

---

## Summary Implementation Matrix

| Phase | Feature | Target File(s) | Primary Backend Dependency | Complexity |
| :--- | :--- | :--- | :--- | :--- |
| **1** | Copy-to-Clipboard & Print Export | `src/components/CopyButton.tsx`, `index.css` | None (Client-side) | Low |
| **1** | Sticky Case Context Header | `src/pages/CaseDetail.tsx` | `GET /cases/{id}` | Low-Medium |
| **2** | Universal Command Bar (`Cmd+K`) | `src/components/CommandPalette.tsx`, `Layout.tsx` | `GET /cases`, `GET /cases/form-options` | Medium |
| **3** | Patient 360 Longitudinal History | `src/pages/Patients/PatientDetail.tsx`, `App.tsx` | `GET /patients`, `GET /patients/{id}`, `GET /cases` | Medium |
| **3** | Payer Policy Explorer | `src/pages/PolicyExplorer.tsx`, `App.tsx` | `GET /cases/form-options`, Policy agent rules | Medium |
| **4** | Operational Analytics Dashboard | `src/pages/Analytics.tsx`, `App.tsx` | `GET /cases`, `GET /audit` | Medium |

