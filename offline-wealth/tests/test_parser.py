"""Tests for every parser input/output path."""

from datetime import date, datetime, timezone
from pathlib import Path

import pytest

from app.parser import parse_line, parse_note, transactions_from_parsed
from app.ports.clock import FixedClock

CLOCK = FixedClock(datetime(2026, 12, 10, 12, 0, 0, tzinfo=timezone.utc))
DEFAULT = date(2026, 12, 10)


@pytest.mark.parametrize(
    "raw,expect",
    [
        (
            "2026-12-10 -45.50 groceries lulu",
            dict(ok=True, amount=45.50, direction="out", merchant="lulu", explicit_tag=None),
        ),
        ("+5000 salary", dict(ok=True, amount=5000.0, direction="in", date="2026-12-10")),
        ("-12.5 coffee #food", dict(ok=True, explicit_tag="food", direction="out")),
        ("1200 #rent apartment", dict(ok=True, amount=1200.0, direction="out", explicit_tag="rent")),
        ("", dict(ok=True, skipped=True)),
        ("// comment", dict(ok=True, skipped=True)),
        ("# spaced comment", dict(ok=True, skipped=True)),
        ("not-an-amount", dict(ok=False)),
        ("0 groceries", dict(ok=False)),
        ("+0 salary", dict(ok=False)),
        ("#food", dict(ok=False)),
        ("2026-12-10 +100", dict(ok=True, description="income")),
    ],
)
def test_parse_line_cases(raw, expect):
    p = parse_line(raw, 1, default_date=DEFAULT)
    for k, v in expect.items():
        assert getattr(p, k) == v, (k, p)


def test_invalid_calendar_date():
    p = parse_line("2026-13-40 -10 x", 1, default_date=DEFAULT)
    assert not p.ok
    assert "invalid date" in (p.error or "")


def test_parse_note_from_fixture(fixtures_dir: Path):
    body = (fixtures_dir / "sample_note.txt").read_text()
    parsed = parse_note(body, clock=CLOCK)
    assert len(parsed) >= 8
    txs = transactions_from_parsed(parsed)
    assert any(t["direction"] == "in" for t in txs)
    assert any(t["amount"] == 45.50 for t in txs)
    errors = [p for p in parsed if not p.ok]
    assert errors, "fixture includes a bogus line"


def test_edge_fixture_mixed(fixtures_dir: Path):
    body = (fixtures_dir / "edge_lines.txt").read_text()
    parsed = parse_note(body, clock=CLOCK)
    skipped = [p for p in parsed if p.skipped]
    bad = [p for p in parsed if not p.ok]
    good = [p for p in parsed if p.ok and not p.skipped]
    assert skipped and bad and good


def test_merchant_guess_single_token():
    p = parse_line("-10 uber", 1, default_date=DEFAULT)
    assert p.merchant == "uber"


def test_transactions_from_parsed_skips_errors():
    parsed = parse_note("+10 ok\nbad\n-5 x", clock=CLOCK)
    txs = transactions_from_parsed(parsed)
    assert len(txs) == 2
