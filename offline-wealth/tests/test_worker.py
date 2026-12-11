"""Worker recompute tests."""

from pathlib import Path

import pytest

from app.worker import SnapshotWorker


def test_recompute_from_note(worker: SnapshotWorker, store, fixtures_dir: Path):
    body = (fixtures_dir / "sample_note.txt").read_text()
    store.put_note("default", body)
    result = worker.recompute_now()
    snap = result["snapshot"]
    assert snap["totals"]["transaction_count"] >= 5
    assert snap["totals"]["inflow"] > 0
    assert snap["parse_errors"]
    assert any(t["category"] != "uncategorized" for t in snap["transactions"])


def test_recompute_empty(worker: SnapshotWorker):
    result = worker.recompute_now()
    assert result["snapshot"]["totals"]["transaction_count"] == 0


@pytest.mark.parametrize("fixture", ["ledger_small.txt", "ledger_medium.txt", "ledger_large.txt"])
def test_recompute_seeded_ledgers(worker: SnapshotWorker, store, fixtures_dir: Path, fixture: str):
    body = (fixtures_dir / fixture).read_text()
    store.put_note("default", body)
    result = worker.recompute_now()
    snap = result["snapshot"]
    assert snap["totals"]["transaction_count"] > 0
    assert "monthly_surplus" in snap
    assert snap["last_30_day_spend"] >= 0


def test_merchant_memory_persists_across_recompute(worker: SnapshotWorker, store, categorizer):
    store.put_note("default", "2026-12-10 -10 weirdshop xyz\n")
    # force remember via override then recompute again without tag
    categorizer.set_override("xyz", "shopping")
    worker.recompute_now()
    categorizer.clear_override("xyz")
    # memory should still classify xyz merchant after state restore... actually clear_override
    # doesn't clear memory; recompute reloads state from meta which has merchant memory
    store.put_note("default", "2026-12-10 -11 odd xyz\n")
    snap = worker.recompute_now()["snapshot"]
    # After first recompute with override, merchant xyz remembered as shopping
    cats = {t["description"]: t["category"] for t in snap["transactions"]}
    assert cats.get("odd xyz") == "shopping" or cats.get("odd") == "shopping" or any(
        t["category"] == "shopping" for t in snap["transactions"]
    )
