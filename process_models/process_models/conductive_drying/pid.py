"""Simplified P&ID of this model, drawn from a model result: the example's
in the notebook (saved as pid.svg), the user's values in the app.
Kept in step with the notebook's draw_pid."""
from __future__ import annotations

from ..pid_kit import (  # noqa: F401
    COLD, FOOT, HOT, Circle, FancyBboxPatch, Polygon, Rectangle, Sketch, footer, new_pid, np, subplots,
)


def draw_pid(res):
    """Simplified P&ID of a contact dryer (steam heated cylinders) with hood air and exhaust air cooler."""
    v = res.inputs
    fig, ax, s = new_pid("Conductive drying (contact dryer) - simplified P&ID")
    yp = 2.9
    # ---- dryer with heated cylinders and hood --------------------------------------------------
    s.box(6.0, 2.2, 5.0, 3.0, fc="white")
    for xc in (7.0, 8.5, 10.0):
        ax.add_patch(Circle((xc, 3.7), 0.6, fc="#f3e3d3", ec="k", lw=1.3, zorder=4))
    s.text(8.5, 4.75, f"D-101 Contact dryer, T_surface = {v['T_surface']:.0f} degC", zorder=5, gid="T_surface")
    ax.add_patch(Polygon([(6.0, 5.2), (11.0, 5.2), (10.4, 6.0), (6.6, 6.0)], fc="#eef3f8", ec="k", lw=1.6, zorder=3))
    s.text(8.5, 5.6, "hood", fontsize=8, zorder=4)
    # ---- product -------------------------------------------------------------------------------
    s.box(0.1, yp - 0.6, 2.4, 1.2, f"T-101 Wet product\n{v['product_flow_kg_h']:,.0f} kg/h\nw_in = {v['w_in']:.3f}", gid="|product_flow_kg_h|w_in")
    s.line([2.5, 6.0], [yp, yp], color=COLD); s.arrow(3.4, yp, 3.8, yp, color=COLD)
    s.line([6.0, 11.0], [yp, yp], lw=1.2, color=COLD)
    s.line([11.0, 13.6], [yp, yp], color=COLD); s.arrow(12.2, yp, 12.6, yp, color=COLD)
    s.box(13.6, yp - 0.6, 2.5, 1.2, f"T-102 Dry product\nw_out = {v['w_out']:.3f}", gid="|w_out")
    s.signal([4.8, 4.8], [yp, yp + 0.58]); s.bubble(4.8, yp + 1.0, "TI", "101", f"{v['T_product_in']:.0f} degC", gid="T_product_in")
    # ---- steam to the cylinders ------------------------------------------------------------------
    s.line([7.6, 7.6], [0.0, 2.2]); s.line([9.4, 9.4], [2.2, 0.0]); s.arrow(7.6, 0.2, 7.6, 0.6)
    s.valve_v(7.6, 1.2, side=-1)
    s.text(7.6, -0.25, "steam in", fontsize=7.5); s.text(9.4, -0.25, "condensate", fontsize=7.5)
    s.bubble(5.6, 1.2, "TIC", "101", f"{v['T_surface']:.0f} degC", below=True, gid="T_surface")
    s.line([6.02, 6.75], [1.2, 1.2], ls="--", lw=1.1)
    s.text(9.7, 1.2, f"Heating Q = {res.Q_heating:,.1f} kW\n(product {res.Q_sensible:,.0f} + evaporation {res.Q_latent_heating:,.0f} kW)",
           ha="left")
    # ---- air through the hood ------------------------------------------------------------------
    s.box(0.3, 5.0, 1.9, 1.2, f"Air in\nT1 = {v['T1']:.0f} degC\nx1 = {v['x1_g_kg']:.2f} g/kg", rounded=True, gid="|T1|x1_g_kg")
    s.line([2.2, 2.75], [5.6, 5.6]); s.pump(3.2, 5.6, "F-101 Fan"); s.line([3.65, 6.3], [5.6, 5.6]); s.arrow(4.6, 5.6, 5.0, 5.6)
    # ---- exhaust air cooler ----------------------------------------------------------------------
    s.line([9.6, 9.6], [6.0, 7.2], color=HOT); s.line([9.6, 12.05], [7.2, 7.2], color=HOT); s.arrow(10.2, 7.2, 10.6, 7.2, color=HOT); s.hx(12.6, 7.2)
    s.line([12.6, 12.6], [7.75, 8.0]); s.text(12.6, 8.15, "cold utility", fontsize=7.5)
    s.text(13.3, 8.35, f"E-101 Exhaust air cooler\nQ = {res.Q_cooling:,.1f} kW", ha="left")
    s.line([12.6, 12.6], [6.65, 6.0], color=HOT); s.arrow(12.6, 6.3, 12.6, 5.95, color=HOT)
    s.text(12.6, 5.6, f"condensate\n{res.condensate_kg_h:,.0f} kg/h", fontsize=7.5)
    s.line([13.15, 15.6], [7.2, 7.2], color=HOT); s.arrow(14.6, 7.2, 15.0, 7.2, color=HOT)
    s.box(15.6, 6.6, 2.0, 1.2, f"Air out\nT3 = {v['T_return']:.0f} degC", gid="|T_return")
    s.signal([11.0, 11.0], [7.2, 7.78]); s.bubble(11.0, 8.2, "TI", "102", f"T2 = {v['T2']:.0f} degC", gid="T2")
    footer(ax, FOOT + " Heat recovery is not modelled.\n"
           f"water removed = {res.water_removed_kg_h:,.0f} kg/h, x2 = {res.x2 * 1000:.1f} g/kg, dew point {res.T_dew:.1f} degC, "
           f"h_v = {v['h_v']:,.0f} kJ/kg")
    return fig
