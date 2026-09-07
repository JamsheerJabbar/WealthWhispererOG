"""
Portfolio import + fund universe loading, ported from src/engine/import.ts.
Reads the same JSON files the frontend owns (src/data/funds.json,
src/data/portfolios.json) — both wrapped as {"_meta": ..., "<key>": [...]}.
"""

import json
import random
from pathlib import Path
from typing import Optional

_DATA_DIR = Path(__file__).parent.parent / "src" / "data"


def _load_json(filename: str) -> dict:
    with open(_DATA_DIR / filename, "r", encoding="utf-8") as f:
        return json.load(f)


def load_funds() -> list[dict]:
    return _load_json("funds.json")["funds"]


def _load_all_portfolios() -> list[dict]:
    return _load_json("portfolios.json")["portfolios"]


def import_portfolio(portfolio_id: Optional[str] = None) -> dict:
    """
    Dummy portfolio-import API. Simulates the consent-gated fetch: returns a
    single overview by id, or — with no id, which is how Screen 3 calls this
    today — a random one, standing in for "whichever account the consent
    grant actually covers" until the real broker/AMC integration lands
    behind this same signature.
    """
    all_portfolios = _load_all_portfolios()
    found = (
        next((p for p in all_portfolios if p["portfolioId"] == portfolio_id), None)
        if portfolio_id
        else (random.choice(all_portfolios) if all_portfolios else None)
    )
    if found is None:
        raise ValueError(f"portfolio {portfolio_id} not found")
    return found


def list_portfolios() -> list[dict]:
    """The available mock portfolios (for the demo picker)."""
    return [{"portfolioId": p["portfolioId"], "label": p["label"]} for p in _load_all_portfolios()]
