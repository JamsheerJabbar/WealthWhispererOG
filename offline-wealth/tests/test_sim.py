"""Simulation generator + clock tests."""

from datetime import datetime, timezone

from app.ports.clock import FixedClock
from app.sim import generate_ledger, sample_small_note


def test_fixed_clock_tick():
    clock = FixedClock(datetime(2026, 12, 10, tzinfo=timezone.utc))
    clock.tick(days=1)
    assert clock.today().isoformat() == "2026-12-11"


def test_generate_ledger_deterministic():
    clock = FixedClock(datetime(2026, 12, 10, tzinfo=timezone.utc))
    a = generate_ledger(seed=42, days=30, persona="young_saver", clock=clock)
    b = generate_ledger(seed=42, days=30, persona="young_saver", clock=clock)
    assert a == b
    assert "salary" in a
    assert "rent" in a


def test_generate_different_seeds_differ():
    clock = FixedClock(datetime(2026, 12, 10, tzinfo=timezone.utc))
    a = generate_ledger(seed=1, days=20, persona="family", clock=clock)
    b = generate_ledger(seed=2, days=20, persona="family", clock=clock)
    assert a != b


def test_sample_small_note():
    text = sample_small_note(FixedClock())
    assert "+5000" in text
    assert "groceries" in text
