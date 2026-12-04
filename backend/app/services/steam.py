"""Saturated steam for a steam stream entered by its pressure: the saturation
temperature (IAPWS-IF97, region 4 backward equation) and the heat of
vaporisation (steam table, linear between 10 K steps). The same as the page's
frontend/src/utils/steam.ts (both held to tests/fixtures/stream_info_reference.json).
"""

from __future__ import annotations

import math
from typing import Any, Dict, List, Optional

_N = [
    0.11670521452767e4, -0.72421316703206e6, -0.17073846940092e2, 0.12020824702470e5,
    -0.32325550322333e7, 0.1491510861353e2, -0.48232657361591e4, 0.40511340542057e6,
    -0.23855557567849, 0.65017534844798e3,
]

# Heat of vaporisation, kJ/kg, at 0, 10, ..., 300 °C (saturated steam table).
_HFG = [
    2500.9, 2477.2, 2453.5, 2429.8, 2406.0, 2381.9, 2357.7, 2333.0, 2308.0, 2282.5, 2256.4, 2229.6,
    2202.1, 2173.7, 2144.3, 2113.8, 2082.0, 2048.8, 2014.2, 1977.9, 1939.7, 1899.7, 1857.4, 1812.8,
    1765.4, 1715.3, 1661.8, 1604.6, 1543.0, 1476.2, 1404.2,
]

CP_WATER = 4.19  # kJ/(kg·K), water and condensate when the stream gives none
PHASE_SPAN = 1.0  # K a phase change is spread over (the analysis needs a span)


def saturation_temperature(p_abs_bar: float) -> Optional[float]:
    """Saturation temperature, °C, at an absolute pressure in bar."""
    if not (0.00611657 <= p_abs_bar <= 220.64):
        return None
    beta = (p_abs_bar / 10) ** 0.25  # MPa
    e = beta * beta + _N[2] * beta + _N[5]
    f = _N[0] * beta * beta + _N[3] * beta + _N[6]
    g = _N[1] * beta * beta + _N[4] * beta + _N[7]
    d = (2 * g) / (-f - math.sqrt(f * f - 4 * e * g))
    t = (_N[9] + d - math.sqrt((_N[9] + d) ** 2 - 4 * (_N[8] + _N[9] * d))) / 2
    return t - 273.15


def vaporisation_enthalpy(t_sat: float) -> Optional[float]:
    """Heat of vaporisation, kJ/kg, at a saturation temperature in °C."""
    if not (0 <= t_sat <= 300):
        return None
    i = min(math.floor(t_sat / 10), len(_HFG) - 2)
    frac = t_sat / 10 - i
    return _HFG[i] + frac * (_HFG[i + 1] - _HFG[i])


def absolute_pressure(val: Optional[float], unit: Optional[str]) -> Optional[float]:
    """Absolute pressure in bar; "bar ü" (gauge) is the default, plain "bar" absolute."""
    if val is None:
        return None
    if unit in ("bar a", "bar"):
        return val
    if unit == "Pa":
        return val / 1e5
    if unit == "atm":
        return val * 1.01325
    return val + 1.01325  # bar ü


def steam_segments(p_abs: float, mdot: float, cp: Optional[float], tin: Optional[float],
                   tout: Optional[float]) -> Optional[Dict[str, Any]]:
    """A steam stream's parts. With an outlet (the condensate) it is waste heat:
    it condenses at T_s, then the condensate cools to the outlet. With an inlet
    (the feed water) it is a demand: the water is heated to T_s, then evaporates."""
    t_sat = saturation_temperature(p_abs)
    h_fg = None if t_sat is None else vaporisation_enthalpy(t_sat)
    if t_sat is None or h_fg is None:
        return None
    cpw = cp if cp is not None else CP_WATER
    latent = mdot * h_fg / PHASE_SPAN
    hot = tout is not None and (tin is None or tin > tout)
    segments: List[Dict[str, Any]] = []
    if hot:
        segments.append({"tin": t_sat, "tout": t_sat - PHASE_SPAN, "CP": latent, "part": "condensing"})
        if tout < t_sat - PHASE_SPAN:
            segments.append({"tin": t_sat - PHASE_SPAN, "tout": tout, "CP": mdot * cpw, "part": "condensate"})
    elif tin is not None:
        if tin < t_sat:
            segments.append({"tin": tin, "tout": t_sat, "CP": mdot * cpw, "part": "feed_water"})
        segments.append({"tin": t_sat, "tout": t_sat + PHASE_SPAN, "CP": latent, "part": "evaporating"})
    else:
        return None
    return {"tSat": t_sat, "hFg": h_fg, "segments": segments}
