"""Note store port — versioned notes and computed snapshots."""

from __future__ import annotations

from abc import ABC, abstractmethod
from dataclasses import dataclass
from typing import Any


@dataclass
class NoteVersion:
    version: int
    body: str
    created_at: str


@dataclass
class NoteRecord:
    note_id: str
    body: str
    version: int
    updated_at: str


@dataclass
class SnapshotRecord:
    note_id: str
    note_version: int
    payload: dict[str, Any]
    computed_at: str


class NoteStorePort(ABC):
    @abstractmethod
    def get_note(self, note_id: str) -> NoteRecord:
        ...

    @abstractmethod
    def put_note(self, note_id: str, body: str) -> NoteRecord:
        ...

    @abstractmethod
    def list_versions(self, note_id: str) -> list[NoteVersion]:
        ...

    @abstractmethod
    def get_snapshot(self, note_id: str) -> SnapshotRecord | None:
        ...

    @abstractmethod
    def put_snapshot(
        self, note_id: str, note_version: int, payload: dict[str, Any], computed_at: str
    ) -> SnapshotRecord:
        ...

    @abstractmethod
    def get_meta(self, key: str) -> str | None:
        ...

    @abstractmethod
    def set_meta(self, key: str, value: str) -> None:
        ...
