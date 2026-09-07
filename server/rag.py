"""
RAG Q&A over a session's uploaded documents. Retrieval is fully local and
deterministic (cosine similarity over the sentence-transformers embeddings
in document_store.py) — no external call is made to find the relevant
excerpts. Generation still uses Claude: only the retrieved excerpts (a few
hundred words, not the source documents) are sent, alongside the question
and — optionally — a short summary of the user's plan/portfolio so
questions like "does this affect my goal?" can be answered holistically.
"""

import json
from typing import Optional

from document_store import get_chunk_embeddings, get_chunks, list_documents
from embeddings import embed_one, top_k_by_similarity

TOP_K = 5


def build_system_prompt(plan_context: Optional[dict]) -> str:
    context_block = ""
    if plan_context:
        context_block = f"\n\nThe user's financial plan, for context (only use this to connect the documents to their goal — never invent numbers not present in either this or the excerpts):\n{json.dumps(plan_context)}"

    return f"""You are a financial document assistant. Answer the user's question using ONLY the excerpts below, \
pulled from documents they uploaded — never use outside knowledge about specific numbers, dates, or facts, and \
never invent anything not present in the excerpts.{context_block}

Rules:
- If the excerpts don't contain enough to answer, say so plainly — don't guess or pad with generic advice.
- Cite which document each claim comes from by name.
- Keep the answer tight and specific — a few sentences, not a report.
- If the plan context above is relevant to the question (e.g. "does this affect my goal"), connect the two, but \
still ground any figures in the excerpts, not assumptions."""


def answer_question(client, model: str, session_id: str, question: str, plan_context: Optional[dict] = None) -> dict:
    documents = list_documents(session_id)
    if not documents:
        return {"supported": False, "reason": "no documents uploaded"}

    chunks = get_chunks(session_id)
    embeddings = get_chunk_embeddings(session_id)
    query_vector = embed_one(question)
    ranked = top_k_by_similarity(query_vector, embeddings, TOP_K)

    if not ranked:
        return {"supported": False, "reason": "no documents uploaded"}

    excerpts = [chunks[i] for i, _score in ranked]
    excerpts_block = "\n\n".join(f'[{i + 1}] From "{c["filename"]}":\n{c["text"]}' for i, c in enumerate(excerpts))

    completion = client.messages.create(
        model=model,
        max_tokens=768,
        system=build_system_prompt(plan_context),
        messages=[{"role": "user", "content": f"Excerpts:\n\n{excerpts_block}\n\nQuestion: {question}"}],
    )
    answer_text = "".join(block.text for block in completion.content if block.type == "text").strip()

    return {
        "supported": True,
        "answer": answer_text,
        "sources": [
            {"filename": c["filename"], "excerpt": c["text"][:220], "score": round(score, 3)}
            for c, (_i, score) in zip(excerpts, ranked)
        ],
    }
