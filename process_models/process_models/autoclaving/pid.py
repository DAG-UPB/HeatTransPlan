"""Simplified P&ID of this model, drawn from a model result: the example's
in the notebook (saved as pid.svg), the user's values in the app.
Kept in step with the notebook's draw_pid."""
from __future__ import annotations

from ..pid_kit import (  # noqa: F401
    COLD, FOOT, HOT, Circle, FancyBboxPatch, Polygon, Rectangle, Sketch, footer, new_pid, np, subplots,
)


def draw_pid(res):
    """Simplified P&ID of a steam autoclave with cooling water and drain."""
    v = res.inputs
    fig, ax, s = new_pid("Autoclaving (batch sterilization) - simplified P&ID")
    ax.add_patch(FancyBboxPatch((5.0, 2.4), 7.0, 3.2, boxstyle="round,pad=0.0,rounding_size=1.2",
                                fc="white", ec="k", lw=1.8, zorder=3))
    for xb in (6.0, 7.9, 9.8):
        ax.add_patch(Rectangle((xb, 2.9), 1.5, 1.6, fc="#f3e3d3", ec="k", lw=1.0, hatch="//", zorder=4))
    s.text(8.5, 5.05, f"A-101 Autoclave: product {v['m_product']:,.0f} kg + packaging {v['m_packaging']:,.0f} kg", zorder=5)
    # ---- steam in --------------------------------------------------------------------------------
    s.line([1.6, 6.2], [7.0, 7.0]); s.line([6.2, 6.2], [7.0, 5.6]); s.arrow(2.4, 7.0, 2.8, 7.0)
    s.valve_h(4.0, 7.0); s.text(4.0, 6.55, "TV-101", fontsize=8)
    s.text(0.3, 7.4, "steam / hot utility in" + (f", {v['T_utility_in']:.0f} degC" if v["T_utility_in"] is not None else ""),
           ha="left", fontsize=7.5)
    # ---- cooling water in --------------------------------------------------------------------------
    s.line([15.4, 10.8], [7.0, 7.0]); s.line([10.8, 10.8], [7.0, 5.6]); s.arrow(14.6, 7.0, 14.2, 7.0)
    s.valve_h(13.0, 7.0); s.text(13.0, 6.55, "TV-102", fontsize=8)
    s.text(15.5, 7.4, "cooling water in", ha="left", fontsize=7.5)
    s.signal([8.5, 8.5], [5.6, 6.4]); s.bubble(8.5, 6.82, "TIC", "101", f"T_steri = {v['T_steri']:.0f} degC", gid="T_steri")
    # ---- drain --------------------------------------------------------------------------------------
    s.line([8.5, 8.5], [2.4, 1.2]); s.line([8.5, 13.6], [1.2, 1.2]); s.valve_h(11.0, 1.2); s.arrow(12.4, 1.2, 12.8, 1.2)
    s.text(13.7, 1.2, "condensate / cooling water out", ha="left", fontsize=7.5)
    # ---- duties per phase, without a frame (the minutes can be changed in the app) --------------------
    rows = [
        (f"Heating, Eq. (12): {res.Q_heating:,.1f} kW for {v['t_heating_min']:g} min", COLD, "t_heating_min"),
        (f"Holding, Eq. (14): {res.Q_holding:,.1f} kW for {v['t_holding_min']:g} min", "k", "t_holding_min"),
        (f"Cooling, Eq. (13): {res.Q_cooling:,.1f} kW for {v['t_cooling_min']:g} min", HOT, "t_cooling_min"),
        (f"Heat demand per batch: {res.E_demand_MJ:,.1f} MJ", "k", None),
        (f"{v['T_start']:g} -> {v['T_steri']:g} -> {v['T_final']:g} degC, cycle {res.t_cycle_min:g} min", "k", None),
    ]
    # heating = heat sink (blue), cooling = heat source (red), as the streams it hands over
    for k, (row, color, key) in enumerate(rows):
        s.text(13.5, 4.56 - 0.33 * k, row, ha="left", fontsize=8.5, color=color, gid=key)
    footer(ax, FOOT + " Batch: heating, holding and cooling run one after another.\n"
           f"Heat capacity of product, packaging and autoclave: {res.heat_capacity_kJ_K:,.0f} kJ/K; "
           f"losses A*U = {v['loss_area'] * v['U_value']:,.1f} W/K")
    return fig
