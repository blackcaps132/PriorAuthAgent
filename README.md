# Prior Authorization Agent (AI Multi-Agent Workflow)

An end-to-end multi-agent system designed to automate healthcare prior authorization (PA) requests. Built using **LangGraph**, **FastAPI**, **ChromaDB**, and **React (Vite + Tailwind CSS)** with human-in-the-loop (HITL) review gates.

---

## 🌟 Key Features

* **Multi-Agent Orchestration**: Discrete AI agents for Clinical Intake, Policy Retrieval, Evidence Verification, Packet Generation, Appeals, and Cost Estimation.
* **Deterministic Policy RAG**: Dual-strategy chunking with ChromaDB vector search, scoped strictly by Payer and Procedure CPT codes.
* **Human-in-the-Loop (HITL) Gates**: Verification checkpoints where clinicians can review evidence, approve packet drafts, clear patient cost estimates, and file appeals.
* **Automated Payer Communication**: Emulates electronic prior auth transmission with automated payer email monitoring (IMAP/SMTP) and adjudication tracking.
* **Operational Workspaces**: Specialized views for Pending Reviews, Submissions, Appeals, Completed Cases, and Audit Trails.

---

## 🎬 Demo

<video src="docs/demo/PriorAuth-Agent-Demo.mp4" controls muted style="max-width: 100%;">
</video>

[Download or open the demo video](docs/demo/PriorAuth-Agent-Demo.mp4)

---

## 🏗️ Architecture & Workflow

```
[Create Case / Upload Note]
       │
       ▼
 [Intake Agent] ──▶ Extracts Patient, Diagnoses, Clinical Findings
       │
       ▼
 [Policy Agent] ──▶ RAG Retrieval of Payer Medical Necessity Guidelines
       │
       ▼
[Evidence Agent] ──▶ Evaluates Clinical Record vs. Payer Policy
       │
       ├── Criteria Missing? ──▶ [Evidence Gate (Human Upload)]
       │
       ▼
 [Packet Agent] ──▶ Drafts Medical Necessity Packet & Letter
       │
       ▼
 [Review Gate]  ──▶ Clinician Approval
       │
       ▼
 [Submission]   ──▶ Transmits Packet to Payer (Email / EDI)
       │
       ├── Approved? ──▶ [Cost Estimator] ──▶ [Cost Gate] ──▶ [Completed & Patient Notice]
       └── Denied?   ──▶ [Appeal Agent]   ──▶ [Appeal Gate] ──▶ [Reconsideration Loop]
```

---

## 🚀 Quickstart & Setup Guide

### 1. Prerequisites
* **Python 3.10+** (Python 3.11 or 3.12 recommended)
* **Node.js 18+** & **npm**
* A **Google Gemini API Key** (or Groq API Key)

---

### 2. Backend Setup (FastAPI & LangGraph)

Open a terminal and navigate to the backend directory:

```powershell
# 1. Navigate to backend
cd "Agent 1/backend"

# 2. Create a virtual environment
python -m venv venv

# 3. Activate the virtual environment
# Windows:
.\venv\Scripts\activate
# macOS / Linux:
# source venv/bin/activate

# 4. Install all Python dependencies
pip install -r requirements.txt

# 5. Environment configuration (.env is pre-configured)
# The working .env file containing your active Gemini API key is already bundled in backend/.
# DO NOT overwrite it with .env.example.
```

Start the backend server:
```powershell
# Run using the safe server runner (Port 8001):
python -u run_server.py
```
> The API will start on: **`http://127.0.0.1:8001`**  
> Interactive OpenAPI documentation: **`http://127.0.0.1:8001/docs`**

---

### 3. Frontend Setup (React & Vite)

Open a **second terminal** and navigate to the frontend directory:

```powershell
# 1. Navigate to frontend
cd "Agent 1/frontend"

# 2. Install dependencies
npm install

# 3. Start development server
npm run dev
```
> The web application will be available at: **`http://localhost:5173`**

---

## 🖥️ Operational Workspaces

| Workspace | Route | Description |
| :--- | :--- | :--- |
| **Dashboard** | `/` | High-level metrics: Total Cases, Pending Review, Approved, Denied, and Completed. |
| **Case Directory** | `/cases` | Searchable directory of all cases with real-time status and Payer Decision tracking. |
| **Pending Review Queue** | `/pending-review` | Actionable queue of cases waiting on clinician review (Intake, Evidence, Packet, Cost, Appeal). |
| **Submissions Outbox** | `/submissions` | Prior auth packets transmitted to payers via automated SMTP email with IMAP reply tracking. |
| **Denial Appeals** | `/appeals` | Overturned decision workspace for reviewing denial reasons and submitting appeal arguments. |
| **Completed Cases** | `/completed` | Historical archives of finalized cases (Notice Sent & Prior Auth Exempt cases). |
| **Audit Trail** | `/audit` | Immutable chronological event log for compliance, tracking every LLM and human action. |

---

## 🛠️ Key Technical Details

* **Backend Port:** `8001` (Configured in `run_server.py` and `frontend/src/api/client.ts`).
* **Safe Server Runner:** `run_server.py` automatically disables tqdm stdout flushing to prevent Windows `[Errno 22]` pipe crashes.
* **Persistent Databases:**
  * `backend/app.db`: Stores domain entities (Patients, Payers, Procedures, Cases, Packets, Decisions, Audit Logs).
  * `backend/workflow_checkpoints.db`: Stores LangGraph thread checkpoints so cases survive server restarts.
  * `backend/data/vector_db/`: ChromaDB persistent embeddings for clinical policy documents.

---

## ❓ Troubleshooting

* **`Network Error` on Frontend**: Ensure the backend is running on port **8001** via `python -u run_server.py`.
* **Python opens Windows Store**: Disable the Microsoft App Execution Alias under *Windows Settings → Apps → Advanced App Settings → App Execution Aliases*.
* **Package installation errors**: If `pip` fails on sentence-transformers or PyMuPDF, ensure your pip is up to date: `python -m pip install --upgrade pip`.
