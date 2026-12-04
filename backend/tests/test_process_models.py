"""The standard process models through the API: listed with their inputs,
run on their own example values, refused with a reason when an input is
missing or impossible, and each with its P&ID."""

import pytest

from app.services import process_models as pm

pytestmark = pytest.mark.skipif(not pm.PROCESSES, reason="process_models package not installed")


def _examples(model):
    return {i["key"]: i["example"] for i in model["inputs"] if i["example"] is not None}


def test_every_model_is_listed_with_its_inputs(client):
    models = client.get("/api/process-models").json()
    assert {m["key"] for m in models} == set(pm.PROCESSES)
    for m in models:
        assert m["name"] and m["inputs"] and m["has_pid"]
        assert m["examples"], m["key"]  # the processes it covers (level 3)
        for i in m["inputs"]:
            assert {"key", "label", "unit", "required", "kind"} <= set(i)


def test_every_model_runs_on_its_examples_and_hands_over_streams(client):
    for m in client.get("/api/process-models").json():
        r = client.post(f"/api/process-models/{m['key']}/run", json={"inputs": _examples(m)})
        assert r.status_code == 200, (m["key"], r.text)
        out = r.json()
        assert out["summary"] and out["streams"], m["key"]
        for s in out["streams"]:
            assert s["type"] in ("hot", "cold")
            dt = s["T_target_degC"] - s["T_supply_degC"]
            assert (dt < 0) == (s["type"] == "hot"), (m["key"], s)
            # Q = CP · |ΔT|, as the app reads a stream entered with CP.
            assert s["Q_kW"] == pytest.approx(s["CP_kW_per_K"] * abs(dt), rel=1e-9), (m["key"], s)


def test_every_model_runs_on_the_dialogs_starting_values(client):
    """What the dialog fills in when a model is picked (ProcessModelDialog
    startValues) is enough to calculate, for every model."""
    for m in client.get("/api/process-models").json():
        start = {i["key"]: i["example"] for i in m["inputs"]
                 if i["example"] is not None and (i["required"] or (i["default"] is None and not i["derived"]))}
        r = client.post(f"/api/process-models/{m['key']}/run", json={"inputs": start})
        assert r.status_code == 200, (m["key"], r.text)


def test_a_missing_input_is_refused_with_its_name(client):
    m = client.get("/api/process-models").json()[0]
    required = [i["key"] for i in m["inputs"] if i["required"]]
    inputs = {k: v for k, v in _examples(m).items() if k != required[0]}
    r = client.post(f"/api/process-models/{m['key']}/run", json={"inputs": inputs})
    assert r.status_code == 422 and required[0] in r.json()["detail"]


def test_empty_fields_take_the_default(client):
    m = next(x for x in client.get("/api/process-models").json() if any(not i["required"] for i in x["inputs"]))
    inputs = _examples(m)
    for i in m["inputs"]:
        if not i["required"]:
            inputs[i["key"]] = ""
    assert client.post(f"/api/process-models/{m['key']}/run", json={"inputs": inputs}).status_code == 200


def test_unknown_model_and_input(client):
    assert client.post("/api/process-models/nope/run", json={"inputs": {}}).status_code == 404
    m = client.get("/api/process-models").json()[0]
    r = client.post(f"/api/process-models/{m['key']}/run", json={"inputs": {**_examples(m), "bogus": 1}})
    assert r.status_code == 422


def test_pid_is_an_svg_that_cannot_run_scripts(client):
    key = next(iter(pm.PROCESSES))
    r = client.get(f"/api/process-models/{key}/pid.svg")
    assert r.status_code == 200 and r.headers["content-type"].startswith("image/svg+xml")
    assert "default-src 'none'" in r.headers["content-security-policy"]
    assert b"<svg" in r.content[:2000]
    assert client.get("/api/process-models/../main.py/pid.svg").status_code == 404
    assert client.get("/api/process-models/nope/pid.svg").status_code == 404
