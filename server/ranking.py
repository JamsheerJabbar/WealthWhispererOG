"""
rank_funds(funds, asset_class, profile) — Screen 5, ported from
src/engine/ranking.js. Purely deterministic scoring, no model call: ranked on
a stated blend, not on past returns alone — past return only enters through
the risk-adjusted term, divided by the volatility that produced it.

Reworked to read funds.json's current schema (fundHouse/cap/riskAppetite/
minHorizonYears/lockInMonths/exitLoad/expenseRatio/history) — the schema
changed after the original JS port was written (returns.y5/volatility/
consistency/riskGrade/minSip no longer exist), which had silently broken
fund ranking. Return and volatility are now derived from the 5-year
`history` series; "consistency" is approximated as the share of those years
with a positive return (no per-period benchmark data exists to compare
against anymore); the old minSip affordability check is replaced with a
minHorizonYears-vs-profile-horizon fit check, since minSip no longer exists
but minHorizonYears does.
"""

import statistics
from typing import Optional

RISK_FREE = 6.5  # short-gilt proxy, used for the risk-adjusted term

WEIGHTS = [
    {"key": "riskAdjusted", "weight": 0.35},
    {"key": "consistency", "weight": 0.25},
    {"key": "cost", "weight": 0.20},
    {"key": "fit", "weight": 0.20},
]

RISK_ORDINAL = {"conservative": 1, "moderate": 2, "aggressive": 3}
TARGET_ORDINAL = {"Conservative": 1, "Moderate": 2, "Aggressive": 3}


def clamp01(n: float) -> float:
    return min(1, max(0, n))


def format_inr(n: float) -> str:
    """₹ with Indian digit grouping — e.g. 1200000 -> "₹12,00,000"."""
    n = round(n)
    sign = "-" if n < 0 else ""
    s = str(abs(n))
    if len(s) <= 3:
        grouped = s
    else:
        last3, rest = s[-3:], s[:-3]
        parts = []
        while len(rest) > 2:
            parts.insert(0, rest[-2:])
            rest = rest[:-2]
        if rest:
            parts.insert(0, rest)
        grouped = ",".join(parts) + "," + last3
    return f"{sign}₹{grouped}"


def normalise(values: list[float], invert: bool = False) -> list[float]:
    """Scales raw values to 0-1 against the min/max of the candidate set."""
    lo, hi = min(values), max(values)
    span = hi - lo
    out = []
    for v in values:
        if span == 0:
            out.append(0.5)
        else:
            n = (v - lo) / span
            out.append(1 - n if invert else n)
    return out


def score_fit(fund: dict, profile: dict) -> tuple[float, list[dict]]:
    """
    Fit is the only profile-dependent term. It is scored, and it also
    produces the check/cross match list the hover card shows.
    """
    profile = profile or {}
    horizon_years = profile.get("horizonYears") or 5
    horizon_months = horizon_years * 12
    target = TARGET_ORDINAL.get(profile.get("risk"), 2)
    checks = []

    # risk band alignment
    distance = abs(RISK_ORDINAL[fund["riskAppetite"]] - target)
    risk_score = clamp01(1 - distance / 2)
    checks.append({
        "ok": distance <= 1,
        "label": f"{fund['riskAppetite'].capitalize()} risk vs your {(profile.get('risk') or 'moderate').lower()} band",
        "weight": 0.4,
    })

    # lock-in must clear the horizon
    lock_in = fund["lockInMonths"]
    lock_ok = lock_in <= horizon_months
    lock_comfortable = lock_in == 0 or lock_in <= horizon_months * 0.5
    checks.append({
        "ok": lock_comfortable,
        "label": f"{lock_in // 12}-yr lock-in vs {horizon_years}-yr horizon" if lock_in else "No lock-in — exit any time",
        "weight": 0.25,
    })

    # suggested minimum holding horizon vs the user's actual horizon
    min_horizon_ok = fund["minHorizonYears"] <= horizon_years
    checks.append({
        "ok": min_horizon_ok,
        "label": f"Suggests a {fund['minHorizonYears']}-yr+ horizon vs your {horizon_years}-yr plan",
        "weight": 0.2,
    })

    # liquidity need
    liquidity_ok = lock_in == 0 if profile.get("liquidity") == "High" else True
    checks.append({
        "ok": liquidity_ok,
        "label": "Liquid enough for your access needs" if profile.get("liquidity") == "High" else "Suits a low day-to-day access need",
        "weight": 0.15,
    })

    score = (
        risk_score * 0.4
        + (1 if lock_comfortable else 0.4 if lock_ok else 0) * 0.25
        + (1 if min_horizon_ok else 0.3) * 0.2
        + (1 if liquidity_ok else 0.3) * 0.15
    )

    return clamp01(score), checks


def rank_funds(funds: list[dict], asset_class: str, profile: Optional[dict]) -> list[dict]:
    profile = profile or {}
    pool = [f for f in funds if f["assetClass"].lower() == (asset_class or "").lower()]
    if not pool:
        return []

    avg_return = [statistics.mean(f["history"]) for f in pool]
    volatility = [max(statistics.pstdev(f["history"]), 0.5) for f in pool]  # floor avoids div-by-~0 on flat history
    sharpe = [(avg_return[i] - RISK_FREE) / volatility[i] for i in range(len(pool))]
    n_risk_adj = normalise(sharpe)
    n_cost = normalise([f["expenseRatio"] for f in pool], invert=True)
    # raw share of the 5 tracked years that were positive — kept as its own
    # field (not just the normalised component) since explain.py/explain.js
    # quote it directly in the "why this fund" text
    consistency = [sum(1 for r in f["history"] if r > 0) / len(f["history"]) for f in pool]
    n_consistency = normalise(consistency)
    fits = [score_fit(f, profile) for f in pool]

    scored = []
    for i, fund in enumerate(pool):
        components = {
            "riskAdjusted": n_risk_adj[i],
            "consistency": n_consistency[i],
            "cost": n_cost[i],
            "fit": fits[i][0],
        }
        score = sum(components[w["key"]] * w["weight"] for w in WEIGHTS)
        scored.append({
            **fund,
            "score": round(score, 4),
            "avgReturn": round(avg_return[i], 2),
            "volatility": round(volatility[i], 2),
            "consistency": round(consistency[i], 2),
            "sharpe": round(sharpe[i], 2),
            "components": components,
            "matchChecks": fits[i][1],
        })

    scored.sort(key=lambda f: f["score"], reverse=True)
    return [{**f, "rank": i + 1} for i, f in enumerate(scored)]
