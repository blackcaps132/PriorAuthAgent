import os
import glob
import re
import uuid
import hashlib
import logging
from typing import List, Dict, Any, Optional

import chromadb
from chromadb.config import Settings
from chromadb.utils import embedding_functions

logger = logging.getLogger(__name__)

# Path for persistent ChromaDB storage (backend/data/chromadb)
BACKEND_DIR = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
CHROMA_DB_DIR = os.path.join(BACKEND_DIR, "data", "chromadb")
# Payer policy markdown lives at the repository root (data/policies)
POLICY_DIR = os.path.join(os.path.dirname(BACKEND_DIR), "data", "policies")

# Heading of an authored requirement block, e.g.
# "### PAYER_001-PROC_001-R01 - Imaging Prerequisite"
REQUIREMENT_HEADING_RE = re.compile(
    r'^###\s+(?P<requirement_id>[A-Z0-9_-]+)\s*[-\u2013\u2014]\s*(?P<title>.+?)\s*$'
)
# Attribute bullet inside a requirement block, e.g. "- **Evidence Source**: INTAKE"
REQUIREMENT_ATTRIBUTE_RE = re.compile(r'^-\s+\*\*(?P<key>[^*]+)\*\*:\s*(?P<value>.*?)\s*$')

VALID_EVIDENCE_SOURCES = {"INTAKE", "PATIENT_HISTORY", "CLINICAL_DOCUMENT"}

# Markdown attribute label -> requirement field name.
_ATTRIBUTE_FIELDS = {
    "requirement": "description",
    "evidence source": "evidence_source",
    "requirement type": "requirement_type",
    "mandatory": "mandatory",
    "document type": "document_type",
    "document recency": "document_recency",
    "body part": "body_part",
}


def parse_requirement_blocks(text: str) -> List[Dict[str, Any]]:
    """Extract authored requirement records from a policy chunk.

    Requirement IDs and their evidence mappings are authored in the policy
    markdown, so they are parsed deterministically here rather than being
    invented by the LLM. This is what makes ``requirement_id`` stable across
    runs, which in turn lets an uploaded document stay bound to the requirement
    that requested it.
    """
    requirements: List[Dict[str, Any]] = []
    current: Optional[Dict[str, Any]] = None

    for line in text.splitlines():
        stripped = line.strip()

        heading = REQUIREMENT_HEADING_RE.match(stripped)
        if heading:
            if current:
                requirements.append(current)
            current = {
                "requirement_id": heading.group("requirement_id"),
                "title": heading.group("title").strip(),
                "description": "",
                "evidence_source": "CLINICAL_DOCUMENT",
                "requirement_type": "OTHER",
                "mandatory": True,
                "document_type": None,
                "document_recency": None,
                "body_part": None,
            }
            continue

        if current is None:
            continue

        attribute = REQUIREMENT_ATTRIBUTE_RE.match(stripped)
        if not attribute:
            continue

        field = _ATTRIBUTE_FIELDS.get(attribute.group("key").strip().lower())
        if not field:
            continue

        value = attribute.group("value").strip()
        if field == "mandatory":
            current[field] = value.lower() not in ("false", "no", "0")
        elif field == "evidence_source":
            normalized = value.upper()
            if normalized not in VALID_EVIDENCE_SOURCES:
                logger.warning(
                    "Unknown evidence source '%s' for %s; defaulting to CLINICAL_DOCUMENT",
                    value, current["requirement_id"],
                )
                normalized = "CLINICAL_DOCUMENT"
            current[field] = normalized
        else:
            current[field] = value

    if current:
        requirements.append(current)

    # A requirement with no description carries no usable criteria.
    return [r for r in requirements if r["description"]]


try:
    import sentence_transformers
    _orig_st_encode = sentence_transformers.SentenceTransformer.encode
    def _safe_st_encode(self, sentences, *args, **kwargs):
        kwargs["show_progress_bar"] = False
        return _orig_st_encode(self, sentences, *args, **kwargs)
    sentence_transformers.SentenceTransformer.encode = _safe_st_encode
except Exception:
    pass


class QuietSentenceTransformerEmbeddingFunction(embedding_functions.SentenceTransformerEmbeddingFunction):
    """SentenceTransformer embedding function that explicitly suppresses progress bars to avoid Windows pipe crashes."""
    def __call__(self, input):
        if self._model is None:
            self._init_model()
        return self._model.encode(
            list(input),
            convert_to_numpy=True,
            normalize_embeddings=self.normalize_embeddings,
            show_progress_bar=False
        ).tolist()


class PolicyKnowledgeBase:
    def __init__(self, persist_directory: str = CHROMA_DB_DIR):
        os.makedirs(persist_directory, exist_ok=True)
        self.persist_directory = persist_directory
        self.client = chromadb.PersistentClient(path=persist_directory, settings=Settings(anonymized_telemetry=False))
        
        # Explicitly use the requested sentence-transformers model without progress bars
        try:
            self.embedding_fn = QuietSentenceTransformerEmbeddingFunction(
                model_name="all-MiniLM-L6-v2",
                local_files_only=True
            )
        except Exception:
            self.embedding_fn = QuietSentenceTransformerEmbeddingFunction(
                model_name="all-MiniLM-L6-v2"
            )
        
        self.collection_name = "payer_policies"
        self.collection = self.client.get_or_create_collection(
            name=self.collection_name,
            embedding_function=self.embedding_fn,
            metadata={"hnsw:space": "cosine"}
        )

    def parse_and_chunk_markdown(self, file_path: str, payer_id: str) -> List[Dict[str, Any]]:
        """
        Custom parser that chunks synthetic policies perfectly by Procedure ID.
        This ensures absolute precision for procedure-level metadata.
        """
        chunks = []
        with open(file_path, "r", encoding="utf-8") as f:
            lines = f.readlines()

        effective_date = "Unknown"
        policy_document_id = os.path.basename(file_path)
        
        current_procedure_id = None
        current_chunk_text = []
        
        def save_chunk():
            if current_procedure_id and current_chunk_text:
                text = "\n".join(current_chunk_text).strip()
                if text:
                    chunks.append({
                        "id": str(uuid.uuid4()),
                        "text": text,
                        "metadata": {
                            "payer_id": payer_id,
                            "procedure_id": current_procedure_id,
                            "policy_document_id": policy_document_id,
                            "effective_date": effective_date,
                            "section": f"Procedure {current_procedure_id}",
                            "page_number": 1, # Markdown doesn't have pages, default to 1
                        }
                    })

        for line in lines:
            # Extract Global Metadata
            if "**Effective Date:**" in line:
                effective_date = line.split("**Effective Date:**")[1].strip()
                continue
                
            # Detect Procedure Sections (e.g., "## PROC_001 - MRI Knee (CPT 73221)")
            proc_match = re.match(r'^##\s+(PROC_\d+)', line)
            if proc_match:
                # Save previous chunk
                save_chunk()
                # Start new chunk
                current_procedure_id = proc_match.group(1)
                current_chunk_text = [line.strip()]
            else:
                if current_procedure_id:
                    current_chunk_text.append(line.strip())

        # Save the final chunk
        save_chunk()
        return chunks

    def parse_and_chunk_pdf(self, file_path: str, payer_id: str) -> List[Dict[str, Any]]:
        """
        Parses multi-page clinical policy PDFs (e.g. Aetna CPB bulletins) using PyMuPDF.
        Extracts clinical indications, conservative therapy, and medical necessity criteria
        tagged with real page citations.
        """
        import pymupdf
        chunks = []
        doc = pymupdf.open(file_path)
        policy_document_id = os.path.basename(file_path)
        effective_date = "2024-01-01"

        proc_match = re.search(r'(PROC_\d+)', policy_document_id, re.IGNORECASE)
        fname_lower = policy_document_id.lower()
        if proc_match:
            target_proc_id = proc_match.group(1).upper()
        elif "knee" in fname_lower or "extremit" in fname_lower:
            target_proc_id = "PROC_001"
        elif "spine" in fname_lower or "lumbar" in fname_lower:
            target_proc_id = "PROC_002"
        elif "chest" in fname_lower or "thorax" in fname_lower:
            target_proc_id = "PROC_003"
        elif "replacement" in fname_lower or "arthroplasty" in fname_lower:
            target_proc_id = "PROC_004"
        elif "physical" in fname_lower or "therapy" in fname_lower:
            target_proc_id = "PROC_005"
        else:
            target_proc_id = "PROC_001"

        pages_text = []
        for page_idx, page in enumerate(doc):
            t = page.get_text().strip()
            if not t:
                continue
            # Stop when reaching background literature discussions (after TOC/front-matter) to keep retrieval focused on clinical criteria
            if page_idx >= 4 and (t.startswith("Background") or "\nBackground" in t or t.startswith("References")):
                break
            pages_text.append((page_idx + 1, t))

        # 1. Add individual page chunks
        for page_num, text in pages_text:
            chunks.append({
                "id": str(uuid.uuid4()),
                "text": f"Policy Document: {policy_document_id} | Page {page_num}\n\n{text}",
                "metadata": {
                    "payer_id": payer_id,
                    "procedure_id": target_proc_id,
                    "policy_document_id": policy_document_id,
                    "effective_date": effective_date,
                    "section": f"Page {page_num}",
                    "page_number": page_num,
                }
            })

        # 2. Add sliding window chunks so headings on Page 1 and lists on Page 2 are never severed
        for i in range(len(pages_text) - 1):
            p1_num, p1_text = pages_text[i]
            p2_num, p2_text = pages_text[i + 1]
            combined = f"Policy Document: {policy_document_id} | Pages {p1_num}-{p2_num}\n\n{p1_text}\n\n{p2_text}"
            chunks.append({
                "id": str(uuid.uuid4()),
                "text": combined,
                "metadata": {
                    "payer_id": payer_id,
                    "procedure_id": target_proc_id,
                    "policy_document_id": policy_document_id,
                    "effective_date": effective_date,
                    "section": f"Pages {p1_num}-{p2_num}",
                    "page_number": p1_num,
                }
            })

        logger.info(f"PDF {policy_document_id} parsed into {len(chunks)} clinical criteria chunks for {payer_id}/{target_proc_id}")
        return chunks

    def ingest_policy(self, file_path: str, payer_id: str):
        """Ingests a single policy document (Markdown or PDF) into ChromaDB."""
        logger.info(f"Ingesting policy document: {file_path} for Payer: {payer_id}")
        if file_path.lower().endswith(".pdf"):
            chunks = self.parse_and_chunk_pdf(file_path, payer_id)
        else:
            chunks = self.parse_and_chunk_markdown(file_path, payer_id)
        
        if not chunks:
            logger.warning(f"No valid procedure chunks found in {file_path}")
            return

        ids = [c["id"] for c in chunks]
        documents = [c["text"] for c in chunks]
        metadatas = [c["metadata"] for c in chunks]

        self.collection.add(
            ids=ids,
            documents=documents,
            metadatas=metadatas
        )
        logger.info(f"Successfully ingested {len(chunks)} chunks for {payer_id}")

    def rebuild_policy_index(self):
        """Clears the existing collection and re-ingests all policies from data/policies."""
        logger.info("Rebuilding policy index from scratch...")
        
        # Delete and recreate collection
        try:
            self.client.delete_collection(self.collection_name)
        except Exception:
            pass # Collection might not exist yet
            
        self.collection = self.client.create_collection(
            name=self.collection_name,
            embedding_function=self.embedding_fn,
            metadata={"hnsw:space": "cosine"}
        )
        policy_dir = POLICY_DIR
        
        if not os.path.exists(policy_dir):
            logger.error(f"Policy directory not found at {policy_dir}")
            return
            
        policy_files = sorted(glob.glob(os.path.join(policy_dir, "*.md")) + glob.glob(os.path.join(policy_dir, "*.pdf")))
        for file_path in policy_files:
            # Filename convention: PAYER_001_Name.md or PAYER_006_Name.pdf
            filename = os.path.basename(file_path)
            match = re.match(r'^(PAYER_\d+)_', filename)
            if match:
                payer_id = match.group(1)
                self.ingest_policy(file_path, payer_id)
            else:
                logger.warning(f"Skipping {filename}: Could not extract payer_id from filename.")

    def policy_source_fingerprint(self) -> str:
        """Content hash of every policy document on disk."""
        digest = hashlib.sha256()
        policy_files = sorted(glob.glob(os.path.join(POLICY_DIR, "*.md")) + glob.glob(os.path.join(POLICY_DIR, "*.pdf")))
        for file_path in policy_files:
            digest.update(os.path.basename(file_path).encode("utf-8"))
            with open(file_path, "rb") as handle:
                digest.update(handle.read())
        return digest.hexdigest()

    def ensure_index_current(self) -> bool:
        """Rebuild the index when the policy documents have changed.

        Requirement IDs and evidence mappings live in the policy markdown, so a
        stale index would keep serving requirements that no longer exist.
        Returns True when a rebuild was performed.
        """
        fingerprint = self.policy_source_fingerprint()
        marker = os.path.join(self.persist_directory, "policy_source.fingerprint")

        current = None
        if os.path.exists(marker):
            try:
                with open(marker, "r", encoding="utf-8") as handle:
                    current = handle.read().strip()
            except OSError:
                current = None

        if current == fingerprint and self.collection.count() > 0:
            return False

        logger.info("Policy documents changed (or index empty). Rebuilding the policy index...")
        self.rebuild_policy_index()

        with open(marker, "w", encoding="utf-8") as handle:
            handle.write(fingerprint)
        return True

    def search_policy(self, query: str, payer_id: str, procedure_id: str, top_k: int = 3) -> List[Dict[str, Any]]:
        """
        Searches the policy knowledge base with strict Payer and Procedure filtering.
        The LLM is NOT allowed to guess. Filtering is enforced at the database level.
        """
        logger.info(f"Searching policy KB for Query: '{query}' | Payer: {payer_id} | Procedure: {procedure_id}")
        
        results = self.collection.query(
            query_texts=[query],
            n_results=top_k,
            where={
                "$and": [
                    {"payer_id": {"$eq": payer_id}},
                    {"procedure_id": {"$eq": procedure_id}}
                ]
            }
        )
        
        formatted_results = []
        if results['documents'] and len(results['documents']) > 0:
            docs = results['documents'][0]
            metas = results['metadatas'][0]
            for doc, meta in zip(docs, metas):
                formatted_results.append({
                    "text": doc,
                    "metadata": meta
                })
                
        return formatted_results


import threading

_shared_kb_instances: Dict[str, "PolicyKnowledgeBase"] = {}
_kb_lock = threading.Lock()


def get_policy_kb(persist_directory: str = CHROMA_DB_DIR) -> "PolicyKnowledgeBase":
    """Return a cached singleton instance of PolicyKnowledgeBase to avoid repeated model reloads."""
    global _shared_kb_instances
    normalized_path = os.path.abspath(persist_directory)
    if normalized_path not in _shared_kb_instances:
        with _kb_lock:
            if normalized_path not in _shared_kb_instances:
                kb = PolicyKnowledgeBase(persist_directory=persist_directory)
                kb.ensure_index_current()
                _shared_kb_instances[normalized_path] = kb
    return _shared_kb_instances[normalized_path]
