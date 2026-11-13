import requests
import time
import sys

BASE_URL = "http://localhost:8001/api/v1"

def wait_for_human_or_completion(case_id):
    print(f"\nWaiting for AI agents to process case {case_id}...")
    for _ in range(100):
        res = requests.get(f"{BASE_URL}/cases/{case_id}/workflow")
        data = res.json()
        
        status = data.get("workflow_status")
        stage = data.get("current_stage")
        human_req = data.get("human_action_required")
        
        print(f"   State: {status} | Stage: {stage} | Human Required: {human_req}")
        
        if human_req or status == "COMPLETED":
            return data
            
        time.sleep(2)
    
    print("Timeout waiting for workflow!")
    sys.exit(1)

def run_e2e():
    print("STARTING END-TO-END WORKFLOW TEST")
    
    # 1. Create Case
    clinical_note = """
Patient: John Doe
DOB: 01/01/1980
Diagnosis: M23.22 (Derangement of meniscus due to old tear or injury, right knee).

History: Patient presents with right knee pain for 3 months. Has undergone 8 weeks of physical therapy and has been taking NSAIDs daily without significant relief.
Imaging: An X-ray of the right knee was performed 2 weeks ago showing no fracture but joint space narrowing.

Plan: Requesting MRI of the right knee (CPT 73221) to evaluate for meniscal tear.
"""
    
    payload = {
        "patient_id": "PATIENT_001",
        "payer_id": "PAYER_001",
        "procedure_id": "PROC_001",
        "clinical_note": clinical_note
    }
    
    print("\n1. Creating Case...")
    res = requests.post(f"{BASE_URL}/cases", json=payload)
    if res.status_code != 200:
        print("Failed to create case:", res.text)
        return
        
    case_id = res.json()["data"]["id"]
    print(f"Case created: {case_id}")
    
    print("\n2. Uploading Clinical Note (Intake)...")
    files = {'file': ('clinical_note.txt', clinical_note, 'text/plain')}
    res = requests.post(f"{BASE_URL}/cases/{case_id}/intake/upload", files=files)
    if res.status_code != 200:
        print("Failed to upload clinical note:", res.text)
        return
    print("Clinical note uploaded successfully.")
    
    # 3. Start Workflow
    print("\n3. Starting Workflow...")
    res = requests.post(f"{BASE_URL}/cases/{case_id}/workflow/start")
    if res.status_code != 200:
        print("Failed to start workflow:", res.text)
        return
    
    # Wait for first human gate (Packet Review)
    wf = wait_for_human_or_completion(case_id)
    if wf["current_stage"] != "human_packet_review_gate":
        print("Expected to be at human_packet_review_gate. Evidence might be missing!")
        
        # Check evidence
        ev = requests.get(f"{BASE_URL}/cases/{case_id}/evidence").json()
        print("Evidence status:", ev["evidence_status"])
        for ass in ev["assessments"]:
            print(f"  - {ass['requirement_id']}: {ass['status']} | {ass.get('missing_evidence', '')}")
        sys.exit(1)
        
    # 3. Human Approves Packet
    print("\n3. Approving Packet...")
    requests.post(f"{BASE_URL}/cases/{case_id}/review", json={
        "action": "APPROVE",
        "reviewer_id": "USER-TEST"
    })
    
    wf = wait_for_human_or_completion(case_id)
    if wf.get("current_stage") == "human_submission_gate":
        print("\n3.5. Submitting to Insurer...")
        requests.post(f"{BASE_URL}/cases/{case_id}/review", json={
            "action": "APPROVE",
            "reviewer_id": "USER-TEST"
        })
        wf = wait_for_human_or_completion(case_id)
        
    # Wait for Insurer Gate
    if wf["current_stage"] != "wait_for_insurer_gate":
        print("Expected to be at wait_for_insurer_gate.")
        sys.exit(1)
        
    # 4. Simulate Insurer Response (Approve)
    print("\n4. Simulating Insurer Response (APPROVED)...")
    requests.post(f"{BASE_URL}/cases/{case_id}/insurer/email/process", json={
        "sender": "determinations@healthfirst.com",
        "subject": f"Auth Approved: {case_id}",
        "body": "Your request has been APPROVED. Auth: 999123"
    })
    
    # Wait for Cost Estimator Gate
    wf = wait_for_human_or_completion(case_id)
    if wf["current_stage"] != "human_cost_review_gate":
        print(f"Expected to be at human_cost_review_gate, but at {wf['current_stage']}.")
        sys.exit(1)
        
    # 5. Review Cost Estimate
    print("\n5. Approving Cost Estimate...")
    cost = requests.get(f"{BASE_URL}/cases/{case_id}/cost").json()
    print(f"   Patient Responsibility: ${cost['calculation']['estimated_patient_responsibility']}")
    
    requests.post(f"{BASE_URL}/cases/{case_id}/cost/review", json={
        "action": "APPROVE",
        "reviewer_id": "USER-TEST"
    })
    
    # Wait for Completion
    wf = wait_for_human_or_completion(case_id)
    if wf["workflow_status"] != "COMPLETED":
        print("Expected workflow to be COMPLETED.")
        sys.exit(1)
        
    print("\nEND-TO-END WORKFLOW COMPLETED SUCCESSFULLY!")
    print(f"View this case in the UI at: http://localhost:5173/cases/{case_id}")

if __name__ == "__main__":
    run_e2e()
