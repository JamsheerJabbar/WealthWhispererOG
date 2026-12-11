"""Aggregation and drill-down tests."""

from datetime import datetime, timezone

from app.aggregate import compute_snapshot, drill_down, filter_transactions
from app.ports.clock import FixedClock

CLOCK = FixedClock(datetime(2026, 12, 10, 12, 0, 0, tzinfo=timezone.utc))


def _txns():
    return [
        {"date": "2026-12-10", "amount": 5000, "direction": "in", "category": "income", "description": "salary"},
        {"date": "2026-12-10", "amount": 45.5, "direction": "out", "category": "groceries", "description": "lulu"},
        {"date": "2026-12-05", "amount": 100, "direction": "out", "category": "food", "description": "swiggy"},
        {"date": "2026-11-20", "amount": 200, "direction": "out", "category": "food", "description": "old"},
        {"date": "2026-11-01", "amount": 70000, "direction": "in", "category": "income", "description": "pay"},
    ]


def test_compute_snapshot_totals_and_windows():
    snap = compute_snapshot(_txns(), clock=CLOCK, currency="INR", note_version=3)
    assert snap["totals"]["inflow"] == 75000
    assert snap["totals"]["outflow"] == 345.5
    assert snap["totals"]["net"] == 75000 - 345.5
    assert snap["last_7_day_spend"] == 145.5  # 45.5 + 100 (Dec 5–10)
    assert snap["last_30_day_spend"] == 345.5
    assert snap["note_version"] == 3
    cats = {c["category"]: c["amount"] for c in snap["category_breakdown"]}
    assert cats["food"] == 300
    assert len(snap["monthly_surplus"]) == 2


def test_filter_transactions():
    filtered = filter_transactions(_txns(), date_from="2026-12-01", category="food")
    assert len(filtered) == 1
    assert filtered[0]["description"] == "swiggy"


def test_filter_empty_category_no_match():
    assert filter_transactions(_txns(), category="missing") == []


def test_drill_down_figures():
    snap = compute_snapshot(_txns(), clock=CLOCK)
    assert len(drill_down(snap, figure="inflow")) == 2
    assert len(drill_down(snap, figure="outflow")) == 3
    assert len(drill_down(snap, figure="last_7")) == 2
    assert len(drill_down(snap, figure="last_30")) == 3
    assert len(drill_down(snap, figure="category", category="food")) == 2
    assert len(drill_down(snap, figure="month_surplus", month="2026-11")) == 2
    assert drill_down(snap, figure="category") == []
    assert drill_down(snap, figure="unknown") == []


def test_empty_transactions():
    snap = compute_snapshot([], clock=CLOCK)
    assert snap["totals"]["transaction_count"] == 0
    assert snap["last_7_day_spend"] == 0
