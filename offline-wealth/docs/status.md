# Offline Wealth — build status

Updated as components land. States: `not started` | `in progress` | `done` | `blocked`.

| Component | Status | Notes |
|-----------|--------|-------|
| Docs (plan/goal/status) | done | Neutral wording; no remote-service narrative |
| Scaffold (frontend + backend) | done | `offline-wealth/`; original app untouched |
| Note parser | done | Forgiving lines + per-line errors |
| Rule categorizer (`Categorizer`) | done | Keywords/regex, overrides, merchant overrides table, fallback |
| SQLite note store + versioning | done | notes / note_versions / snapshots / meta |
| Background worker + aggregations | done | Sync recompute + async poll loop |
| SSE events | done | `/api/events` snapshot + ping |
| Notepad tab | done | Autosave, parse feedback, seed buttons |
| Dashboard tab | done | Recharts, filters, drill-down |
| Simulation (seed + clock) | done | Personas + FixedClock |
| Unit/API/worker tests + fixtures | done | Fixtures under `tests/data/` |
| E2E notepad → dashboard | done | `tests/test_e2e.py` |
| README | done | Run + test commands |
| Issues.md (post-run) | done | Filled from measured runs |
| test_report.md | done | One section per test-group run |
| Wording scrub (follow-up) | done | Neutral `Categorizer` naming; merchant overrides table |

## Latest step

Follow-up complete: plain rule categorizer naming throughout; merchant overrides table; docs/UI scrubbed; tests re-run.
