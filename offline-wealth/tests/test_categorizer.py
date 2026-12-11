"""Tests for the rule-based categorizer."""

import pytest

from app.categorizer import RuleCategorizer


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


def test_merchant_override_table():
    cat = RuleCategorizer()
    cat.set_merchant_override("Acme", "shopping")
    r = cat.categorize("odd purchase", merchant="Acme")
    assert r.category == "shopping"
    assert r.source == "merchant_override"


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
    cat.set_merchant_override("m", "z")
    state = cat.export_state()
    other = RuleCategorizer()
    other.import_state(state)
    assert other.list_overrides()["x"] == "y"
    assert other.list_merchant_overrides()["m"] == "z"


def test_categorize_returns_fields():
    cat = RuleCategorizer()
    result = cat.categorize("netflix monthly", merchant="netflix")
    assert result.category == "subscriptions"
    assert result.source == "rule"
    assert result.reason


def test_tag_priority_over_override():
    cat = RuleCategorizer()
    cat.set_override("coffee", "treats")
    r = cat.categorize("coffee", explicit_tag="food")
    assert r.source == "tag"
    assert r.category == "food"
