# Offline Wealth — bottlenecks and scalability constraints

Filled after the last code run from measured/observed behavior.

## Worker recompute cost vs note size

Measured on this VM (avg over repeated calls, FixedClock):

| Fixture | Lines | Bytes | Parse avg | Full recompute avg |
|---------|------:|------:|----------:|-------------------:|
| `sample_note.txt` | 10 | 251 | 0.031 ms | 0.57 ms |
| `ledger_small.txt` | 17 | 560 | 0.070 ms | 0.65 ms |
| `ledger_medium.txt` | 93 | 2978 | 0.40 ms | 1.48 ms |
| `ledger_large.txt` | 238 | 7719 | 1.17 ms | 4.74 ms |

Recompute is roughly linear in note size for this range. At ~250 lines it stays under 5 ms — fine for autosave. Multi-thousand-line notes will still be CPU-bound on full re-parse + categorize every save; no incremental/diff recompute yet.

## SQLite

- Single-file store with `RLock`; fine for one local user.
- Every note change inserts a full-body row into `note_versions` — version history grows with note size × edits. Long editing sessions on large notes will bloat the DB unless pruned.
- Snapshots store the full `transactions` array as JSON inside `snapshots.payload`. Dashboard payloads therefore duplicate the ledger; large ledgers amplify SSE message size.

## SSE fan-out

- Measured publish to 50 in-process subscribers with a ~2.3 KB payload: ~0.10 ms average — not a bottleneck locally.
- Queues are bounded (32); on overflow the hub drops the oldest event for that subscriber. Fast typers with slow clients can skip intermediate snapshots (latest-wins is acceptable for this UI).
- Snapshot events include the full payload (including all transactions). Fan-out cost and browser parse time will grow with ledger size more than subscriber count.

## Parser edge cases observed

- Bare numbers default to **outflow** (intentional); users may expect bare deposits to be income — document or add a setting later.
- Amount regex allows at most 2 decimal places (`45.999` fails as invalid amount).
- Invalid calendar dates (`2026-13-40`) are rejected after ISO parse.
- A lone `#tag` is an error (missing amount), while `# comment` (hash + space) is skipped — easy to confuse.
- Merchant is taken as the last description token; multi-word merchants are not supported.

## Frontend

- Production JS chunk ~723 kB mainly from Recharts; first load is heavier than needed for two tabs. Code-splitting the dashboard route would help.
- Autosave (~450 ms debounce) triggers a full PUT + recompute; combined with SSE, the dashboard can refresh on every pause in typing — fine for small notes, chatty for large ones.

## Environment

- `python3 -m venv` failed on this image (`ensurepip` missing). Tests/run used user-site `pip install`. README should prefer venv when available.
