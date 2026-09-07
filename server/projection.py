"""
Projection maths, ported from src/engine/projection.js. Standard SIP future
value — used by the allocation agent's final step to estimate time-to-goal
and expected growth for the recommended plan.
"""

import math
from typing import Optional


def sip_future_value(monthly: float, years: float, annual_rate_pct: float, lump_sum: float = 0) -> float:
    """Future value of a monthly contribution stream at an annual rate."""
    months = round(years * 12)
    r = annual_rate_pct / 100 / 12
    if r == 0:
        return monthly * months + lump_sum
    contributions = monthly * ((math.pow(1 + r, months) - 1) / r) * (1 + r)
    growth_on_lump_sum = lump_sum * math.pow(1 + r, months)
    return contributions + growth_on_lump_sum


def months_to_target(monthly: float, target: float, annual_rate_pct: float, lump_sum: float = 0) -> Optional[int]:
    """Months of contributions needed to reach a target. None if unreachable within 60 years."""
    for m in range(1, 12 * 60 + 1):
        if sip_future_value(monthly, m / 12, annual_rate_pct, lump_sum) >= target:
            return m
    return None


def project_plan(monthly: float, years: float, expected_return: float, target: Optional[float] = None, lump_sum: float = 0) -> dict:
    """Projects a plan across pessimistic/expected/optimistic scenarios."""
    spread = 2 + (expected_return - 7) * 0.45  # pp either side of expected
    scenarios = []
    for key, label, rate in [
        ("low", "Weak markets", max(2, expected_return - spread)),
        ("base", "Expected", expected_return),
        ("high", "Strong markets", expected_return + spread),
    ]:
        scenarios.append({
            "key": key,
            "label": label,
            "rate": round(rate, 2),
            "value": round(sip_future_value(monthly, years, rate, lump_sum)),
        })

    invested = round(monthly * years * 12 + lump_sum)
    base = next(s for s in scenarios if s["key"] == "base")

    goal = None
    if target:
        months = months_to_target(monthly, target, expected_return, lump_sum)
        shortfall = target - base["value"]
        goal = {
            "target": target,
            "months": months,
            "years": round(months / 12, 1) if months else None,
            "reachable": months is not None and months <= years * 12,
            "shortfall": round(max(0, shortfall)),
            "coverage": base["value"] / target,
            "requiredMonthly": math.ceil((monthly * target) / base["value"] / 100) * 100 if shortfall > 0 else monthly,
        }

    return {"scenarios": scenarios, "invested": invested, "base": base, "goal": goal, "spread": round(spread, 1)}
