"""Where each heat pump's COP comes from: the trained model (2 or 4
temperatures), the literature archetypes, or a formula the user typed in."""

from __future__ import annotations
import os
import json
import numpy as np
import pandas as pd
import joblib

from app.config_optimization import OPTIMIZATION_CONFIG
from app.services.optimization.fast_model import fast
from app.utils.cop_formula import (
    build_variables,
    compile_formula,
    evaluate_formula,
)

# Cache the model and alternatives so we don't load them on every request
_model_cache = None
_alternatives_cache = None

def _load_model_and_data():
    global _model_cache, _alternatives_cache
    if _model_cache is not None and _alternatives_cache is not None:
        return _model_cache, _alternatives_cache

    model_path = OPTIMIZATION_CONFIG["model_path"]
    ranges_path = OPTIMIZATION_CONFIG["ranges_path"]

    if not os.path.exists(model_path):
        raise FileNotFoundError(f"Model file not found at {model_path}. Make sure it is mounted or copied.")

    _model_cache = joblib.load(model_path)

    if not os.path.exists(ranges_path):
        raise FileNotFoundError(
            f"COP ranges file not found at {ranges_path}. "
            "Regenerate it with models/cop/cop_analysis/export_cop_ranges.py and commit it."
        )

    with open(ranges_path, encoding="utf-8") as fh:
        payload = json.load(fh)

    entries = payload.get("alternatives") if isinstance(payload, dict) else payload
    if not entries:
        raise ValueError(f"COP ranges file at {ranges_path} contains no alternatives.")

    required = (
        "name", "Kältemittel_stufen", "medium_sink", "refrigerant_type",
        "hp_level", "T_src_min", "T_src_max", "T_sink_min", "T_sink_max",
        "cop_min", "cop_max",
    )

    alts = []
    for entry in entries:
        if missing := [key for key in required if key not in entry]:
            raise ValueError(
                f"Entry {entry.get('name', '?')} in {ranges_path} is missing: {missing}. "
                "Regenerate the file with models/cop/cop_analysis/export_cop_ranges.py."
            )
        alt = {key: entry[key] for key in required}
        for key in ("T_src_min", "T_src_max", "T_sink_min", "T_sink_max", "cop_min", "cop_max"):
            alt[key] = float(alt[key])
        # The temperature approaches are an operating assumption, not a property
        # of the training data, so they stay in the config.
        alt["deltaT_evap"] = OPTIMIZATION_CONFIG["deltaT_evap"]
        alt["deltaT_cond"] = OPTIMIZATION_CONFIG["deltaT_cond"]
        # Every alternative carries its own COP source. Model-backed ones call
        # the regressor; a user formula supplies its own callable with the same
        # signature, so the optimisation loop below never has to branch.
        alt["cop_fn"] = _model_cop_fn(alt)
        # Where the simulations lie (optional in older ranges files): per sink
        # outlet the source outlets seen, and the spreads on both sides.
        for key in ("coverage", "source_spread", "sink_spread"):
            if key in entry:
                alt[key] = entry[key]
        alts.append(alt)

    _alternatives_cache = alts
    return _model_cache, _alternatives_cache


def _model_cop_fn(alt):
    """COP callable backed by the trained regressor, for one alternative."""
    def predict(t_source_model, t_sink_model):
        model, _ = _load_model_and_data()
        # model.predict, bit for bit, without sklearn's per-call checks.
        return fast(model).predict({
            "T_Rücklauf_Quelle": t_source_model,
            "T_Vorlauf_Senke": t_sink_model,
            "Medium_Senke": alt["medium_sink"],
            "Kältemittel_stufen": alt["Kältemittel_stufen"],
        }, n=len(t_source_model))
    return predict


_model_4t_cache = None


def _model_4t():
    global _model_4t_cache
    if _model_4t_cache is None:
        path = OPTIMIZATION_CONFIG["model_path_4t"]
        if not os.path.exists(path):
            raise FileNotFoundError(
                f"4-temperature model not found at {path}. "
                "Create it with models/cop/cop_analysis/train_cop_4t.py."
            )
        _model_4t_cache = joblib.load(path)
    return _model_4t_cache


def _four_t_frame(alt, source_in, source_out, sink_in, sink_out):
    """The 4-temperature model's input rows: one per point, all lists."""
    n = len(source_out)
    return pd.DataFrame({
        "T_Vorlauf_Quelle": source_in,
        "T_Rücklauf_Quelle": source_out,
        "T_Rücklauf_Senke": sink_in,
        "T_Vorlauf_Senke": sink_out,
        "Medium_Senke": [alt["medium_sink"]] * n,
        "Kältemittel_stufen": [alt["Kältemittel_stufen"]] * n,
    })


#: The four temperatures a heat pump model can see. A searched one follows the
#: optimizer along its profile; the rest stay at the pinch.
TEMPERATURES = ("source_in", "source_out", "sink_in", "sink_out")
SEARCH_DEFAULT = ("source_out", "sink_out")

#: Temperature scale the models see, as offsets in ΔTmin/2:
#: (source fixed, source grid, sink fixed, sink grid). A source temperature
#: gets k · ΔTmin/2 added, a sink temperature k · ΔTmin/2 subtracted.
#:   double   fixed at pinch − ΔTmin/2 / pinch + ΔTmin/2 on top of the shifted
#:            grid: the ΔTmin/2 counted twice (the original behaviour)
#:   shifted  fixed at the pinch itself, grid as is: shifted once, the
#:            literature's convention for utilities on the GCC
#:   real     the process streams' own temperatures: source + ΔTmin/2,
#:            sink − ΔTmin/2, fixed and grid alike
#: and the four ways to connect the heat pump (INTEGRATIONS), as in the EUSI
#: sketch (data/EUSI_Skizze_Temperaturen.pptx). Direct: the process streams
#: run through evaporator and condenser, so the pump works at the process's own
#: (real) temperatures, T_Source,out = T*_Source + ΔTmin/2 and T_Sink,out =
#: T*_Sink − ΔTmin/2 (steam on the sink side is direct too: the condenser
#: raises the steam itself). Indirect on a side: a water circuit with one more
#: heat exchanger in between costs another ΔTmin/2 there, the pump has to reach
#: the process requirement ± ΔTmin/2 = T*: e.g. 108 °C needed → 113 °C.
TEMP_SCALES = {
    "double": (-1.0, 0.0, -1.0, 0.0),
    "shifted": (0.0, 0.0, 0.0, 0.0),
    "real": (1.0, 1.0, 1.0, 1.0),
    "direct": (1.0, 1.0, 1.0, 1.0),
    "indirect_sink": (1.0, 1.0, 0.0, 0.0),
    "indirect_source": (0.0, 0.0, 1.0, 1.0),
    "indirect_both": (0.0, 0.0, 0.0, 0.0),
}
INTEGRATIONS = ("direct", "indirect_sink", "indirect_source", "indirect_both")


def integration_scale(integration, delta_t_min, circuit_dt=None):
    """An integration case as a scale in K (fixed source, grid source, fixed
    sink, grid sink): a direct side at the process temperature (ΔTmin/2 off
    the shifted scale), a side with a water circuit circuit_dt beyond that
    (ΔTmin/2 by default, so T* itself; any other value can be set)."""
    half = float(delta_t_min) / 2.0
    extra = half if circuit_dt is None else float(circuit_dt)
    src = half - (extra if integration in ("indirect_source", "indirect_both") else 0.0)
    snk = half - (extra if integration in ("indirect_sink", "indirect_both") else 0.0)
    return (src, src, snk, snk)


def _offsets(scale, half):
    """The scale's four offsets in K: a named scale counts in ΔTmin/2, a
    tuple (from integration_scale) is already in K."""
    if isinstance(scale, tuple):
        return scale
    return tuple(k * half for k in TEMP_SCALES[scale])


def _is_integration(scale):
    return isinstance(scale, tuple) or scale in INTEGRATIONS


def grid_offset(pinch, scale="double"):
    """What the optimizer adds to a grid source temperature and subtracts from
    a grid sink one before any model sees it: (source, sink) in K."""
    k = _offsets(scale, float(pinch.T_min) / 2.0)
    return k[1], k[3]


def fixed_temperatures(pinch, scale="double"):
    """Where the temperatures that do not follow the search sit: the pinch,
    moved by the scale's fixed offsets. {"source": …, "sink": …} in °C."""
    k = _offsets(scale, float(pinch.T_min) / 2.0)
    p = float(pinch.pinch_temperature)
    return {"source": p + k[0], "sink": p - k[2]}


def model_inputs(pinch, search=SEARCH_DEFAULT, scale="double"):
    """(grid source T, grid sink T) -> the four temperatures the models see.

    A searched temperature takes the grid value of its side (source or sink),
    already on `scale`; a fixed one sits at the pinch, moved by the scale's
    fixed offset (TEMP_SCALES). The default searches source out and sink out.
    """
    fixed = fixed_temperatures(pinch, scale)

    def inputs(t_src, t_snk):
        grid = {"source": np.asarray(t_src, dtype=float), "sink": np.asarray(t_snk, dtype=float)}
        return {key: grid[key.split("_")[0]] if key in search
                else np.full_like(grid[key.split("_")[0]], fixed[key.split("_")[0]])
                for key in TEMPERATURES}
    return inputs


def _two_temperature_alternatives(alternatives, pinch, search=SEARCH_DEFAULT, scale="double"):
    """The 2-temperature model reads source out and sink out, as selected."""
    inputs = model_inputs(pinch, search, scale)

    def wrap(fn):
        def predict(t_src, t_snk):
            e = inputs(t_src, t_snk)
            return fn(e["source_out"], e["sink_out"])
        return predict

    return [dict(alt, cop_fn=wrap(alt["cop_fn"])) for alt in alternatives]


#: The largest spreads the supplier data holds (data/cop_modelling): the source
#: is cooled by 5 or 10 K, a water sink heated by 10 to 30 K. A steam sink is
#: always 60 K in the data: feed water warmed and evaporated, not a process
#: spread, so it is not taken from the pinch.
SOURCE_SPREAD_MAX = 10.0
SINK_SPREAD_MAX = {"Water": 30.0}
STEAM_SINK_SPREAD = 60.0


def capped_inlets(medium_sink, source_out, source_pinch, sink_out, sink_pinch):
    """The inlets for given outlets: as far toward the pinch as the pinch
    allows, but no further than the data's largest spread. With the outlet
    fixed a larger spread raises the COP on both sides, so this is the best
    spread that stays both inside the pinch and inside the data. A gap below
    the data's smallest spread still takes the pinch (the pinch is never
    crossed). A steam sink is always sink out − 60 K."""
    src_out = np.asarray(source_out, float)
    snk_out = np.asarray(sink_out, float)
    src_gap = np.asarray(source_pinch, float) - src_out
    src_in = src_out + np.where(src_gap > 0, np.minimum(src_gap, SOURCE_SPREAD_MAX), src_gap)
    if medium_sink == "Steam":
        snk_in = snk_out - STEAM_SINK_SPREAD
    else:
        snk_gap = snk_out - np.asarray(sink_pinch, float)
        cap = SINK_SPREAD_MAX.get(medium_sink, np.inf)
        snk_in = snk_out - np.where(snk_gap > 0, np.minimum(snk_gap, cap), snk_gap)
    return src_in, snk_in


def trained_mask(alt, source_in, source_out, sink_in, sink_out, tol=1e-6):
    """True where all four temperatures lie where this heat pump was simulated:
    the sink outlet inside its range, the source outlet between the lowest and
    highest one seen at that sink outlet (interpolated between the 10 K steps;
    the lift is limited, so the area is no box), and both spreads inside the
    simulated ones. Without coverage in the ranges file everything passes."""
    so = np.asarray(source_out, float)
    ko = np.asarray(sink_out, float)
    ok = np.ones(np.broadcast(so, ko).shape, bool)
    cov = alt.get("coverage")
    if cov:
        k, lo, hi = (np.array(c, float) for c in zip(*cov))
        ok &= (ko >= k[0] - tol) & (ko <= k[-1] + tol)
        ok &= (so >= np.interp(ko, k, lo) - tol) & (so <= np.interp(ko, k, hi) + tol)
    for key, spread in (("source_spread", np.asarray(source_in, float) - so),
                        ("sink_spread", ko - np.asarray(sink_in, float))):
        if alt.get(key):
            lo, hi = alt[key]
            ok &= (spread >= lo - tol) & (spread <= hi + tol)
    return ok


def _four_temperature_alternatives(alternatives, pinch, search=SEARCH_DEFAULT, scale="double"):
    """The same refrigerants, scored by the model that sees all four temperatures.

    By default the grid varies two of them (source return, sink supply); the
    two inlets go toward the pinch, capped at the data's largest spread
    (capped_inlets). An inlet in `search` follows the grid instead. The
    envelopes in the ranges file are shared with the 2-temperature model,
    which was fitted on the same data.
    """
    model = _model_4t()
    inputs = model_inputs(pinch, search, scale)

    def make_fns(alt):
        def inlets(t_source_model, t_sink_model):
            e = inputs(t_source_model, t_sink_model)
            src_in, snk_in = capped_inlets(alt["medium_sink"], e["source_out"], e["source_in"],
                                           e["sink_out"], e["sink_in"])
            if "source_in" in search:
                src_in = e["source_in"]
            if "sink_in" in search:
                snk_in = e["sink_in"]
            return e, src_in, snk_in

        def predict(t_source_model, t_sink_model):
            # Only where the simulations lie (trained_mask): elsewhere the
            # model extrapolates, so those points get no COP (NaN, which the
            # search never takes).
            e, src_in, snk_in = inlets(t_source_model, t_sink_model)
            src_in, snk_in = np.broadcast_to(src_in, np.shape(e["source_out"])), np.broadcast_to(
                snk_in, np.shape(e["sink_out"]))
            ok = trained_mask(alt, src_in, e["source_out"], snk_in, e["sink_out"])
            cop = np.full(ok.shape, np.nan)
            if ok.any():
                # model.predict, bit for bit, without sklearn's per-call checks.
                cop[ok] = fast(model).predict({
                    "T_Vorlauf_Quelle": np.asarray(src_in, float)[ok],
                    "T_Rücklauf_Quelle": np.asarray(e["source_out"], float)[ok],
                    "T_Rücklauf_Senke": np.asarray(snk_in, float)[ok],
                    "T_Vorlauf_Senke": np.asarray(e["sink_out"], float)[ok],
                    "Medium_Senke": alt["medium_sink"],
                    "Kältemittel_stufen": alt["Kältemittel_stufen"],
                }, n=int(ok.sum()))
            return cop

        return predict, lambda s, k: inlets(s, k)[1:]

    out = []
    for alt in alternatives:
        predict, inlets_fn = make_fns(alt)
        out.append(dict(alt, cop_fn=predict, inlets_fn=inlets_fn, four_t=True))
    return out


# What the training data covers (3,468 simulated points; the data itself stays
# off the server): the source is cooled by 5 or 10 K, the sink heated by 10 to
# 60 K. Outside that the 4-temperature model extrapolates.
SOURCE_SPREAD = (5.0, 10.0)
SINK_SPREAD = (10.0, 60.0)


def cop_at(refrigerant, medium_sink, t_source_in, t_source_out, t_sink_in, t_sink_out, delta_t_min=0.0,
           integration=None, circuit_dt=None):
    """One operating point rated every way the optimization can: both trained
    models and the Carnot reference, with what falls outside the training data.

    Temperatures in °C on the scale the optimization uses (shifted). Carnot
    reads sink out and source out at the real temperatures, ΔTmin/2 off them.
    With an integration (INTEGRATIONS) all four are first moved to what the
    heat pump sees in that case, and Carnot reads the same two the model does
    (with a water circuit: T* on that side, e.g. 113 instead of 108).
    Raises KeyError for a refrigerant/medium the models do not know.
    """
    from app.modules.heat_pump_integration.heat_pump_integration import carnot_cop

    _, alts = _load_model_and_data()
    alt = next((a for a in alts if a["name"] == refrigerant and a["medium_sink"] == medium_sink), None)
    if alt is None:
        raise KeyError(f"No trained heat pump {refrigerant} with sink medium {medium_sink}.")

    real_sink, real_source = t_sink_out - delta_t_min / 2.0, t_source_out + delta_t_min / 2.0
    if integration is not None:
        k = integration_scale(integration, delta_t_min, circuit_dt)
        t_source_in, t_source_out = t_source_in + k[0], t_source_out + k[1]
        t_sink_in, t_sink_out = t_sink_in - k[2], t_sink_out - k[3]
    cop_2t = float(alt["cop_fn"]([t_source_out], [t_sink_out])[0])
    cop_4t = float(_model_4t().predict(
        _four_t_frame(alt, [t_source_in], [t_source_out], [t_sink_in], [t_sink_out]))[0])
    if integration is not None:
        real_sink, real_source = t_sink_out, t_source_out
    lift = real_sink - real_source
    carnot = float(carnot_cop(real_sink, lift)) if lift > 0 else None

    checks = []
    for side, cooled_or_heated, (lo, hi) in (
        ("source", t_source_in - t_source_out, tuple(alt.get("source_spread") or SOURCE_SPREAD)),
        ("sink", t_sink_out - t_sink_in, tuple(alt.get("sink_spread") or SINK_SPREAD)),
    ):
        if cooled_or_heated <= 0:
            checks.append({"code": f"{side}_reversed"})
        elif not lo <= cooled_or_heated <= hi:
            checks.append({"code": f"{side}_spread", "value": round(cooled_or_heated, 1), "min": lo, "max": hi})
    for side, value, lo, hi in (("source", t_source_out, alt["T_src_min"], alt["T_src_max"]),
                                ("sink", t_sink_out, alt["T_sink_min"], alt["T_sink_max"])):
        if not lo <= value <= hi:
            checks.append({"code": f"{side}_range", "value": value, "min": lo, "max": hi})
    # Both outlets inside their ranges, but not together: the lift was never simulated.
    in_box = not any(c["code"].endswith("_range") for c in checks)
    if in_box and alt.get("coverage") and not trained_mask(
            {"coverage": alt["coverage"]}, [t_source_in], [t_source_out], [t_sink_in], [t_sink_out])[0]:
        checks.append({"code": "lift_range", "value": round(t_sink_out - t_source_out, 1)})

    return {"cop_4t": cop_4t, "cop_2t": cop_2t, "carnot_50": carnot,
            "carnot_ideal": 2 * carnot if carnot is not None else None, "checks": checks}


def _formula_alternative(spec):
    """Turn a user's CopFormulaSpec into an entry the optimiser understands.

    Raises FormulaError if the expression is not acceptable; the caller turns
    that into a 400 rather than a 500.
    """
    code = compile_formula(spec.expression)

    def predict(t_source_model, t_sink_model):
        return evaluate_formula(code, build_variables(t_source_model, t_sink_model))

    return {
        "name": spec.name or "Custom formula",
        "Kältemittel_stufen": spec.name or "Custom formula",
        "medium_sink": spec.medium_sink,
        # Tags the point in the results table and colours it apart from the
        # Natural/Synthetic families that come from the model.
        "refrigerant_type": "Custom formula",
        "hp_level": spec.hp_level,
        "T_src_min": float(spec.T_source_min),
        "T_src_max": float(spec.T_source_max),
        "T_sink_min": float(spec.T_sink_min),
        "T_sink_max": float(spec.T_sink_max),
        "cop_min": float(spec.cop_min),
        "cop_max": float(spec.cop_max),
        "deltaT_evap": OPTIMIZATION_CONFIG["deltaT_evap"],
        "deltaT_cond": OPTIMIZATION_CONFIG["deltaT_cond"],
        "cop_fn": predict,
    }


def _theoretical_alternatives():
    """The literature technology archetypes, shaped like model alternatives.

    The HPI panel above evaluates these same five correlations at a single sink
    temperature. Here they are swept through the optimiser's full grid so they
    appear as curves alongside the trained refrigerants, which is only valid
    because both sides use the identical shifted-temperature convention and the
    identical duty relation Q_sink = Q_source * COP/(COP-1).

    Each archetype is only rated inside its own sink/lift window, so the COP
    callable returns -1 outside it: the optimiser already discards any COP <= 1,
    which enforces the window without touching its loop.
    """
    from app.modules.heat_pump_integration.heat_pump_integration import (
        HP_OPERATING_WINDOWS,
        HP_COP_CORRELATIONS,
        HP_COP_FORMULAS,
    )

    alts = []
    for name, window in HP_OPERATING_WINDOWS.items():
        correlation = HP_COP_CORRELATIONS[name]

        def make_fn(correlation=correlation, window=window):
            def predict(t_source_model, t_sink_model):
                t_src = np.asarray(t_source_model, dtype=float)
                t_snk = np.asarray(t_sink_model, dtype=float)
                lift = t_snk - t_src
                with np.errstate(all="ignore"):
                    cop = np.asarray(correlation(t_snk, lift), dtype=float)
                # Outside the rated window the regression is extrapolation, not
                # a machine anyone can buy. -1 makes the optimiser drop it.
                in_window = (
                    (t_snk >= window["t_sink_min"]) & (t_snk <= window["t_sink_max"])
                    & (lift >= window["dt_min"]) & (lift <= window["dt_max"])
                )
                return np.where(in_window & np.isfinite(cop), cop, -1.0)
            return predict

        alts.append({
            "name": name,
            "Kältemittel_stufen": name,
            "medium_sink": "—",
            "refrigerant_type": "Theoretical",
            "hp_level": "—",
            "T_src_min": -273.0,
            "T_src_max": 10000.0,
            "T_sink_min": float(window["t_sink_min"]),
            "T_sink_max": float(window["t_sink_max"]),
            # The same ceiling the HPI panel clamps to, so a technology cannot
            # look better here than it does above.
            "cop_min": 1.0,
            "cop_max": 15.0,
            "deltaT_evap": OPTIMIZATION_CONFIG["deltaT_evap"],
            "deltaT_cond": OPTIMIZATION_CONFIG["deltaT_cond"],
            "cop_fn": make_fn(),
            "theoretical": True,
            # Renders the published formula with a point's own temperatures.
            "formula_fn": HP_COP_FORMULAS.get(name),
        })
    return alts


def _carnot_reference(alternatives, pinch, search=SEARCH_DEFAULT, scale="double"):
    """The Carnot reference: 50 % of T_sink,out / (T_sink,out − T_source,out),
    both at the process streams' real temperatures (shifted ∓ ΔTmin/2) for the
    old temp scales; for an integration case (INTEGRATIONS) at the very
    temperatures the models see, water circuit included. Example 1: 0.5 × (108.0 + 273.15) / (108.0 − 63.6) = 4.29.
    The other archetypes stay only where they beat that line; elsewhere -1
    makes the optimiser drop them.
    """
    from app.modules.heat_pump_integration.heat_pump_integration import (
        HP_COP_FORMULAS, carnot_cop,
    )

    # The grid reaches cop_fn grid_offset off the shifted scale; real sits
    # ΔTmin/2 off it, whatever the scale or the way the pump is connected.
    gs_src, gs_snk = grid_offset(pinch, scale)
    half = float(pinch.T_min) / 2.0
    off_src, off_snk = half - gs_src, half - gs_snk
    if _is_integration(scale):
        off_src = off_snk = 0.0

    def carnot(t_src, t_snk):
        t_snk = np.asarray(t_snk, dtype=float) - off_snk
        lift = t_snk - (np.asarray(t_src, dtype=float) + off_src)
        with np.errstate(all="ignore"):
            return np.where(lift > 0, carnot_cop(t_snk, lift), -1.0)

    def formula(t_sink, dt):
        sink, source = t_sink - off_snk, t_sink - dt + off_src
        return HP_COP_FORMULAS["Carnot"](sink, sink - source)

    def beats_carnot(fn):
        def predict(t_src, t_snk):
            cop = np.asarray(fn(t_src, t_snk), dtype=float)
            return np.where(cop > carnot(t_src, t_snk), cop, -1.0)
        return predict

    out = []
    for alt in alternatives:
        if alt["name"] == "Carnot":
            alt = dict(alt, cop_fn=carnot, formula_fn=formula)
        elif alt.get("theoretical"):
            alt = dict(alt, cop_fn=beats_carnot(alt["cop_fn"]))
        out.append(alt)
    return out


def _calculation_details(alt, t_source, t_sink):
    """The formula behind one point's COP, with its own temperatures filled in.

    Archetypes carry a published correlation that can be written out; a trained
    refrigerant does not, so it gets a short statement of where its COP came
    from instead of a fake formula.
    """
    formula_fn = alt.get("formula_fn")
    if formula_fn is not None:
        try:
            return formula_fn(t_sink, t_sink - t_source)
        except Exception:
            # A help bubble is never worth failing an analysis over.
            return None
    return (
        f"Regression over heat pump simulation data from a manufacturer "
        f"parameter study, evaluated for {alt['name']} (sink medium "
        f"{alt['medium_sink']}, {alt['hp_level']} stage(s)) at "
        f"T_source = {t_source:.1f} °C, T_sink = {t_sink:.1f} °C."
    )
