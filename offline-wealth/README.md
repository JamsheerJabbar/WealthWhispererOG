# Offline Wealth

Offline, internet-free cashflow tracker: type ledger lines in a **Notepad**, a background **worker** recomputes figures into SQLite, and a **Dashboard** shows live charts (SSE). Lives under `offline-wealth/`; the original WealthWhispererOG app is untouched. No network at runtime.

## Goals

Aligned with [`docs/goal.md`](docs/goal.md):

1. **Offline-first cashflow entry** — user-typed notepad ledger instead of a static mock transaction file.
2. **Rule-based categorization** — `Categorizer` / `RuleCategorizer`: keyword and regex tables, user overrides, saved merchant overrides table, `uncategorized` fallback.
3. **Always-fresh derived figures** — worker recomputes totals, inflow/outflow, category breakdown, last-7 and last-30 day spend, monthly surplus; pushes updates over SSE.
4. **Interactive dashboard** — Recharts, date/category filters, drill-down to underlying transactions.
5. **Simulatable & testable** — seeded ledger generator and injectable clock for deterministic demos and CI.

**Out of scope for this slice:** document Q&A, goal extraction, feasibility, allocation, portfolio screens, multi-currency FX, auth, brokers.

## What the app does

| Surface | Role |
|---------|------|
| **Notepad** tab | Free-typed transaction lines; autosave; per-line parse feedback; seed buttons for sample / persona ledgers |
| **Worker** (backend) | Detects note version changes; parses → categorizes → aggregates; writes snapshot; emits SSE |
| **Dashboard** tab | Inflow/outflow, category pie, monthly surplus bars, last-7/30 spend; filters; click-to-drill-down |

Stack: React 19 + Vite + Recharts (port `5174`) · FastAPI + SQLite + SSE (port `8000`).

## Directory structure

```
offline-wealth/
├── README.md                 # this file
├── pytest.ini                # test path / pythonpath
├── docs/                     # project docs (see Docs index below)
│   ├── goal.md
│   ├── plan.md
│   ├── status.md
│   ├── test_report.md
│   └── Issues.md
├── backend/                  # FastAPI API, store, worker, sim
│   ├── requirements.txt
│   ├── .gitignore            # .venv, data/*.sqlite3
│   └── app/
│       ├── main.py           # HTTP + SSE routes
│       ├── config.py         # currency, DB path, env
│       ├── parser.py         # note line parser
│       ├── categorizer.py    # RuleCategorizer (keyword/regex/overrides)
│       ├── aggregate.py      # snapshot math + drill-down
│       ├── store.py          # SQLite notes, versions, snapshots
│       ├── worker.py         # change detect → recompute → publish
│       ├── events.py         # in-process SSE hub
│       ├── sim.py            # seeded ledger generator + personas
│       └── ports/            # Categorizer, ClockPort, NoteStorePort
├── frontend/                 # Vite React UI
│   ├── index.html
│   ├── package.json
│   ├── vite.config.js        # proxies /api → :8000; dev port 5174
│   └── src/
│       ├── App.jsx           # tabs + SSE subscription
│       ├── api.js            # fetch helpers
│       ├── main.jsx / index.css
│       ├── screens/          # Notepad.jsx, Dashboard.jsx
│       └── utils/format.js
└── tests/                    # pytest (PYTHONPATH=backend)
    ├── conftest.py
    ├── test_*.py             # parser, categorizer, store, worker, API, SSE, e2e, …
    └── data/                 # sample notes + seeded ledgers (small/medium/large)
```

Simulation code lives in `backend/app/sim.py` (not a separate top-level package). Empty placeholder dirs (`scripts/`, `frontend/src/components`, `frontend/src/hooks`) may exist but are unused in this slice.

## Note line format

Forgiving, one transaction per line:

```
2026-12-10 -45.50 groceries lulu
+5000 salary
2026-12-01 1200 #rent apartment
// comments ignored
```

| Piece | Rules |
|-------|--------|
| Date | Optional `YYYY-MM-DD`; defaults to today (injectable clock) |
| Amount | Optional `+` / `-`; bare number = **outflow** |
| Description | Remainder of the line |
| `#category` | Optional explicit tag; otherwise rule categorizer assigns |
| Comments | `//`, `;`, `--`, or `# ` (hash + space) skip the line |

## Configuration

All local; no secrets required.

| Variable | Default | Meaning |
|----------|---------|---------|
| `OFFLINE_WEALTH_CURRENCY` | `INR` | Display currency code |
| `OFFLINE_WEALTH_CURRENCY_SYMBOL` | `₹` | Symbol |
| `OFFLINE_WEALTH_DB` | `backend/data/offline_wealth.sqlite3` | SQLite path |
| `OFFLINE_WEALTH_NOTE_ID` | `default` | Active note id |
| `OFFLINE_WEALTH_WORKER_POLL_MS` | `150` | Worker poll interval |
| `OFFLINE_WEALTH_OFFLINE` | `1` | Offline flag exposed on `/api/health` |

## Run

```bash
# Backend
cd offline-wealth/backend
python3 -m venv .venv && source .venv/bin/activate   # or: pip install --user -r requirements.txt
pip install -r requirements.txt
mkdir -p data
python -m uvicorn app.main:app --reload --port 8000

# Frontend (separate terminal)
cd offline-wealth/frontend
npm install
npm run dev
# open http://localhost:5174  (Notepad at /, Dashboard at /dashboard)
```

## Tests

From `offline-wealth/` (with backend deps installed):

```bash
PYTHONPATH=backend pytest tests/test_parser.py -v
PYTHONPATH=backend pytest tests/test_categorizer.py -v
PYTHONPATH=backend pytest tests/test_aggregate.py -v
PYTHONPATH=backend pytest tests/test_store.py -v
PYTHONPATH=backend pytest tests/test_worker.py -v
PYTHONPATH=backend pytest tests/test_sim.py -v
PYTHONPATH=backend pytest tests/test_api.py -v
PYTHONPATH=backend pytest tests/test_sse.py -v
PYTHONPATH=backend pytest tests/test_e2e.py -v
```

Or all at once: `PYTHONPATH=backend pytest -v`. Fixtures under `tests/data/`. Per-group results are logged in [`docs/test_report.md`](docs/test_report.md).

## Docs index

| File | Contents |
|------|----------|
| [`docs/goal.md`](docs/goal.md) | Primary and slice goals; non-goals |
| [`docs/plan.md`](docs/plan.md) | Build plan, architecture, API surface |
| [`docs/status.md`](docs/status.md) | Live component status |
| [`docs/test_report.md`](docs/test_report.md) | One section per test-group run |
| [`docs/Issues.md`](docs/Issues.md) | Measured bottlenecks and limits |
