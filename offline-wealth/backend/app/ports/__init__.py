"""Port interfaces — clock, categorizer, and storage."""

from .categorizer import Categorizer, CategoryResult
from .clock import ClockPort, FixedClock, SystemClock
from .store import NoteRecord, NoteStorePort, NoteVersion, SnapshotRecord

__all__ = [
    "ClockPort",
    "SystemClock",
    "FixedClock",
    "Categorizer",
    "CategoryResult",
    "NoteStorePort",
    "NoteRecord",
    "NoteVersion",
    "SnapshotRecord",
]
