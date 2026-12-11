"""SQLite note store with versioning and snapshot persistence."""

from __future__ import annotations

import json
import sqlite3
import threading
from pathlib import Path
from typing import Any

from .ports.clock import ClockPort, SystemClock
from .ports.store import NoteRecord, NoteStorePort, NoteVersion, SnapshotRecord

SCHEMA = """
CREATE TABLE IF NOT EXISTS notes (
  note_id TEXT PRIMARY KEY,
  body TEXT NOT NULL,
  version INTEGER NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS note_versions (
  note_id TEXT NOT NULL,
  version INTEGER NOT NULL,
  body TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (note_id, version)
);
CREATE TABLE IF NOT EXISTS snapshots (
  note_id TEXT PRIMARY KEY,
  note_version INTEGER NOT NULL,
  payload TEXT NOT NULL,
  computed_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS meta (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
"""


class SqliteNoteStore(NoteStorePort):
    def __init__(self, db_path: Path | str, *, clock: ClockPort | None = None) -> None:
        self.db_path = Path(db_path)
        self.clock = clock or SystemClock()
        self._lock = threading.RLock()
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        self._init_db()

    def _connect(self) -> sqlite3.Connection:
        conn = sqlite3.connect(str(self.db_path), check_same_thread=False)
        conn.row_factory = sqlite3.Row
        return conn

    def _init_db(self) -> None:
        with self._lock:
            conn = self._connect()
            try:
                conn.executescript(SCHEMA)
                conn.commit()
            finally:
                conn.close()

    def _now(self) -> str:
        return self.clock.now().isoformat()

    def get_note(self, note_id: str) -> NoteRecord:
        with self._lock:
            conn = self._connect()
            try:
                row = conn.execute(
                    "SELECT note_id, body, version, updated_at FROM notes WHERE note_id = ?",
                    (note_id,),
                ).fetchone()
                if row is None:
                    # lazy create empty note
                    now = self._now()
                    conn.execute(
                        "INSERT INTO notes (note_id, body, version, updated_at) VALUES (?, '', 0, ?)",
                        (note_id, now),
                    )
                    conn.execute(
                        "INSERT INTO note_versions (note_id, version, body, created_at) VALUES (?, 0, '', ?)",
                        (note_id, now),
                    )
                    conn.commit()
                    return NoteRecord(note_id=note_id, body="", version=0, updated_at=now)
                return NoteRecord(
                    note_id=row["note_id"],
                    body=row["body"],
                    version=row["version"],
                    updated_at=row["updated_at"],
                )
            finally:
                conn.close()

    def put_note(self, note_id: str, body: str) -> NoteRecord:
        with self._lock:
            current = self.get_note(note_id)
            if current.body == body:
                return current
            new_version = current.version + 1
            now = self._now()
            conn = self._connect()
            try:
                conn.execute(
                    "UPDATE notes SET body = ?, version = ?, updated_at = ? WHERE note_id = ?",
                    (body, new_version, now, note_id),
                )
                conn.execute(
                    "INSERT INTO note_versions (note_id, version, body, created_at) VALUES (?, ?, ?, ?)",
                    (note_id, new_version, body, now),
                )
                conn.commit()
            finally:
                conn.close()
            return NoteRecord(note_id=note_id, body=body, version=new_version, updated_at=now)

    def list_versions(self, note_id: str) -> list[NoteVersion]:
        with self._lock:
            self.get_note(note_id)
            conn = self._connect()
            try:
                rows = conn.execute(
                    "SELECT version, body, created_at FROM note_versions WHERE note_id = ? ORDER BY version",
                    (note_id,),
                ).fetchall()
                return [
                    NoteVersion(version=r["version"], body=r["body"], created_at=r["created_at"])
                    for r in rows
                ]
            finally:
                conn.close()

    def get_snapshot(self, note_id: str) -> SnapshotRecord | None:
        with self._lock:
            conn = self._connect()
            try:
                row = conn.execute(
                    "SELECT note_id, note_version, payload, computed_at FROM snapshots WHERE note_id = ?",
                    (note_id,),
                ).fetchone()
                if row is None:
                    return None
                return SnapshotRecord(
                    note_id=row["note_id"],
                    note_version=row["note_version"],
                    payload=json.loads(row["payload"]),
                    computed_at=row["computed_at"],
                )
            finally:
                conn.close()

    def put_snapshot(
        self, note_id: str, note_version: int, payload: dict[str, Any], computed_at: str
    ) -> SnapshotRecord:
        with self._lock:
            conn = self._connect()
            try:
                conn.execute(
                    """
                    INSERT INTO snapshots (note_id, note_version, payload, computed_at)
                    VALUES (?, ?, ?, ?)
                    ON CONFLICT(note_id) DO UPDATE SET
                      note_version = excluded.note_version,
                      payload = excluded.payload,
                      computed_at = excluded.computed_at
                    """,
                    (note_id, note_version, json.dumps(payload), computed_at),
                )
                conn.commit()
            finally:
                conn.close()
            return SnapshotRecord(
                note_id=note_id,
                note_version=note_version,
                payload=payload,
                computed_at=computed_at,
            )

    def get_meta(self, key: str) -> str | None:
        with self._lock:
            conn = self._connect()
            try:
                row = conn.execute("SELECT value FROM meta WHERE key = ?", (key,)).fetchone()
                return None if row is None else row["value"]
            finally:
                conn.close()

    def set_meta(self, key: str, value: str) -> None:
        with self._lock:
            conn = self._connect()
            try:
                conn.execute(
                    "INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
                    (key, value),
                )
                conn.commit()
            finally:
                conn.close()
