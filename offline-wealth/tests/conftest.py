"""Shared pytest fixtures for offline-wealth."""

from __future__ import annotations

import sys
from datetime import datetime, timezone
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

ROOT = Path(__file__).resolve().parents[1]
BACKEND = ROOT / "backend"
if str(BACKEND) not in sys.path:
    sys.path.insert(0, str(BACKEND))

from app.categorizer import RuleCategorizer  # noqa: E402
from app.config import Settings  # noqa: E402
from app.events import EventHub  # noqa: E402
from app.main import app, configure_app  # noqa: E402
from app.ports.clock import FixedClock  # noqa: E402
from app.store import SqliteNoteStore  # noqa: E402
from app.worker import SnapshotWorker  # noqa: E402

DATA = Path(__file__).parent / "data"


@pytest.fixture
def fixed_clock():
    return FixedClock(datetime(2026, 12, 10, 12, 0, 0, tzinfo=timezone.utc))


@pytest.fixture
def tmp_db(tmp_path):
    return tmp_path / "test.sqlite3"


@pytest.fixture
def store(tmp_db, fixed_clock):
    return SqliteNoteStore(tmp_db, clock=fixed_clock)


@pytest.fixture
def categorizer():
    return RuleCategorizer()


@pytest.fixture
def settings(tmp_db):
    return Settings(currency="INR", db_path=tmp_db, worker_poll_ms=50)


@pytest.fixture
def hub():
    return EventHub()


@pytest.fixture
def worker(store, categorizer, fixed_clock, settings, hub):
    return SnapshotWorker(store, categorizer, fixed_clock, settings, hub)


@pytest.fixture
def client(tmp_db, fixed_clock, settings):
    configure_app(
        settings=settings,
        clock=fixed_clock,
        store=SqliteNoteStore(tmp_db, clock=fixed_clock),
        categorizer=RuleCategorizer(),
        hub=EventHub(),
        start_worker=False,
    )
    with TestClient(app) as c:
        yield c


@pytest.fixture
def fixtures_dir():
    return DATA
