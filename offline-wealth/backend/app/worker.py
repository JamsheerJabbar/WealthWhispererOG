"""Background worker: detect note changes, recompute snapshot, publish SSE."""

from __future__ import annotations

import asyncio
import json
import logging
from typing import Any, Callable

from .aggregate import compute_snapshot
from .categorizer import RuleCategorizer
from .config import Settings
from .events import EventHub
from .parser import parse_note, transactions_from_parsed
from .ports.clock import ClockPort
from .ports.store import NoteStorePort

logger = logging.getLogger(__name__)


class SnapshotWorker:
    def __init__(
        self,
        store: NoteStorePort,
        categorizer: RuleCategorizer,
        clock: ClockPort,
        settings: Settings,
        hub: EventHub,
        *,
        note_id: str | None = None,
        on_after_compute: Callable[[dict[str, Any]], None] | None = None,
    ) -> None:
        self.store = store
        self.categorizer = categorizer
        self.clock = clock
        self.settings = settings
        self.hub = hub
        self.note_id = note_id or settings.default_note_id
        self.on_after_compute = on_after_compute
        self._task: asyncio.Task | None = None
        self._stop = asyncio.Event()
        self._last_seen_version = -1
        self._wake = asyncio.Event()

    def notify(self) -> None:
        """Signal that a note may have changed (call after put_note)."""
        self._wake.set()

    def recompute_now(self, note_id: str | None = None) -> dict[str, Any]:
        """Synchronous recompute — used by API and tests."""
        nid = note_id or self.note_id
        note = self.store.get_note(nid)
        parsed = parse_note(note.body, clock=self.clock)
        errors = [p.to_dict() for p in parsed if not p.ok]
        raw_txns = transactions_from_parsed(parsed)

        # restore categorizer state from meta if present
        state_raw = self.store.get_meta("categorizer_state")
        if state_raw:
            try:
                self.categorizer.import_state(json.loads(state_raw))
            except json.JSONDecodeError:
                pass

        transactions: list[dict[str, Any]] = []
        for t in raw_txns:
            result = self.categorizer.categorize(
                t["description"] or "",
                merchant=t.get("merchant"),
                explicit_tag=t.get("explicit_tag"),
            )
            if result.source in ("tag", "rule", "override") and t.get("merchant"):
                self.categorizer.set_merchant_override(t["merchant"], result.category)
            transactions.append(
                {
                    **t,
                    "category": result.category,
                    "confidence": result.confidence,
                    "category_source": result.source,
                    "category_reason": result.reason,
                }
            )

        self.store.set_meta("categorizer_state", json.dumps(self.categorizer.export_state()))

        snapshot = compute_snapshot(
            transactions,
            clock=self.clock,
            currency=self.settings.currency,
            note_version=note.version,
            parse_errors=errors,
        )
        record = self.store.put_snapshot(
            nid, note.version, snapshot, self.clock.now().isoformat()
        )
        self._last_seen_version = note.version
        if self.on_after_compute:
            self.on_after_compute(snapshot)
        return {"snapshot": record.payload, "note_version": record.note_version}

    async def _loop(self) -> None:
        poll = max(self.settings.worker_poll_ms, 50) / 1000.0
        # initial compute
        try:
            result = self.recompute_now()
            await self.hub.publish("snapshot", {"payload": result["snapshot"]})
        except Exception:
            logger.exception("initial recompute failed")

        while not self._stop.is_set():
            self._wake.clear()
            try:
                await asyncio.wait_for(self._wake.wait(), timeout=poll)
            except asyncio.TimeoutError:
                pass
            if self._stop.is_set():
                break
            try:
                note = self.store.get_note(self.note_id)
                snap = self.store.get_snapshot(self.note_id)
                if snap is None or note.version != snap.note_version:
                    result = self.recompute_now()
                    await self.hub.publish("snapshot", {"payload": result["snapshot"]})
            except Exception:
                logger.exception("worker recompute failed")

    def start(self) -> None:
        if self._task is None or self._task.done():
            self._stop.clear()
            self._task = asyncio.create_task(self._loop(), name="snapshot-worker")

    async def stop(self) -> None:
        self._stop.set()
        self._wake.set()
        if self._task:
            await self._task
            self._task = None
