"""Simplified P&ID of this model, drawn from a model result: the example's
in the notebook (saved as pid.svg), the user's values in the app.
Kept in step with the notebook's draw_pid."""
from __future__ import annotations

from ..pid_kit import (  # noqa: F401
    COLD, FOOT, HOT, Circle, FancyBboxPatch, Polygon, Rectangle, Sketch, footer, new_pid, np, subplots,
)


def draw_pid(res):
    """Simplified P&ID of a spray dryer with air heater and exhaust air cooler."""
    v = res.inputs
    fig, ax, s = new_pid("Convective drying (spray dryer) - simplified P&ID")
    ya = 2.0
    # ---- air: ambient, fan, heater, up to the dryer top -------------------------------------
    s.box(0.3, ya - 0.7, 1.8, 1.4, f"Ambient air\nT0 = {v['T0']:.0f} degC\nx0 = {v['x0_g_kg']:.2f} g/kg", rounded=True, gid="|T0|x0_g_kg")
    s.line([2.1, 2.55], [ya, ya], color=COLD); s.pump(3.0, ya, "F-101 Fan")
    s.line([3.45, 4.05], [ya, ya], color=COLD); s.hx(4.6, ya)
    s.text(4.6, ya - 1.05, f"E-101 Air heater\nQ = {res.Q_heating:,.1f} kW")
    s.line([4.6, 4.6], [ya + 0.55, ya + 0.8]); s.text(4.6, ya + 0.95, "hot utility", fontsize=7.5)
    s.line([5.15, 6.4], [ya, ya], color=COLD); s.line([6.4, 6.4], [ya, 7.6], color=COLD); s.line([6.4, 8.2], [7.6, 7.6], color=COLD); s.line([8.2, 8.2], [7.6, 7.2], color=COLD)
    s.arrow(6.4, 4.6, 6.4, 5.0, color=COLD)
    s.signal([5.6, 5.6], [ya, ya + 0.58]); s.bubble(5.6, ya + 1.0, "TIC", "101", f"{v['T1']:.0f} degC", gid="T1")
    # ---- dryer --------------------------------------------------------------------------------
    ax.add_patch(Rectangle((7.5, 3.4), 2.0, 3.8, fc="white", ec="k", lw=1.6, zorder=3))
    ax.add_patch(Polygon([(7.5, 3.4), (9.5, 3.4), (8.7, 2.3), (8.3, 2.3)], fc="white", ec="k", lw=1.6, zorder=3))
    s.text(8.5, 5.3, "D-101\nSpray dryer", zorder=4)
    # ---- feed ---------------------------------------------------------------------------------
    s.box(0.3, 7.6, 1.8, 1.2, f"T-101 Feed\n{v['product_flow_kg_h']:,.0f} kg/h\nw1 = {v['w1']:.2f}", gid="|product_flow_kg_h|w1")
    s.line([2.1, 2.55], [8.2, 8.2]); s.pump(3.0, 8.2, "P-101")
    s.line([3.45, 8.8], [8.2, 8.2]); s.line([8.8, 8.8], [8.2, 7.2]); s.arrow(6.8, 8.2, 7.2, 8.2)
    # ---- dried product -----------------------------------------------------------------------
    s.line([8.5, 8.5], [2.3, 1.0]); s.line([8.5, 13.6], [1.0, 1.0]); s.arrow(11.5, 1.0, 11.9, 1.0)
    s.box(13.6, 0.4, 2.0, 1.2, f"T-102 Product\nw2 = {v['w2']:.2f}", gid="|w2")
    # ---- exhaust air: cooler / condenser -------------------------------------------------------
    s.line([9.5, 11.65], [5.6, 5.6], color=HOT); s.arrow(9.9, 5.6, 10.3, 5.6, color=HOT); s.hx(12.2, 5.6)
    s.line([12.2, 12.2], [6.15, 6.4]); s.text(12.2, 6.55, "cold utility", fontsize=7.5)
    s.text(12.85, 7.3, f"E-102 Exhaust air cooler\nQ = {res.Q_cooling:,.1f} kW\n(sensible {res.Q_dew:,.0f} + latent {res.Q_latent:,.0f} kW)",
           ha="left")
    s.line([12.2, 12.2], [5.05, 4.3], color=HOT); s.arrow(12.2, 4.6, 12.2, 4.25, color=HOT)
    s.text(12.2, 3.9, f"condensate\n{res.condensate_kg_h:,.0f} kg/h", fontsize=7.5)
    s.line([12.75, 15.6], [5.6, 5.6], color=HOT); s.arrow(14.6, 5.6, 15.0, 5.6, color=HOT)
    s.box(15.6, 5.0, 2.0, 1.2, f"Air out\nT3 = {v['T_return']:.0f} degC", gid="|T_return")
    s.signal([10.9, 10.9], [5.6, 6.18]); s.bubble(10.9, 6.6, "TI", "102", f"T2 = {res.T2:.1f} degC")
    footer(ax, FOOT + " Drying per Eq. (6) with the dryer's UA-value; heat recovery is not modelled.\n"
           f"m_air = {v['air_flow_kg_h']:,.0f} kg/h, water removed = {res.water_removed_kg_h:,.0f} kg/h, "
           f"x2 = {res.x2 * 1000:.1f} g/kg, dew point {res.T_dew:.1f} degC")
    return fig
