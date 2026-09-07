"""
Backend for the LLM- and engine-side pieces that used to live under
src/llm/ and src/engine/ in the frontend. The Vite dev server proxies /api/*
here so the browser only ever calls same-origin routes.

- /api/extract-goal — Screen 2's form intake extraction (Anthropic, key held
  server-side). One-shot: given the form fields and a free-text goal
  description, returns a complete planning profile.
- /api/extract-profile — the older conversational chat extraction. Not
  currently routed to from the frontend (Screen 2 is a form now), kept for
  a possible future adaptive-follow-up flow.
- /api/rank-funds — Screen 5's fund ranking, ported from
  src/engine/ranking.js. Deterministic, no model call.
- /api/explain-fund — Screen 5's "why this fund" text, ported from
  explainFund in src/llm/explain.js. Deterministic, no model call.
- /api/funds, /api/portfolios, /api/import-portfolio — Screen 3's portfolio
  import overview, ported from src/engine/import.ts. Deterministic, no
  model call; reads src/data/funds.json and src/data/portfolios.json.
- /api/compute-allocation — Screen 4's risk x horizon lookup table, ported
  from src/engine/allocation.js. Deterministic, no model call.
- /api/assess-feasibility — the feasibility agent (feasibility_agent.py).
  For asset-purchase goals (vehicle/property/business), runs a multi-turn
  Claude tool-use loop: search the mock vendor catalogs (vendor_data.py),
  judge affordability against an age/surplus-derived budget range, step down
  to cheaper options if needed, and return a scored, explained result.
- /api/stocks — individual-stock universe overview, mirroring /api/funds but
  for direct equity holdings (stock_data.py / src/data/stocks.json).
  Deterministic, no model call.
- /api/agent-allocation — the allocation agent (allocation_agent.py). Four
  steps: two parallel LLM calls reasoning about mutual-fund/stock/debt/gold
  weightage (one current-portfolio-aware, one clean-slate-ideal), a
  deterministic blend of the two, then a multi-turn LLM tool loop that
  decides a rebalancing strategy and picks a specific fund via rank_funds.
  Finishes with a deterministic SIP projection for the recommended plan.
- /api/documents/* — RAG over user-uploaded financial documents
  (document_processing.py, embeddings.py, document_store.py, rag.py).
  Extraction, chunking, embedding and retrieval all run locally in this
  process (sentence-transformers, no external call); only the retrieved
  excerpts for a specific question are sent to Claude for the final answer.
  In-memory store, keyed by a client-held sessionId — resets on restart.

Run with:
    cd app/server
    pip install -r requirements.txt
    uvicorn main:app --reload --port 8000
"""

import asyncio
import os
from pathlib import Path
from typing import List, Optional

from anthropic import Anthropic
from dotenv import load_dotenv
from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from pydantic import BaseModel

from allocation import compute_allocation
from allocation_agent import run_allocation_agent
import document_store
from explain import explain_fund
from feasibility_agent import run_feasibility_agent
from portfolio_data import import_portfolio, list_portfolios, load_funds
from rag import answer_question
from stock_data import get_stock, load_stocks
from profile_fields import (
    build_extraction_tool,
    build_goal_extraction_system_prompt,
    build_goal_extraction_tool,
    build_reply_tool,
    build_system_prompt,
)
from ranking import rank_funds

load_dotenv(Path(__file__).parent / ".env")

app = FastAPI()

_api_key = os.environ.get("ANTHROPIC_API_KEY")
_model = os.environ.get("ANTHROPIC_MODEL") or "claude-sonnet-5"
_client = Anthropic(api_key=_api_key) if _api_key else None


class HistoryMessage(BaseModel):
    role: str
    content: str


class ExtractRequest(BaseModel):
    message: str = ""
    profile: dict = {}
    expecting: Optional[str] = None
    history: List[HistoryMessage] = []


def _conversation_messages(history: List[HistoryMessage], message: str) -> list[dict]:
    msgs = [{"role": h.role, "content": h.content} for h in history]
    # Anthropic requires the conversation to open on a user turn — drop the
    # screen's own bootstrap greeting (the one assistant message with no
    # preceding user turn) if it's still at the front.
    while msgs and msgs[0]["role"] != "user":
        msgs.pop(0)
    msgs.append({"role": "user", "content": message})
    return msgs


class ExtractGoalRequest(BaseModel):
    name: str = ""
    age: Optional[float] = None
    location: str = ""
    surplus: Optional[float] = None
    goalText: str = ""


@app.post("/api/extract-goal")
def extract_goal(body: ExtractGoalRequest):
    if _client is None:
        raise HTTPException(
            status_code=501,
            detail="ANTHROPIC_API_KEY is not set — add it to server/.env and restart uvicorn.",
        )

    try:
        completion = _client.messages.create(
            model=_model,
            max_tokens=768,
            system=build_goal_extraction_system_prompt(body.name, body.age, body.location, body.surplus),
            messages=[{"role": "user", "content": body.goalText}],
            tools=[build_goal_extraction_tool()],
            tool_choice={"type": "tool", "name": "record_goal_profile"},
        )

        tool_use = next((block for block in completion.content if block.type == "tool_use"), None)
        return {"profile": tool_use.input if tool_use else {}}
    except HTTPException:
        raise
    except Exception as exc:
        print(f"[extract-goal] {exc}")
        raise HTTPException(status_code=502, detail="LLM extraction failed") from exc


@app.post("/api/extract-profile")
def extract_profile(body: ExtractRequest):
    if _client is None:
        raise HTTPException(
            status_code=501,
            detail="ANTHROPIC_API_KEY is not set — add it to server/.env and restart uvicorn.",
        )

    try:
        completion = _client.messages.create(
            model=_model,
            max_tokens=768,
            system=build_system_prompt(body.profile, body.expecting),
            messages=_conversation_messages(body.history, body.message),
            tools=[build_extraction_tool(), build_reply_tool()],
            tool_choice={"type": "any"},
        )

        extracted: dict = {}
        reply = None
        for block in completion.content:
            if block.type != "tool_use":
                continue
            if block.name == "record_profile_fields":
                extracted = block.input
            elif block.name == "send_reply":
                reply = block.input.get("text")

        return {"extracted": extracted, "reply": reply}
    except HTTPException:
        raise
    except Exception as exc:
        print(f"[extract-profile] {exc}")
        raise HTTPException(status_code=502, detail="LLM extraction failed") from exc


class RankFundsRequest(BaseModel):
    funds: List[dict]
    assetClass: str
    profile: dict = {}


@app.post("/api/rank-funds")
def rank_funds_route(body: RankFundsRequest):
    try:
        return {"ranked": rank_funds(body.funds, body.assetClass, body.profile)}
    except Exception as exc:
        print(f"[rank-funds] {exc}")
        raise HTTPException(status_code=500, detail="Ranking failed") from exc


class ExplainFundRequest(BaseModel):
    fund: dict
    profile: dict = {}


@app.post("/api/explain-fund")
def explain_fund_route(body: ExplainFundRequest):
    try:
        return explain_fund(body.fund, body.profile)
    except Exception as exc:
        print(f"[explain-fund] {exc}")
        raise HTTPException(status_code=500, detail="Explain failed") from exc


@app.get("/api/funds")
def get_funds():
    return {"funds": load_funds()}


@app.get("/api/stocks")
def get_stocks():
    return {"stocks": load_stocks()}


@app.get("/api/stocks/{symbol}")
def get_stock_route(symbol: str):
    stock = get_stock(symbol)
    if stock is None:
        raise HTTPException(status_code=404, detail=f"stock {symbol!r} not found")
    return stock


@app.get("/api/portfolios")
def get_portfolios():
    """The available mock portfolios, for the Screen 3 picker."""
    return {"portfolios": list_portfolios()}


class ImportPortfolioRequest(BaseModel):
    portfolioId: Optional[str] = None


@app.post("/api/import-portfolio")
async def import_portfolio_route(body: ImportPortfolioRequest):
    try:
        await asyncio.sleep(0.15)  # simulate the consent-gated broker fetch
        return import_portfolio(body.portfolioId)
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


class ComputeAllocationRequest(BaseModel):
    risk: str
    horizonYears: float
    maxHorizonYears: Optional[float] = None


@app.post("/api/compute-allocation")
def compute_allocation_route(body: ComputeAllocationRequest):
    try:
        return compute_allocation(body.risk, body.horizonYears, body.maxHorizonYears)
    except Exception as exc:
        print(f"[compute-allocation] {exc}")
        raise HTTPException(status_code=500, detail="Allocation failed") from exc


GOAL_TO_ASSET_TYPE = {
    "House purchase": "property",
    "Vehicle purchase": "vehicle",
    "Business capital": "business",
}


class AssessFeasibilityRequest(BaseModel):
    goal: str
    goalDescription: str = ""
    age: Optional[float] = None
    monthly: Optional[float] = None
    horizonYears: Optional[float] = None
    location: str = ""


@app.post("/api/assess-feasibility")
def assess_feasibility_route(body: AssessFeasibilityRequest):
    if body.goal not in GOAL_TO_ASSET_TYPE:
        return {
            "supported": False,
            "reason": f'No vendor data for goal "{body.goal}" — feasibility research only covers '
            f"{', '.join(GOAL_TO_ASSET_TYPE.keys())}.",
        }

    if _client is None:
        raise HTTPException(
            status_code=501,
            detail="ANTHROPIC_API_KEY is not set — add it to server/.env and restart uvicorn.",
        )

    try:
        outcome = run_feasibility_agent(
            client=_client,
            model=_model,
            goal=body.goal,
            goal_description=body.goalDescription,
            age=body.age,
            monthly_surplus=body.monthly,
            horizon_years=body.horizonYears,
            location=body.location,
        )
        return {"supported": True, **outcome}
    except Exception as exc:
        print(f"[assess-feasibility] {exc}")
        raise HTTPException(status_code=502, detail="Feasibility agent failed") from exc


class AgentAllocationRequest(BaseModel):
    goal: str
    goalDescription: str = ""
    age: Optional[float] = None
    horizonYears: Optional[float] = None
    monthlySurplus: Optional[float] = None
    risk: str = "Moderate"
    portfolio: Optional[dict] = None
    target: Optional[float] = None


@app.post("/api/agent-allocation")
async def agent_allocation_route(body: AgentAllocationRequest):
    if _client is None:
        raise HTTPException(
            status_code=501,
            detail="ANTHROPIC_API_KEY is not set — add it to server/.env and restart uvicorn.",
        )

    try:
        return await run_allocation_agent(
            client=_client,
            model=_model,
            goal=body.goal,
            goal_description=body.goalDescription,
            age=body.age,
            horizon_years=body.horizonYears,
            monthly_surplus=body.monthlySurplus,
            risk=body.risk,
            portfolio=body.portfolio,
            target=body.target,
        )
    except Exception as exc:
        print(f"[agent-allocation] {exc}")
        raise HTTPException(status_code=502, detail="Allocation agent failed") from exc


@app.post("/api/documents/upload")
async def upload_documents(sessionId: Optional[str] = Form(None), files: List[UploadFile] = File(...)):
    session_id = sessionId or document_store.create_session()
    uploaded = []
    errors = []
    for f in files:
        content = await f.read()
        try:
            doc = document_store.add_document(session_id, f.filename, content)
            uploaded.append(doc)
        except Exception as exc:
            errors.append({"filename": f.filename, "error": str(exc)})
    return {"sessionId": session_id, "documents": uploaded, "errors": errors}


@app.get("/api/documents/{session_id}")
def list_session_documents(session_id: str):
    return {"documents": document_store.list_documents(session_id)}


@app.delete("/api/documents/{session_id}/{document_id}")
def delete_document(session_id: str, document_id: str):
    document_store.remove_document(session_id, document_id)
    return {"documents": document_store.list_documents(session_id)}


class AskDocumentsRequest(BaseModel):
    sessionId: str
    question: str
    planContext: Optional[dict] = None


@app.post("/api/documents/ask")
def ask_documents(body: AskDocumentsRequest):
    if _client is None:
        raise HTTPException(
            status_code=501,
            detail="ANTHROPIC_API_KEY is not set — add it to server/.env and restart uvicorn.",
        )
    try:
        return answer_question(_client, _model, body.sessionId, body.question, body.planContext)
    except Exception as exc:
        print(f"[documents/ask] {exc}")
        raise HTTPException(status_code=502, detail="Document Q&A failed") from exc
