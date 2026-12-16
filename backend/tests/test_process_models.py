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


def _start(model):
    """The dialog's start values (ProcessModelDialog startValues)."""
    return {i["key"]: i["example"] for i in model["inputs"]
            if i["example"] is not None and (i["required"] or (i["default"] is None and not i["derived"]))}


def test_every_pid_is_drawn_with_the_values_given(client):
    """The P&ID follows the inputs: drawn per request with the user's values,
    an image that cannot run scripts, and a changed input changes it."""
    for m in client.get("/api/process-models").json():
        url = f"/api/process-models/{m['key']}/pid.svg"
        r = client.post(url, json={"inputs": _start(m)})
        assert r.status_code == 200, (m["key"], r.text)
        assert r.headers["content-type"].startswith("image/svg+xml")
        assert "default-src 'none'" in r.headers["content-security-policy"]
        assert r.headers["cache-control"] == "no-store"
        assert b"<svg" in r.content[:2000] and b"<script" not in r.content
        # The same values give the same drawing (no date in it).
        assert client.post(url, json={"inputs": _start(m)}).content == r.content
        # A number input 10 % larger (the first the model accepts so) gives
        # another drawing.
        changed = []
        for i in m["inputs"]:
            if i["kind"] == "float" and isinstance(_start(m).get(i["key"]), (int, float)):
                r2 = client.post(url, json={"inputs": {**_start(m), i["key"]: _start(m)[i["key"]] * 1.1}})
                if r2.status_code == 200:
                    changed.append(r2.content != r.content)
                    break
        assert changed == [True], m["key"]


def test_pid_drawing_refuses_like_the_run(client):
    assert client.post("/api/process-models/nope/pid.svg", json={"inputs": {}}).status_code == 404
    m = client.get("/api/process-models").json()[0]
    r = client.post(f"/api/process-models/{m['key']}/pid.svg", json={"inputs": {}})
    assert r.status_code == 422 and "Missing" in r.json()["detail"]


def test_every_pid_comes_as_parts_the_app_draws(client):
    """The P&ID as lines, shapes and texts the app draws itself: every model
    gives one with its values in it, each value line that is an input names
    that input (so it can be changed in the drawing), and a changed input
    shows in the text."""
    for m in client.get("/api/process-models").json():
        url = f"/api/process-models/{m['key']}/pid"
        start = _start(m)
        r = client.post(url, json={"inputs": start})
        assert r.status_code == 200, (m["key"], r.text)
        d = r.json()
        assert d["width"] > 0 and d["height"] > 0
        kinds = {p["kind"] for p in d["parts"]}
        assert kinds == {"path", "text"}, m["key"]
        lines = [ln for p in d["parts"] if p["kind"] == "text" for ln in p["lines"]]
        keys = {ln["key"] for ln in lines if ln["key"]}
        inputs = {i["key"] for i in m["inputs"]}
        assert keys and keys <= inputs, (m["key"], keys - inputs)
        # The same values give the same parts.
        assert client.post(url, json={"inputs": start}).json() == d
        # A keyed input changed: its line changes.
        k = sorted(keys)[0]
        if isinstance(start.get(k), (int, float)):
            for f in (1.1, 0.9):
                r2 = client.post(url, json={"inputs": {**start, k: start[k] * f}})
                if r2.status_code == 200:
                    before = [ln["text"] for ln in lines if ln["key"] == k]
                    after = [ln["text"] for p in r2.json()["parts"] if p["kind"] == "text"
                             for ln in p["lines"] if ln["key"] == k]
                    assert before != after, (m["key"], k)
                    break
    assert client.post("/api/process-models/nope/pid", json={"inputs": {}}).status_code == 404
    m = client.get("/api/process-models").json()[0]
    r = client.post(f"/api/process-models/{m['key']}/pid", json={"inputs": {}})
    assert r.status_code == 422 and "Missing" in r.json()["detail"]
