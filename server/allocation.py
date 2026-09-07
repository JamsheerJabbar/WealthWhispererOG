"""
compute_allocation(risk, horizon_years, max_horizon_years) — Screen 4, ported
from src/engine/allocation.js. A lookup table, deliberately: the split a user
is shown has to be stable and explainable, not something handed to a model.

max_horizon_years is new: the most years the user says they can actually stay
committed for, which may be less than horizon_years (their goal horizon). The
bucket lookup uses whichever is smaller — the allocation should never assume
a longer runway than the user is actually willing to commit to, even if the
goal itself is further out.
"""

from typing import Optional

# risk band -> horizon bucket -> { equity, debt, gold }
TABLE = {
    "Conservative": {
        "short": {"equity": 15, "debt": 75, "gold": 10},
        "medium": {"equity": 25, "debt": 65, "gold": 10},
        "long": {"equity": 40, "debt": 50, "gold": 10},
    },
    "Moderate": {
        "short": {"equity": 30, "debt": 60, "gold": 10},
        "medium": {"equity": 55, "debt": 35, "gold": 10},
        "long": {"equity": 70, "debt": 22, "gold": 8},
    },
    "Aggressive": {
        "short": {"equity": 45, "debt": 45, "gold": 10},
        "medium": {"equity": 70, "debt": 22, "gold": 8},
        "long": {"equity": 85, "debt": 10, "gold": 5},
    },
}

RISK_BANDS = list(TABLE.keys())

BUCKET_LABEL = {"short": "short (≤3 yrs)", "medium": "medium (4–7 yrs)", "long": "long (8+ yrs)"}

RATIONALE = {
    "equity": (
        "Equity is the growth engine, but it needs time to recover from drawdowns. Its share rises with your "
        "horizon and your tolerance for volatility."
    ),
    "debt": (
        "Debt is the stabiliser. It caps how far the portfolio can fall in a bad year, which matters most when "
        "the money is needed soon."
    ),
    "gold": (
        "Gold is a small diversifier. It tends to move independently of equity, so a slice of it softens "
        "equity-led drawdowns."
    ),
}

# Expected long-run return per sleeve, used by the projection engine.
SLEEVE_RETURNS = {"equity": 12.0, "debt": 7.0, "gold": 9.0}


def horizon_bucket(years: float) -> str:
    if years <= 3:
        return "short"
    if years <= 7:
        return "medium"
    return "long"


def compute_allocation(risk: str, horizon_years: float, max_horizon_years: Optional[float] = None) -> dict:
    band = risk if risk in TABLE else "Moderate"

    capped = max_horizon_years is not None and max_horizon_years < horizon_years
    effective_horizon = min(horizon_years, max_horizon_years) if capped else horizon_years

    bucket = horizon_bucket(effective_horizon)
    split = TABLE[band][bucket]

    sleeves = [
        {"key": "equity", "label": "Equity", "pct": split["equity"]},
        {"key": "debt", "label": "Debt", "pct": split["debt"]},
        {"key": "gold", "label": "Gold", "pct": split["gold"]},
    ]
    sleeves = [{**s, "rationale": RATIONALE[s["key"]]} for s in sleeves if s["pct"] > 0]

    # blended expected return for this mix
    expected_return = sum((s["pct"] / 100) * SLEEVE_RETURNS[s["key"]] for s in sleeves)

    basis = f'Allocation table · risk band "{band}" × horizon {BUCKET_LABEL[bucket]}'
    if capped:
        # :g drops a trailing ".0" for whole-number years (Pydantic coerces the
        # incoming value to float even when the client sent a plain integer).
        basis += f" — capped by your {max_horizon_years:g}-year max commitment"

    return {
        "risk": band,
        "horizonYears": horizon_years,
        "maxHorizonYears": max_horizon_years,
        "cappedByMaxHorizon": capped,
        "bucket": bucket,
        "bucketLabel": BUCKET_LABEL[bucket],
        "sleeves": sleeves,
        "expectedReturn": round(expected_return, 2),
        "basis": basis,
    }
