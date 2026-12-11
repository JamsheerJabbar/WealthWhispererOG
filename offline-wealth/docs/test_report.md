# Offline Wealth — test report

One section per individual test-group run.

## 1. Parser — `tests/test_parser.py`

- **Command:** `PYTHONPATH=backend pytest tests/test_parser.py -v`
- **Result:** 17 passed
- **Failures / fixes:** None

## 2. Categorizer — `tests/test_categorizer.py`

- **Command:** `PYTHONPATH=backend pytest tests/test_categorizer.py -v`
- **Result:** 14 passed
- **Failures / fixes:** None

## 3. Aggregate — `tests/test_aggregate.py`

- **Command:** `PYTHONPATH=backend pytest tests/test_aggregate.py -v`
- **Result:** 5 passed
- **Failures / fixes:** None

## 4. Store — `tests/test_store.py`

- **Command:** `PYTHONPATH=backend pytest tests/test_store.py -v`
- **Result:** 4 passed
- **Failures / fixes:** None

## 5. Simulation — `tests/test_sim.py`

- **Command:** `PYTHONPATH=backend pytest tests/test_sim.py -v`
- **Result:** 4 passed
- **Failures / fixes:** None

## 6. Worker — `tests/test_worker.py`

- **Command:** `PYTHONPATH=backend pytest tests/test_worker.py -v`
- **Result:** 6 passed (includes small/medium/large seeded ledgers)
- **Failures / fixes:** None

## 7. API — `tests/test_api.py`

- **Command:** `PYTHONPATH=backend pytest tests/test_api.py -v`
- **Result:** 11 passed (valid / invalid / edge per endpoint group)
- **Failures / fixes:** None

## 8. SSE — `tests/test_sse.py`

- **Command:** `PYTHONPATH=backend pytest tests/test_sse.py -v`
- **Result:** 2 passed
- **Failures / fixes:** First run waited ~15s because the stream client kept reading until the keepalive ping. Fixed test to stop after the first `data:` line; re-run passed in 0.03s.

## 9. E2E notepad → dashboard — `tests/test_e2e.py`

- **Command:** `PYTHONPATH=backend pytest tests/test_e2e.py -v`
- **Result:** 1 passed
- **Failures / fixes:** None

## Frontend build

- **Command:** `cd frontend && npm install && npm run build`
- **Result:** Success (Vite production build). Chunk size warning for Recharts bundle (~723 kB) — noted in Issues.md, not a test failure.
