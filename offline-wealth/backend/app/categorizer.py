"""
Rule-based categorizer behind CategorizerPort / LLMPort.

Priority:
1. explicit #tag on the line
2. user override (keyword or merchant, case-insensitive)
3. merchant memory (last assigned category for that merchant)
4. keyword / regex rule tables
5. uncategorized fallback
"""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from typing import Any

from .ports.llm import CategorizerPort, CategoryResult, LLMPort

# Default keyword → category (substring match, case-insensitive)
DEFAULT_KEYWORDS: list[tuple[str, str]] = [
    ("salary", "income"),
    ("payroll", "income"),
    ("wage", "income"),
    ("bonus", "income"),
    ("interest", "income"),
    ("refund", "income"),
    ("grocery", "groceries"),
    ("groceries", "groceries"),
    ("lulu", "groceries"),
    ("carrefour", "groceries"),
    ("bigbasket", "groceries"),
    ("dmart", "groceries"),
    ("swiggy", "food"),
    ("zomato", "food"),
    ("restaurant", "food"),
    ("cafe", "food"),
    ("coffee", "food"),
    ("uber", "transport"),
    ("ola", "transport"),
    ("metro", "transport"),
    ("petrol", "transport"),
    ("fuel", "transport"),
    ("parking", "transport"),
    ("rent", "housing"),
    ("apartment", "housing"),
    ("electricity", "utilities"),
    ("water bill", "utilities"),
    ("internet", "utilities"),
    ("wifi", "utilities"),
    ("phone", "utilities"),
    ("airtel", "utilities"),
    ("jio", "utilities"),
    ("netflix", "subscriptions"),
    ("spotify", "subscriptions"),
    ("prime", "subscriptions"),
    ("gym", "health"),
    ("pharmacy", "health"),
    ("hospital", "health"),
    ("doctor", "health"),
    ("amazon", "shopping"),
    ("flipkart", "shopping"),
    ("myntra", "shopping"),
    ("movie", "entertainment"),
    ("cinema", "entertainment"),
    ("school", "education"),
    ("tuition", "education"),
    ("course", "education"),
]

DEFAULT_REGEX: list[tuple[str, str]] = [
    (r"\bupi\b", "transfers"),
    (r"\batm\b", "cash"),
    (r"\bemi\b", "debt"),
    (r"\bloan\b", "debt"),
]


@dataclass
class RuleCategorizer(CategorizerPort):
    keywords: list[tuple[str, str]] = field(default_factory=lambda: list(DEFAULT_KEYWORDS))
    regex_rules: list[tuple[re.Pattern[str], str]] = field(default_factory=list)
    overrides: dict[str, str] = field(default_factory=dict)
    merchant_memory: dict[str, str] = field(default_factory=dict)

    def __post_init__(self) -> None:
        if not self.regex_rules:
            self.regex_rules = [(re.compile(p, re.I), c) for p, c in DEFAULT_REGEX]

    def categorize(
        self,
        description: str,
        *,
        merchant: str | None = None,
        explicit_tag: str | None = None,
    ) -> CategoryResult:
        if explicit_tag:
            return CategoryResult(
                category=explicit_tag.lower(),
                confidence=1.0,
                source="tag",
                reason=f"explicit #{explicit_tag}",
            )

        desc = (description or "").strip()
        merch = (merchant or "").strip()
        hay = f"{desc} {merch}".lower()

        for key, cat in self.overrides.items():
            if key.lower() in hay or (merch and key.lower() == merch.lower()):
                return CategoryResult(
                    category=cat,
                    confidence=0.95,
                    source="override",
                    reason=f"user override '{key}' → {cat}",
                )

        if merch and merch.lower() in self.merchant_memory:
            cat = self.merchant_memory[merch.lower()]
            return CategoryResult(
                category=cat,
                confidence=0.85,
                source="merchant_memory",
                reason=f"remembered merchant '{merch}'",
            )

        for kw, cat in self.keywords:
            if kw.lower() in hay:
                return CategoryResult(
                    category=cat,
                    confidence=0.75,
                    source="rule",
                    reason=f"keyword '{kw}'",
                )

        for pattern, cat in self.regex_rules:
            if pattern.search(hay):
                return CategoryResult(
                    category=cat,
                    confidence=0.7,
                    source="rule",
                    reason=f"regex {pattern.pattern}",
                )

        return CategoryResult(
            category="uncategorized",
            confidence=0.0,
            source="fallback",
            reason="no rule matched",
        )

    def remember_merchant(self, merchant: str, category: str) -> None:
        if merchant and category:
            self.merchant_memory[merchant.lower()] = category

    def set_override(self, key: str, category: str) -> None:
        self.overrides[key.lower()] = category

    def clear_override(self, key: str) -> None:
        self.overrides.pop(key.lower(), None)

    def list_overrides(self) -> dict[str, str]:
        return dict(self.overrides)

    def export_state(self) -> dict[str, Any]:
        return {
            "overrides": dict(self.overrides),
            "merchant_memory": dict(self.merchant_memory),
        }

    def import_state(self, state: dict[str, Any]) -> None:
        self.overrides = {k.lower(): v for k, v in (state.get("overrides") or {}).items()}
        self.merchant_memory = {
            k.lower(): v for k, v in (state.get("merchant_memory") or {}).items()
        }


class RuleLLMPort(LLMPort):
    """LLMPort adapter that routes categorize observations to RuleCategorizer."""

    def __init__(self, categorizer: RuleCategorizer | None = None) -> None:
        self.categorizer = categorizer or RuleCategorizer()

    def decide(self, agent_id: str, observation: dict[str, Any]) -> dict[str, Any]:
        if agent_id in ("categorizer", "transaction_categorizer"):
            result = self.categorizer.categorize(
                observation.get("description", ""),
                merchant=observation.get("merchant"),
                explicit_tag=observation.get("explicit_tag"),
            )
            return {
                "action": "categorize",
                "category": result.category,
                "confidence": result.confidence,
                "source": result.source,
                "reason": result.reason,
            }
        return {"action": "finalize", "agent_id": agent_id, "result": {}}
