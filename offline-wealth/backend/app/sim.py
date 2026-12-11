"""Seeded ledger generator and sample personas for offline simulation."""

from __future__ import annotations

import random
from dataclasses import dataclass
from datetime import date, timedelta

from .ports.clock import ClockPort, FixedClock


@dataclass(frozen=True)
class Persona:
    name: str
    monthly_salary: float
    rent: float
    seed_extra: int = 0


PERSONAS: dict[str, Persona] = {
    "young_saver": Persona("young_saver", monthly_salary=75000, rent=18000, seed_extra=1),
    "family": Persona("family", monthly_salary=120000, rent=35000, seed_extra=2),
    "freelancer": Persona("freelancer", monthly_salary=90000, rent=22000, seed_extra=3),
}


MERCHANTS = [
    ("groceries lulu", "out", (800, 4500)),
    ("swiggy dinner", "out", (200, 800)),
    ("uber ride", "out", (80, 400)),
    ("netflix", "out", (149, 649)),
    ("petrol pump", "out", (500, 2500)),
    ("pharmacy", "out", (150, 900)),
    ("amazon order", "out", (300, 5000)),
    ("coffee cafe", "out", (80, 350)),
    ("electricity bill", "out", (800, 2500)),
    ("gym membership", "out", (999, 1999)),
]


def generate_ledger(
    *,
    seed: int = 42,
    days: int = 60,
    persona: str = "young_saver",
    clock: ClockPort | None = None,
    end_date: date | None = None,
) -> str:
    """
    Deterministic note body for a persona over `days` ending at clock.today()
    (or end_date).
    """
    clock = clock or FixedClock()
    end = end_date or clock.today()
    p = PERSONAS.get(persona) or PERSONAS["young_saver"]
    rng = random.Random(seed + p.seed_extra)

    lines: list[str] = [
        f"# seeded ledger persona={p.name} seed={seed} days={days}",
        "",
    ]

    start = end - timedelta(days=days - 1)
    day = start
    while day <= end:
        # salary on 1st
        if day.day == 1:
            lines.append(f"{day.isoformat()} +{p.monthly_salary:.2f} salary #income")
        # rent on 2nd
        if day.day == 2:
            lines.append(f"{day.isoformat()} -{p.rent:.2f} rent apartment #housing")

        # 0–3 random spends on weekdays, fewer on weekends
        n = rng.randint(0, 2 if day.weekday() >= 5 else 3)
        for _ in range(n):
            desc, direction, (lo, hi) = MERCHANTS[rng.randrange(len(MERCHANTS))]
            amt = round(rng.uniform(lo, hi), 2)
            sign = "+" if direction == "in" else "-"
            lines.append(f"{day.isoformat()} {sign}{amt:.2f} {desc}")

        day += timedelta(days=1)

    return "\n".join(lines) + "\n"


def sample_small_note(clock: ClockPort | None = None) -> str:
    clock = clock or FixedClock()
    today = clock.today().isoformat()
    return (
        f"{today} +5000 salary\n"
        f"{today} -45.50 groceries lulu\n"
        f"{today} -12.5 coffee #food\n"
        f"// ignored comment\n"
        f"{today} 1200 #rent apartment\n"
    )
