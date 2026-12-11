"""
LLMPort / CategorizerPort — seams where the original MyWealth used Claude.

This slice ships only deterministic rule policies. Later screens can plug in
other implementations without changing call sites.
"""

from __future__ import annotations

from abc import ABC, abstractmethod
from dataclasses import dataclass
from typing import Any


@dataclass(frozen=True)
class CategoryResult:
    category: str
    confidence: float
    source: str  # "tag" | "override" | "merchant_memory" | "rule" | "fallback"
    reason: str = ""


class CategorizerPort(ABC):
    @abstractmethod
    def categorize(
        self,
        description: str,
        *,
        merchant: str | None = None,
        explicit_tag: str | None = None,
    ) -> CategoryResult:
        ...

    def remember_merchant(self, merchant: str, category: str) -> None:
        """Optional merchant memory; default no-op."""

    def set_override(self, key: str, category: str) -> None:
        """User override for a keyword or merchant; default no-op."""

    def clear_override(self, key: str) -> None:
        """Remove a user override; default no-op."""

    def list_overrides(self) -> dict[str, str]:
        return {}


class LLMPort(ABC):
    """
    Generic decision port mirroring the original Anthropic seam.
    For this slice, categorize is the only used capability.
    """

    @abstractmethod
    def decide(self, agent_id: str, observation: dict[str, Any]) -> dict[str, Any]:
        """Return a structured decision. Never calls a remote model."""


class NullLLMPort(LLMPort):
    """Deterministic stub — returns empty finalize for unused agent paths."""

    def decide(self, agent_id: str, observation: dict[str, Any]) -> dict[str, Any]:
        return {"action": "finalize", "agent_id": agent_id, "result": {}}