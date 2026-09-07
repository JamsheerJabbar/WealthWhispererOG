"""
Text extraction and chunking for uploaded financial documents. PDF via
pypdf, plain text via direct decode. Chunking is simple and
character-based — good enough for a local-embeddings RAG baseline without
pulling in a tokenizer.
"""

import io

from pypdf import PdfReader

CHUNK_SIZE = 800
CHUNK_OVERLAP = 150


def extract_text(filename: str, content: bytes) -> str:
    lower = filename.lower()
    if lower.endswith(".pdf"):
        reader = PdfReader(io.BytesIO(content))
        pages = [page.extract_text() or "" for page in reader.pages]
        return "\n\n".join(pages).strip()
    if lower.endswith(".txt"):
        return content.decode("utf-8", errors="replace").strip()
    raise ValueError(f"Unsupported file type: {filename} (only .pdf and .txt are accepted)")


def chunk_text(text: str, chunk_size: int = CHUNK_SIZE, overlap: int = CHUNK_OVERLAP) -> list[str]:
    """Overlapping character-window chunks, breaking on whitespace where possible."""
    text = " ".join(text.split())  # collapse whitespace/newlines
    if not text:
        return []

    chunks = []
    start = 0
    while start < len(text):
        end = min(start + chunk_size, len(text))
        if end < len(text):
            # back up to the last space so we don't cut a word in half
            last_space = text.rfind(" ", start, end)
            if last_space > start:
                end = last_space
        chunk = text[start:end].strip()
        if chunk:
            chunks.append(chunk)
        if end >= len(text):
            break
        start = max(end - overlap, start + 1)

    return chunks
