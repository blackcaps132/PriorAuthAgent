# PriorAuth AI — UI/UX Clutter, Redundancy & Intuitiveness Audit

> **Scope:** Full audit of all routes, navigation shells, pages, tabs, and case detail panels in `frontend/src/` (cross-referenced against rendered views in `docs/screenshots/`).
> **Core Themes Identified:**
> 1. **Repeated Navigation & Filtered Clone Pages** (5 separate pages showing the same `/cases` dataset; 11 sidebar links).
> 2. **Redundant Checklist vs. Tabs & Triple Case Headers** in `CaseDetail`.
> 3. **Box-in-Box Card Bloat** where compact, scannable tables or key-value strips would eliminate ~50–70% of vertical clutter.
> 4. **Developer Jargon & Non-Intuitive Naming** (`"Resolve Gate"`, `"Packet Agent"` instead of `"Draft"`, raw `SNAKE_CASE` enums like `COST_ESTIMATION` / `DRAFT_READY`, `"ChromaDB"` / `"IMAP"` / `"EDI 271"`).
> 5. **Excessive Clicks, Confirmation Modals & Manual Triggers** (4 clicks + 2 modals to send a packet; manual `"Calculate"` button for deterministic cost data; extra `"Verify & Start"` / `"Send to Packet Agent"` steps).
> 6. **Unnecessary Notification Bell & Misleading Status Indicators** (non-dismissible historical decision bell; non-interactive stepper showing all-green while a review is pending; static `"Live"` activity cards).

---

## Executive Summary of Major Issues

| Area | Primary Clutter / UX Problem | Impact | Recommended Simplification |
| :--- | :--- | :--- | :--- |
| **Global Sidebar & Workqueues** | 4 separate top-level pages (`Pending Review`, `Submissions`, `Appeals`, `Completed`) duplicate `/cases` with slightly different card/table UIs. | 11 sidebar items; user jumps across pages for one worklist; duplicated fetch/outcome logic across 5 files. | Consolidate into **one `Cases` view** with top filter tabs (`All \| Needs Review \| Submitted \| Appeals \| Completed`). |
| **Case Detail Shell (`CaseDetail.tsx`)** | Case ID, Patient, Payer, Procedure, Status, `Refresh`, and `Resolve Gate` appear **twice** (top card + sticky bar), plus a non-clickable **6-step Stepper** stacked right above **9 Tabs** (`Overview` + 8 stage/audit tabs). | ~400px+ consumed before any content; user sees 2 navigation bars for the same workflow; "Resolve Gate" banner stays visible even while on the gated tab. | Make the **Workflow Stepper interactive** (clicking a step opens that view), merge into **one compact sticky header**, and remove the duplicate stage tab row. |
| **Case `Overview` Tab** | Stacks `IntakePanel`, `PolicyPanel`, and `EvidencePanel` in full, repeating every field and policy requirement shown in the individual tabs—and listing policy criteria **twice** back-to-back. | Massive scroll; completely redundant with the stage views. | Replace with a **single compact Case Summary table** or default directly to the current active stage. |
| **Inside Stage Panels** | Deeply nested bordered boxes (`p-5`/`p-6` wrappers containing inner `p-4` cards containing `p-4` quote boxes) for data that is fundamentally tabular (criteria vs. evidence, fee schedule vs. accumulator, extracted intake fields, audit events). | Low information density; excessive scrolling; hard to scan across requirements. | Replace nested card stacks with **compact tables** and **2-column key-value grids**. |
| **Dashboard (`Dashboard.tsx`)** | Right-hand `"Agent & Clinical Activity"` panel is labeled `LIVE` but renders **3 completely static hardcoded cards**; KPI card counts overlap (`85 + 10 + 1 > 90`). | Misleads users into thinking static architecture copy is a live activity stream; confusing KPI totals. | Replace static cards with real recent audit events (from `/audit`) or remove; clarify KPI buckets. |
| **Naming & Notifications** | Robotic/jargon labels (`"Resolve Gate"`, `"Packet Agent"`, `DRAFT_READY`, `COST_ESTIMATION`, `PATIENT_01_...`) and a noisy top-right Notification Bell listing old decisions. | Clinicians have to decode LangGraph/backend jargon; bell badge (`11`) never clears and duplicates `Cases` / `Submissions`. | Use plain, minimal labels (`Draft`, `Review & Approve`, `Needs Action`); **remove the notification bell** completely. |
| **Multi-Click Flows & Modals** | Routine actions require 2–4 clicks (`Approve` → Modal → `Submit` → Modal; manual `Calculate Patient Responsibility` button; `Verify & Start Workflow`). | Unnecessary human effort and modal fatigue on deterministic/routine actions. | **One-click actions** (`Approve & Send`, `Send to Patient`) with **no confirmation dialogs**; **auto-generate** cost estimates & draft transitions. |

---

## 1. Global Shell, Navigation & Cross-Page Repetition

### 1.1 Bloated Sidebar & 4 Duplicate Case List Pages
* **Files:**
  * [Layout.tsx](file:///c:/Users/AyushJaiswalMAQSoftw/OneDrive%20-%20MAQ%20Software/Documents/PriorAuthAgent_UI_Fixes/Agent%201/frontend/src/components/Layout.tsx#L37-L52)
  * [App.tsx](file:///c:/Users/AyushJaiswalMAQSoftw/OneDrive%20-%20MAQ%20Software/Documents/PriorAuthAgent_UI_Fixes/Agent%201/frontend/src/App.tsx#L21-L35)
  * [CommandPalette.tsx](file:///c:/Users/AyushJaiswalMAQSoftw/OneDrive%20-%20MAQ%20Software/Documents/PriorAuthAgent_UI_Fixes/Agent%201/frontend/src/components/CommandPalette.tsx#L86-L186)
* **What's Happening:**
  * The sidebar has **11 links**: `Dashboard`, `Cases`, `Patients`, `Policy Explorer`, `Analytics` (Main Menu) and `Pending Review`, `Submissions`, `Appeals`, `Completed`, `Audit & Activity`, `Settings` (Operations).
  * `Pending Review`, `Submissions`, `Appeals`, and `Completed` are all just filtered views of the exact same `GET /cases` payload already shown in `Cases`.
  * Each of the 5 pages independently fetches `/cases`, re-implements `getOutcome()` (`Dashboard.tsx`, `Submissions.tsx`, `Analytics.tsx`), and renders a different visual pattern (`CaseList` & `Submissions` use tables; `PendingReview`, `Appeals`, & `Completed` use oversized stacked cards).
* **Suggested Fix:**
  * Merge `Cases`, `Pending Review`, `Submissions`, `Appeals`, and `Completed` into **one `Cases` page** with segmented filter tabs (`All`, `Pending Review`, `Submitted`, `Appeals`, `Completed`) and optional URL query param (`?view=pending`), reducing the sidebar to 7 clear destinations.

### 1.2 Header Notification Bell Should Be Removed
* **File:** [Layout.tsx](file:///c:/Users/AyushJaiswalMAQSoftw/OneDrive%20-%20MAQ%20Software/Documents/PriorAuthAgent_UI_Fixes/Agent%201/frontend/src/components/Layout.tsx#L139-L335)
* **What's Happening:**
  * The top-right Bell popover (`Insurer Replies`) independently fetches `/cases`, runs its own `getInsurerDecision()` helper, and lists every historical Approved/Denied case with a permanent numeric badge (e.g., `11` in screenshots).
  * There is no unread/read tracking or dismissal—it simply duplicates `Submissions` and `Dashboard` while adding persistent visual noise in the global header.
* **Suggested Fix:**
  * **Remove the notification bell and popover completely** from `Header` in `Layout.tsx`. Payer decisions are already directly visible in the `Cases` list and each case's `Decision` view.

---

## 2. `CaseDetail` — Triple Headers, Redundant Checklist vs. Tabs, & Stacked Overview

> **Reference:** [CaseDetail.tsx](file:///c:/Users/AyushJaiswalMAQSoftw/OneDrive%20-%20MAQ%20Software/Documents/PriorAuthAgent_UI_Fixes/Agent%201/frontend/src/pages/CaseDetail.tsx), [Stepper.tsx](file:///c:/Users/AyushJaiswalMAQSoftw/OneDrive%20-%20MAQ%20Software/Documents/PriorAuthAgent_UI_Fixes/Agent%201/frontend/src/components/Stepper.tsx), `docs/screenshots/03-case-detail.png`

### 2.1 Workflow Checklist (`Stepper`) Repeated as Tabs Immediately Below
* **Lines:** `CaseDetail.tsx` [L197-L231](file:///c:/Users/AyushJaiswalMAQSoftw/OneDrive%20-%20MAQ%20Software/Documents/PriorAuthAgent_UI_Fixes/Agent%201/frontend/src/pages/CaseDetail.tsx#L197-L231), [L322-L325](file:///c:/Users/AyushJaiswalMAQSoftw/OneDrive%20-%20MAQ%20Software/Documents/PriorAuthAgent_UI_Fixes/Agent%201/frontend/src/pages/CaseDetail.tsx#L322-L325), [L403-L418](file:///c:/Users/AyushJaiswalMAQSoftw/OneDrive%20-%20MAQ%20Software/Documents/PriorAuthAgent_UI_Fixes/Agent%201/frontend/src/pages/CaseDetail.tsx#L403-L418)
* **What's Happening:**
  * Top card shows the 6-step `Stepper`: `Intake` → `Policy` → `Evidence` → `Review` → `Insurer` → `Decision`. The stepper is **purely non-interactive** (`Stepper.tsx` has no click handlers).
  * Just below it sits a second navigation bar with **9 tabs**: `Overview | Intake | Policy | Evidence | Packet | Insurer Decision | Appeal | Cost Estimate | Audit Trail`.
  * The user sees the exact same pipeline twice in 150px of vertical space—and cannot click the circles in the checklist to navigate.
  * **Stage Mismatch Bug in Stepper:** `STAGE_TO_STEP` maps `human_cost_review_gate` to index `6`, while `steps` only has 6 items (`0..5`). As a result, at `Cost Notice Gate` (`03-case-detail.png`), **all 6 stepper circles render solid green checkmarks** as if the workflow were finished, even though a human review gate is actively blocking completion right below it!
* **Suggested Fix:**
  * Make the **Workflow Checklist/Stepper interactive** so clicking any unlocked step (`Intake`, `Policy`, `Evidence`, `Packet`, `Insurer Decision`, `Appeal`, `Cost Estimate`) directly switches the panel below.
  * Remove the redundant stage tabs row completely. Keep `Audit Trail` as a compact button/drawer or a single secondary tab if needed.
  * Include `Appeal` (conditional) and `Cost` in the stepper so the checklist accurately reflects the real lifecycle.

### 2.2 Triple Repetition of Case Context & Action Buttons
* **Lines:** `CaseDetail.tsx` [L247-L400](file:///c:/Users/AyushJaiswalMAQSoftw/OneDrive%20-%20MAQ%20Software/Documents/PriorAuthAgent_UI_Fixes/Agent%201/frontend/src/pages/CaseDetail.tsx#L247-L400)
* **What's Happening:**
  1. **Top Summary Card (L247–326):** Shows `Case ID` + `Copy ID`, `StatusBadge`, `Decision` badge, `Patient` + copy, `Payer`, `Procedure`, `Member ID` + copy, `Provider NPI` + copy, `Print`, `Refresh`.
  2. **Human Review Gate Banner (L328–352):** Full-width amber box: `"Human Review Gate Active ... Resolve Review Gate ->"`.
  3. **Sticky Context Bar (L354–400):** Repeats `Case ID` + copy, `Patient`, `Payer / Procedure`, `StatusBadge`, **`Resolve Gate` button**, and **`Refresh` button** all over again!
  * Furthermore, the `"Human Review Gate Active"` banner and `"Resolve Gate"` button **stay visible even when the user is already inside the gated tab** (e.g., `03b-case-evidence.png`, `03d-case-cost.png`), creating noisy "resolve the thing you are already looking at" clutter.
* **Suggested Fix:**
  * Collapse Layers 1 and 3 into **a single compact sticky header + interactive stepper**.
  * Hide the `"Resolve Gate"` jump banner/button whenever `activeTab` already equals the gated stage.

### 2.3 `Overview` Tab Duplicates 3 Full Agent Panels
* **Lines:** `CaseDetail.tsx` [L423-L429](file:///c:/Users/AyushJaiswalMAQSoftw/OneDrive%20-%20MAQ%20Software/Documents/PriorAuthAgent_UI_Fixes/Agent%201/frontend/src/pages/CaseDetail.tsx#L423-L429)
* **What's Happening:**
  * Clicking `Overview` (the default tab) renders `<IntakePanel readOnly={true} />`, `<PolicyPanel />`, and `<EvidencePanel />` stacked vertically in full.
  * Every single box in `Overview` is already shown in the `Intake`, `Policy`, and `Evidence` tabs, AND because `PolicyPanel` and `EvidencePanel` both list all policy requirements, `Overview` prints the requirements twice.
* **Suggested Fix:**
  * Either remove `Overview` and open cases directly on their **current active stage**, or replace `Overview` with a single compact 10-line summary table (case metadata + requirement check status + current action).

---

## 3. Tab-by-Tab Audit: "Big Boxes" vs. Compact Tables (`CaseDetailPanels/`)

Every panel inside `CaseDetail` currently wraps its content in an outer card with a bulky `AGENT NAME` header bar (`p-5 bg-slate-50`), followed by multiple levels of nested `rounded-xl` bordered boxes (`p-5` / `p-6`) where a clean table or compact 2-column summary would be far clearer.

### 3.1 Intake Tab — [IntakePanel.tsx](file:///c:/Users/AyushJaiswalMAQSoftw/OneDrive%20-%20MAQ%20Software/Documents/PriorAuthAgent_UI_Fixes/Agent%201/frontend/src/pages/CaseDetailPanels/IntakePanel.tsx)
* **Clutter Found:**
  * Heavy `INTAKE AGENT` collapsible header + full-width `Source Document` sub-header (`p-5`).
  * `Patient & Request Context` (`L204-214`) uses `md:grid-cols-4` with only 2 fields (`Diagnosis`, `Procedure`), leaving half the row blank.
  * `Clinical Information` (`L217-239`) renders `Symptoms & Duration`, `Prior Treatments`, and `Clinical Findings` as **3 separate full-width stacked gray boxes** (`p-4 rounded-xl`).
* **Table Replacement:**
  * Render extracted intake fields as **one compact 2-column table** (`Field | Extracted Value`) with a slim top source-file strip (`File | Action`).

### 3.2 Policy Tab — [PolicyPanel.tsx](file:///c:/Users/AyushJaiswalMAQSoftw/OneDrive%20-%20MAQ%20Software/Documents/PriorAuthAgent_UI_Fixes/Agent%201/frontend/src/pages/CaseDetailPanels/PolicyPanel.tsx)
* **Clutter Found:**
  * `Policy Evaluation Context` box (`L62-88`) repeats `Payer Evaluated` and `Procedure Evaluated` (already shown twice in `CaseDetail` headers!).
  * Each requirement (`L144-193`) is a giant card (`space-y-6`) containing a numbered circle, `text-lg` requirement ID, `MANDATORY` pill, description, and a nested gray footer containing **nested white quote cards** (`p-4 rounded-xl`) with 20px quote icons and another bordered footer (`Source Doc | Page | Section`).
  * Additionally, **every requirement listed here is repeated again in `EvidencePanel`**.
* **Table Replacement:**
  * Replace all nested requirement + citation boxes with a **compact Policy Criteria Table**:
    `# | Requirement | Type | Description | Policy Citation (Quote, Doc, Page/Section)`.

### 3.3 Evidence Tab — [EvidencePanel.tsx](file:///c:/Users/AyushJaiswalMAQSoftw/OneDrive%20-%20MAQ%20Software/Documents/PriorAuthAgent_UI_Fixes/Agent%201/frontend/src/pages/CaseDetailPanels/EvidencePanel.tsx) (`03b-case-evidence.png`)
* **Clutter Found:**
  * Huge `w-16 h-16` circle (`3/3 Requirements Evaluated`) taking an entire section (`L129-140`).
  * `Side-by-Side Analysis` (`L143-259`) renders **3 levels of nested boxes per requirement**: outer colored card → left white `Policy Requirement` box + right stacked white `Patient Evidence` quote cards (each repeating `"Source: Electronic Health Record..."` + `"EHR DATABASE"` badge) or a tall `min-h-[120px]` dashed upload box.
  * Bottom `Action Required` / `All Requirements Met` box (`L262-319`) is another `p-6 rounded-xl` banner repeating what the `3/3` summary and status badges already say.
* **Table Replacement (Best High-Impact Win):**
  * **Merge Policy + Evidence into a single Checklist Table** (`Requirement | Status | Policy Criteria | Matched Evidence & Source | Action`):
    * Each row shows status (`MET` / `MISSING`), the criterion text, the concise supporting quote + source chip (or inline `Upload` button if missing), and a slim top bar `3/3 Met` + `Send to Packet Agent` button.
    * Cuts vertical height from ~1,400px down to ~350px.

### 3.4 Packet Tab — [PacketPanel.tsx](file:///c:/Users/AyushJaiswalMAQSoftw/OneDrive%20-%20MAQ%20Software/Documents/PriorAuthAgent_UI_Fixes/Agent%201/frontend/src/pages/CaseDetailPanels/PacketPanel.tsx) (`03c-case-packet.png`)
* **Clutter & Contradiction Found:**
  * Header (`L204-222`) repeats a `Copy Case ID` badge and a `Print / PDF` button (both already in the top `CaseDetail` header).
  * **Contradictory Status Display (`03c-case-packet.png`):** Header badge reads `DRAFT_READY` (`data.packet_status`) while the green banner inside the letter box reads `Clinical Review Complete • Statement Attested & Approved` (`data.human_review_status === 'APPROVED'`).
  * `Attached Physical Documents` (`L325-396`) uses full-width `p-4` rows with blue file boxes and `"Raw physical PDF attached to email"` boilerplate repeated on every row.
  * `Human Review Required` blue box (`L442-501`) duplicates the exact same layout/textarea/button code as `AppealPanel.tsx` (`L370-429`).
* **Table / Layout Replacement:**
  * Keep the Medical Necessity Letter as the clean document focus; render attachments as a **compact 3-column table or inline pill strip** (`Filename | Type | Status`), remove duplicate Print/Copy buttons, unify the single status badge, and extract a shared compact review bar.

### 3.5 Insurer Decision Tab — [InsurerDecisionPanel.tsx](file:///c:/Users/AyushJaiswalMAQSoftw/OneDrive%20-%20MAQ%20Software/Documents/PriorAuthAgent_UI_Fixes/Agent%201/frontend/src/pages/CaseDetailPanels/InsurerDecisionPanel.tsx)
* **Clutter Found:**
  * Decided view stacks **3 big cards**: (1) `p-6` giant `w-16 h-16` icon + `text-3xl` `APPROVED`/`DENIED` status box (`L239-255`), (2) `p-6` 2-column metadata grid (`L257-313`), and (3) for denials, a `p-5` rose `"Clinical Next-Action Required"` box (`L292-312`).
  * Waiting view (`L130-200`) uses a `p-12` hero + up to 2 large nested explanation boxes (`Previous Determination` + `Live Mailbox Listener Active`).
* **Table Replacement:**
  * Replace with **one compact status banner + 1-row summary table** (`Decision | Auth # / Denial Code | Decision Date | Reason / Action`).

### 3.6 Appeal Tab — [AppealPanel.tsx](file:///c:/Users/AyushJaiswalMAQSoftw/OneDrive%20-%20MAQ%20Software/Documents/PriorAuthAgent_UI_Fixes/Agent%201/frontend/src/pages/CaseDetailPanels/AppealPanel.tsx)
* **Clutter Found:**
  * `AI Denial Analysis` uses 2 large colored boxes (`Contested Requirements` + `Strategy / Evidence Sources`, `L193-208`).
  * `Supplemental Documents` (`L212-272`) renders a full-width card repeating the exact `/cases/{id}/documents` list already in `PacketPanel`, with verbose row subtitles (`"Supplemental physical document for insurer review"`).
  * Followed by the `Generated Appeal Letter` box (`p-8`) + `Submitted/Approved` emerald banner + duplicated `Human Review Required` blue box (`L370-429`).
* **Table Replacement:**
  * Summarize Denial Analysis in a **compact 2-column table** (`Contested Requirement | Recommended Strategy / Source`), show attachments as compact chips/mini-table, and use the shared compact review bar.

### 3.7 Cost Estimate Tab — [CostPanel.tsx](file:///c:/Users/AyushJaiswalMAQSoftw/OneDrive%20-%20MAQ%20Software/Documents/PriorAuthAgent_UI_Fixes/Agent%201/frontend/src/pages/CaseDetailPanels/CostPanel.tsx) (`03d-case-cost.png`)
* **Clutter Found:**
  * **Pre-calculation view (`L128-266`):** Header shows 2 redundant badges (`EDI 271 & FEE SCHEDULE SYNCED` + `BENEFITS_SYNCED`) → green explanation banner → **2 side-by-side gray boxes** (`Contracted Payer Fee Schedule` & `Patient Benefit Accumulator`, 5 key-value rows each) → bottom gray `Deterministic Cost Engine Ready` box with CTA.
  * **Estimate Ready view (`L272-485`):** Header repeats `Copy Case ID` and `Print` yet again! Below the title are **2 big cards** (`Patient Information` & `Insurance & Service Details`) repeating Patient Name, DOB, Payer, Auth #, and Procedure (already visible in the Case Header & Decision tab), followed by the `Itemized Financial Responsibility` table (clean!), followed by **3 separate pill boxes** (`L405-416`) repeating Deductible/OOP/Network info, followed by a `p-6` `Finalize & Dispatch` box.
* **Table Replacement:**
  * Replace the 2 pre-calculation boxes with a **single compact Benefits & Fee Schedule table** + inline `Calculate` button.
  * In the Estimate Ready view, remove the redundant Patient/Insurance boxes (keep only a 1-line `Auth # | Notice Email` strip above the **Itemized Financial Responsibility** table).

### 3.8 Audit Trail Tab — [AuditTimeline.tsx](file:///c:/Users/AyushJaiswalMAQSoftw/OneDrive%20-%20MAQ%20Software/Documents/PriorAuthAgent_UI_Fixes/Agent%201/frontend/src/pages/CaseDetailPanels/AuditTimeline.tsx)
* **Clutter Found:**
  * Every audit event is a padded rounded card (`p-4`) separated by `space-y-8` inside a `p-8` container. Only 3–4 events fit on a full screen.
* **Table Replacement:**
  * Replace with a **4-column Audit Table** (`Timestamp | Event | Actor | Details`), fitting 12–15 events cleanly without scrolling.

---

## 4. Top-Level Pages Audit

### 4.1 Dashboard — [Dashboard.tsx](file:///c:/Users/AyushJaiswalMAQSoftw/OneDrive%20-%20MAQ%20Software/Documents/PriorAuthAgent_UI_Fixes/Agent%201/frontend/src/pages/Dashboard.tsx) (`01-dashboard.png`)
* **Static "Live" Activity Widget (L307–375):** The right-hand `"Agent & Clinical Activity"` panel displays a purple **`LIVE`** badge, yet the first 3 cards (`Intake Agent`, `Policy Agent`, `Evidence Agent`) are **completely hardcoded static text**—they never reflect real agent activity. Only the 4th card dynamically injects `{pendingHuman}`.
* **Overlapping KPI Card Totals (L172–248):** In `01-dashboard.png`, `Total Cases = 90`, while `Pending Review Gate (85) + Approved by Payer (10) + Denied / Appeals (1) + Completed (3) = 99` because cases in `Cost Notice Gate` count in both `Pending Review Gate` and `Approved by Payer` (and `Appeal Review Gate` counts in both `Pending` and `Denied`). Without explanation, the math looks broken.
* **Table Wrapping:** In `Recent Cases`, `AI STAGE` pills (`Appeal Review / Gate`, `Awaiting Payer / Decision`) and the `REVIEW ->` link wrap awkwardly onto two lines.

### 4.2 Pending Review, Appeals, Completed & Submissions (`04`, `05`, `06`, `10` screenshots)
* **Pending Review ([PendingReview.tsx](file:///c:/Users/AyushJaiswalMAQSoftw/OneDrive%20-%20MAQ%20Software/Documents/PriorAuthAgent_UI_Fixes/Agent%201/frontend/src/pages/PendingReview.tsx)):** 6 big filter cards on top + giant row cards that repeat the exact same 1-line boilerplate sentence on dozens of rows (e.g., `"Payer approved prior auth. Finalize patient responsibility calculation & dispatch notice."`). Search (`L138-142`) only matches raw `patient_id` (`PATIENT_01...`), not formatted patient names like `"John"`.
* **Submissions ([Submissions.tsx](file:///c:/Users/AyushJaiswalMAQSoftw/OneDrive%20-%20MAQ%20Software/Documents/PriorAuthAgent_UI_Fixes/Agent%201/frontend/src/pages/Submissions.tsx)):** Cleanest of the worklists because it uses a table, but the **`Channel` column** (`L288-292`) prints the identical `"SMTP Email Packet"` pill on every row—wasting an entire column. Search also ignores formatted patient names.
* **Appeals ([Appeals.tsx](file:///c:/Users/AyushJaiswalMAQSoftw/OneDrive%20-%20MAQ%20Software/Documents/PriorAuthAgent_UI_Fixes/Agent%201/frontend/src/pages/Appeals.tsx)):** Oversized cards wrapping each denial reason in a pink box; search ignores formatted patient names.
* **Completed ([Completed.tsx](file:///c:/Users/AyushJaiswalMAQSoftw/OneDrive%20-%20MAQ%20Software/Documents/PriorAuthAgent_UI_Fixes/Agent%201/frontend/src/pages/Completed.tsx)):** Oversized cards repeating identical 1-line descriptions (`"Prior authorization approved by payer. Good Faith Estimate calculated..."`).
* **Fix:** Consolidate all four into a single compact **Cases Worklist Table** with filter chips (`All | Needs Review | Submitted | Appeals | Completed`) and consistent search across Case ID, Patient Name/ID, Payer, and Procedure.

### 4.3 Patients Directory & Patient 360 (`07-patients.png`, `07b-patient-detail.png`)
* **Patient List ([PatientList.tsx](file:///c:/Users/AyushJaiswalMAQSoftw/OneDrive%20-%20MAQ%20Software/Documents/PriorAuthAgent_UI_Fixes/Agent%201/frontend/src/pages/Patients/PatientList.tsx)):**
  * KPI card `"90 In-Flight Prior Auths"` (`L108`) counts every non-`COMPLETED` case (even `CREATED` / unstarted or `POLICY_NOT_FOUND` cases) as "In-Flight".
  * Overcrowded **9-column table** (`Patient Name | Age/Sex | Email | MRN | Member ID | Policy | Primary Payer | Prior Auth Status | Action`) causes `25 Cases` and `View Chart >` to wrap across lines, with 3 separate `CopyButton` icons per row.
* **Patient Detail ([PatientDetail.tsx](file:///c:/Users/AyushJaiswalMAQSoftw/OneDrive%20-%20MAQ%20Software/Documents/PriorAuthAgent_UI_Fixes/Agent%201/frontend/src/pages/Patients/PatientDetail.tsx)):**
  * **Duplicate Non-Creating CTA:** Both `+ New Prior Auth Request` (`L194-200`) in the page header and `+ Initiate Case` (`L349-355`) inside the Cases tab just navigate to `/cases?search=<PatientName>`—they don't actually open the New Case modal!
  * `Longitudinal Step-Therapy Timeline` (`L464-563`) uses large `space-y-8` cards; `Clinical Document Locker` (`L566-664`) uses 2-column `p-4` cards with nested `p-2.5` summary boxes instead of a compact document table (`Filename | Type | Date | Req ID | View`).

### 4.4 Policy Explorer — [PolicyExplorer.tsx](file:///c:/Users/AyushJaiswalMAQSoftw/OneDrive%20-%20MAQ%20Software/Documents/PriorAuthAgent_UI_Fixes/Agent%201/frontend/src/pages/PolicyExplorer.tsx) (`08-policy-explorer.png`)
* **Clutter Found:**
  * **4 nested box layers** just to display 3 coverage rules and 3 document names: Selector card → Policy Overview card (with inner white overview box) → Coverage Criteria card (with 2-column requirement cards, each with an inner white description box) → Mandatory Documentation card (with 3 blue numbered cards).
  * Uses static frontend constants (`POLICY_GUIDELINES`), so changes to backend policy files aren't reflected dynamically.
* **Table Replacement:** Combine into a **slim Payer/Procedure selector bar + compact Policy Header + Coverage Criteria Table** (`Req ID | Category | Mandatory | Criteria | Accepted Proof`), with a simple bulleted/inline list for required documents.

### 4.5 Analytics — [Analytics.tsx](file:///c:/Users/AyushJaiswalMAQSoftw/OneDrive%20-%20MAQ%20Software/Documents/PriorAuthAgent_UI_Fixes/Agent%201/frontend/src/pages/Analytics.tsx) (`09-analytics.png`, 1,817 lines)
* **Clutter Found:**
  * 6 stacked full-width sections requiring heavy vertical scrolling (Filters → 4 KPI cards → 5 Funnel stage cards → Payer Matrix + Denial Root Causes → Financial Card with 4 inner stat boxes + Procedure Table → Human Touchpoints bar).
  * Mixes live calculations with hardcoded strings/fallbacks: e.g., empty-state banner (`L1206`) hardcodes `"October 2026... across all 90 cases"`, Denial footer (`L1633`) hardcodes `"88.5% with Evidence Supplementation"`, and Payer avg response time (`L589`) falls back to `1.8` hrs when timestamps are missing.
* **Suggested Fix:** Group into 3 sub-tabs (`Throughput & Funnel`, `Payer Friction & Denials`, `Financial Value`) or tighten card spacing so executives see KPIs + Payer Matrix without scrolling 3+ screens.

### 4.6 Global Audit & Settings
* **Audit & Activity ([AuditActivity.tsx](file:///c:/Users/AyushJaiswalMAQSoftw/OneDrive%20-%20MAQ%20Software/Documents/PriorAuthAgent_UI_Fixes/Agent%201/frontend/src/pages/AuditActivity.tsx), `11-audit-trail.png`):** Renders every event as a vertical block with an inner gray `details` box (`L123-149`) instead of a dense **5-column log table** (`Time | Event | Actor | Case ID | Details`).
* **Settings ([Settings.tsx](file:///c:/Users/AyushJaiswalMAQSoftw/OneDrive%20-%20MAQ%20Software/Documents/PriorAuthAgent_UI_Fixes/Agent%201/frontend/src/pages/Settings.tsx)):** Contains zero configurable settings—only a read-only system status summary (duplicating the Sidebar's status check) and a hardcoded 10-patient demo cheat sheet.

---

## 5. Confusing Naming, Developer Jargon & Non-Intuitive Labels

Across the entire UI, internal LangGraph node names, agent roles, database names, and raw backend enum strings are exposed directly to end users instead of simple, minimal, meaningful clinical terms.

### 5.1 "Gate" & "Resolve Gate" Jargon (LangGraph Internals Exposed)
* **Where Found:**
  * `CaseDetail.tsx` ([L339](file:///c:/Users/AyushJaiswalMAQSoftw/OneDrive%20-%20MAQ%20Software/Documents/PriorAuthAgent_UI_Fixes/Agent%201/frontend/src/pages/CaseDetail.tsx#L339), [L348](file:///c:/Users/AyushJaiswalMAQSoftw/OneDrive%20-%20MAQ%20Software/Documents/PriorAuthAgent_UI_Fixes/Agent%201/frontend/src/pages/CaseDetail.tsx#L348), [L387](file:///c:/Users/AyushJaiswalMAQSoftw/OneDrive%20-%20MAQ%20Software/Documents/PriorAuthAgent_UI_Fixes/Agent%201/frontend/src/pages/CaseDetail.tsx#L387)): `"Human Review Gate Active"`, `"Resolve Review Gate →"`, `"Resolve Gate"`.
  * `Dashboard.tsx` ([L202](file:///c:/Users/AyushJaiswalMAQSoftw/OneDrive%20-%20MAQ%20Software/Documents/PriorAuthAgent_UI_Fixes/Agent%201/frontend/src/pages/Dashboard.tsx#L202)): `"Pending Review Gate"`.
  * `PendingReview.tsx` ([L179](file:///c:/Users/AyushJaiswalMAQSoftw/OneDrive%20-%20MAQ%20Software/Documents/PriorAuthAgent_UI_Fixes/Agent%201/frontend/src/pages/PendingReview.tsx#L179), [L204](file:///c:/Users/AyushJaiswalMAQSoftw/OneDrive%20-%20MAQ%20Software/Documents/PriorAuthAgent_UI_Fixes/Agent%201/frontend/src/pages/PendingReview.tsx#L204)): `"Evidence Gate"`, `"blocking human gates"`.
  * `CommandPalette.tsx` ([L90-91](file:///c:/Users/AyushJaiswalMAQSoftw/OneDrive%20-%20MAQ%20Software/Documents/PriorAuthAgent_UI_Fixes/Agent%201/frontend/src/components/CommandPalette.tsx#L90-L91)): `"Pending Review Gate — Review and resolve paused clinical review gates"`.
  * `clinicalLabels.ts` ([L82-91](file:///c:/Users/AyushJaiswalMAQSoftw/OneDrive%20-%20MAQ%20Software/Documents/PriorAuthAgent_UI_Fixes/Agent%201/frontend/src/utils/clinicalLabels.ts#L82-L91)): `'Evidence Review Gate'`, `'Packet Review Gate'`, `'Appeal Review Gate'`, `'Cost Notice Gate'`.
  * `Analytics.tsx` ([L1779](file:///c:/Users/AyushJaiswalMAQSoftw/OneDrive%20-%20MAQ%20Software/Documents/PriorAuthAgent_UI_Fixes/Agent%201/frontend/src/pages/Analytics.tsx#L1779)): `"Human Gating Touchpoint Distribution"`.
* **Recommended Minimal Naming:**
  * Replace `"Resolve Gate"` / `"Resolve Review Gate"` with contextual action labels (or omit the button completely when the user is already viewing that stage):
    * At evidence step → **`Upload Missing Docs`** / **`Missing Evidence`**
    * At draft/packet step → **`Review Draft`**
    * At appeal step → **`Review Appeal`**
    * At cost step → **`Review Estimate`**
  * Replace `"Pending Review Gate"` → **`Needs Review`** (or **`Action Needed`**).
  * Replace `"Evidence Review Gate"` / `"Packet Review Gate"` / `"Cost Notice Gate"` → **`Needs Documents`**, **`Draft Review`**, **`Cost Review`**.

### 5.2 Robotic `"<X> AGENT"` Titles Instead of Simple Stage Names
* **Where Found:**
  * `IntakePanel.tsx` ([L89](file:///c:/Users/AyushJaiswalMAQSoftw/OneDrive%20-%20MAQ%20Software/Documents/PriorAuthAgent_UI_Fixes/Agent%201/frontend/src/pages/CaseDetailPanels/IntakePanel.tsx#L89)): **`INTAKE AGENT`**
  * `PolicyPanel.tsx` ([L48](file:///c:/Users/AyushJaiswalMAQSoftw/OneDrive%20-%20MAQ%20Software/Documents/PriorAuthAgent_UI_Fixes/Agent%201/frontend/src/pages/CaseDetailPanels/PolicyPanel.tsx#L48)): **`POLICY AGENT`**
  * `EvidencePanel.tsx` ([L123](file:///c:/Users/AyushJaiswalMAQSoftw/OneDrive%20-%20MAQ%20Software/Documents/PriorAuthAgent_UI_Fixes/Agent%201/frontend/src/pages/CaseDetailPanels/EvidencePanel.tsx#L123), [L312-314](file:///c:/Users/AyushJaiswalMAQSoftw/OneDrive%20-%20MAQ%20Software/Documents/PriorAuthAgent_UI_Fixes/Agent%201/frontend/src/pages/CaseDetailPanels/EvidencePanel.tsx#L312-L314)): **`EVIDENCE AGENT`**, `"Send to Packet Agent →"`, `"Calling Packet Agent..."`
  * `PacketPanel.tsx` ([L207](file:///c:/Users/AyushJaiswalMAQSoftw/OneDrive%20-%20MAQ%20Software/Documents/PriorAuthAgent_UI_Fixes/Agent%201/frontend/src/pages/CaseDetailPanels/PacketPanel.tsx#L207)): **`PACKET AGENT`**
  * `AppealPanel.tsx` ([L176](file:///c:/Users/AyushJaiswalMAQSoftw/OneDrive%20-%20MAQ%20Software/Documents/PriorAuthAgent_UI_Fixes/Agent%201/frontend/src/pages/CaseDetailPanels/AppealPanel.tsx#L176)): **`APPEAL AGENT`**
  * `CostPanel.tsx` ([L132](file:///c:/Users/AyushJaiswalMAQSoftw/OneDrive%20-%20MAQ%20Software/Documents/PriorAuthAgent_UI_Fixes/Agent%201/frontend/src/pages/CaseDetailPanels/CostPanel.tsx#L132)): **`COST AGENT`**
  * `CaseList.tsx`, `Dashboard.tsx`, `PatientDetail.tsx`: Column header **`AI STAGE`**.
* **Recommended Minimal Naming:**
  * Rename panels and checklist steps to clean, human-centric nouns:
    * `Intake Agent` → **`Intake`** (or **`Clinical Summary`**)
    * `Policy Agent` → **`Policy`** (or **`Coverage Rules`**)
    * `Evidence Agent` → **`Evidence`** (or **`Criteria Check`**)
    * `Packet Agent` → **`Draft`** (or **`Draft Agent`** / **`PA Draft`**, and `"Send to Packet Agent"` → **`Generate Draft →`**)
    * `Insurer Decision` → **`Decision`** (or **`Payer Decision`**)
    * `Appeal Agent` → **`Appeal`**
    * `Cost Agent` → **`Cost Estimate`**
    * `AI STAGE` column → **`Stage`**

### 5.3 Raw Backend Enums, Internal IDs & Infrastructure Jargon
* **Raw `UPPER_SNAKE_CASE` Badges (`StatusBadge.tsx`, `AuditTimeline.tsx`, `AuditActivity.tsx`):**
  * [StatusBadge.tsx](file:///c:/Users/AyushJaiswalMAQSoftw/OneDrive%20-%20MAQ%20Software/Documents/PriorAuthAgent_UI_Fixes/Agent%201/frontend/src/components/StatusBadge.tsx#L72-L83) only translates 5 statuses (`INCOMPLETE`, `WAITING_FOR_EVIDENCE`, `REVIEW_REQUIRED`, `WAITING_FOR_HUMAN`, `APPEAL_SUBMITTED`, `WAITING_FOR_INSURER`). Everything else renders verbatim as backend constants: `COST_ESTIMATION`, `PACKET_HUMAN_REVIEW`, `EVIDENCE_VERIFIED`, `POLICY_NOT_FOUND`, `DRAFT_READY`, `BENEFITS_SYNCED`, `ESTIMATE_READY`, `CREATED`, `NOT STARTED`.
  * Audit logs display raw event enums (`PACKET REVIEW APPROVED`, `APPEAL ANALYSIS COMPLETED`) and system actors (`USER-001`, `HospitalStaff`, `PacketReviewer`).
  * **Fix:** Map every status to minimal human words (`Draft Ready`, `Benefits Synced`, `Estimate Ready`, `No Policy Needed`, `Approved`, `Denied`).
* **Raw Internal IDs Cluttering Labels ([clinicalLabels.ts](file:///c:/Users/AyushJaiswalMAQSoftw/OneDrive%20-%20MAQ%20Software/Documents/PriorAuthAgent_UI_Fixes/Agent%201/frontend/src/utils/clinicalLabels.ts#L40-L74)):**
  * `formatPatientLabel` and `formatPayerLabel` append raw IDs everywhere (`John PerfectKnee (PATIENT_01_KNEE_PERFECT)`, `HealthFirst (PAYER_001)`), and `PatientDetail.tsx` (`L417`) adds `Code: PROC_001`.
  * **Fix:** Show clean display names (`John PerfectKnee`, `HealthFirst`, `MRI Knee · CPT 73221`) and keep internal IDs out of primary UI text.
* **Infrastructure Jargon in User Copy:**
  * `Dashboard.tsx` (`L339`): `"Querying ChromaDB vector index..."`
  * `PolicyPanel.tsx` (`L74`): `"Vector Database Documents Searched"`
  * `Submissions.tsx` (`L138`, `L290`): `"via automated SMTP email and monitored by the IMAP listener"`, `"SMTP Email Packet"`
  * `CostPanel.tsx` (`L137`, `L153`, `L252`): `"EDI 271 & FEE SCHEDULE SYNCED"`, `"Deterministic Cost Engine Ready — no manual entry or LLM arithmetic"`
  * `Settings.tsx` (`L66-85`): `"IMAP Port 993"`, `"Checkpointer & Policy KB"`, `"SQLite (Durable)"`, `"ChromaDB (5 Payer Policies)"`, `"SMTP Outbound"`
  * **Fix:** Hide implementation plumbing (`ChromaDB`, `SQLite`, `Checkpointer`, `IMAP Port 993`, `LLM arithmetic`, `SMTP`) from clinical users—use plain terms like `"Payer Policies"`, `"Email Transmission"`, `"Verified Benefits"`.

---

## 6. Excessive Clicks, Unnecessary Confirmation Dialogs & Manual Triggers

Routine workflow steps currently force staff through multiple clicks, redundant confirmation modals (`ConfirmModal` in [ConfirmDialog.tsx](file:///c:/Users/AyushJaiswalMAQSoftw/OneDrive%20-%20MAQ Software/Documents/PriorAuthAgent_UI_Fixes/Agent%201/frontend/src/components/ConfirmDialog.tsx#L17-L103)), and manual "kick-off" buttons even when the system already has all required inputs.

### 6.1 Packet Approval & Submission Requires 4 Clicks and 2 Confirmation Modals
* **File:** [PacketPanel.tsx](file:///c:/Users/AyushJaiswalMAQSoftw/OneDrive%20-%20MAQ Software/Documents/PriorAuthAgent_UI_Fixes/Agent%201/frontend/src/pages/CaseDetailPanels/PacketPanel.tsx#L132-L202) (and [L422-L478](file:///c:/Users/AyushJaiswalMAQSoftw/OneDrive%20-%20MAQ Software/Documents/PriorAuthAgent_UI_Fixes/Agent%201/frontend/src/pages/CaseDetailPanels/PacketPanel.tsx#L422-L478))
* **Current Flow:**
  1. Click **`Approve`** → opens `ConfirmModal` (`"Confirm Packet Approval"`).
  2. Click **`Yes, Approve Packet`** → transitions to `human_submission_gate` (still not sent!).
  3. Click **`Submit to Payer`** → opens a *second* `ConfirmModal` (`"Submit Approved Packet to Payer"`).
  4. Click **`Transmit to Payer`**.
* **Recommended 1-Click Fix:**
  * Replace the 2-stage Approve + Submit split and both confirmation modals with **one single button: `Approve & Send`** (executes approval + submission in 1 click, with toast confirmation).

### 6.2 Cost Estimate Requires Manual Calculation + Confirmation Modal (3 Clicks)
* **File:** [CostPanel.tsx](file:///c:/Users/AyushJaiswalMAQSoftw/OneDrive%20-%20MAQ Software/Documents/PriorAuthAgent_UI_Fixes/Agent%201/frontend/src/pages/CaseDetailPanels/CostPanel.tsx#L27-L85) (and [L254-L293](file:///c:/Users/AyushJaiswalMAQSoftw/OneDrive%20-%20MAQ Software/Documents/PriorAuthAgent_UI_Fixes/Agent%201/frontend/src/pages/CaseDetailPanels/CostPanel.tsx#L254-L293), [L442-L466](file:///c:/Users/AyushJaiswalMAQSoftw/OneDrive%20-%20MAQ Software/Documents/PriorAuthAgent_UI_Fixes/Agent%201/frontend/src/pages/CaseDetailPanels/CostPanel.tsx#L442-L466))
* **Current Flow:**
  1. Screen 1 displays read-only, already-synced benefit/fee schedule inputs (`"no manual entry or LLM arithmetic"`), yet forces the user to click **`Calculate Patient Responsibility`** (`POST /cost/run`).
  2. Screen 2 displays the calculated estimate, then clicking **`Approve & Send to Patient`** opens `ConfirmModal` (`"Approve & Dispatch Good Faith Estimate"`).
  3. Click **`Approve & Send Email`** inside the modal. (`Resend Email` also opens its own `ConfirmModal`.)
* **Recommended 1-Click Fix:**
  * **Auto-generate the Cost Estimate** automatically as soon as the payer approves (or when opening the Cost tab if not yet calculated)—there is zero reason for a human to press "Calculate" on deterministic synced numbers.
  * Remove both confirmation modals so **`Send to Patient`** (and `Resend Email`) sends in **1 click**.

### 6.3 Appeal Submission Shows Unnecessary Confirmation Modal (2 Clicks)
* **File:** [AppealPanel.tsx](file:///c:/Users/AyushJaiswalMAQSoftw/OneDrive%20-%20MAQ Software/Documents/PriorAuthAgent_UI_Fixes/Agent%201/frontend/src/pages/CaseDetailPanels/AppealPanel.tsx#L105-L171)
* **Current Flow:** Clicking **`Approve`** triggers `ConfirmModal` (`"Confirm Appeal Approval & Submission"`), requiring a second click on **`Approve & Submit Appeal`**.
* **Recommended 1-Click Fix:** Remove the modal—**`Approve & Send Appeal`** submits in **1 click**.

### 6.4 Extra Manual Handoff Buttons on Intake & Evidence
* **Intake Upload ([IntakePanel.tsx](file:///c:/Users/AyushJaiswalMAQSoftw/OneDrive%20-%20MAQ Software/Documents/PriorAuthAgent_UI_Fixes/Agent%201/frontend/src/pages/CaseDetailPanels/IntakePanel.tsx#L149-L158)) & New Case Modal ([CaseList.tsx](file:///c:/Users/AyushJaiswalMAQSoftw/OneDrive%20-%20MAQ Software/Documents/PriorAuthAgent_UI_Fixes/Agent%201/frontend/src/pages/CaseList.tsx#L379-L618)):**
  * Creating a case takes 2 separate screens (Modal `"Step 1"` → navigate to `CaseDetail` → upload clinical note → wait for extraction → click **`Verify & Start Workflow`**).
  * **Fix:** Auto-start Policy & Evidence evaluation immediately after a conflict-free clinical note upload (and optionally allow file upload directly in the New Case modal).
* **Evidence Gate ([EvidencePanel.tsx](file:///c:/Users/AyushJaiswalMAQSoftw/OneDrive%20-%20MAQ Software/Documents/PriorAuthAgent_UI_Fixes/Agent%201/frontend/src/pages/CaseDetailPanels/EvidencePanel.tsx#L283-L317)):**
  * Even after all requirements are `MET`, the user must click **`Send to Packet Agent →`** to generate the draft.
  * **Fix:** Auto-advance straight to Draft generation as soon as all criteria are satisfied.

---

## 7. Additional Code / UI Cleanup Items Discovered

1. **Obsolete / Leftover Files:**
   * [WorkflowProgress.tsx](file:///c:/Users/AyushJaiswalMAQSoftw/OneDrive%20-%20MAQ%20Software/Documents/PriorAuthAgent_UI_Fixes/Agent%201/frontend/src/pages/CaseDetailPanels/WorkflowProgress.tsx) (`// Obsolete: Replaced by Stepper in CaseDetail.tsx`) — unused dead component.
   * [App.css](file:///c:/Users/AyushJaiswalMAQSoftw/OneDrive%20-%20MAQ%20Software/Documents/PriorAuthAgent_UI_Fixes/Agent%201/frontend/src/App.css) — leftover Vite template CSS (`.hero`, `.counter`, `#next-steps`, etc.) unused anywhere.
2. **Dynamic Tailwind Class Bug:**
   * [Skeleton.tsx](file:///c:/Users/AyushJaiswalMAQSoftw/OneDrive%20-%20MAQ%20Software/Documents/PriorAuthAgent_UI_Fixes/Agent%201/frontend/src/components/Skeleton.tsx#L15) uses ``lg:grid-cols-${count}`` dynamically, which Tailwind's static class scanner can strip in production builds.
3. **Unused State in Sidebar:**
   * [Layout.tsx](file:///c:/Users/AyushJaiswalMAQSoftw/OneDrive%20-%20MAQ%20Software/Documents/PriorAuthAgent_UI_Fixes/Agent%201/frontend/src/components/Layout.tsx#L16) fetches `/system/status` into `systemStatus` state without rendering any field from `systemStatus`.

---

## 8. Phased Implementation Plan (With Previous vs. Now Targets)

We will execute the redesign in **5 incremental phases**. After each phase is implemented and verified (`tsc` / Vite build + UI check), we will report exact **Previous vs. Now** changes.

### Phase 1 — Global Cleanup, Plain Naming & Notification Removal
* **Scope:** [Layout.tsx](file:///c:/Users/AyushJaiswalMAQSoftw/OneDrive%20-%20MAQ%20Software/Documents/PriorAuthAgent_UI_Fixes/Agent%201/frontend/src/components/Layout.tsx), [StatusBadge.tsx](file:///c:/Users/AyushJaiswalMAQSoftw/OneDrive%20-%20MAQ%20Software/Documents/PriorAuthAgent_UI_Fixes/Agent%201/frontend/src/components/StatusBadge.tsx), [clinicalLabels.ts](file:///c:/Users/AyushJaiswalMAQSoftw/OneDrive%20-%20MAQ%20Software/Documents/PriorAuthAgent_UI_Fixes/Agent%201/frontend/src/utils/clinicalLabels.ts), [Skeleton.tsx](file:///c:/Users/AyushJaiswalMAQSoftw/OneDrive%20-%20MAQ%20Software/Documents/PriorAuthAgent_UI_Fixes/Agent%201/frontend/src/components/Skeleton.tsx), dead code removal (`WorkflowProgress.tsx`, `App.css`).
* **Previous vs. Now Target:**
  * *Previous:* Persistent Notification Bell with un-dismissible `11` badge; developer/LangGraph labels (`Resolve Gate`, `Packet Agent`, `COST_ESTIMATION`, `DRAFT_READY`, `PATIENT_01_...`).
  * *Now:* Notification Bell removed; simple, minimal clinical names (`Draft`, `Needs Review`, `Draft Ready`, `Cost Review`, `John PerfectKnee`, `Stage`).

### Phase 2 — `CaseDetail` Shell: Interactive Checklist & Single Sticky Header
* **Scope:** [CaseDetail.tsx](file:///c:/Users/AyushJaiswalMAQSoftw/OneDrive%20-%20MAQ%20Software/Documents/PriorAuthAgent_UI_Fixes/Agent%201/frontend/src/pages/CaseDetail.tsx), [Stepper.tsx](file:///c:/Users/AyushJaiswalMAQSoftw/OneDrive%20-%20MAQ%20Software/Documents/PriorAuthAgent_UI_Fixes/Agent%201/frontend/src/components/Stepper.tsx).
* **Previous vs. Now Target:**
  * *Previous:* Top summary card + non-clickable 6-step `Stepper` (turning all green at `human_cost_review_gate`) + `"Human Review Gate Active"` banner + sticky bar repeating Case ID/Patient/Payer/Buttons + 9 redundant tabs + stacked `Overview` tab.
  * *Now:* **One compact sticky header + interactive workflow checklist** (clicking a step opens that panel), `Audit` accessible from header toggle, opens directly on active step (no redundant `Overview` stack or persistent `"Resolve Gate"` banner).

### Phase 3 — One-Click Actions, Zero Confirmation Modals & Auto-Generation
* **Scope:** [PacketPanel.tsx](file:///c:/Users/AyushJaiswalMAQSoftw/OneDrive%20-%20MAQ%20Software/Documents/PriorAuthAgent_UI_Fixes/Agent%201/frontend/src/pages/CaseDetailPanels/PacketPanel.tsx), [CostPanel.tsx](file:///c:/Users/AyushJaiswalMAQSoftw/OneDrive%20-%20MAQ%20Software/Documents/PriorAuthAgent_UI_Fixes/Agent%201/frontend/src/pages/CaseDetailPanels/CostPanel.tsx), [AppealPanel.tsx](file:///c:/Users/AyushJaiswalMAQSoftw/OneDrive%20-%20MAQ%20Software/Documents/PriorAuthAgent_UI_Fixes/Agent%201/frontend/src/pages/CaseDetailPanels/AppealPanel.tsx), [IntakePanel.tsx](file:///c:/Users/AyushJaiswalMAQSoftw/OneDrive%20-%20MAQ%20Software/Documents/PriorAuthAgent_UI_Fixes/Agent%201/frontend/src/pages/CaseDetailPanels/IntakePanel.tsx), [EvidencePanel.tsx](file:///c:/Users/AyushJaiswalMAQSoftw/OneDrive%20-%20MAQ%20Software/Documents/PriorAuthAgent_UI_Fixes/Agent%201/frontend/src/pages/CaseDetailPanels/EvidencePanel.tsx).
* **Previous vs. Now Target:**
  * *Previous:* 4 clicks + 2 modals to approve & submit a packet; manual `"Calculate Patient Responsibility"` + modal to send cost estimate; modal on appeal approval; manual `"Verify & Start"` and `"Send to Packet Agent"` buttons.
  * *Now:* **1-click `Approve & Send`** (Draft & Appeal), **auto-generated Cost Estimate** with **1-click `Send to Patient`**, zero routine confirmation modals, and automatic progression when intake/evidence are clean.

### Phase 4 — Replace "Big Boxes" Inside Case Panels with Compact Tables
* **Scope:** All panels in `frontend/src/pages/CaseDetailPanels/` (`IntakePanel`, `PolicyPanel`, `EvidencePanel`, `PacketPanel`, `InsurerDecisionPanel`, `AppealPanel`, `CostPanel`, `AuditTimeline`).
* **Previous vs. Now Target:**
  * *Previous:* 3-level nested cards for Policy & Evidence criteria, stacked gray boxes for Intake & Cost pre-calc, 3 stacked cards for Insurer Decision, large `space-y-8` cards for Audit Trail.
  * *Now:* Unified **Criteria & Evidence Checklist Table**, compact **2-column Clinical Intake Table**, clean **1-row Decision Summary**, slim **Attachments mini-table**, unified **Review Bar**, and dense **4-column Audit Table**.

### Phase 5 — Consolidate Top-Level Case Pages, Dashboard, Patients, Policies & Analytics
* **Scope:** `App.tsx`, `Layout.tsx` sidebar, `CommandPalette.tsx`, `CaseList.tsx`, `PendingReview.tsx`, `Submissions.tsx`, `Appeals.tsx`, `Completed.tsx`, `Dashboard.tsx`, `PatientList.tsx`, `PatientDetail.tsx`, `PolicyExplorer.tsx`, `AuditActivity.tsx`, `Analytics.tsx`, `Settings.tsx`.
* **Previous vs. Now Target:**
  * *Previous:* 11 sidebar links with 4 duplicate case queue pages; static hardcoded `"Live"` cards on Dashboard; 4 nested box layers on Policy Explorer; non-functional `+ New Prior Auth` redirect on Patient Detail; oversized card lists on Audit & Queues.
  * *Now:* **7 sidebar links** with unified `Cases` filter tabs (`All | Needs Review | Submitted | Appeals | Completed`), real activity/audit summary on Dashboard, compact tables for Policy Explorer / Audit / Document Locker, tabbed Analytics without hardcoded strings, and direct pre-filled case creation from Patient Detail.
