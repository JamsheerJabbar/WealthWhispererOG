"""In-process SSE fan-out hub for snapshot updates."""

from __future__ import annotations

import asyncio
import json
from typing import Any


class EventHub:
    def __init__(self) -> None:
        self._subscribers: list[asyncio.Queue[str]] = []
        self._lock = asyncio.Lock()
        self.last_event: dict[str, Any] | None = None

    async def subscribe(self) -> asyncio.Queue[str]:
        q: asyncio.Queue[str] = asyncio.Queue(maxsize=32)
        async with self._lock:
            self._subscribers.append(q)
        return q

    async def unsubscribe(self, q: asyncio.Queue[str]) -> None:
        async with self._lock:
            if q in self._subscribers:
                self._subscribers.remove(q)

    async def publish(self, event_type: str, data: dict[str, Any]) -> None:
        payload = {"type": event_type, **data}
        self.last_event = payload
        message = json.dumps(payload)
        async with self._lock:
            dead: list[asyncio.Queue[str]] = []
            for q in self._subscribers:
                try:
                    q.put_nowait(message)
                except asyncio.QueueFull:
                    # drop oldest then push
                    try:
                        q.get_nowait()
                        q.put_nowait(message)
                    except Exception:
                        dead.append(q)
            for q in dead:
                self._subscribers.remove(q)

    def subscriber_count(self) -> int:
        return len(self._subscribers)


# Shared hub instance for the app process
hub = EventHub()
