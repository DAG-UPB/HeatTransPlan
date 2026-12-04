from app.models.analysis import PinchStream, PinchRequest
from pydantic import ValidationError
import pytest

def test_pinch_stream_valid():
    stream = PinchStream(name="Hot Stream 1", CP=10.0, T_supply=100.0, T_target=50.0)
    assert stream.name == "Hot Stream 1"
    assert stream.CP == 10.0
    assert stream.T_supply == 100.0
    assert stream.T_target == 50.0

def test_pinch_stream_invalid_types():
    with pytest.raises(ValidationError):
        # CP must be float (or castable to float)
        PinchStream(name="Invalid", CP="not_a_number", T_supply=100.0, T_target=50.0)

def test_pinch_request_valid():
    req = PinchRequest(
        streams=[
            PinchStream(name="Hot", CP=5.0, T_supply=120.0, T_target=40.0),
            PinchStream(name="Cold", CP=3.0, T_supply=20.0, T_target=100.0)
        ],
        T_min=10.0
    )
    assert len(req.streams) == 2
    assert req.T_min == 10.0


def test_composite_profile_shifting(tmp_path):
    import csv
    from app.modules.pinch_main import PinchMain
    from app.modules.utility.heat_profiles import build_heat_profiles

    csv_file = tmp_path / "test_streams.csv"
    with open(csv_file, "w", newline="") as f:
        writer = csv.writer(f)
        writer.writerow(["Tmin", 10.0])
        writer.writerow(["CP", "TSUPPLY", "TTARGET"])
        writer.writerow([10.0, 100.0, 40.0]) # Hot stream: ts=100, tt=40 -> shifted: 95, 35
        writer.writerow([5.0, 20.0, 80.0])   # Cold stream: ts=20, tt=80 -> shifted: 25, 85

    pm = PinchMain(str(csv_file))
    pm.solve_pinch_for_hpi()

    source_profile, sink_profile = build_heat_profiles(pm.pinch_analyse, "composite")

    # Hot stream shifted bounds should be 95.0 and 35.0 (100 - 5, 40 - 5)
    assert max(source_profile["T"]) == 95.0
    assert min(source_profile["T"]) == 35.0

    # Cold stream shifted bounds should be 85.0 and 25.0 (80 + 5, 20 + 5)
    assert max(sink_profile["T"]) == 85.0
    assert min(sink_profile["T"]) == 25.0


def test_cop_formula_conditional():
    from app.utils.cop_formula import cop_from_formula

    # Test ternary if/else expression: (0.5 * (T_sink + 273.15) / T_lift) if T_sink <= 100 else (0.4 * (T_sink + 273.15) / T_lift)
    expr = "(0.5 * (T_sink + 273.15) / T_lift) if T_sink <= 100 else (0.4 * (T_sink + 273.15) / T_lift)"
    
    # At T_sink = 90 (<= 100), T_source = 40 (T_lift = 50): 0.5 * 363.15 / 50 = 3.6315
    res1 = cop_from_formula(expr, [40.0], [90.0])
    assert abs(res1[0] - 3.6315) < 1e-4

    # At T_sink = 120 (> 100), T_source = 40 (T_lift = 80): 0.4 * 393.15 / 80 = 1.96575
    res2 = cop_from_formula(expr, [40.0], [120.0])
    assert abs(res2[0] - 1.96575) < 1e-4




# ---------------------------------------------------------------------------
# Theoretical archetypes merged into the optimisation results
# ---------------------------------------------------------------------------

def test_theoretical_alternatives_respect_operating_windows():
    """Archetypes must report COP <= 0 outside their rated sink/lift window.

    The optimiser discards any COP <= 1, so this is what keeps an archetype from
    being extrapolated into a regime its published regression never covered.
    """
    import numpy as np
    from app.services.optimization.alternatives import _theoretical_alternatives
    from app.modules.heat_pump_integration.heat_pump_integration import (
        HP_OPERATING_WINDOWS,
    )

    alts = _theoretical_alternatives()
    assert {a["name"] for a in alts} == set(HP_OPERATING_WINDOWS)

    for alt in alts:
        window = HP_OPERATING_WINDOWS[alt["name"]]
        assert alt["refrigerant_type"] == "Theoretical"
        assert alt["theoretical"] is True

        # Sink below the rated minimum, and a lift under the rated minimum:
        # both are outside the window and must not look feasible.
        t_sink = np.array([window["t_sink_min"] - 10.0, 100.0])
        t_source = np.array([t_sink[0] - 30.0, 100.0 - window["dt_min"] / 2.0])
        cop = np.asarray(alt["cop_fn"](t_source, t_sink), dtype=float)
        assert np.all(cop <= 1.0), f"{alt['name']} reported {cop} outside its window"


def test_theoretical_archetypes_match_the_hpi_correlation():
    """Inside the window an archetype must equal the correlation the HPI panel uses.

    The two panels are only comparable because they evaluate the same function;
    if this drifts, the merged table would rank them against each other wrongly.
    """
    import numpy as np
    from app.services.optimization.alternatives import _theoretical_alternatives
    from app.modules.heat_pump_integration.heat_pump_integration import (
        HP_COP_CORRELATIONS,
        in_operating_window,
    )

    t_sink, t_source = 98.0, 78.0
    lift = t_sink - t_source

    for alt in _theoretical_alternatives():
        if not in_operating_window(alt["name"], t_sink, lift):
            continue
        expected = HP_COP_CORRELATIONS[alt["name"]](t_sink, lift)
        got = float(
            np.asarray(alt["cop_fn"](np.array([t_source]), np.array([t_sink])))[0]
        )
        assert got == pytest.approx(expected, rel=1e-9), alt["name"]


def test_four_temperature_model_holds_the_other_two_at_the_pinch():
    """The 4t model gets Vorlauf Quelle / Rücklauf Senke from the pinch, not the
    grid: toward the pinch (68 / 78 °C), but the source by at most the data's
    largest spread, 10 K (capped_inlets). A sink of another medium than water
    or steam has no cap."""
    import numpy as np
    from types import SimpleNamespace
    from app.services.optimization import alternatives as svc

    pinch = SimpleNamespace(pinch_temperature=73.0, T_min=10.0)
    seen = {}

    class Spy:
        def predict(self, X):
            seen["X"] = X
            return np.full(len(X), 3.0)

    svc._model_4t_cache = Spy()
    try:
        alt = {"medium_sink": "steam", "Kältemittel_stufen": "R1233zd_2"}
        fn = svc._four_temperature_alternatives([alt], pinch)[0]["cop_fn"]
        cop = fn(np.array([50.0, 55.0]), np.array([100.0, 110.0]))
    finally:
        svc._model_4t_cache = None

    X = seen["X"]
    assert list(cop) == [3.0, 3.0]
    assert list(X["T_Vorlauf_Quelle"]) == [60.0, 65.0]   # 50 + 10, 55 + 10 (pinch - dTmin/2 = 68 is further)
    assert set(X["T_Rücklauf_Senke"]) == {78.0}   # pinch + dTmin/2
    assert list(X["T_Rücklauf_Quelle"]) == [50.0, 55.0]
    assert list(X["T_Vorlauf_Senke"]) == [100.0, 110.0]


def test_search_temps_choose_what_follows_the_search():
    """A searched temperature takes its side's grid value, a fixed one the pinch
    (73 − 5 on the source side, 73 + 5 on the sink side); 4T and Carnot follow."""
    import numpy as np
    from types import SimpleNamespace
    from app.services.optimization.alternatives import (
        _carnot_reference, _theoretical_alternatives, grid_offset, model_inputs,
    )

    pinch = SimpleNamespace(pinch_temperature=73.0, T_min=10.0)
    e = model_inputs(pinch)([58.2], [113.0])
    assert [float(e[k][0]) for k in ("source_in", "source_out", "sink_in", "sink_out")] == [68.0, 58.2, 78.0, 113.0]
    e = model_inputs(pinch, ("source_in", "sink_in"))([58.2], [113.0])
    assert [float(e[k][0]) for k in ("source_in", "source_out", "sink_in", "sink_out")] == [58.2, 68.0, 113.0, 78.0]
    # Shifted once: the fixed ones sit at the pinch itself. Real: at the process
    # streams' pinch temperatures, and the grid moves the same way.
    e = model_inputs(pinch, scale="shifted")([58.2], [113.0])
    assert [float(e[k][0]) for k in ("source_in", "source_out", "sink_in", "sink_out")] == [73.0, 58.2, 73.0, 113.0]
    e = model_inputs(pinch, scale="real")([58.2], [113.0])
    assert [float(e[k][0]) for k in ("source_in", "sink_in")] == [78.0, 68.0]
    assert [grid_offset(pinch, s) for s in ("double", "shifted", "real")] == [(0.0, 0.0), (0.0, 0.0), (5.0, 5.0)]

    carnot = {a["name"]: a for a in _carnot_reference(_theoretical_alternatives(), pinch, ("source_in", "sink_out"))}
    cop = carnot["Carnot"]["cop_fn"](np.array([58.2]), np.array([113.0]))[0]
    assert cop == pytest.approx(0.5 * (108.0 + 273.15) / (108.0 - 63.2))


def test_cop_point_rates_one_pump_every_way(client):
    """Example 1's default pump at its four temperatures: the same COP the
    optimization gave it, plus the 2-temperature model and Carnot. Spreads
    the training data never had are named, not hidden."""
    body = dict(refrigerant="Butane_2", medium_sink="Water", T_source_in=68.0,
                T_source_out=58.2, T_sink_in=78.0, T_sink_out=113.0, delta_t_min=10.0)
    r = client.post("/api/analysis/cop-point", json=body).json()
    assert r["cop_4t"] == pytest.approx(4.75, abs=0.01)
    # Carnot at the real sink out and source out: 108.0 and 63.2.
    assert r["carnot_50"] == pytest.approx(0.5 * (108.0 + 273.15) / (108.0 - 63.2))
    assert r["carnot_ideal"] == pytest.approx(2 * r["carnot_50"])
    # 78 → 113 °C heats the water by 35 K; the simulations stop at 30 K.
    assert 1 < r["cop_2t"] < 10
    assert r["checks"] == [{"code": "sink_spread", "value": 35.0, "min": 10.0, "max": 30.0}]

    far = client.post("/api/analysis/cop-point", json={**body, "T_source_in": 50.0, "T_source_out": 23.2,
                                                        "T_sink_in": 60.0, "T_sink_out": 68.5}).json()
    assert {c["code"] for c in far["checks"]} == {"source_spread", "sink_spread", "source_range", "sink_range"}
    backwards = client.post("/api/analysis/cop-point", json={**body, "T_source_out": 70.0}).json()
    assert "source_reversed" in {c["code"] for c in backwards["checks"]}
    assert client.post("/api/analysis/cop-point", json={**body, "refrigerant": "Nope"}).status_code == 404
    options = client.get("/api/analysis/cop-point/options").json()
    assert {"name": "Butane_2", "medium_sink": "Water"}.items() <= next(
        o for o in options if o["name"] == "Butane_2" and o["medium_sink"] == "Water").items()


def test_carnot_uses_the_real_sink_out_and_source_out():
    """Example 1 (pinch 73, ΔTmin 10): shifted sink 113.0 and source 58.6 are
    real 108.0 and 63.6, so 0.5 × 381.15 / 44.4 = 4.29, on any scale the
    models see. An archetype stays only where it beats that line."""
    import numpy as np
    from types import SimpleNamespace
    from app.services.optimization.alternatives import (
        _carnot_reference, _theoretical_alternatives, grid_offset,
    )

    pinch = SimpleNamespace(pinch_temperature=73.0, T_min=10.0)
    expected = 0.5 * (108.0 + 273.15) / (108.0 - 63.6)
    for scale in ("double", "shifted", "real"):
        gs, _ = grid_offset(pinch, scale)
        alts = {a["name"]: a for a in _carnot_reference(_theoretical_alternatives(), pinch, scale=scale)}
        assert alts["Carnot"]["cop_fn"](np.array([58.6 + gs]), np.array([113.0 - gs]))[0] == pytest.approx(expected)
        assert "(108.0 - 63.6)" in alts["Carnot"]["formula_fn"](113.0 - gs, 113.0 - 58.6 - 2 * gs)
    # An integration case: Carnot reads what the model reads (direct 108 / 63.6;
    # with water circuits on both sides T* 113 / 58.6).
    for scale, (snk, src) in (("direct", (108.0, 63.6)), ("indirect_both", (113.0, 58.6))):
        gs, gk = grid_offset(pinch, scale)
        alts = {a["name"]: a for a in _carnot_reference(_theoretical_alternatives(), pinch, scale=scale)}
        got = alts["Carnot"]["cop_fn"](np.array([58.6 + gs]), np.array([113.0 - gk]))[0]
        assert got == pytest.approx(0.5 * (snk + 273.15) / (snk - src)), scale

    alts = {a["name"]: a for a in _carnot_reference(_theoretical_alternatives(), pinch)}
    src, snk = np.array([58.6, 40.0]), np.array([113.0, 113.0])
    carnot = alts["Carnot"]["cop_fn"](src, snk)
    for name, alt in alts.items():
        cop = alt["cop_fn"](src, snk)
        assert all(c == -1.0 or c >= k for c, k in zip(cop, carnot)), name


def test_integration_cases_move_each_side_by_half_dtmin():
    """The four ways to connect the heat pump (ΔTmin 10, T* source 58.2, T*
    sink 113). Direct: the process requirement itself, T*_Source + ΔTmin/2 and
    T*_Sink − ΔTmin/2 (63.2 / 108.0). A water circuit on a side costs another
    ΔTmin/2 there: the pump must reach 108 + 5 = 113 = T*_Sink, or cool to
    63.2 − 5 = 58.2 = T*_Source."""
    from types import SimpleNamespace
    from app.services.optimization.alternatives import INTEGRATIONS, grid_offset, model_inputs

    pinch = SimpleNamespace(pinch_temperature=73.0, T_min=10.0)
    expect = {"direct": (63.2, 108.0), "indirect_sink": (63.2, 113.0),
              "indirect_source": (58.2, 108.0), "indirect_both": (58.2, 113.0)}
    lifts = {}
    for case in INTEGRATIONS:
        gs, gk = grid_offset(pinch, case)
        e = model_inputs(pinch, scale=case)([58.2 + gs], [113.0 - gk])
        src, snk = float(e["source_out"][0]), float(e["sink_out"][0])
        assert (src, snk) == pytest.approx(expect[case]), case
        lifts[case] = snk - src
        # The fixed inlets move the same way: source in at 73 + 5, or 73 with a circuit.
        assert float(e["source_in"][0]) == pytest.approx(73.0 + (5.0 if case in ("direct", "indirect_sink") else 0.0))
    assert lifts["direct"] < lifts["indirect_sink"] == lifts["indirect_source"] < lifts["indirect_both"]


def test_circuit_dt_can_be_set_by_hand():
    """The water circuit's extra temperature defaults to ΔTmin/2 and can be any
    value: 8 K moves the sink of indirect_sink from 108 to 116, the source of
    indirect_source from 63.2 to 55.2; a direct side never moves."""
    from types import SimpleNamespace
    from app.services.optimization.alternatives import grid_offset, integration_scale, model_inputs

    pinch = SimpleNamespace(pinch_temperature=73.0, T_min=10.0)
    assert integration_scale("indirect_both", 10.0) == (0.0, 0.0, 0.0, 0.0)
    for case, want in (("indirect_sink", (63.2, 116.0)), ("indirect_source", (55.2, 108.0)),
                       ("direct", (63.2, 108.0))):
        scale = integration_scale(case, 10.0, 8.0)
        gs, gk = grid_offset(pinch, scale)
        e = model_inputs(pinch, scale=scale)([58.2 + gs], [113.0 - gk])
        assert (float(e["source_out"][0]), float(e["sink_out"][0])) == pytest.approx(want), case


def test_integration_lowers_the_cop_of_the_search(client):
    """Example 1: every case finds pumps. At one and the same operating point a
    water circuit widens the lift, so the COP falls from direct to indirect on
    both sides; Carnot reads the same temperatures as the model."""
    import json
    from app.config import EXAMPLES_DIR

    state = json.loads((EXAMPLES_DIR / "heat_integration_example_1.json").read_text(encoding="utf-8"))
    pinch = client.post("/api/analysis/project", json={"state": state}).json()["pinch"]
    for case in ("direct", "indirect_sink", "indirect_source", "indirect_both"):
        r = client.post("/api/analysis/hpi-optimization", json={"pinch_result": pinch, "integration": case})
        assert r.status_code == 200, r.text
        assert r.json()["feasible_points"], case

    body = dict(refrigerant="Butane_2", medium_sink="Water", T_source_in=73.0, T_source_out=58.6,
                T_sink_in=73.0, T_sink_out=113.0, delta_t_min=10.0)
    cop = {case: client.post("/api/analysis/cop-point", json={**body, "integration": case}).json()
           for case in ("direct", "indirect_sink", "indirect_source", "indirect_both")}
    assert cop["direct"]["cop_2t"] > cop["indirect_sink"]["cop_2t"] > cop["indirect_both"]["cop_2t"]
    assert cop["direct"]["cop_2t"] > cop["indirect_source"]["cop_2t"] > cop["indirect_both"]["cop_2t"]
    direct, both = cop["direct"], cop["indirect_both"]
    # Carnot reads what the model reads: 108.0 / 63.6 direct, T* 113.0 / 58.6
    # with a water circuit on both sides.
    assert direct["carnot_50"] == pytest.approx(0.5 * (108.0 + 273.15) / (108.0 - 63.6))
    assert both["carnot_50"] == pytest.approx(0.5 * (113.0 + 273.15) / (113.0 - 58.6))


def test_unrecovered_heat_scales_with_recovery_share():
    """d = (1 − p) · (hot duty − minimum cooling): 0 at 100 %, all of it at 0 %."""
    from types import SimpleNamespace
    from app.services.optimization.profiles import _unrecovered_heat

    pinch = SimpleNamespace(
        streams_data=[
            {"cp": 10, "ts": 150, "tt": 50},  # hot: 1000 kW
            {"cp": 5, "ts": 20, "tt": 120},  # cold
        ],
        cold_utility=300,
    )
    assert _unrecovered_heat(pinch, 100) == 0
    assert _unrecovered_heat(pinch, 0) == 700
    assert _unrecovered_heat(pinch, 40) == 420


def test_net_load_profiles_cut_pockets_on_their_own_side():
    """A pocket above the pinch (e.g. a large condensing stream across a few
    kelvin) becomes a vertical step in the sink; nothing of it may turn up in
    the source above the pinch. Below the pinch the same, mirrored."""
    from types import SimpleNamespace
    from app.modules.utility.heat_profiles import _net_load_profiles

    gcc = [(800, 130), (900, 95), (400, 90), (150, 80), (700, 79), (600, 75), (500, 70),
           (250, 62), (100, 60), (0, 50), (300, 40), (200, 30), (600, 10)]
    pinch = SimpleNamespace(pinch_temperature=50.0, grand_composite_curve={
        "H": [h for h, _ in gcc], "T": [t for _, t in gcc]})
    source, sink = _net_load_profiles(pinch)

    pts = lambda c: [(round(h, 3), round(t, 3)) for h, t in zip(c["H"], c["T"])]
    assert pts(sink) == [(800, 94), (400, 90), (150, 80), (150, 60.667), (100, 60), (0, 50)]
    assert pts(source) == [(0, 50), (200, 43.333), (200, 30), (600, 10)]
    assert max(source["T"]) == 50 and min(sink["T"]) == 50
