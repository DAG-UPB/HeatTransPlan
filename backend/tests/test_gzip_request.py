"""A request body sent gzip-compressed reaches the route exactly as the plain
one would, and a broken or oversized one is refused."""

import gzip
import json

from app.gzip_request import GzipRequest


def _body(client):
    from app.config import EXAMPLES_DIR
    state = json.loads((EXAMPLES_DIR / "heat_integration_example_1.json").read_text(encoding="utf-8"))
    return {"state": state}


def test_a_gzip_body_gives_the_same_answer(client):
    body = _body(client)
    plain = client.post("/api/analysis/project", json=body)
    raw = json.dumps(body).encode()
    packed = client.post("/api/analysis/project", content=gzip.compress(raw),
                         headers={"Content-Type": "application/json", "Content-Encoding": "gzip"})
    assert plain.status_code == packed.status_code == 200
    # Everything but the measured run time of the optimization.
    a, b = plain.json(), packed.json()
    for d in (a, b):
        d["optimization"]["diagnostics"].pop("duration_ms", None)
    assert a == b


def test_broken_gzip_is_400(client):
    r = client.post("/api/analysis/project", content=b"not gzip at all",
                    headers={"Content-Type": "application/json", "Content-Encoding": "gzip"})
    assert r.status_code == 400
    assert r.json() == {"detail": "Request body is not valid gzip"}


def test_a_body_unpacking_beyond_the_cap_is_413():
    import asyncio

    async def app(scope, receive, send):  # never reached
        raise AssertionError("passed through")

    mw = GzipRequest(app, max_bytes=1000)
    bomb = gzip.compress(b"0" * 100_000)
    sent = []

    async def receive():
        return {"type": "http.request", "body": bomb, "more_body": False}

    async def send(m):
        sent.append(m)

    scope = {"type": "http", "headers": [(b"content-encoding", b"gzip")]}
    asyncio.run(mw(scope, receive, send))
    assert sent[0]["status"] == 413


def test_without_the_header_nothing_changes(client):
    r = client.post("/api/analysis/project", json=_body(client))
    assert r.status_code == 200
