"""
Stock universe loading — mirrors portfolio_data.py's load_funds(), but for
individual equities. Reads src/data/stocks.json, the same wrapped
{"_meta": ..., "stocks": [...]} shape funds.json and portfolios.json use.
"""

import json
from pathlib import Path
from typing import Optional

_DATA_DIR = Path(__file__).parent.parent / "src" / "data"


def _load_json(filename: str) -> dict:
    with open(_DATA_DIR / filename, "r", encoding="utf-8") as f:
        return json.load(f)


def load_stocks() -> list[dict]:
    return _load_json("stocks.json")["stocks"]


def get_stock(symbol: str) -> Optional[dict]:
    return next((s for s in load_stocks() if s["symbol"].upper() == symbol.upper()), None)
