"""FastAPI entrypoint — offline wealth notepad + dashboard API."""

from __future__ import annotations

import asyncio
import json
from contextlib import asynccontextmanager
from typing import Any

from fastapi import FastAPI, HTTPException, Query, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, StreamingResponse
from pydantic import BaseModel, Field

from .aggregate import drill_down, filter_transactions
from .categorizer import RuleCategorizer, RuleLLMPort
from .config import Settings, settings as default_settings
from .events import EventHub, hub as default_hub
from .parser import parse_note
from .ports.clock import ClockPort, FixedClock, SystemClock
from .sim import PERSONAS, generate_ledger, sample_small_note
from .store import SqliteNoteStore
from .worker import SnapshotWorker

# App-scoped deps (overridable in tests via app.state)
_settings: Settings = default_settings
_clock: ClockPort = SystemClock()
_store: SqliteNoteStore | None = None
_categorizer: RuleCategorizer = RuleCategorizer()
_llm: RuleLLMPort = RuleLLMPort(_categorizer)
_worker: SnapshotWorker | None = None
_hub: EventHub = default_hub
_auto_start_worker: bool = True


def get_store() -> SqliteNoteStore:
    global _store
    if _store is None:
        _store = SqliteNoteStore(_settings.db_path, clock=_clock)
    return _store


def get_worker() -> SnapshotWorker:
    global _worker
    if _worker is None:
        _worker = SnapshotWorker(
            get_store(), _categorizer, _clock, _settings, _hub, note_id=_settings.default_note_id
        )
    return _worker


def configure_app(
    *,
    settings: Settings | None = None,
    clock: ClockPort | None = None,
    store: SqliteNoteStore | None = None,
    categorizer: RuleCategorizer | None = None,
    hub: EventHub | None = None,
    start_worker: bool = True,
) -> None:
    """Rebind process-level deps (used by tests)."""
    global _settings, _clock, _store, _categorizer, _llm, _worker, _hub
    if settings is not None:
        _settings = settings
    if clock is not None:
        _clock = clock
    if categorizer is not None:
        _categorizer = categorizer
        _llm = RuleLLMPort(_categorizer)
    if hub is not None:
        _hub = hub
    global _auto_start_worker
    _store = store
    _worker = None
    _auto_start_worker = start_worker
    if store is None and settings is not None:
        _store = SqliteNoteStore(_settings.db_path, clock=_clock)
    get_store()
    w = get_worker()
    if start_worker:
        w.start()


@asynccontextmanager
async def lifespan(app: FastAPI):
    get_store()
    worker = get_worker()
    started = False
    if _auto_start_worker:
        worker.start()
        started = True
    yield
    if started:
        await worker.stop()


app = FastAPI(title="Offline Wealth", version="0.1.0", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


class NoteUpdate(BaseModel):
    body: str = Field(..., description="Full notepad body")


class ParseRequest(BaseModel):
    body: str


class CategorizeRequest(BaseModel):
    description: str
    merchant: str | None = None
    explicit_tag: str | None = None


class OverrideRequest(BaseModel):
    key: str
    category: str


class SeedRequest(BaseModel):
    seed: int = 42
    days: int = 60
    persona: str = "young_saver"
    note_id: str | None = None
    replace: bool = True


class DrillRequest(BaseModel):
    figure: str
    category: str | None = None
    month: str | None = None
    date_from: str | None = None
    date_to: str | None = None


@app.get("/api/health")
def health() -> dict[str, Any]:
    return {
        "ok": True,
        "offline": _settings.offline,
        "currency": _settings.currency,
        "version": "0.1.0",
    }


@app.get("/api/config")
def get_config() -> dict[str, Any]:
    return {
        "currency": _settings.currency,
        "currency_symbol": _settings.currency_symbol,
        "default_note_id": _settings.default_note_id,
        "offline": _settings.offline,
        "personas": list(PERSONAS.keys()),
        "note_format_examples": [
            "2026-12-10 -45.50 groceries lulu",
            "+5000 salary",
            "2026-12-01 1200 #rent apartment",
        ],
    }


@app.get("/api/notes/{note_id}")
def get_note(note_id: str) -> dict[str, Any]:
    note = get_store().get_note(note_id)
    return {
        "note_id": note.note_id,
        "body": note.body,
        "version": note.version,
        "updated_at": note.updated_at,
    }


@app.put("/api/notes/{note_id}")
async def put_note(note_id: str, payload: NoteUpdate) -> dict[str, Any]:
    note = get_store().put_note(note_id, payload.body)
    worker = get_worker()
    worker.note_id = note_id
    worker.notify()
    # eagerly recompute so HTTP clients get consistent snapshot without waiting for poll
    result = worker.recompute_now(note_id)
    await _hub.publish("snapshot", {"payload": result["snapshot"]})
    return {
        "note_id": note.note_id,
        "body": note.body,
        "version": note.version,
        "updated_at": note.updated_at,
        "snapshot": result["snapshot"],
    }


@app.get("/api/notes/{note_id}/versions")
def list_versions(note_id: str) -> dict[str, Any]:
    versions = get_store().list_versions(note_id)
    return {
        "note_id": note_id,
        "versions": [
            {"version": v.version, "created_at": v.created_at, "body_length": len(v.body)}
            for v in versions
        ],
    }


@app.get("/api/snapshot")
def get_snapshot(
    note_id: str | None = None,
    date_from: str | None = None,
    date_to: str | None = None,
    category: str | None = None,
) -> dict[str, Any]:
    nid = note_id or _settings.default_note_id
    snap = get_store().get_snapshot(nid)
    if snap is None:
        result = get_worker().recompute_now(nid)
        payload = result["snapshot"]
    else:
        payload = dict(snap.payload)
    if date_from or date_to or category:
        filtered = filter_transactions(
            payload.get("transactions") or [],
            date_from=date_from,
            date_to=date_to,
            category=category,
        )
        # re-derive presentation fields from filtered set without changing stored snapshot
        from .aggregate import compute_snapshot

        payload = compute_snapshot(
            filtered,
            clock=_clock,
            currency=_settings.currency,
            note_version=payload.get("note_version", 0),
            parse_errors=payload.get("parse_errors"),
        )
    return {"note_id": nid, "snapshot": payload}


@app.post("/api/snapshot/drill")
def snapshot_drill(body: DrillRequest, note_id: str | None = None) -> dict[str, Any]:
    nid = note_id or _settings.default_note_id
    snap = get_store().get_snapshot(nid)
    if snap is None:
        payload = get_worker().recompute_now(nid)["snapshot"]
    else:
        payload = snap.payload
    txns = drill_down(
        payload, figure=body.figure, category=body.category, month=body.month
    )
    txns = filter_transactions(txns, date_from=body.date_from, date_to=body.date_to)
    return {"figure": body.figure, "transactions": txns, "count": len(txns)}


@app.post("/api/parse")
def parse_endpoint(body: ParseRequest) -> dict[str, Any]:
    parsed = parse_note(body.body, clock=_clock)
    return {
        "lines": [p.to_dict() for p in parsed],
        "ok_count": sum(1 for p in parsed if p.ok and not p.skipped),
        "error_count": sum(1 for p in parsed if not p.ok),
        "skipped_count": sum(1 for p in parsed if p.skipped),
    }


@app.post("/api/categorize")
def categorize_endpoint(body: CategorizeRequest) -> dict[str, Any]:
    # Prefer LLMPort seam so later policies can plug in
    decision = _llm.decide(
        "categorizer",
        {
            "description": body.description,
            "merchant": body.merchant,
            "explicit_tag": body.explicit_tag,
        },
    )
    return decision


@app.get("/api/categories")
def list_categories() -> dict[str, Any]:
    return {
        "overrides": _categorizer.list_overrides(),
        "merchant_memory": dict(_categorizer.merchant_memory),
        "default_keyword_count": len(_categorizer.keywords),
    }


@app.put("/api/categories/overrides")
def put_override(body: OverrideRequest) -> dict[str, Any]:
    if not body.key.strip() or not body.category.strip():
        raise HTTPException(status_code=400, detail="key and category required")
    _categorizer.set_override(body.key.strip(), body.category.strip().lower())
    get_store().set_meta("categorizer_state", json.dumps(_categorizer.export_state()))
    get_worker().notify()
    result = get_worker().recompute_now()
    return {"overrides": _categorizer.list_overrides(), "snapshot": result["snapshot"]}


@app.delete("/api/categories/overrides/{key}")
def delete_override(key: str) -> dict[str, Any]:
    _categorizer.clear_override(key)
    get_store().set_meta("categorizer_state", json.dumps(_categorizer.export_state()))
    return {"overrides": _categorizer.list_overrides()}


@app.post("/api/sim/seed")
async def seed_sim(body: SeedRequest) -> dict[str, Any]:
    if body.persona not in PERSONAS and body.persona != "small":
        raise HTTPException(
            status_code=400,
            detail=f"unknown persona; choose one of {list(PERSONAS)} or 'small'",
        )
    nid = body.note_id or _settings.default_note_id
    if body.persona == "small":
        text = sample_small_note(_clock)
    else:
        text = generate_ledger(
            seed=body.seed, days=body.days, persona=body.persona, clock=_clock
        )
    if not body.replace:
        existing = get_store().get_note(nid)
        text = (existing.body.rstrip() + "\n\n" + text) if existing.body.strip() else text
    note = get_store().put_note(nid, text)
    get_worker().note_id = nid
    result = get_worker().recompute_now(nid)
    await _hub.publish("snapshot", {"payload": result["snapshot"]})
    return {
        "note_id": nid,
        "version": note.version,
        "body_length": len(note.body),
        "snapshot": result["snapshot"],
    }


@app.get("/api/events")
async def sse_events(request: Request) -> StreamingResponse:
    queue = await _hub.subscribe()

    async def event_stream():
        try:
            # send current snapshot immediately if available
            snap = get_store().get_snapshot(_settings.default_note_id)
            if snap is not None:
                yield f"event: snapshot\ndata: {json.dumps({'type': 'snapshot', 'payload': snap.payload})}\n\n"
            else:
                yield f"event: hello\ndata: {json.dumps({'type': 'hello'})}\n\n"
            while True:
                if await request.is_disconnected():
                    break
                try:
                    message = await asyncio.wait_for(queue.get(), timeout=15.0)
                    yield f"event: snapshot\ndata: {message}\n\n"
                except asyncio.TimeoutError:
                    yield f"event: ping\ndata: {json.dumps({'type': 'ping'})}\n\n"
        finally:
            await _hub.unsubscribe(queue)

    return StreamingResponse(
        event_stream(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )


@app.exception_handler(Exception)
async def unhandled(request: Request, exc: Exception):
    return JSONResponse(status_code=500, content={"detail": str(exc)})


def create_test_app(
    tmp_db: str,
    *,
    clock: ClockPort | None = None,
    currency: str = "INR",
) -> FastAPI:
    """Factory for tests — fresh DB, fixed clock, no background worker loop needed."""
    from .config import Settings
    from .events import EventHub

    test_settings = Settings(
        currency=currency,
        db_path=__import__("pathlib").Path(tmp_db),
        worker_poll_ms=50,
    )
    test_clock = clock or FixedClock()
    test_hub = EventHub()
    test_cat = RuleCategorizer()
    test_store = SqliteNoteStore(test_settings.db_path, clock=test_clock)

    # Bind globals without starting async worker loop (tests call recompute_now)
    configure_app(
        settings=test_settings,
        clock=test_clock,
        store=test_store,
        categorizer=test_cat,
        hub=test_hub,
        start_worker=False,
    )
    return app
