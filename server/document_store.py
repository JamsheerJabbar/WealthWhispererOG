"""
In-memory store for uploaded documents and their chunk embeddings, keyed by
a session id the client holds. No disk persistence and no database — this
is a demo, the store resets on server restart, same spirit as everything
else in this app being synthetic/ephemeral. A real deployment would swap
this for a proper vector store without changing the rag.py interface.
"""

import uuid
from datetime import datetime, timezone
from typing import Optional

import numpy as np

from document_processing import chunk_text, extract_text
from embeddings import embed_texts

_sessions: dict[str, dict] = {}


def create_session() -> str:
    session_id = str(uuid.uuid4())
    _sessions[session_id] = {"documents": [], "chunks": []}
    return session_id


def _ensure_session(session_id: str) -> dict:
    if session_id not in _sessions:
        _sessions[session_id] = {"documents": [], "chunks": []}
    return _sessions[session_id]


def add_document(session_id: str, filename: str, content: bytes) -> dict:
    session = _ensure_session(session_id)

    text = extract_text(filename, content)
    pieces = chunk_text(text)
    if not pieces:
        raise ValueError(f"{filename} had no extractable text")

    doc_id = str(uuid.uuid4())
    vectors = embed_texts(pieces)
    for piece, vector in zip(pieces, vectors):
        session["chunks"].append({"documentId": doc_id, "filename": filename, "text": piece, "embedding": vector})

    doc = {
        "id": doc_id,
        "filename": filename,
        "chunkCount": len(pieces),
        "uploadedAt": datetime.now(timezone.utc).isoformat(),
    }
    session["documents"].append(doc)
    return doc


def list_documents(session_id: str) -> list[dict]:
    return list(_sessions.get(session_id, {}).get("documents", []))


def get_chunks(session_id: str) -> list[dict]:
    return _sessions.get(session_id, {}).get("chunks", [])


def get_chunk_embeddings(session_id: str) -> np.ndarray:
    chunks = get_chunks(session_id)
    if not chunks:
        return np.zeros((0, 384), dtype=np.float32)
    return np.stack([c["embedding"] for c in chunks])


def clear_session(session_id: str) -> None:
    _sessions.pop(session_id, None)


def remove_document(session_id: str, document_id: str) -> None:
    session = _sessions.get(session_id)
    if not session:
        return
    session["documents"] = [d for d in session["documents"] if d["id"] != document_id]
    session["chunks"] = [c for c in session["chunks"] if c["documentId"] != document_id]


def session_exists(session_id: Optional[str]) -> bool:
    return bool(session_id) and session_id in _sessions
