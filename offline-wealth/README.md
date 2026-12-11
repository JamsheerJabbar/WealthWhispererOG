# Offline Wealth

First slice of an offline, internet-free MyWealth variant: a notepad ledger, SQLite-backed worker, and interactive dashboard. Runs fully locally with no network at runtime.

Lives under `offline-wealth/` so the original WealthWhispererOG app is untouched.

## Stack

- **Frontend:** React 19 + Vite + Recharts (port `5174`)
- **Backend:** FastAPI + SQLite + SSE worker (port `8000`)
- **Categorizer:** `Categorizer` interface with `RuleCategorizer` (keyword / regex tables, user overrides, saved merchant overrides)

## Quick start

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
# open http://localhost:5174
```

Optional env (all local):

| Variable | Default | Meaning |
|----------|---------|---------|
| `OFFLINE_WEALTH_CURRENCY` | `INR` | Display currency code |
| `OFFLINE_WEALTH_CURRENCY_SYMBOL` | `₹` | Symbol |
| `OFFLINE_WEALTH_DB` | `backend/data/offline_wealth.sqlite3` | SQLite path |
| `OFFLINE_WEALTH_NOTE_ID` | `default` | Active note id |

## Note format

```
2026-12-10 -45.50 groceries lulu
+5000 salary
2026-12-01 1200 #rent apartment
// comments ignored
```

- Optional leading `YYYY-MM-DD` (defaults to today via injectable clock)
- Amount with optional `+` / `-` (bare number = outflow)
- Optional `#category` tag
- Rule categorizer fills category otherwise (`uncategorized` fallback)

## Tests

From `offline-wealth/`:

```bash
cd backend && source .venv/bin/activate
cd ..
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

Fixtures: `tests/data/` (sample notes + seeded ledgers of varying size).

## Docs

See `docs/plan.md`, `docs/goal.md`, `docs/status.md`, `docs/test_report.md`, `docs/Issues.md`.
