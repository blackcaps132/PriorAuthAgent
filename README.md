# PriorAuth AI — Multi-Agent Healthcare Prior Authorization Platform

An end-to-end, human-in-the-loop (HITL) multi-agent system that automates clinical prior authorization (PA) workflows from unstructured clinical note intake through payer policy verification, evidence auditing, medical necessity packet generation, payer submission, denial appeals, and deterministic patient cost estimation.

Built with **LangGraph**, **FastAPI**, **ChromaDB**, **SQLAlchemy / SQLite**, and **React (TypeScript + Vite + Tailwind CSS)**.

---

## Table of Contents

- [What This Application Does](#what-this-application-does)
- [Multi-Agent Architecture & LangGraph Workflow](#multi-agent-architecture--langgraph-workflow)
- [Application Views & Walkthrough](#application-views--walkthrough)
- [Databases & Persistence Architecture](#databases--persistence-architecture)
- [Relational Database Schema (ER Diagram)](#relational-database-schema-er-diagram)
- [How to Run the Application](#how-to-run-the-application)
- [Demo Scenarios & Testing Guide](#demo-scenarios--testing-guide)

---

## What This Application Does

Prior authorization in healthcare requires clinical staff to manually extract patient details from EHR notes, cross-reference insurer-specific medical necessity policies, compile supporting diagnostic records, draft justification letters, track payer fax/email responses, manage denial appeals, and calculate patient out-of-pocket costs.

**PriorAuth AI** automates this lifecycle while preserving strict clinical governance through **six mandatory Human-in-the-Loop (HITL) review gates**:

1. **Clinical Document Intake & Safety Validation**: Accepts PDF, DOCX, DOC, and TXT clinical notes (`PyMuPDF` / `python-docx`), extracts structured diagnoses, ICD-10 codes, CPT procedures, symptoms, clinical findings, prior conservative treatments, and verbatim quotes, and enforces **patient mismatch** and **procedure mismatch** safety guardrails before workflow execution.
2. **Deterministic Payer Policy RAG**: Queries a local **ChromaDB** vector store (`all-MiniLM-L6-v2` embeddings) strictly filtered by `payer_id` and `procedure_id` to retrieve exact coverage rules from payer Markdown guidelines and multi-page PDF Clinical Policy Bulletins with page and section citations.
3. **Automated Clinical Evidence Verification**: Cross-references every retrieved policy requirement against the patient's longitudinal EHR history (`patient_history`), intake extraction, and uploaded clinical documents (`documents`). Grades each criterion (`MET`, `MISSING`, `UNCLEAR`) with verbatim citations and pauses for supplemental clinical uploads when gaps exist.
4. **Medical Necessity Packet Drafting & Clinician Attestation**: Compiles a deterministic requirement-to-evidence matrix alongside an LLM-drafted Medical Necessity Letter (`DRAFT — REQUIRES HUMAN REVIEW` guardrail), supporting clinician edits, rejection with revision feedback, revision tracking, and print/PDF export.
5. **Automated Payer Transmission & IMAP Adjudication Tracking**: Dispatches approved packets with physical PDF attachments to payers via SMTP (`Submission` records) and monitors an IMAP inbox in the background. Parses both structured and free-text insurer replies (`APPROVED`, `DENIED`, `MORE_INFORMATION_REQUIRED`), stripping quoted email thread history.
6. **Denial Root-Cause Analysis & Reconsideration Appeals**: When a payer denies or requests additional information, the Status/Appeal Agent analyzes the denial code/reason against policy requirements, drafts a tailored reconsideration appeal letter, supports supplemental evidence attachment, and enforces a bounded appeal loop (`MAX_APPEAL_CYCLES = 2`).
7. **Deterministic Patient Cost Estimation & Good Faith Estimate Notice**: On payer approval, executes pure-Python financial math (zero LLM arithmetic) using contracted payer fee schedules and real-time EDI 271 benefit accumulators (`deductible_remaining`, `copay`, `coinsurance_rate`, `out_of_pocket_max`) to produce and dispatch a Good Faith Estimate to the patient.
8. **Compliance & Auditability**: Logs every AI agent step, payer communication, and clinician sign-off in an immutable chronological audit trail (`audit_logs`) and persists workflow checkpoints across server restarts.

---

## Multi-Agent Architecture & LangGraph Workflow

The backend orchestrates specialized agents as nodes in a stateful `StateGraph` (`backend/app/workflows/graph.py`) with static `interrupt_before` checkpoints at every human decision point:

![LangGraph Multi-Agent Orchestration & Human-in-the-Loop Workflow](docs/diagrams/workflow-architecture.png)

### Specialized Agents & Services

| Component | Source | Responsibility |
| :--- | :--- | :--- |
| **Intake Agent** | [`backend/app/agents/intake_agent.py`](backend/app/agents/intake_agent.py) | Structured clinical extraction from PDF/DOCX/TXT notes; auto-resolves CPT procedures; detects patient and procedure mismatches. |
| **Policy Agent** | [`backend/app/agents/policy_agent.py`](backend/app/agents/policy_agent.py) | Payer- and procedure-scoped ChromaDB retrieval; deterministic parsing of authored requirement IDs and PDF Clinical Policy Bulletins. |
| **Evidence Agent** | [`backend/app/agents/evidence_agent.py`](backend/app/agents/evidence_agent.py) | Evaluates policy criteria against EHR `patient_history` and uploaded `documents`; grades `MET` / `MISSING` / `UNCLEAR` with verbatim quotes. |
| **Packet Agent** | [`backend/app/agents/packet_agent.py`](backend/app/agents/packet_agent.py) | Builds requirement-to-evidence mappings and drafts Medical Necessity Letters incorporating clinician rejection feedback on revisions. |
| **Status & Appeal Agent** | [`backend/app/agents/status_appeal_agent.py`](backend/app/agents/status_appeal_agent.py) | Processes payer non-approvals (`DENIED`, `MORE_INFORMATION_REQUIRED`), identifies missing criteria, and drafts reconsideration appeals. |
| **Decision Parser** | [`backend/app/agents/decision_parser.py`](backend/app/agents/decision_parser.py) | Strips quoted email history and parses both key-value and natural-language payer replies (`APPROVED`, `DENIED`, auth numbers, denial codes). |
| **Cost Estimator Agent** | [`backend/app/agents/cost_estimator_agent.py`](backend/app/agents/cost_estimator_agent.py) | Pure-Python patient responsibility calculator (deductible, coinsurance, copay, OOP max caps) backed by `benefit_fee_schedule.json`. |

---

## Application Views & Walkthrough

> **Demo Recording:** A full walkthrough video is available at [`docs/demo/PriorAuth-Agent-Demo.mp4`](docs/demo/PriorAuth-Agent-Demo.mp4).

### 1. Operational Dashboard (`/`)
Displays real-time KPIs across the prior authorization pipeline (Total Cases, Pending Review Gate, Approved by Payer, Denied / Appeals, Completed), recent case activity with AI stage badges, and live autonomous agent status cards.

![PriorAuth AI Operational Dashboard](docs/screenshots/01-dashboard.png)

---

### 2. Case Management Directory (`/cases`)
Searchable registry of all prior authorization requests with copyable Case IDs (`PA-XXXXXX`), patient and CPT procedure tags, current LangGraph stage, review status, payer determination badges, and a **+ New Case** intake modal.

![Case Management Directory](docs/screenshots/02-cases.png)

---

### 3. Case Detail Workspace (`/cases/:id`)
A unified clinical workbench featuring a 6-stage progress stepper (`Intake -> Policy -> Evidence -> Review -> Insurer -> Decision`), active Human Review Gate callouts, and dedicated agent inspection tabs.

#### Overview & Intake Extraction
![Case Detail Overview and Intake](docs/screenshots/03-case-detail.png)

#### Evidence Verification Matrix
Side-by-side comparison of each payer policy requirement against verbatim evidence extracted from EHR records and uploaded clinical documents.
![Case Detail Evidence Verification](docs/screenshots/03b-case-evidence.png)

#### Medical Necessity Packet & Clinician Review
Drafted Medical Necessity Letter with attestation banner, requirement mapping, revision history, and print/PDF export.
![Case Detail Packet Letter](docs/screenshots/03c-case-packet.png)

#### Deterministic Cost Estimate & EDI 271 Breakdown
Read-only Contracted Payer Fee Schedule and Patient Benefit Accumulator values feeding the deterministic patient responsibility calculation.
![Case Detail Cost Estimate](docs/screenshots/03d-case-cost.png)

---

### 4. Pending Review Queue (`/pending-review`)
Actionable HITL queue categorized by gate type (**Intake Verification**, **Evidence Gate**, **Packet Approvals**, **Cost & Patient Notice**, and **Denial Appeals**) so clinicians can jump directly to cases awaiting sign-off.

![Pending Review Queue](docs/screenshots/04-pending-review.png)

---

### 5. Insurer Submissions & Transmission Outbox (`/submissions`)
Tracks all prior authorization packets dispatched via SMTP email alongside real-time payer outcomes (`Awaiting Payer Reply`, `Approved by Payer`, `Denied by Payer`) and issued authorization numbers.

![Insurer Submissions Outbox](docs/screenshots/05-submissions.png)

---

### 6. Denial & Appeals Center (`/appeals`)
Dedicated workspace for payer denials and requests for additional information, surfacing denial codes, insurer rationale, AI-drafted reconsideration letters, and appeal transmission status.

![Denial and Appeals Center](docs/screenshots/06-appeals.png)

---

### 7. Patient 360 Directory & Longitudinal Chart (`/patients` & `/patients/:id`)
Patient registry with MRN, payer member IDs, condition filters, and per-patient prior authorization rollup counts, drilling down into each patient's longitudinal step-therapy timeline and clinical document locker.

![Patient 360 Directory](docs/screenshots/07-patients.png)

![Patient 360 Detail Chart](docs/screenshots/07b-patient-detail.png)

---

### 8. Payer Rules & Policy Explorer (`/policies`)
Interactive viewer for inspecting active payer coverage criteria, mandatory step-therapy rules, and accepted clinical proof across all supported payers and CPT codes.

![Payer Rules and Policy Explorer](docs/screenshots/08-policy-explorer.png)

---

### 9. Performance & Operational Analytics (`/analytics`)
Live telemetry measuring Straight-Through Processing rate, First-Pass Approval rate, Average Turnaround Time (TAT), Appeal Overturn rate, and a 5-stage throughput funnel with Excel and printable report exports.

![Operational Analytics](docs/screenshots/09-analytics.png)

---

### 10. Completed Cases & Global Audit Trail (`/completed` & `/audit`)
- **Completed Cases (`/completed`)**: Archives finalized cases where patient Good Faith Estimates were cleared or no prior authorization policy was required.
- **Global Audit Trail (`/audit`)**: Immutable chronological event stream recording every AI agent action, SMTP/IMAP event, and human reviewer decision, filterable by actor and Case ID.

![Completed Cases Archive](docs/screenshots/10-completed.png)

![Global Audit Trail](docs/screenshots/11-audit-trail.png)

---

## Databases & Persistence Architecture

The application uses a **three-tier persistence architecture** designed for clinical traceability, durable HITL pause/resume execution, and deterministic policy retrieval:

| Store | Engine / Location | Purpose |
| :--- | :--- | :--- |
| **Application Relational DB** | **SQLite** (`backend/app.db`) via SQLAlchemy 2.x (overridable via `DATABASE_URL`) | Stores all 19 relational tables: core clinical entities (`patients`, `patient_history`, `payers`, `procedures`), case records (`cases`, `documents`), agent outputs (`intake_results`, `policy_requirements`, `evidence_results`, `packets`, `appeals`, `cost_estimates`), revision histories, payer transmissions/decisions (`submissions`, `insurer_decisions`, `payer_responses`), and `audit_logs`. Automatically migrated at startup via `backend/app/db/migrations.py`. |
| **Workflow Checkpoint DB** | **SQLite** (`backend/workflow_checkpoints.db`) via `langgraph-checkpoint-sqlite` | Persists LangGraph `checkpoints` and `writes` keyed by `thread_id` (`case_id`). Ensures workflows paused at any of the 6 `interrupt_before` HITL gates survive server restarts without losing graph state. |
| **Policy Vector Store** | **ChromaDB** (`backend/data/chromadb/`) with `all-MiniLM-L6-v2` embeddings | Stores chunked payer policy guidelines (`payer_policies` collection) with HNSW cosine similarity and metadata tags (`payer_id`, `procedure_id`, `policy_document_id`, `section`, `page_number`). Automatically fingerprints `data/policies/*.md` and `*.pdf` and rebuilds when policy files change. |
| **JSON Reference Configs** | Local JSON files (`backend/data/`) | `agent_prompts.json` (versioned agent prompts), `benefit_fee_schedule.json` (contracted payer fee schedule & EDI 271 accumulators), and `patient_directory.json` (patient notification email mapping). |

---

## Relational Database Schema (ER Diagram)

All 19 tables in `backend/app.db` are centered around `cases` and `patients`, preserving full clinical provenance, multi-revision drafts, payer transmissions, and audit history:

![Relational Database Schema — backend/app.db (19 Tables)](docs/diagrams/relational-db-er.png)

> **Note:** `workflow_checkpoints.db` is intentionally decoupled from `app.db` and contains two LangGraph-managed tables: `checkpoints` (`thread_id`, `checkpoint_ns`, `checkpoint_id`, `parent_checkpoint_id`, `type`, `checkpoint`, `metadata`) and `writes` (`thread_id`, `checkpoint_ns`, `checkpoint_id`, `task_id`, `idx`, `channel`, `type`, `value`, `task_path`).

---

## How to Run the Application

### Prerequisites

- **Python 3.10+** (Python 3.11 or 3.12 recommended)
- **Node.js 18+** and **npm**
- An LLM API key for **Google Gemini** (`LLM_PROVIDER=gemini`) or **Groq** (`LLM_PROVIDER=groq`) — or use `LLM_PROVIDER=mock` in `backend/.env` to run the entire workflow offline with deterministic placeholder outputs.

---

### 1. Backend Setup (FastAPI + LangGraph)

Open a terminal in the repository root and navigate to `backend/`:

```powershell
cd backend

# Create and activate a virtual environment
python -m venv .venv
# Windows (PowerShell):
.\.venv\Scripts\Activate.ps1
# macOS / Linux:
# source .venv/bin/activate

# Install Python dependencies
pip install -r requirements.txt
```

#### Configure Environment Variables

If `backend/.env` does not already exist, create it from `backend/.env.example`:

```powershell
Copy-Item .env.example .env
```

Key configuration options in `backend/.env`:

| Variable | Description | Default / Example |
| :--- | :--- | :--- |
| `LLM_PROVIDER` | LLM backend (`gemini`, `groq`, or `mock` for offline deterministic runs) | `gemini` |
| `LLM_MODEL` | Model identifier passed to LangChain | `gemini-1.5-pro-latest` |
| `LLM_API_KEY` / `GEMINI_API_KEY` | API key for the selected provider | `your_api_key_here` |
| `DATABASE_URL` | Optional SQLAlchemy connection string | `sqlite:///.../backend/app.db` |
| `SMTP_HOST` / `SMTP_PORT` | Outbound SMTP server (defaults to Mailpit or in-process outbox fallback) | `localhost` / `1025` |
| `IMAP_HOST` / `IMAP_PORT` | Optional IMAP inbox for live payer email reply polling | `imap.gmail.com` / `993` |
| `SMTP_USERNAME` / `SMTP_PASSWORD` | Credentials for live SMTP/IMAP email integration (omit to use local/in-process fallback) | — |
| `SUBMISSION_FROM_EMAIL` | Sender address on outgoing PA packets | `system@priorauth-poc.test` |
| `INSURER_SUBMISSION_EMAIL` | Target insurer recipient email address | — |

#### Initialize & Seed Databases (Optional for Fresh Environments)

This repository includes a pre-seeded `backend/app.db` and `backend/data/chromadb/` vector index. If you are starting from an empty database or want to rebuild policy files and seed patients:

```powershell
# From backend/ with venv activated
python -m app.db.init_db
python -m app.db.seed
```

To clear generated cases, audit logs, and LangGraph checkpoints while preserving the 10 demo patients, payers, procedures, and base PDFs:

```powershell
# From the repository root
python clear_db.py
```

#### Start the Backend Server

Use `run_server.py` (it disables `tqdm` stdout flushing to prevent Windows `[Errno 22]` pipe errors during SentenceTransformer / HuggingFace embedding calls):

```powershell
# From backend/ with venv activated
python -u run_server.py
```

- **Backend API Base URL:** `http://127.0.0.1:8001/api/v1`
- **Interactive Swagger / OpenAPI Docs:** `http://127.0.0.1:8001/docs`
- **Health Check:** `http://127.0.0.1:8001/health`

---

### 2. Frontend Setup (React + Vite)

Open a **second terminal**, navigate to `frontend/`, and start the Vite development server:

```powershell
cd frontend
npm install
npm run dev
```

- **Web Application URL:** `http://localhost:5173`
- The frontend API client (`frontend/src/api/client.ts`) targets `http://localhost:8001/api/v1` with a 3-minute request timeout to accommodate multi-agent LLM calls.

---

## Demo Scenarios & Testing Guide

### Curated Demo Patients & Intake Notes

The repository bundles 10 pre-seeded clinical scenarios across 5 procedures (`73221` MRI Knee, `72148` MRI Lumbar Spine, `71250` CT Chest, `27447` Knee Replacement, `97110` Physical Therapy):

- **First-Pass Complete Cases (Patients 01, 03, 05, 07, 09)**: Upload the matching PDF from `Demo_Intake_Notes/` (e.g., `Intake_Patient_01_Knee_Perfect.pdf`). All payer criteria are satisfied automatically and the case advances straight to **Packet Review**.
- **Missing-Evidence Loop Cases (Patients 02, 04, 06, 08, 10)**: Upload the matching note from `Demo_Intake_Notes/` (e.g., `Intake_Patient_02_Knee_Missing.pdf`). The Evidence Agent pauses at `human_evidence_gate` and flags the exact missing requirement; upload the corresponding file from `Demo_Uploads_For_Missing_Cases/` (e.g., `1_Upload_For_Patient_02_Knee_Xray.pdf`) to satisfy the gap and resume automatically.

### Simulating Payer Decisions Locally

Once a packet is submitted via the UI (`human_submission_gate`), you can either reply via configured email (picked up by the background IMAP listener) or trigger a simulated payer adjudication via the Simulator API:

- **Approve:** `POST http://127.0.0.1:8001/api/v1/simulator/cases/{case_id}/approve`
- **Deny:** `POST http://127.0.0.1:8001/api/v1/simulator/cases/{case_id}/deny`
- **Request More Info:** `POST http://127.0.0.1:8001/api/v1/simulator/cases/{case_id}/more-information`

### Running Tests

```powershell
# Backend unit, API, LangGraph, and E2E tests (from backend/)
pytest

# Frontend type-check & production build (from frontend/)
npm run build

# Frontend Playwright smoke tests (requires backend & frontend running)
npx playwright test
```
