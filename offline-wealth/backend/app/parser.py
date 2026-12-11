"""
Tolerant notepad line parser.

Accepted examples:
  2026-12-10 -45.50 groceries lulu
  +5000 salary
  2026-12-01 1200 #rent apartment
  -12.5 coffee #food
  # this is a comment (ignored)
"""

from __future__ import annotations

import re
from dataclasses import asdict, dataclass
from datetime import date
from typing import Any

from .ports.clock import ClockPort, SystemClock

DATE_RE = re.compile(r"^(\d{4}-\d{2}-\d{2})\b")
AMOUNT_RE = re.compile(r"^([+-]?)(\d+(?:\.\d{1,2})?)\b")
TAG_RE = re.compile(r"(?:^|\s)#([A-Za-z][\w-]*)\b")
COMMENT_RE = re.compile(r"^\s*(//|;|--|#(?!\w)|#$)")


@dataclass
class ParsedLine:
    line_no: int
    raw: str
    ok: bool
    date: str | None = None
    amount: float | None = None
    direction: str | None = None  # "in" | "out"
    description: str | None = None
    merchant: str | None = None
    explicit_tag: str | None = None
    error: str | None = None
    skipped: bool = False

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


def _guess_merchant(description: str) -> str | None:
    tokens = [t for t in description.split() if not t.startswith("#")]
    if not tokens:
        return None
    # last token often is merchant (e.g. "groceries lulu")
    if len(tokens) >= 2:
        return tokens[-1].strip(",.")
    return tokens[0].strip(",.")


def parse_line(raw: str, line_no: int, *, default_date: date) -> ParsedLine:
    text = raw.strip()
    if not text:
        return ParsedLine(line_no=line_no, raw=raw, ok=True, skipped=True)

    # Full-line comments: // ; -- or "# ..." (hash + space). A lone #tag is not a comment.
    if COMMENT_RE.match(text):
        return ParsedLine(line_no=line_no, raw=raw, ok=True, skipped=True)

    rest = text
    txn_date = default_date.isoformat()
    m_date = DATE_RE.match(rest)
    if m_date:
        txn_date = m_date.group(1)
        try:
            date.fromisoformat(txn_date)
        except ValueError:
            return ParsedLine(
                line_no=line_no, raw=raw, ok=False, error=f"invalid date: {txn_date}"
            )
        rest = rest[m_date.end() :].lstrip()

    m_amt = AMOUNT_RE.match(rest)
    if not m_amt:
        return ParsedLine(line_no=line_no, raw=raw, ok=False, error="missing or invalid amount")

    sign, num = m_amt.group(1), m_amt.group(2)
    value = float(num)
    if value == 0:
        return ParsedLine(line_no=line_no, raw=raw, ok=False, error="amount must be non-zero")

    if sign == "+":
        direction = "in"
        amount = value
    elif sign == "-":
        direction = "out"
        amount = value
    else:
        # bare number defaults to outflow (spend)
        direction = "out"
        amount = value

    rest = rest[m_amt.end() :].lstrip()
    tags = TAG_RE.findall(rest)
    explicit_tag = tags[0].lower() if tags else None
    description = TAG_RE.sub(" ", rest)
    description = re.sub(r"\s+", " ", description).strip()
    if not description:
        description = explicit_tag or ("income" if direction == "in" else "expense")

    merchant = _guess_merchant(description)
    return ParsedLine(
        line_no=line_no,
        raw=raw,
        ok=True,
        date=txn_date,
        amount=amount,
        direction=direction,
        description=description,
        merchant=merchant,
        explicit_tag=explicit_tag,
    )


def parse_note(body: str, *, clock: ClockPort | None = None) -> list[ParsedLine]:
    clock = clock or SystemClock()
    default_date = clock.today()
    lines = body.splitlines() or [""]
    return [parse_line(line, i + 1, default_date=default_date) for i, line in enumerate(lines)]


def transactions_from_parsed(parsed: list[ParsedLine]) -> list[dict[str, Any]]:
    """Flatten successful non-skipped lines into transaction dicts (pre-category)."""
    out: list[dict[str, Any]] = []
    for p in parsed:
        if not p.ok or p.skipped:
            continue
        out.append(
            {
                "line_no": p.line_no,
                "date": p.date,
                "amount": p.amount,
                "direction": p.direction,
                "description": p.description,
                "merchant": p.merchant,
                "explicit_tag": p.explicit_tag,
                "raw": p.raw,
            }
        )
    return out
