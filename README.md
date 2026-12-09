# PriorAuth AI — Multi-Agent Prior Authorization System

PriorAuth AI is a human-in-the-loop multi-agent healthcare prior authorization platform built with **FastAPI**, **LangGraph**, **ChromaDB**, and **React + TypeScript**. It automates clinical intake extraction, payer policy matching, medical necessity evidence verification, packet drafting, payer submission, denial appeals, and patient out-of-pocket cost estimation while keeping clinicians in control at critical review gates.

---

## Core Capabilities

- **Multi-Agent LangGraph Orchestration**: Stateful workflow with durable SQLite checkpointing (`workflow_checkpoints.db`) and human-in-the-loop interrupt gates.
- **Clinical Intake Extraction**: Parses uploaded PDF, DOCX, or plain-text clinical notes into structured diagnoses, procedures, symptoms, conservative treatments, and findings, with conflict detection.
- **RAG-Powered Policy Matching**: Indexes payer medical policies in **ChromaDB** using `sentence-transformers` embeddings to retrieve payer- and procedure-specific coverage criteria.
- **Evidence Verification Matrix**: Cross-references patient history, intake notes, and clinical documents against every policy requirement (`Met`, `Partial`, `Missing`) and pauses for missing uploads when needed.
- **Medical Necessity Packet & Submission**: Generates structured authorization letters with supporting clinical attachments, routes through clinician approval, and transmits submissions via SMTP (with an in-process outbox fallback and payer simulator).
- **Automated Denial Analysis & Appeals**: Parses payer responses (via IMAP inbox polling, email webhook, or simulator), maps denial codes to contested criteria, recommends supplemental evidence, and drafts appeal letters.
- **Out-of-Pocket Cost Estimation**: Integrates a contracted payer fee schedule and simulated EDI 271 eligibility/benefit lookup to calculate itemized patient responsibility and email estimates to patients.
- **Operational Analytics & Audit Trail**: Tracks straight-through processing, first-pass approval rates, turnaround times, appeal overturns, financial impact, and a complete chronological audit log, with Excel export and print support.

---

## Multi-Agent Workflow Architecture

1. **Intake Agent**: Extracts structured patient and clinical data from uploaded notes and validates metadata consistency.
2. **Policy Agent**: Retrieves relevant payer coverage requirements from the ChromaDB policy knowledge base.
3. **Evidence Agent**: Evaluates available clinical records and documents against each policy criterion; pauses at the **Human Evidence Gate** if required proof is missing.
4. **Packet Agent**: Drafts the medical necessity justification letter and bundles attachments; pauses at the **Human Packet Review Gate** and **Human Submission Gate** before sending.
5. **Submission & Decision Parser**: Transmits the packet to the payer and pauses at the **Wait for Insurer Gate** until an `APPROVED`, `DENIED`, or `MORE_INFORMATION_REQUIRED` determination is received.
6. **Status & Appeal Agent**: On non-approval, identifies contested criteria, suggests supplemental evidence, and drafts an appeal letter for clinician review (**Human Appeal Review Gate**) before resubmission.
7. **Cost Estimator Agent**: On approval, computes allowed amounts, deductible, coinsurance, copay, and out-of-pocket maximum impact; pauses at the **Human Cost Review Gate** before emailing the final estimate to the patient.

---

## Tech Stack

| Layer | Technologies |
| --- | --- |
| **Backend API** | Python, FastAPI, Uvicorn, Pydantic v2, SQLAlchemy, SQLite |
| **AI & Agents** | LangGraph (`StateGraph` + `SqliteSaver`), LangChain, Google Gemini (`langchain-google-genai`), Groq (`langchain-groq`), Offline Mock Mode |
| **RAG & Documents** | ChromaDB, `sentence-transformers`, PyMuPDF, `python-docx`, `fpdf2` |
| **Frontend UI** | React 19, TypeScript, Vite, Tailwind CSS v4, React Router v7, Axios, Lucide Icons, ExcelJS |
| **Testing** | Pytest, Playwright |

---

## Application Walkthrough & Screenshots

### 1. Dashboard & Case Creation

The **Dashboard** provides real-time KPI cards (*Total Cases*, *Needs Review*, *Denied / Appeals*, *Completed*), live backend connectivity status, a recent cases table, and global quick search (`Ctrl+K`).

![Dashboard](docs/screenshots/01-dashboard.png)

Clicking **+ New Case** opens the searchable **New Prior Authorization Case** modal to pair a registered patient, payer, and procedure and launch the workflow.

![New Case Modal](docs/screenshots/02-new-case-modal.png)

---

### 2. Cases Queue

The **Cases** view organizes all prior authorization requests with stage filters (*All*, *Needs Review*, *Submitted*, *Appeals*, *Completed*) and instant search by case ID, patient, payer, or CPT procedure.

![Cases Queue](docs/screenshots/03-cases.png)

---

### 3. Case Detail — End-to-End Workflow Stages

Each case features a sticky header with an interactive 7-step workflow stepper (*Intake → Policy → Evidence → Draft → Decision → Appeal → Cost*) and an **Activity** log toggle.

#### Intake
Displays structured clinical fields extracted from the uploaded intake PDF alongside a built-in document viewer and re-evaluation trigger.

![Case Intake Stage](docs/screenshots/04-case-intake.png)

#### Policy
Lists the payer's active coverage criteria and mandatory rules retrieved from the policy knowledge base.

![Case Policy Stage](docs/screenshots/05-case-policy.png)

#### Evidence
Evaluates every policy criterion against clinical notes and uploaded radiology/therapy PDFs, allowing clinicians to inspect or upload missing supporting files.

![Case Evidence Stage](docs/screenshots/06-case-evidence.png)

#### Draft Packet
Presents the AI-generated medical necessity letter, attached clinical documents, and print/download options for clinician sign-off prior to payer submission.

![Case Draft Packet Stage](docs/screenshots/07-case-packet.png)

#### Insurer Decision
Records the payer determination outcome, decision date, and authorization details once a response is received.

![Case Insurer Decision Stage](docs/screenshots/08-case-decision.png)

#### Appeal & Reconsideration
When a payer initially denies or requests more information, the Appeal stage surfaces contested requirements, recommended supplemental evidence, an AI-drafted appeal letter, and attached records.

![Case Appeal Stage](docs/screenshots/09-case-appeal.png)

#### Cost Estimate
Calculates the itemized patient responsibility using contracted payer rates and benefit accumulators (deductible, coinsurance, copay, OOP max) and supports sending or resending the estimate via email.

![Case Cost Estimate Stage](docs/screenshots/10-case-cost.png)

#### Activity Log
Provides a timestamped audit trail of every system action, AI agent execution, human review decision, and payer communication for the case.

![Case Activity Log](docs/screenshots/11-case-activity.png)

---

### 4. Patients Directory & Patient Detail

The **Patients** view lists registered patients with MRN/member IDs, primary payers, case counts, and condition category filters.

![Patients Directory](docs/screenshots/12-patients.png)

Selecting a patient opens their **Patient Detail** profile with insurance details, attending provider information, prior authorization cases, longitudinal step-therapy timeline, and clinical document locker.

![Patient Detail](docs/screenshots/13-patient-detail.png)

---

### 5. Policy Explorer

The **Policies** explorer lets staff inspect coverage criteria, requirement categories, and accepted documentation across every configured payer and CPT procedure.

![Policy Explorer](docs/screenshots/14-policy-explorer.png)

---

### 6. Analytics

The **Analytics** dashboard tracks straight-through processing, first-pass approval rate, average turnaround time (TAT), appeal overturn rate, volume throughput funnel, review touchpoint distribution, payer/denial trends, and financial value, with filters, print view, and Excel export.

![Analytics](docs/screenshots/15-analytics.png)

---

## Getting Started

### Prerequisites

- **Python** 3.12+
- **Node.js** 18+ and **npm**

### 1. Configure Environment Variables

Copy the example environment file in `backend` and configure your LLM provider (`gemini`, `groq`, or `mock` for offline deterministic execution):

```bash
cd backend
cp .env.example .env
```

Key settings in `backend/.env`:
- `LLM_PROVIDER`: `gemini`, `groq`, or `mock`
- `LLM_MODEL`: e.g. `gemini-1.5-pro-latest` (or another supported Gemini/Groq model)
- `LLM_API_KEY` (or `GEMINI_API_KEY`): API key for your chosen provider (not required when `LLM_PROVIDER=mock`)
- `SMTP_HOST`, `SMTP_PORT`, `SUBMISSION_FROM_EMAIL`: Optional SMTP settings for payer submission and patient cost emails (falls back to an in-process outbox if no SMTP server is reachable)

### 2. Backend Setup & Run

From the `backend` directory:

```bash
python -m venv .venv
# Windows PowerShell:
.\.venv\Scripts\Activate.ps1
# macOS / Linux:
# source .venv/bin/activate

pip install -r requirements.txt
```

Optionally initialize/seed demo payers, procedures, patients, policies, and sample PDFs:

```bash
python -m app.db.seed
```

Start the FastAPI server (runs on port `8001`):

```bash
python run_server.py
```

- API Base URL: `http://localhost:8001/api/v1`
- Interactive Swagger Docs: `http://localhost:8001/docs`
- Health Check: `http://localhost:8001/health`

### 3. Frontend Setup & Run

From the `frontend` directory:

```bash
npm install
npm run dev
```

- Frontend URL: `http://localhost:5173`

---

## Demo Walkthrough Data

The repository includes sample clinical intake PDFs (`Demo_Intake_Notes`) and supplemental upload PDFs (`Demo_Uploads_For_Missing_Cases`) covering 10 patient scenarios across MRI Knee (`73221`), MRI Lumbar Spine (`72148`), CT Chest (`71250`), Knee Replacement (`27447`), and Physical Therapy (`97110`), including cases designed to trigger missing-evidence gates and supplemental document uploads.

---

## Testing & Verification

### Backend Tests

From `backend`:

```bash
pytest
```

### Frontend Lint, Build & E2E Tests

From `frontend`:

```bash
npm run lint
npm run build
npx playwright test
```

You can also run the end-to-end API workflow smoke test from the repository root while the backend is running:

```bash
python e2e_test.py
```
