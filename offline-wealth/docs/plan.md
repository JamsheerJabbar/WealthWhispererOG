# Offline Wealth — first-slice build plan

## Goal

Ship an offline, LLM-free, internet-free MyWealth variant slice: a notepad for typed ledger lines, a background worker that recomputes cashflow figures, and an interactive dashboard. No Anthropic, embeddings, or network at runtime.

## Defaults (configurable)

| Decision | Default |
|----------|---------|
| Currency | INR |
| Note format | Forgiving line-based: `2026-12-10 -45.50 groceries lulu`, `+5000 salary`, optional `#category` |
| Storage | SQLite with note versioning |
| Live updates | SSE from backend worker → UI |
| LLM seams | `LLMPort`-style interface; deterministic rule policy for categorization |

## Out of scope (later slices)

Goal extraction, feasibility, allocation, portfolio, document RAG.

## Build order

1. **Scaffold** — `offline-wealth/` with React 19 + Vite frontend, FastAPI backend, OFFLINE config, `LLMPort` + rule policy stub.
2. **Note parser** — tolerant deterministic parser (date, amount, direction, description, optional `#category`) with per-line errors.
3. **Rule categorizer** — keyword/regex tables, user overrides, merchant memory, `uncategorized` fallback + confidence; behind `LLMPort` / `CategorizerPort`.
4. **SQLite store + worker** — versioned notes; worker detects changes; recomputes totals, inflow/outflow, category breakdown, last-7 / last-30 spend, monthly surplus; push via SSE.
5. **Notepad tab** — autosave, per-line parse feedback, category hints.
6. **Dashboard tab** — Recharts; filters by date/category; drill-down to underlying transactions.
7. **Simulation** — seeded generator, injectable clock, sample notes/personas.
8. **Tests** — every I/O call (API, parser, categorizer, aggregation, worker, SSE) with valid/invalid/edge; fixtures under `tests/data/`; one E2E notepad→dashboard; per-group reports in `test_report.md`.

## Architecture sketch

```
offline-wealth/
├── docs/                 # plan, goal, status, Issues, test_report
├── frontend/             # Vite + React (Notepad, Dashboard)
├── backend/              # FastAPI, SQLite, worker, SSE, ports
├── tests/                # pytest + fixtures + e2e
└── README.md
```

### Ports

- `ClockPort` — injectable now() for sim/tests
- `CategorizerPort` / `LLMPort` — categorize(description, merchant) → category + confidence; default `RuleCategorizer`
- `NoteStorePort` — versioned note CRUD (SQLite)

### Data flow

1. User types note → frontend autosaves `PUT /api/notes/{id}`
2. Store writes new version → worker wakes on change
3. Worker: parse lines → categorize → aggregate → write snapshot
4. Worker emits SSE `snapshot` events → Dashboard updates

## API surface (slice)

| Method | Path | Purpose |
|--------|------|---------|
| GET | `/api/health` | Liveness |
| GET | `/api/config` | Currency, defaults |
| GET/PUT | `/api/notes/{id}` | Read/update note body |
| GET | `/api/notes/{id}/versions` | Version list |
| GET | `/api/snapshot` | Latest computed snapshot |
| GET | `/api/events` | SSE stream |
| POST | `/api/sim/seed` | Seed note from generator |
| GET | `/api/categories` | Category table + overrides |
| PUT | `/api/categories/overrides` | User category overrides |
| POST | `/api/parse` | Parse note text (debug/feedback) |
| POST | `/api/categorize` | Categorize one description |

## Success criteria

- App runs with no network and no API keys
- Typing in Notepad updates Dashboard via SSE without refresh
- All unit/API/worker/SSE tests green; E2E green
- Docs (`status.md`, `test_report.md`) reflect reality; `Issues.md` filled after final run

## Completion notes (this slice)

All ordered build steps are implemented under `offline-wealth/`. Defaults: currency INR (env-configurable), forgiving note lines, SQLite versioning, SSE live updates, `RuleCategorizer` behind `LLMPort`/`CategorizerPort`. See `status.md` and `test_report.md`.
