"""Injectable clock for deterministic simulation and tests."""

from __future__ import annotations

from abc import ABC, abstractmethod
from datetime import date, datetime, timezone


class ClockPort(ABC):
    @abstractmethod
    def now(self) -> datetime:
        """Current instant (timezone-aware UTC preferred)."""

    def today(self) -> date:
        return self.now().date()


class SystemClock(ClockPort):
    def now(self) -> datetime:
        return datetime.now(timezone.utc)


class FixedClock(ClockPort):
    """Injectable clock — advance with set() or tick() for sims."""

    def __init__(self, instant: datetime | None = None) -> None:
        if instant is None:
            instant = datetime(2026, 12, 10, 12, 0, 0, tzinfo=timezone.utc)
        if instant.tzinfo is None:
            instant = instant.replace(tzinfo=timezone.utc)
        self._now = instant

    def now(self) -> datetime:
        return self._now

    def set(self, instant: datetime) -> None:
        if instant.tzinfo is None:
            instant = instant.replace(tzinfo=timezone.utc)
        self._now = instant

    def tick(self, days: int = 0, seconds: int = 0) -> datetime:
        from datetime import timedelta

        self._now = self._now + timedelta(days=days, seconds=seconds)
        return self._now