# Offline Wealth — project goals (initial plan)

## Primary goals

1. **Offline-first cashflow entry** — Replace the original mock `transactions.json` dashboard entry with a live, user-typed notepad ledger that works with no internet.
2. **Rule-based categorization** — Assign categories via a `Categorizer` interface backed by keyword/regex tables, user overrides, and a saved merchant overrides table.
3. **Always-fresh derived figures** — A background worker watches note changes and recomputes totals, cash inflow/outflow, category breakdown, last-7-day and last-30-day spend, and monthly surplus, pushing updates to the UI over SSE.
4. **Interactive insight** — Dashboard with Recharts, date/category filters, and drill-down to the transactions behind each figure.
5. **Simulatable & testable** — Seeded generators and an injectable clock so CI and demos are deterministic and air-gapped.

## Slice goals (this PR)

| Goal | Measurable outcome |
|------|-------------------|
| Scaffold | New `offline-wealth/` top-level dir; original app untouched |
| Parser | Forgiving note lines parse with per-line errors |
| Categorizer | Keyword/regex + overrides + merchant overrides table; uncategorized fallback |
| Persistence | SQLite note store with versioning |
| Worker + SSE | Change detection → recompute → SSE to clients |
| UI | Notepad (autosave + feedback) + Dashboard (charts + filters + drill-down) |
| Simulation | Seeded ledger generator + injectable clock |
| Quality | Test every I/O call; fixtures built with components; E2E notepad→dashboard |

## Non-goals (explicit)

- Remote network services at runtime
- Document Q&A / retrieval over uploaded files
- Goal extraction, feasibility, allocation, portfolio screens
- Multi-currency conversion or live FX
- Auth, multi-user accounts, or broker connectivity
