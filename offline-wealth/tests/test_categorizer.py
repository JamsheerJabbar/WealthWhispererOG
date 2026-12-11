"""Tests for categorizer + LLMPort seam."""

import pytest

from app.categorizer import RuleCategorizer, RuleLLMPort
from app.ports.llm import NullLLMPort


@pytest.mark.parametrize(
    "desc,merchant,tag,category,source",
    [
        ("groceries lulu", "lulu", None, "groceries", "rule"),
        ("mystery shop", None, "shopping", "shopping", "tag"),
        ("unknown widget", None, None, "uncategorized", "fallback"),
        ("SALARY credit", None, None, "income", "rule"),
        ("UPI transfer friend", None, None, "transfers", "rule"),
        ("atm withdrawal", None, None, "cash", "rule"),
    ],
)
def test_categorize_matrix(desc, merchant, tag, category, source):
    cat = RuleCategorizer()
    r = cat.categorize(desc, merchant=merchant, explicit_tag=tag)
    assert r.category == category
    assert r.source == source
    assert 0.0 <= r.confidence <= 1.0


def test_user_override_beats_keyword():
    cat = RuleCategorizer()
    cat.set_override("lulu", "household")
    r = cat.categorize("groceries lulu", merchant="lulu")
    assert r.category == "household"
    assert r.source == "override"


def test_merchant_memory():
    cat = RuleCategorizer()
    cat.remember_merchant("Acme", "shopping")
    r = cat.categorize("odd purchase", merchant="Acme")
    assert r.category == "shopping"
    assert r.source == "merchant_memory"


def test_clear_override():
    cat = RuleCategorizer()
    cat.set_override("coffee", "treats")
    cat.clear_override("coffee")
    assert "coffee" not in cat.list_overrides()
    r = cat.categorize("coffee cafe")
    assert r.category == "food"


def test_export_import_state():
    cat = RuleCategorizer()
    cat.set_override("x", "y")
    cat.remember_merchant("m", "z")
    state = cat.export_state()
    other = RuleCategorizer()
    other.import_state(state)
    assert other.list_overrides()["x"] == "y"
    assert other.merchant_memory["m"] == "z"


def test_llm_port_categorize():
    port = RuleLLMPort()
    decision = port.decide(
        "categorizer",
        {"description": "netflix monthly", "merchant": "netflix"},
    )
    assert decision["action"] == "categorize"
    assert decision["category"] == "subscriptions"


def test_llm_port_unknown_agent_finalizes():
    port = RuleLLMPort()
    assert port.decide("feasibility", {})["action"] == "finalize"


def test_null_llm_port():
    assert NullLLMPort().decide("x", {})["action"] == "finalize"


def test_tag_priority_over_override():
    cat = RuleCategorizer()
    cat.set_override("coffee", "treats")
    r = cat.categorize("coffee", explicit_tag="food")
    assert r.source == "tag"
    assert r.category == "food"
