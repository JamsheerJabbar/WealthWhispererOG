"""Deterministic aggregation of categorized transactions into a dashboard snapshot."""

from __future__ import annotations

from collections import defaultdict
from datetime import date, timedelta
from typing import Any

from .ports.clock import ClockPort, SystemClock


def _parse_date(s: str) -> date:
    return date.fromisoformat(s)


def _round2(n: float) -> float:
    return round(float(n), 2)


def filter_transactions(
    transactions: list[dict[str, Any]],
    *,
    date_from: str | None = None,
    date_to: str | None = None,
    category: str | None = None,
) -> list[dict[str, Any]]:
    out = []
    for t in transactions:
        if date_from and t["date"] < date_from:
            continue
        if date_to and t["date"] > date_to:
            continue
        if category and t.get("category") != category:
            continue
        out.append(t)
    return out


def compute_snapshot(
    transactions: list[dict[str, Any]],
    *,
    clock: ClockPort | None = None,
    currency: str = "INR",
    note_version: int = 0,
    parse_errors: list[dict[str, Any]] | None = None,
) -> dict[str, Any]:
    """
    Recompute derived figures:
    - totals (inflow, outflow, net)
    - category breakdown
    - last 7 / last 30 day spend
    - monthly surplus series
    """
    clock = clock or SystemClock()
    today = clock.today()
    d7 = (today - timedelta(days=6)).isoformat()
    d30 = (today - timedelta(days=29)).isoformat()
    today_s = today.isoformat()

    inflow = 0.0
    outflow = 0.0
    by_category: dict[str, float] = defaultdict(float)
    last7 = 0.0
    last30 = 0.0
    monthly: dict[str, dict[str, float]] = defaultdict(lambda: {"inflow": 0.0, "outflow": 0.0})

    for t in transactions:
        amt = float(t["amount"])
        direction = t["direction"]
        cat = t.get("category") or "uncategorized"
        month_key = t["date"][:7]

        if direction == "in":
            inflow += amt
            monthly[month_key]["inflow"] += amt
        else:
            outflow += amt
            by_category[cat] += amt
            monthly[month_key]["outflow"] += amt
            if d7 <= t["date"] <= today_s:
                last7 += amt
            if d30 <= t["date"] <= today_s:
                last30 += amt

    monthly_series = []
    for key in sorted(monthly.keys()):
        row = monthly[key]
        surplus = row["inflow"] - row["outflow"]
        monthly_series.append(
            {
                "month": key,
                "inflow": _round2(row["inflow"]),
                "outflow": _round2(row["outflow"]),
                "surplus": _round2(surplus),
            }
        )

    category_breakdown = [
        {"category": c, "amount": _round2(a)}
        for c, a in sorted(by_category.items(), key=lambda x: -x[1])
    ]

    return {
        "currency": currency,
        "note_version": note_version,
        "as_of": today_s,
        "totals": {
            "inflow": _round2(inflow),
            "outflow": _round2(outflow),
            "net": _round2(inflow - outflow),
            "transaction_count": len(transactions),
        },
        "last_7_day_spend": _round2(last7),
        "last_30_day_spend": _round2(last30),
        "category_breakdown": category_breakdown,
        "monthly_surplus": monthly_series,
        "transactions": transactions,
        "parse_errors": parse_errors or [],
        "windows": {"last_7_from": d7, "last_30_from": d30, "to": today_s},
    }


def drill_down(
    snapshot: dict[str, Any],
    *,
    figure: str,
    category: str | None = None,
    month: str | None = None,
) -> list[dict[str, Any]]:
    """
    Return underlying transactions for a dashboard figure.
    figure: inflow | outflow | last_7 | last_30 | category | month_surplus
    """
    txns = list(snapshot.get("transactions") or [])
    windows = snapshot.get("windows") or {}

    if figure == "inflow":
        return [t for t in txns if t["direction"] == "in"]
    if figure == "outflow":
        return [t for t in txns if t["direction"] == "out"]
    if figure == "last_7":
        d7 = windows.get("last_7_from", "")
        to = windows.get("to", "")
        return [t for t in txns if t["direction"] == "out" and d7 <= t["date"] <= to]
    if figure == "last_30":
        d30 = windows.get("last_30_from", "")
        to = windows.get("to", "")
        return [t for t in txns if t["direction"] == "out" and d30 <= t["date"] <= to]
    if figure == "category":
        if not category:
            return []
        return [t for t in txns if t["direction"] == "out" and t.get("category") == category]
    if figure == "month_surplus":
        if not month:
            return []
        return [t for t in txns if t["date"].startswith(month)]
    return []
