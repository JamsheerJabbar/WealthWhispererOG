"""
End-to-end: typing into the notepad (PUT note) updates the dashboard snapshot.
"""

from pathlib import Path


def test_notepad_typing_updates_dashboard(client, fixtures_dir: Path):
    # start empty
    snap0 = client.get("/api/snapshot").json()["snapshot"]
    assert snap0["totals"]["transaction_count"] == 0

    # "type" first lines into notepad
    body1 = "2026-12-10 +5000 salary\n2026-12-10 -45.50 groceries lulu\n"
    put1 = client.put("/api/notes/default", json={"body": body1}).json()
    assert put1["snapshot"]["totals"]["inflow"] == 5000
    assert put1["snapshot"]["totals"]["outflow"] == 45.5

    dash1 = client.get("/api/snapshot").json()["snapshot"]
    assert dash1["totals"]["net"] == put1["snapshot"]["totals"]["net"]
    assert dash1["category_breakdown"][0]["category"] == "groceries"

    # type another line — dashboard figures change
    body2 = body1 + "2026-12-10 -12.5 coffee #food\n"
    put2 = client.put("/api/notes/default", json={"body": body2}).json()
    assert put2["version"] == put1["version"] + 1
    assert put2["snapshot"]["totals"]["outflow"] == 58.0
    assert put2["snapshot"]["last_7_day_spend"] == 58.0

    dash2 = client.get("/api/snapshot").json()["snapshot"]
    assert dash2["totals"]["outflow"] == 58.0
    cats = {c["category"] for c in dash2["category_breakdown"]}
    assert "food" in cats and "groceries" in cats

    # drill-down from dashboard figure matches notepad lines
    drill = client.post("/api/snapshot/drill", json={"figure": "outflow"}).json()
    assert drill["count"] == 2

    # larger fixture still updates dashboard
    large = (fixtures_dir / "ledger_medium.txt").read_text()
    put3 = client.put("/api/notes/default", json={"body": large}).json()
    assert put3["snapshot"]["totals"]["transaction_count"] > 10
    dash3 = client.get("/api/snapshot").json()["snapshot"]
    assert dash3["note_version"] == put3["version"]
