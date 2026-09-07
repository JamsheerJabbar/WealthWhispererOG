"""
Local, self-hosted embeddings for the document RAG pipeline — a
sentence-transformers model runs in this process. Nothing about a document's
content leaves the server to be indexed or searched; only the small set of
retrieved excerpts needed to answer a specific question later get sent to
Claude for generation (see rag.py).

Model loads lazily (first call pays the ~1-2s load cost) and is cached for
the life of the server process.
"""

import numpy as np

_model = None


def _get_model():
    global _model
    if _model is None:
        from sentence_transformers import SentenceTransformer

        _model = SentenceTransformer("all-MiniLM-L6-v2")
    return _model


def embed_texts(texts: list[str]) -> np.ndarray:
    if not texts:
        return np.zeros((0, 384), dtype=np.float32)
    return _get_model().encode(texts, convert_to_numpy=True, normalize_embeddings=True)


def embed_one(text: str) -> np.ndarray:
    return embed_texts([text])[0]


def top_k_by_similarity(query_embedding: np.ndarray, chunk_embeddings: np.ndarray, k: int) -> list[tuple[int, float]]:
    """
    Returns [(index, score)] for the k most similar chunks, descending.
    Embeddings are pre-normalised (embed_texts uses normalize_embeddings=True),
    so cosine similarity is just the dot product.
    """
    if chunk_embeddings.shape[0] == 0:
        return []
    scores = chunk_embeddings @ query_embedding
    k = min(k, len(scores))
    top_indices = np.argpartition(-scores, k - 1)[:k]
    top_indices = top_indices[np.argsort(-scores[top_indices])]
    return [(int(i), float(scores[i])) for i in top_indices]
