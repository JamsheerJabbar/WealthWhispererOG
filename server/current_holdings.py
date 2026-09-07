"""
Breaks an imported PortfolioOverview's holdings down into the four buckets
the allocation agent reasons over: mutual fund / direct stock / debt / gold.
Percentages of current value, since that's what actually sits in the
portfolio today (not cost basis).
"""

from typing import Optional


def compute_current_allocation(portfolio: Optional[dict]) -> dict:
    """
    Returns {mutualFund, stock, debt, gold} percentages (0-100, summing to
    ~100 when there's a portfolio) plus the total current value. No
    portfolio, or one with no holdings, returns all-zero with total 0 — a
    clean-slate start, which the allocation agent's blending step treats
    accordingly (nothing to weight toward).
    """
    if not portfolio or not portfolio.get("holdings"):
        return {"mutualFund": 0.0, "stock": 0.0, "debt": 0.0, "gold": 0.0, "total": 0}

    totals = {"mutualFund": 0.0, "stock": 0.0, "debt": 0.0, "gold": 0.0}
    for h in portfolio["holdings"]:
        value = h.get("current", 0)
        asset_class = h.get("assetClass")
        if asset_class == "equity":
            bucket = "stock" if h.get("holdingType") == "stock" else "mutualFund"
        elif asset_class == "debt":
            bucket = "debt"
        elif asset_class == "gold":
            bucket = "gold"
        else:
            continue
        totals[bucket] += value

    total = sum(totals.values())
    if total == 0:
        return {**totals, "total": 0}
    return {**{k: round(v / total * 100, 1) for k, v in totals.items()}, "total": round(total)}
