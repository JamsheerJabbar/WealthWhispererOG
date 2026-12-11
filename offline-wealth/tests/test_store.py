"""SQLite note store + versioning tests."""

from app.store import SqliteNoteStore


def test_lazy_create_and_put_versions(store: SqliteNoteStore):
    n0 = store.get_note("default")
    assert n0.version == 0
    assert n0.body == ""

    n1 = store.put_note("default", "a\n")
    assert n1.version == 1
    n2 = store.put_note("default", "a\nb\n")
    assert n2.version == 2
    # identical body does not bump version
    n2b = store.put_note("default", "a\nb\n")
    assert n2b.version == 2

    versions = store.list_versions("default")
    assert [v.version for v in versions] == [0, 1, 2]


def test_snapshot_roundtrip(store: SqliteNoteStore):
    assert store.get_snapshot("default") is None
    payload = {"totals": {"net": 1}}
    rec = store.put_snapshot("default", 1, payload, "2026-12-10T12:00:00+00:00")
    assert rec.note_version == 1
    got = store.get_snapshot("default")
    assert got is not None
    assert got.payload["totals"]["net"] == 1
    store.put_snapshot("default", 2, {"totals": {"net": 2}}, "2026-12-10T13:00:00+00:00")
    assert store.get_snapshot("default").note_version == 2


def test_meta(store: SqliteNoteStore):
    assert store.get_meta("missing") is None
    store.set_meta("k", "v")
    assert store.get_meta("k") == "v"
    store.set_meta("k", "v2")
    assert store.get_meta("k") == "v2"


def test_separate_notes(store: SqliteNoteStore):
    store.put_note("a", "one")
    store.put_note("b", "two")
    assert store.get_note("a").body == "one"
    assert store.get_note("b").body == "two"
