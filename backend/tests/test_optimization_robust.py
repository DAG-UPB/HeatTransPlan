"""The heat pump search never answers with a server error: whatever streams
and settings come in, the answer is a result (maybe empty, with a message)
or a clear 4xx. Two such errors reached prod on 2026-12-07; the server
keeps no inputs, so instead of replaying them these tests make up many
selections themselves, fixed by a seed so a failure can be repeated."""

import random

import pytest

from app.modules.utility.temperature_pocket_deletion import TemperaturePocketDeletion

INTEGRATIONS = [None, "direct", "indirect_sink", "indirect_source", "indirect_both"]


def _streams(rng: random.Random, kind: str, n: int) -> list:
    """n streams: all hot, all cold, or mixed; temperatures 20–250 °C."""
    out = []
    for k in range(n):
        hot = rng.random() < 0.5 if kind == "mixed" else kind == "hot"
        a, b = sorted(rng.uniform(20, 250) for _ in range(2))
        if b - a < 1:
            b = a + rng.choice([1, 5, 30])
        out.append({
            "name": f"s{k}",
            "CP": round(rng.choice([0.5, 1, 5, 20, 80]) * rng.uniform(0.5, 1.5), 3),
            "T_supply": round(b if hot else a, 1),
            "T_target": round(a if hot else b, 1),
        })
    return out


def _run(client, streams, t_min, recovery, integration):
    r = client.post("/api/analysis/pinch", json={"streams": streams, "T_min": t_min})
    assert r.status_code != 500, r.text
    if r.status_code != 200:
        return r.status_code
    body = {"pinch_result": r.json(), "recovery_pct": recovery,
            "profile_mode": "composite" if recovery == 0 else "net_load"}
    if integration:
        body["integration"] = integration
    o = client.post("/api/analysis/hpi-optimization", json=body)
    assert o.status_code in (200, 400, 422), (o.status_code, o.text[:300], streams, t_min, recovery)
    if o.status_code == 200:
        res = o.json()
        assert isinstance(res["feasible_points"], list)
        # An empty answer says why.
        if not res["feasible_points"]:
            assert res["diagnostics"]["messages"], streams
    return o.status_code


@pytest.mark.parametrize("kind", ["hot", "cold"])
@pytest.mark.parametrize("recovery", [0, 100])
def test_one_kind_of_stream_gives_a_message(client, kind, recovery):
    """Prod 2026-12-07: only hot (or only cold) streams with heat recovery
    off failed with "Composite profiles need at least one hot and one cold
    stream". Now an empty result that says so."""
    streams = _streams(random.Random(1), kind, 3)
    assert _run(client, streams, 10, recovery, None) in (200, 422)


def test_a_pocket_that_closes_exactly():
    """Prod 2026-12-07: a pocket whose two segments cancel exactly took the
    branch that set the whole cascade list to 0.0 ('float' has no 'pop')."""
    cascade = [{"deltaH": 5.0, "exitH": 5.0}, {"deltaH": -5.0, "exitH": 0.0},
               {"deltaH": 7.0, "exitH": 7.0}]
    TemperaturePocketDeletion(0.0, cascade, [200.0, 150.0, 100.0, 50.0]).delete_temperature_pockets()


@pytest.mark.parametrize("seed", range(40))
def test_random_selections_never_fail(client, seed):
    rng = random.Random(seed)
    kind = rng.choice(["mixed", "mixed", "mixed", "hot", "cold"])
    streams = _streams(rng, kind, rng.choice([1, 2, 3, 5, 8]))
    _run(client, streams, rng.choice([2, 5, 10, 20]), rng.choice([0, 50, 100]),
         rng.choice(INTEGRATIONS))


def test_too_few_streams_is_a_clear_422(client):
    """One stream (or two with no temperature change) is the caller's
    selection: 422 with a reason, not a server error."""
    r = client.post("/api/analysis/pinch", json={"streams": [
        {"name": "a", "CP": 10, "T_supply": 150, "T_target": 60}], "T_min": 10})
    assert r.status_code == 422
    assert "at least 2 streams" in r.json()["detail"]


def test_an_unexpected_error_answers_with_a_message():
    """The safety net: whatever else fails gives JSON the page can show."""
    from fastapi.testclient import TestClient
    from app.main import app

    def boom():
        raise RuntimeError("secret input 123")

    app.add_api_route("/api/test-boom", boom)
    try:
        with TestClient(app, raise_server_exceptions=False) as c:
            r = c.get("/api/test-boom")
        assert r.status_code == 500
        body = r.json()
        assert "could not be calculated" in body["detail"]
        assert body["error"] == "RuntimeError"
        # The message (it may carry the user's values) does not go out.
        assert "secret" not in r.text
    finally:
        app.router.routes = [rt for rt in app.router.routes if getattr(rt, "path", "") != "/api/test-boom"]


def test_failures_are_summed_up_by_request_and_place():
    from app.services import activity_log
    for _ in range(2):
        activity_log.write("system", "POST /api/analysis/hpi-optimization",
                           "human's request failed: KeyError\n  at app/main.py:63 activity\n  at app/x.py:12 f", 500)
    activity_log.write("system", "POST /api/analysis/pinch", "human's request failed: ValueError\n  at app/y.py:3 g", 500)
    activity_log.write("human", "POST /api/analysis/pinch", "", 200)
    got = activity_log.failures("2000-01-01")
    assert [(f["request"], f["error"], f["at"], f["times"]) for f in got] == [
        ("POST /api/analysis/hpi-optimization", "KeyError", "at app/x.py:12 f", 2),
        ("POST /api/analysis/pinch", "ValueError", "at app/y.py:3 g", 1),
    ]
