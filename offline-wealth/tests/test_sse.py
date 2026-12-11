"""SSE event stream tests."""

import json


def test_sse_emits_snapshot_after_put(client):
    # seed a note so snapshot exists for initial event
    client.put("/api/notes/default", json={"body": "+10 salary\n"})

    with client.stream("GET", "/api/events") as response:
        assert response.status_code == 200
        assert "text/event-stream" in response.headers["content-type"]
        lines = []
        for chunk in response.iter_lines():
            if chunk:
                lines.append(chunk)
            # stop as soon as we have a data payload (initial snapshot/hello)
            if any(ln.startswith("data:") for ln in lines):
                break

    data_lines = [ln for ln in lines if ln.startswith("data:")]
    assert data_lines
    payload = json.loads(data_lines[0].removeprefix("data:").strip())
    assert payload["type"] in ("snapshot", "hello", "ping")


def test_hub_publish_subscribe_roundtrip():
    import asyncio

    from app.events import EventHub

    async def run():
        hub = EventHub()
        q = await hub.subscribe()
        await hub.publish("snapshot", {"payload": {"ok": True}})
        msg = await asyncio.wait_for(q.get(), timeout=1)
        data = json.loads(msg)
        assert data["type"] == "snapshot"
        assert data["payload"]["ok"] is True
        assert hub.subscriber_count() == 1
        await hub.unsubscribe(q)
        assert hub.subscriber_count() == 0

    asyncio.run(run())
