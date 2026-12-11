"""Runtime configuration. All values are local; no network secrets."""

from __future__ import annotations

import os
from dataclasses import dataclass, field
from pathlib import Path


def _default_db_path() -> Path:
    override = os.environ.get("OFFLINE_WEALTH_DB")
    if override:
        return Path(override)
    return Path(__file__).resolve().parents[1] / "data" / "offline_wealth.sqlite3"


@dataclass
class Settings:
    currency: str = "INR"
    currency_symbol: str = "₹"
    default_note_id: str = "default"
    db_path: Path = field(default_factory=_default_db_path)
    worker_poll_ms: int = 150
    offline: bool = True  # always offline for this slice

    @classmethod
    def from_env(cls) -> "Settings":
        return cls(
            currency=os.environ.get("OFFLINE_WEALTH_CURRENCY", "INR"),
            currency_symbol=os.environ.get("OFFLINE_WEALTH_CURRENCY_SYMBOL", "₹"),
            default_note_id=os.environ.get("OFFLINE_WEALTH_NOTE_ID", "default"),
            db_path=_default_db_path(),
            worker_poll_ms=int(os.environ.get("OFFLINE_WEALTH_WORKER_POLL_MS", "150")),
            offline=os.environ.get("OFFLINE_WEALTH_OFFLINE", "1") not in ("0", "false", "False"),
        )


settings = Settings.from_env()