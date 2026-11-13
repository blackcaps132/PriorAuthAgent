# Phase Update Report: Case Form + Clinical Note Document Upload + Intake Agent Integration

## 1. Files & Components Changed
- **`backend/app/api/v1/endpoints/cases.py`**: Validated existing functionality (Case form API) which properly gathers Case-level metadata (`patient_id`, `payer_id`, `procedure_id`).
- **`backend/app/api/v1/endpoints/intake.py`**: Added new `POST /cases/{case_id}/intake/upload` to securely handle binary file uploads, extract text, run the Intake Agent, and persist conflicts. Updated `GET` endpoint to expose metadata conflicts natively.
- **`backend/app/api/v1/endpoints/workflow.py`**: Updated `POST /workflow/start` to no longer require the `clinical_note` payload and check for an existing `IntakeResult` before triggering the LangGraph.
- **`backend/app/utils/document_parser.py`**: **NEW** utility using PyMuPDF and python-docx to robustly extract unstructured text from PDF and DOCX files.
- **`backend/app/agents/intake_agent.py`**: Modified the LLM retrieval to scope precisely to the `document_id` of the file just uploaded. 
- **`backend/app/workflows/nodes.py`**: Modified `intake_node` in the LangGraph to hydrate the state directly from the existing `IntakeResult` database record rather than rerunning the LLM (preventing double execution).
- **`frontend/src/pages/CaseList.tsx`**: Implemented the **Case Form** modal, capturing `patient_id`, `payer_id`, and `procedure_id` explicitly.
- **`frontend/src/pages/CaseDetailPanels/IntakePanel.tsx`**: Overhauled to natively display the **"Upload Clinical Note"** section if the IntakeResult doesn't exist, handle file inputs, and prominently display any Data Conflicts before allowing the user to click "Verify & Start Workflow".

## 2. Supported Document Formats & Storage
- Supported formats: **PDF, DOC, DOCX** (along with basic fallbacks for `.txt` mocks).
- Document Storage: Uploaded documents are saved safely on the backend internal filesystem (`data/documents/`) using unique UUID prefixes to prevent path traversal and naming collisions. 
- The original filename is preserved strictly as database metadata for audit purposes.

## 3. Extraction Mechanism
- Introduced explicit document extraction prior to LLM handoff.
- **PDF Extraction**: Utilizes `PyMuPDF` (`fitz`) to parse the stream and convert pages to structured text.
- **DOCX Extraction**: Utilizes `python-docx` to iterate through paragraphs in the binary object.
- If extraction fails (e.g. corrupted PDF), the `Document` status is set to `EXTRACTION_FAILED` and the workflow safely halts without fabricating data or invoking the Intake LLM.

## 4. Case Metadata vs Intake Data (Conflict Handling)
- The system now strictly separates **Case Information** (defined via the Case Form in UI) from **Extracted Information** (read from the clinical note).
- When a document is processed, the Intake API actively compares Case Form values (e.g., `procedure_id`) with the Intake LLM values (e.g., `procedure_extracted`).
- If conflicts are detected (e.g., mismatching patient details or procedure codes), they are pushed to a distinct `conflicts[]` array in the JSON contract.
- The React frontend (`IntakePanel`) visibly highlights these conflicts using an Amber warning block alerting the user before the workflow can proceed.

## 5. LangGraph & Policy Agent Integration
- **State Integrity**: The binary content is intentionally kept out of the LangGraph state. Only the structured, validated `intake_result` JSON is injected into the canonical state.
- **Integration**: Once the user reviews the Extracted JSON and clicks "Verify & Start Workflow" in the UI, LangGraph fires `intake_node`. The node identifies that extraction is already complete, skips the LLM call, hydrates `PriorAuthGraphState`, and passes the deterministic, validated `payer_id` and `procedure_id` down to the `PolicyAgent`.
- **Policy Retrieval**: The Policy Agent consumes the explicitly validated ID values without being able to guess or hallucinate an incorrect policy matrix.

## 6. Audit Logging Updates
New comprehensive lifecycle events are written to the `AuditLog` table:
- `INTAKE_DOCUMENT_UPLOADED`
- `INTAKE_DOCUMENT_EXTRACTION_STARTED`
- `INTAKE_DOCUMENT_EXTRACTION_COMPLETED`
- `INTAKE_AGENT_STARTED` / `COMPLETED`
- `INTAKE_RESULT_SAVED`
- `INTAKE_CONFLICT_DETECTED` (if mismatches exist)

## 7. Security Validations
- File uploads are verified via explicit extension filtering (`ext not in ["pdf", "doc", "docx"]`).
- Directory traversal is neutralized via `uuid.uuid4()` filenames.
- Files are not directly accessible publicly (they sit behind the FastAPI backend layer).
- JSON payloads explicitly omit stack traces.

## 8. Test Executions
The primary E2E integration test (`test_full_system.py`) was successfully refactored to handle the newly disjointed logic. 
- *Step 1*: Submits the `multipart/form-data` file payload to `/api/v1/cases/{case_id}/intake/upload`.
- *Step 1b*: Submits the manual continuation prompt `/api/v1/cases/{case_id}/workflow/start`.
- The tests confirm that the LangGraph remains fully compliant, the Policy Agent successfully inherits the validated JSON, and the resulting Evidence/Packet downstream systems remain entirely functional.
