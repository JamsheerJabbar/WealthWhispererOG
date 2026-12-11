"""Categorizer interface — keyword/rule matching for transaction categories."""

from __future__ import annotations

from abc import ABC, abstractmethod
from dataclasses import dataclass


@dataclass(frozen=True)
class CategoryResult:
    category: str
    confidence: float
    source: str  # "tag" | "override" | "merchant_override" | "rule" | "fallback"
    reason: str = ""


class Categorizer(ABC):
    """Assign a category to a transaction description using local rules."""

    @abstractmethod
    def categorize(
        self,
        description: str,
        *,
        merchant: str | None = None,
        explicit_tag: str | None = None,
    ) -> CategoryResult:
        ...

    def set_merchant_override(self, merchant: str, category: str) -> None:
        """Save a merchant → category entry in the overrides table; default no-op."""

    def set_override(self, key: str, category: str) -> None:
        """User override for a keyword or merchant; default no-op."""

    def clear_override(self, key: str) -> None:
        """Remove a user override; default no-op."""

    def list_overrides(self) -> dict[str, str]:
        return {}

    def list_merchant_overrides(self) -> dict[str, str]:
        return {}
