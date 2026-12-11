"""API endpoint tests — valid, invalid, edge."""

from pathlib import Path


def test_health(client):
    r = client.get("/api/health")
    assert r.status_code == 200
    assert r.json()["ok"] is True
    assert r.json()["offline"] is True


def test_config(client):
    r = client.get("/api/config")
    assert r.status_code == 200
    body = r.json()
    assert body["currency"] == "INR"
    assert "note_format_examples" in body


def test_notes_crud_and_versions(client):
    r = client.get("/api/notes/default")
    assert r.status_code == 200
    assert r.json()["version"] == 0

    r = client.put("/api/notes/default", json={"body": "+100 salary\n-10 coffee\n"})
    assert r.status_code == 200
    data = r.json()
    assert data["version"] == 1
    assert data["snapshot"]["totals"]["inflow"] == 100

    r = client.get("/api/notes/default/versions")
    assert r.status_code == 200
    assert len(r.json()["versions"]) >= 2


def test_put_note_invalid_json(client):
    r = client.put("/api/notes/default", json={})
    assert r.status_code == 422


def test_parse_endpoint(client, fixtures_dir: Path):
    body = (fixtures_dir / "sample_note.txt").read_text()
    r = client.post("/api/parse", json={"body": body})
    assert r.status_code == 200
    data = r.json()
    assert data["ok_count"] >= 1
    assert data["error_count"] >= 1


def test_parse_empty(client):
    r = client.post("/api/parse", json={"body": ""})
    assert r.status_code == 200
    assert r.json()["skipped_count"] >= 1


def test_categorize_endpoint(client):
    r = client.post("/api/categorize", json={"description": "uber ride", "merchant": "uber"})
    assert r.status_code == 200
    assert r.json()["category"] == "transport"

    r = client.post("/api/categorize", json={"description": "???", "explicit_tag": "misc"})
    assert r.json()["category"] == "misc"


def test_categories_overrides(client):
    r = client.put("/api/categories/overrides", json={"key": "lulu", "category": "household"})
    assert r.status_code == 200
    assert r.json()["overrides"]["lulu"] == "household"

    r = client.put("/api/categories/overrides", json={"key": "", "category": "x"})
    assert r.status_code == 400

    r = client.get("/api/categories")
    assert "lulu" in r.json()["overrides"]

    r = client.delete("/api/categories/overrides/lulu")
    assert r.status_code == 200
    assert "lulu" not in r.json()["overrides"]


def test_snapshot_and_filters(client):
    client.put(
        "/api/notes/default",
        json={"body": "2026-12-10 +5000 salary\n2026-12-10 -45.5 groceries lulu\n2026-11-01 -10 old\n"},
    )
    r = client.get("/api/snapshot")
    assert r.status_code == 200
    assert r.json()["snapshot"]["totals"]["transaction_count"] == 3

    r = client.get("/api/snapshot", params={"date_from": "2026-12-01", "category": "groceries"})
    snap = r.json()["snapshot"]
    assert snap["totals"]["transaction_count"] == 1


def test_drill(client):
    client.put("/api/notes/default", json={"body": "+5000 salary\n-20 coffee #food\n"})
    r = client.post("/api/snapshot/drill", json={"figure": "outflow"})
    assert r.status_code == 200
    assert r.json()["count"] == 1

    r = client.post("/api/snapshot/drill", json={"figure": "category", "category": "food"})
    assert r.json()["count"] == 1


def test_sim_seed(client):
    r = client.post("/api/sim/seed", json={"persona": "small", "seed": 1})
    assert r.status_code == 200
    assert r.json()["snapshot"]["totals"]["transaction_count"] >= 3

    r = client.post("/api/sim/seed", json={"persona": "young_saver", "days": 20, "seed": 7})
    assert r.status_code == 200
    assert r.json()["body_length"] > 50

    r = client.post("/api/sim/seed", json={"persona": "nope"})
    assert r.status_code == 400
