"""Port interfaces — seams for clock, categorizer/LLM, and storage."""

from .clock import ClockPort, FixedClock, SystemClock
from .llm import CategorizerPort, CategoryResult, LLMPort, NullLLMPort
from .store import NoteRecord, NoteStorePort, NoteVersion, SnapshotRecord

__all__ = [
    "ClockPort",
    "SystemClock",
    "FixedClock",
    "LLMPort",
    "NullLLMPort",
    "CategorizerPort",
    "CategoryResult",
    "NoteStorePort",
    "NoteRecord",
    "NoteVersion",
    "SnapshotRecord",
]