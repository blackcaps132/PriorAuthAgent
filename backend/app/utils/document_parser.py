import pymupdf  # PyMuPDF
import docx
import io
import logging

logger = logging.getLogger(__name__)

def extract_text_from_bytes(file_bytes: bytes, filename: str) -> str:
    ext = filename.split('.')[-1].lower()
    
    if ext == "pdf":
        try:
            doc = pymupdf.open(stream=file_bytes, filetype="pdf")
            text = []
            for page in doc:
                text.append(page.get_text())
            return "\n".join(text)
        except Exception as e:
            logger.error(f"Failed to parse PDF: {e}")
            raise ValueError(f"Failed to extract text from PDF: {e}")
            
    elif ext == "docx":
        try:
            doc = docx.Document(io.BytesIO(file_bytes))
            return "\n".join([p.text for p in doc.paragraphs])
        except Exception as e:
            logger.error(f"Failed to parse DOCX: {e}")
            raise ValueError(f"Failed to extract text from DOCX: {e}")
            
    elif ext == "doc":
        # .doc files are proprietary binary. Without antiword or textutil, parsing is unreliable in pure python.
        # For PoC, we can try to extract string contents or just raise an error.
        # Let's try to extract ascii strings if it's a mock doc, or just fail safely.
        # A simple fallback for text pretending to be .doc
        try:
            return file_bytes.decode('utf-8', errors='ignore')
        except Exception as e:
            raise ValueError("Unsupported legacy DOC format. Please use DOCX or PDF.")
    elif ext == "txt":
        return file_bytes.decode('utf-8', errors='ignore')
    else:
        raise ValueError(f"Unsupported file extension: {ext}")


def resolve_document_file_path(doc_file_path: str = None, filename: str = None) -> str:
    """
    Safely resolves the physical on-disk location of a document across all known folders.
    Returns the absolute path if found, or None.
    """
    import os

    if doc_file_path and os.path.exists(doc_file_path):
        return os.path.abspath(doc_file_path)

    base_name = os.path.basename(doc_file_path) if doc_file_path else filename
    names_to_try = [n for n in (base_name, filename) if n]

    # Search candidates across project directories
    this_dir = os.path.dirname(os.path.abspath(__file__))               # app/utils
    backend_dir = os.path.dirname(os.path.dirname(this_dir))           # backend
    project_root = os.path.dirname(backend_dir)                        # workspace root

    candidate_dirs = [
        os.path.join(backend_dir, "data", "documents"),
        os.path.join(project_root, "data", "documents"),
        os.path.join(project_root, "Agent 1", "data", "documents"),
        os.path.join(project_root, "Agent 1", "backend", "data", "documents"),
        os.path.join(os.getcwd(), "Agent 1", "backend", "data", "documents"),
        os.path.join(os.getcwd(), "Agent 1", "data", "documents"),
        os.path.join(os.getcwd(), "data", "documents"),
        os.path.join(os.getcwd(), "backend", "data", "documents"),
    ]

    for c_dir in candidate_dirs:
        if not os.path.exists(c_dir):
            continue
        for name in names_to_try:
            cand = os.path.join(c_dir, name)
            if os.path.exists(cand):
                return os.path.abspath(cand)

    return None

