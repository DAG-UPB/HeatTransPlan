"""Simplified P&ID of this model, drawn from a model result: the example's
in the notebook (saved as pid.svg), the user's values in the app.
Kept in step with the notebook's draw_pid."""
from __future__ import annotations

from ..pid_kit import (  # noqa: F401
    COLD, FOOT, HOT, Circle, FancyBboxPatch, Polygon, Rectangle, Sketch, footer, new_pid, np, subplots,
)


def draw_pid(res):
    """Simplified P&ID of a continuously heated bath with heating coil and product conveyor."""
    v = res.inputs
    fig, ax, s = new_pid("Continuous bath heating - simplified P&ID")
    # ---- bath ---------------------------------------------------------------------------------------
    ax.add_patch(Rectangle((6.0, 1.4), 6.0, 2.8, fc="#dbe9f6", ec="none", zorder=1))
    s.line([6.0, 6.0], [4.6, 1.4], lw=2.2); s.line([6.0, 12.0], [1.4, 1.4], lw=2.2); s.line([12.0, 12.0], [1.4, 4.6], lw=2.2)
    s.line([6.0, 12.0], [4.2, 4.2], lw=1.0, color="#4c78a8")
    s.text(9.0, 3.3, f"B-101 Bath\nT_bath = {v['T_bath']:.0f} degC", zorder=4, gid="|T_bath")
    # ---- product conveyor ------------------------------------------------------------------------------
    s.box(0.3, 5.0, 1.9, 1.2, f"Product in\n{v['product_flow_kg_h']:,.0f} kg/h\n{v['T_product_in']:.0f} degC", gid="|product_flow_kg_h|T_product_in")
    s.line([2.2, 6.6, 7.4, 10.6, 11.4, 13.8], [5.6, 5.6, 2.4, 2.4, 5.6, 5.6], color=COLD)
    s.arrow(3.6, 5.6, 4.0, 5.6, color=COLD); s.arrow(8.8, 2.4, 9.2, 2.4, color=COLD); s.arrow(12.4, 5.6, 12.8, 5.6, color=COLD)
    s.box(13.8, 5.0, 2.0, 1.2, f"Product out\n{v['T_bath']:.0f} degC", gid="|T_bath")
    # ---- heating coil with utility -------------------------------------------------------------------
    xs = np.linspace(7.2, 10.8, 13)
    s.line(xs, 1.9 + 0.15 * np.array([(-1) ** i for i in range(13)]), lw=1.4)
    s.line([1.6, 6.9, 6.9, 7.2], [0.6, 0.6, 1.9, 1.9]); s.line([10.8, 11.1, 11.1, 15.6], [1.9, 1.9, 0.6, 0.6])
    s.arrow(2.4, 0.6, 2.8, 0.6); s.arrow(13.6, 0.6, 14.0, 0.6)
    s.valve_h(4.4, 0.6); s.text(4.4, 0.15, "TV-101", fontsize=8)
    s.text(0.3, 1.0, "steam / hot utility in" + (f", {v['T_utility_in']:.0f} degC" if v["T_utility_in"] is not None else ""),
           ha="left", fontsize=7.5)
    s.text(15.7, 0.6, "utility return" + (f", {res.T_utility_out:.1f} degC" if res.T_utility_out is not None else ""),
           ha="left", fontsize=7.5)
    s.signal([12.0, 12.58], [3.0, 3.0]); s.bubble(13.0, 3.0, "TIC", "101", f"{v['T_bath']:.0f} degC", gid="T_bath")
    # ---- losses ----------------------------------------------------------------------------------------
    for xa in (8.3, 9.7):
        s.arrow(xa, 4.3, xa, 4.9, color="firebrick")
    s.text(9.0, 5.2, f"surface losses {res.Q_surface:,.1f} kW", color="firebrick", fontsize=8.5)
    s.arrow(12.1, 2.0, 12.8, 2.0, color="firebrick")
    s.text(12.9, 2.0, f"wall losses {res.Q_trans:,.1f} kW", color="firebrick", ha="left", fontsize=8.5)
    s.text(9.0, 7.0, f"Heating demand {res.Q_heating:,.1f} kW = product {res.Q_product:,.1f} + walls {res.Q_trans:,.1f} "
           f"+ surface {res.Q_surface:,.1f} kW (Eq. 15-17)", fontsize=9.5)
    footer(ax, FOOT + " Evaporation from the bath surface is not modelled (not in Eq. 17).\n"
           f"A_surface = {v['A_surface']:g} m2, A_wall = {v['A_wall']:g} m2, U_bath = {v['U_bath']:g} W/(m2 K), "
           f"alpha = {v['alpha']:g} W/(m2 K), emissivity = {v['emissivity']:g}")
    return fig
