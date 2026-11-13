import pytest
import os
import shutil
import tempfile
from app.services.policy_kb import PolicyKnowledgeBase

@pytest.fixture(scope="module")
def setup_kb():
    temp_dir = tempfile.mkdtemp()
    
    # 1. Create Mock Policies
    policy_a = os.path.join(temp_dir, "PAYER_001_Test.md")
    with open(policy_a, "w") as f:
        f.write("# Payer A Policy\n")
        f.write("**Effective Date:** 2024-01-01\n")
        f.write("## PROC_001\n")
        f.write("- Requires an MRI explicitly.\n")
        f.write("- Conservative therapy of 6 weeks.\n")
        f.write("## PROC_002\n")
        f.write("- Needs X-Ray first.\n")

    policy_b = os.path.join(temp_dir, "PAYER_002_Test.md")
    with open(policy_b, "w") as f:
        f.write("# Payer B Policy\n")
        f.write("**Effective Date:** 2024-02-01\n")
        f.write("## PROC_001\n")
        f.write("- Requires a CT Scan explicitly, MRI not approved without CT.\n")
        
    # 2. Init KB
    chroma_dir = os.path.join(temp_dir, "chromadb")
    kb = PolicyKnowledgeBase(persist_directory=chroma_dir)
    
    # 3. Ingest
    kb.ingest_policy(policy_a, "PAYER_001")
    kb.ingest_policy(policy_b, "PAYER_002")
    
    yield kb
    
    # Teardown
    try:
        shutil.rmtree(temp_dir)
    except:
        pass

def test_kb_ingestion_and_metadata(setup_kb):
    kb = setup_kb
    # Payer A, Proc 001
    results = kb.search_policy("MRI", "PAYER_001", "PROC_001", top_k=5)
    assert len(results) == 1
    assert "Conservative therapy" in results[0]["text"]
    assert results[0]["metadata"]["payer_id"] == "PAYER_001"
    assert results[0]["metadata"]["procedure_id"] == "PROC_001"
    assert results[0]["metadata"]["effective_date"] == "2024-01-01"

def test_kb_payer_isolation(setup_kb):
    kb = setup_kb
    # Same query, but Payer B, Proc 001
    results = kb.search_policy("MRI", "PAYER_002", "PROC_001", top_k=5)
    assert len(results) == 1
    assert "CT Scan explicitly" in results[0]["text"]
    assert "Conservative therapy" not in results[0]["text"] # Proves Payer A didn't leak

def test_kb_procedure_isolation(setup_kb):
    kb = setup_kb
    # Payer A, Proc 002
    results = kb.search_policy("imaging", "PAYER_001", "PROC_002", top_k=5)
    assert len(results) == 1
    assert "X-Ray first" in results[0]["text"]
    assert results[0]["metadata"]["procedure_id"] == "PROC_002"
