"""The economic analysis as numbers: which pump is analysed, its results
against the reference system, and the data behind every chart (price
sensitivity, economic pump size, net present value over time).

The page, the scenario comparison, the HTML report and the MCP server all
read these numbers, so they agree. Wording and chart styling stay with
whoever displays them.
"""

from __future__ import annotations

import math
from dataclasses import replace as dc_replace
from datetime import date
from typing import Any, Dict, List, Literal, Optional, Sequence

from app.models.analysis import HPIOptimizationResult, OptimizedIntegrationPoint
from app.services.economics.formulas import (
    PAYBACK_HORIZON,
    EconInputs,
    EconReference,
    EconVariant,
    NpvOnly,
    break_even_el_price,
    evaluate,
    reference_cost,
)

RefType = Literal["gas", "oil", "eboiler"]

# Display units: prices in ct/kWh, rates and shares in %.
# Defaults follow VDI 4646 (2026) and VDI 2067 Blatt 1 (2012), except the
# specific investment of the heat pump. Each value, its source page and why
# it may differ: data/economic_calculation/economic_analysis_rationale.md.
DEFAULTS: Dict[str, float] = {
    "year": date.today().year + 1,
    "hours": 6000,  # VDI 4646 Tabelle 8: three-shift operation
    "i": 8,  # VDI 4646 p. 58: companies use 8–12 %; user decision 2026-11-09
    "T": 20,  # VDI 4646 p. 58 / VDI 2067 Tabelle 1: heating 20 years
    # Reference heater (gas condensing boiler, VDI 4646 Tabelle 8: η = 0,87 on
    # Hs). The fuel price is per kWh Hs and excludes CO₂, which is costed on Hi.
    "eta": 87,
    "hsHi": 1.11,  # natural gas H: Hs/Hi ≈ 1,11
    "pFuel": 6,
    # Not VDI 4646 (p. 57: constant prices): 3 %/a, user decision 2026-10-27.
    "rFuel": 3,
    "co2Fuel": 0.201,  # t/MWh on Hi (UBA); VDI 4646 p. 64 uses 202 g/kWh
    "co2Price": 55,  # BEHG fixed price 2025
    # Not VDI 4646 (p. 57: constant prices): 3 %/a, user decision 2026-12-01.
    "rCo2": 3,
    "boilerInvest": 0,  # efficiency case: the boiler exists (VDI 4646 Tabelle 8)
    "fMaintRef": 3,  # VDI 4646 Tabelle 8: f_k gas boiler 3 %
    # Electricity and heat pump.
    "pEl": 13,
    "rEl": 3,  # as rFuel
    "co2El": 0.352,  # UBA 2025, location-based
    "co2ElPriced": 0,  # 1 = add CO₂ cost on electricity
    # CO₂ balance in CO₂-equivalents incl. upstream chain (GEG 2024, Anlage 9),
    # instead of pure CO₂. The CO₂ costs always stay on pure CO₂.
    "co2e": 1,  # user decision 2026-11-09
    "co2eFuel": 0.240,
    "co2eEl": 0.560,
    "pDemand": 0,  # only if not already in the electricity price
    # Price of the heat pump itself per kW (machine only): SPH offers for large
    # industrial high-temperature heat pumps up to ~150 °C (≈ 1.000–1.200 €/kW).
    "specCost": 1000,
    "fPI": 1.25,  # VDI 4646 Tabelle 6, p. 59: planning and installation
    # System integration (periphery). VDI 4646 Tabelle 6 has 1,8, fitted to cheap
    # machines; 1,35 (user decision 2026-11-09): with a 1.000 €/kW machine
    # ≈ 1.690 €/kW installed.
    "fPer": 1.35,
    # User decision 2026-12-07: 5 % per year as the standard. VDI 2067
    # Tabelle A2 gives f_Inst 1 % + f_W+Insp 1,5 % = 2,5 % for an electric
    # heat pump; industrial high-temperature pumps need more upkeep.
    "fMaint": 5,
    "opHours": 5,  # VDI 2067 Tabelle A2: 5 h/a operation
    "wage": 100,  # €/h; VDI 4646 and VDI 2067 give no value
    "reinvestShare": 0,
    "reinvestYear": 10,
    "life": 20,  # VDI 2067 Tabelle A2: water/water heat pump 20 years
    "rInv": 0,  # constant prices, as the energy prices
    "funding": 0,
    "opFunding": 0,  # operating funding (e.g. BEW Modul 4): none by default
    "opFundingYears": 10,
    # Cooling the pump takes over. 0 % = the source is not actively cooled today.
    "coolShare": 0,
    "eer": 4,
}

# Reference heaters: picking one loads its efficiency, price and CO₂ factor.
# Efficiencies and prices on Hs, CO₂ factors on Hi.
PRESETS: Dict[str, Dict[str, float]] = {
    "gas": {"eta": 87, "hsHi": 1.11, "pFuel": 6, "co2Fuel": 0.201, "co2eFuel": 0.240},
    "oil": {"eta": 85, "hsHi": 1.06, "pFuel": 8, "co2Fuel": 0.266, "co2eFuel": 0.310},
    "eboiler": {"eta": 99, "hsHi": 1, "pFuel": 13, "co2Fuel": 0.352, "co2eFuel": 0.560},
}


def js_round(x: float) -> int:
    """Math.round: halves go up, unlike Python's round()."""
    return math.floor(x + 0.5)


def to_inputs(f: Dict[str, float], ref_type: str) -> EconInputs:
    return EconInputs(
        hours=f["hours"],
        eta=f["eta"] / 100,
        hsHi=f["hsHi"] or 1,
        pFuel=f["pFuel"] / 100,
        rFuel=f["rFuel"] / 100,
        co2Fuel=f["co2Fuel"],
        # The electric boiler's CO₂ cost follows the electricity setting.
        co2Priced=ref_type != "eboiler" or bool(f["co2ElPriced"]),
        co2Price=f["co2Price"],
        rCo2=f["rCo2"] / 100,
        pEl=f["pEl"] / 100,
        rEl=f["rEl"] / 100,
        co2El=f["co2El"],
        co2ElPriced=bool(f["co2ElPriced"]),
        i=f["i"] / 100,
        T=max(1, js_round(f["T"])),
        fMaint=f["fMaint"] / 100,
        opHours=f["opHours"],
        wage=f["wage"],
        funding=f["funding"] / 100,
        pDemand=f["pDemand"],
        coolShare=f["coolShare"] / 100,
        eer=f["eer"],
        reinvestShare=f["reinvestShare"] / 100,
        reinvestYear=js_round(f["reinvestYear"]),
        life=js_round(f["life"]),
        rInv=f["rInv"] / 100,
        boilerInvest=f["boilerInvest"],
        fMaintRef=f["fMaintRef"] / 100,
        opFunding=f["opFunding"] / 1000,
        opFundingYears=js_round(f["opFundingYears"]),
        co2eFuel=f["co2eFuel"] if f.get("co2e") else None,
        co2eEl=f["co2eEl"] if f.get("co2e") else None,
    )


def pick_pump(
    selected: Sequence[OptimizedIntegrationPoint], opt: Optional[HPIOptimizationResult]
) -> Optional[OptimizedIntegrationPoint]:
    """The one pump analysed, so the analysis stays readable however many are
    picked: the one the optimization chart boxes (optimizationChartPoints.ts
    boxPointsOf). A click appends every machine at that sink temperature to
    the selection, so the last entry's temperature is the one just clicked;
    of those, the largest heat output, then the highest COP. Taking the best
    of the whole selection instead kept the analysis on an earlier, larger
    pump however often another was clicked. Nothing picked: the default pump,
    as the optimization chart shows."""
    if selected:
        last = selected[-1].T_sink
        at_temp = [p for p in selected if abs(p.T_sink - last) < 0.01]
        return sorted(at_temp, key=lambda p: (-p.Q_demand, -p.COP))[0]
    return opt.max_q_point if opt else None


def econ_core(
    form: Dict[str, float],
    ref_type: str,
    selected: Sequence[OptimizedIntegrationPoint],
    opt: Optional[HPIOptimizationResult],
) -> Optional[Dict[str, Any]]:
    """The numbers alone, no text or charts: what the scenario comparison needs."""
    pump = pick_pump(selected, opt)
    if pump is None:
        return None
    points = [pump]
    inp = to_inputs(form, ref_type)
    # The reference supplies the largest demand (and cools the largest source)
    # among the variants, so every pump is compared against the same Ist-Situation.
    real_feasible = [p for p in (opt.feasible_points if opt else []) if not p.theoretical and p.COP > 0]
    # Every working pump the optimization found, real machines and archetypes
    # (Carnot, ...) alike: the size curve runs over all of them.
    all_feasible = [p for p in (opt.feasible_points if opt else []) if p.COP > 0]
    ref_pool = [*points, *([opt.max_q_point] if opt and opt.max_q_point else []), *real_feasible]
    ref_sys = EconReference(
        Q=max(p.Q_demand_total if p.Q_demand_total is not None else p.Q_demand for p in ref_pool),
        Qsrc=max(p.Q_source for p in ref_pool),
    )
    ref = reference_cost(inp, ref_sys)
    # Investment and specific investment are one value seen two ways: I = c_spez · Q.
    # Installed price per kW: the heat pump's own price × planning and
    # installation × integration (VDI 4646 eq. 26 factors).
    spec_total = form["specCost"] * form["fPI"] * form["fPer"]

    def capex_of(p: OptimizedIntegrationPoint) -> int:
        return js_round(spec_total * p.Q_demand)

    variants = [EconVariant(Q=p.Q_demand, Qsrc=p.Q_source, cop=p.COP, capex=capex_of(p)) for p in points]
    results = [evaluate(inp, ref_sys, v) for v in variants]
    break_even = [break_even_el_price(inp, ref_sys, v, inp.pFuel) for v in variants]
    return {
        "pump": pump,
        "points": points,
        "inp": inp,
        "allFeasible": all_feasible,
        "refSys": ref_sys,
        "ref": ref,
        "specTotal": spec_total,
        "capexOf": capex_of,
        "variants": variants,
        "results": results,
        "breakEven": break_even,
    }


def _axis_ct(today: float, lo_hi: float = 1) -> Dict[str, Any]:
    """Sensitivity window: from 0 to twice today's value, so today sits in the
    middle, with at most ~14 cells per axis."""
    hi = max(2 * today, lo_hi)
    step = next((st for st in (0.5, 1, 2, 5, 10, 20, 50, 100, 200, 500, 1000) if hi / st <= 14), 2000)
    return {"step": step, "ct": [float(f"{k * step:.2f}") for k in range(0, math.ceil(hi / step) + 1)]}


def _fixed(values: Sequence[float]) -> Dict[str, Any]:
    return {"step": values[1] - values[0], "ct": [float(v) for v in values]}


def _cop_axis(today: float) -> Dict[str, Any]:
    """COP from half to one and a half times the pump's, in tenths of it."""
    step = round(today / 10, 2) or 0.1
    return {"step": step, "ct": [round(today * k / 10, 2) for k in range(5, 16)]}


def _with_capex(core: Dict[str, Any], variant: EconVariant, spec: float, form: Dict[str, float]) -> EconVariant:
    """The variant at another price of the heat pump itself, €/kW (machine only)."""
    return dc_replace(variant, capex=js_round(spec * form["fPI"] * form["fPer"] * variant.Q))


# What the sensitivity heatmap and the tornado can vary, in the form's units:
# how a value goes into the calculation, the heatmap's axis around today's
# value, the step it rises by for the impact bars, and whether the net present
# value is linear in it (then the break-even between two cells is exact).
#   apply(inp, variant, value, form, core) -> (inp, variant)
#   step: ("rel", _) = + the chosen step (IMPACT_STEP %), ("abs", 1) = +1 unit
#   (rates and shares: points)
SENS_VARS: Dict[str, Dict[str, Any]] = {
    "pFuel": {"apply": lambda inp, v, x, f, c: (dc_replace(inp, pFuel=x / 100), v),
              "axis": lambda t: _axis_ct(t), "step": ("rel", 0.1), "linear": True},
    "pEl": {"apply": lambda inp, v, x, f, c: (dc_replace(inp, pEl=x / 100), v),
            "axis": lambda t: _axis_ct(t), "step": ("rel", 0.1), "linear": True},
    "co2Price": {"apply": lambda inp, v, x, f, c: (dc_replace(inp, co2Price=x), v),
                 "axis": lambda t: _axis_ct(t, 100), "step": ("rel", 0.1), "linear": True},
    "specCost": {"apply": lambda inp, v, x, f, c: (inp, _with_capex(c, v, x, f)),
                 "axis": lambda t: _axis_ct(t, 100), "step": ("rel", 0.1), "linear": True},
    "funding": {"apply": lambda inp, v, x, f, c: (dc_replace(inp, funding=x / 100), v),
                "axis": lambda t: _fixed(range(0, 90, 10)), "step": ("abs", 10), "lo": 0, "hi": 100,
                "linear": True},
    "hours": {"apply": lambda inp, v, x, f, c: (dc_replace(inp, hours=x), v),
              "axis": lambda t: {"step": 1000, "ct": [float(h) for h in (*range(1000, 9000, 1000), 8760)]},
              "step": ("rel", 0.1), "lo": 0, "hi": 8760, "linear": True},
    "i": {"apply": lambda inp, v, x, f, c: (dc_replace(inp, i=x / 100), v),
          "axis": lambda t: _fixed(range(0, 18, 2)), "step": ("abs", 1), "lo": 0, "linear": False},
    "rFuel": {"apply": lambda inp, v, x, f, c: (dc_replace(inp, rFuel=x / 100), v),
              "axis": lambda t: _fixed(range(-2, 9)), "step": ("abs", 1), "linear": False},
    "rEl": {"apply": lambda inp, v, x, f, c: (dc_replace(inp, rEl=x / 100), v),
            "axis": lambda t: _fixed(range(-2, 9)), "step": ("abs", 1), "linear": False},
    "rCo2": {"apply": lambda inp, v, x, f, c: (dc_replace(inp, rCo2=x / 100), v),
             "axis": lambda t: _fixed(range(-2, 9)), "step": ("abs", 1), "linear": False},
    "T": {"apply": lambda inp, v, x, f, c: (dc_replace(inp, T=max(1, js_round(x))), v),
          "axis": lambda t: _fixed(range(5, 35, 5)), "step": ("abs", 5), "lo": 1, "linear": False},
    "cop": {"apply": lambda inp, v, x, f, c: (inp, dc_replace(v, cop=x)),
            "axis": _cop_axis, "step": ("rel", 0.1), "lo": 1.01, "linear": False},
}
SENS_DEFAULT = ("pFuel", "pEl")
# Legacy keys of sens_base for the price pair.
_LEGACY_BASE = {"pFuel": "fuel", "pEl": "el"}


def sens_today(core: Dict[str, Any], form: Dict[str, float], var: str) -> float:
    """Today's value of a sensitivity variable, in the form's units."""
    return core["variants"][0].cop if var == "cop" else float(form[var])


def _npv_at(core: Dict[str, Any], form: Dict[str, float], values: Dict[str, float]) -> float:
    inp, variant = core["inp"], core["variants"][0]
    for var, x in values.items():
        inp, variant = SENS_VARS[var]["apply"](inp, variant, x, form, core)
    # evaluate(...)["npv"], bit for bit, without the rest of evaluate.
    return NpvOnly(inp, core["refSys"]).npv(variant)


def sensitivity(
    core: Dict[str, Any],
    form: Dict[str, float],
    sens_base: Optional[Dict[str, float]],
    x_var: str = SENS_DEFAULT[0],
    y_var: str = SENS_DEFAULT[1],
) -> Dict[str, Any]:
    """Net present value over two inputs (fuel × electricity price by default):
    each from its axis around today's value (or sens_base, so clicking a cell
    keeps the window). For the price pair also the break-even line."""
    if x_var == y_var:
        y_var = next(v for v in SENS_DEFAULT if v != x_var)

    def centre(var: str) -> float:
        base = sens_base or {}
        if var in base:
            return float(base[var])
        if _LEGACY_BASE.get(var) in base:
            return float(base[_LEGACY_BASE[var]])
        return sens_today(core, form, var)

    xa, ya = SENS_VARS[x_var]["axis"](centre(x_var)), SENS_VARS[y_var]["axis"](centre(y_var))
    xs, ys = xa["ct"], ya["ct"]
    z = [[_npv_at(core, form, {x_var: x, y_var: y}) for x in xs] for y in ys]
    out: Dict[str, Any] = {
        "x": x_var, "y": y_var, "xStep": xa["step"], "xVals": xs, "yStep": ya["step"], "yVals": ys, "z": z,
        "xToday": sens_today(core, form, x_var), "yToday": sens_today(core, form, y_var),
        "linear": bool(SENS_VARS[x_var]["linear"] and SENS_VARS[y_var]["linear"]),
    }
    if (x_var, y_var) == SENS_DEFAULT:
        # Break-even line: the electricity price at which KW = 0, per gas price.
        # On the cheaper-electricity side of it the heat pump beats the boiler.
        inp, ref_sys, variant = core["inp"], core["refSys"], core["variants"][0]
        be_x = [xs[0] - xa["step"] / 2, *xs, xs[-1] + xa["step"] / 2]
        be_y = []
        for g in be_x:
            p = break_even_el_price(inp, ref_sys, variant, g / 100)
            be_y.append(None if p is None else 100 * p)
        out.update({"gasStep": xa["step"], "gasCt": xs, "elStep": ya["step"], "elCt": ys, "beX": be_x, "beY": be_y})
    return out


IMPACT_STEP = 10.0  # % the relative inputs rise by on the impact bars, unless chosen


def impact(core: Dict[str, Any], form: Dict[str, float], rel_step: float = IMPACT_STEP,
           steps: Optional[Dict[str, float]] = None) -> Dict[str, Any]:
    """Each input raised on its own by its step (rel_step %, or a fixed amount
    for rates, shares and the period; see SENS_VARS), the others as entered:
    how far the net present value moves. Sorted by the size of the change.
    `steps` overrides the step of single inputs, in their own unit (% for a
    relative one, points or years otherwise); each bar says the step it used."""
    base = core["results"][0]["npv"]
    steps = steps or {}
    bars = []
    for var, spec in SENS_VARS.items():
        today = sens_today(core, form, var)
        kind, amount = spec["step"]
        step = float(steps.get(var, rel_step if kind == "rel" else amount))
        hi = today + (abs(today) * step / 100 if kind == "rel" else step)
        if "hi" in spec:
            hi = min(hi, spec["hi"])
        if hi - today < 1e-12:
            continue
        npv = _npv_at(core, form, {var: hi})
        bars.append({"var": var, "today": today, "hi": hi, "npv": npv, "delta": npv - base,
                     "kind": kind, "step": step})
    bars.sort(key=lambda b: -abs(b["delta"]))
    return {"base": base, "bars": bars, "relStep": rel_step}


def _best_per_size(core: Dict[str, Any], pool: Sequence[OptimizedIntegrationPoint]) -> List[Dict[str, Any]]:
    """Per size (1 % of the demand) the pump with the highest net present
    value, by heat output. Only pumps on the profiles count when there are any,
    as on the optimization chart: a source-limited pump covers only part of
    the demand above a high sink temperature at a poor COP; on-profile pumps
    come in duty steps wider than 1 %, so one landing in an empty step would be
    "the best of that size" and pull the line down to a loss that no sensible
    choice of pump makes."""
    inp, ref_sys, capex_of = core["inp"], core["refSys"], core["capexOf"]
    # evaluate(...)["npv"] for each pump, bit for bit, at a tenth of the cost.
    fast = NpvOnly(inp, ref_sys)
    size_best: Dict[int, Dict[str, Any]] = {}
    on_profile = [p for p in pool if not p.source_limited and not p.demand_limited]
    for p in on_profile or pool:
        npv = fast.npv(EconVariant(Q=p.Q_demand, Qsrc=p.Q_source, cop=p.COP, capex=capex_of(p)))
        bucket = js_round((100 * p.Q_demand) / ref_sys.Q)
        cur = size_best.get(bucket)
        if cur is None or npv > cur["npv"]:
            size_best[bucket] = {"p": p, "npv": npv}
    return sorted(size_best.values(), key=lambda s: s["p"].Q_demand)


def size_curve(core: Dict[str, Any]) -> Dict[str, Any]:
    """Economic heat pump size: every working pump from the optimization, real
    machines and archetypes alike, costed with the same inputs. Per size (1 %
    of the demand) the best one is kept, whatever its kind, so the line is the
    best you can do at each size and its peak is the economic optimum.

    Only the analysed pump's own kind made a project whose real machines do
    not fit (an archetype valid only at high sink temperatures, say) show a
    single point. The analysed pump is always on the line, even when it is not
    the best of its size or lies off the profiles, so the chart shows where it
    stands among the sizes."""
    pump = core["pump"]
    sizes = _best_per_size(core, core["allFeasible"])
    if not any(_same(s["p"], pump) for s in sizes):
        sizes = sorted([*sizes, {"p": pump, "npv": core["results"][0]["npv"]}], key=lambda s: s["p"].Q_demand)
    optimum = None
    for s in sizes:
        if optimum is None or s["npv"] > optimum["npv"]:
            optimum = s
    return {"sizes": sizes, "optimum": optimum}


def _same(a: OptimizedIntegrationPoint, b: OptimizedIntegrationPoint) -> bool:
    """One and the same operating point."""
    return (a.Q_demand, a.Q_source, a.COP, a.T_sink, a.T_source, a.refrigerant) == (
        b.Q_demand, b.Q_source, b.COP, b.T_sink, b.T_source, b.refrigerant)


def npv_runs(core: Dict[str, Any]) -> Dict[str, Any]:
    """Kapitalwert over time for every pump, run past T up to the payback
    horizon so the year a pump turns profitable shows even when that is after
    T. Up to T the curve is the period's own: the longer run would buy a
    replacement at the end of the service life, which the period does not."""
    inp, ref_sys = core["inp"], core["refSys"]
    runs = []
    for v, r in zip(core["variants"], core["results"]):
        long = evaluate(dc_replace(inp, T=PAYBACK_HORIZON), ref_sys, v, with_irr=False)["npvCurve"]
        runs.append([r["npvCurve"][j] if j <= inp.T else y for j, y in enumerate(long)])
    crossings: List[Optional[float]] = []
    for c in runs:
        k = next((j for j, y in enumerate(c) if y >= 0), -1)
        crossings.append(None if k == -1 else 0 if k == 0 else k - 1 + -c[k - 1] / (c[k] - c[k - 1]))
    last_crossing = max([0, *[0 if c is None else math.ceil(c) + 3 for c in crossings]])
    k_max = min(PAYBACK_HORIZON, max(inp.T, last_crossing))
    return {"runs": runs, "crossings": crossings, "kMax": k_max}


def economics(
    form: Dict[str, float],
    ref_type: str,
    selected: Sequence[OptimizedIntegrationPoint],
    opt: Optional[HPIOptimizationResult],
    sens_base: Optional[Dict[str, float]] = None,
    sens_x: str = SENS_DEFAULT[0],
    sens_y: str = SENS_DEFAULT[1],
    impact_step: float = IMPACT_STEP,
    impact_steps: Optional[Dict[str, float]] = None,
) -> Optional[Dict[str, Any]]:
    """Everything the economic analysis shows, as numbers."""
    core = econ_core(form, ref_type, selected, opt)
    if core is None:
        return None
    return {
        "core": core,
        "sensitivity": sensitivity(core, form, sens_base, sens_x, sens_y),
        "impact": impact(core, form, impact_step, impact_steps),
        "size": size_curve(core),
        "npv": npv_runs(core),
    }

