"""Simplified P&ID of this model, drawn from a model result: the example's
in the notebook (saved as pid.svg), the user's values in the app.
Kept in step with the notebook's draw_pid."""
from __future__ import annotations

from ..pid_kit import (  # noqa: F401
    COLD, FOOT, HOT, Circle, FancyBboxPatch, Polygon, Rectangle, Sketch, footer, new_pid, np, subplots,
)


def draw_pid(res):
    """Simplified P&ID of a distillation / evaporation line (ISA-5.1 style tags). Duties from the demand model."""
    v = res.inputs
    fig, ax = subplots(figsize=(16, 8.4))
    ax.set_xlim(0, 20); ax.set_ylim(-1.3, 9.6); ax.set_aspect("equal"); ax.axis("off")
    LW, yf = 1.8, 4.4                 # line width, y of the feed line

    def line(xs, ys, ls="-", lw=LW, color="k"):
        ax.plot(xs, ys, ls=ls, lw=lw, color=color, solid_capstyle="butt", zorder=2)

    def arrow(x0, y0, x1, y1, color="k"):
        ax.annotate("", xy=(x1, y1), xytext=(x0, y0), zorder=3,
                    arrowprops=dict(arrowstyle="-|>", lw=LW, color=color, mutation_scale=14))

    def zig(x0, x1, y, amp=0.14, n=3):
        xs = np.linspace(x0, x1, 2 * n + 1)
        ys = y + amp * np.array([0] + [(-1) ** i for i in range(2 * n - 1)] + [0])
        ax.plot(xs, ys, color="k", lw=1.3, zorder=5)

    def hx(x, y):
        ax.add_patch(Circle((x, y), 0.55, fc="white", ec="k", lw=1.6, zorder=4))
        zig(x - 0.42, x + 0.42, y)

    def bubble(x, y, tag, num, text=None, r=0.42, gid=None):
        ax.add_patch(Circle((x, y), r, fc="white", ec="k", lw=1.4, zorder=5))
        ax.text(x, y + 0.1, tag, ha="center", va="center", fontsize=8.5, fontweight="bold", zorder=6)
        ax.text(x, y - 0.16, num, ha="center", va="center", fontsize=8, zorder=6)
        if text is not None:
            ax.text(x, y + r + 0.25, text, ha="center", va="center", fontsize=9, color="firebrick", fontweight="bold",
                    gid=gid)

    def valve_h(x, y):                # control valve on a horizontal line, actuator on top
        for sgn in (+1, -1):
            ax.add_patch(Polygon([(x + sgn * .22, y + .25), (x + sgn * .22, y - .25), (x, y)],
                                 fc="white", ec="k", lw=1.4, zorder=5))
        ax.plot([x, x], [y, y + 0.45], color="k", lw=1.2, zorder=5)
        ax.add_patch(Circle((x, y + 0.65), 0.2, fc="white", ec="k", lw=1.2, zorder=5))

    pre = res.Q_sensible_heating_evaporated + res.Q_sensible_heating_residue

    # ---- feed: tank, pump, preheater ------------------------------------------------------
    ax.add_patch(FancyBboxPatch((0.3, 3.5), 1.8, 1.8, boxstyle="round,pad=0.02,rounding_size=0.3",
                                fc="#eef3f8", ec="k", lw=1.6, zorder=3))
    ax.text(1.2, yf, "T-101\nFeed", ha="center", va="center", fontsize=9)
    line([2.1, 2.95], [yf, yf], color=COLD)
    ax.add_patch(Circle((3.4, yf), 0.45, fc="white", ec="k", lw=1.6, zorder=4))
    ax.add_patch(Polygon([(3.2, yf - .28), (3.2, yf + .28), (3.7, yf)], fc="k", zorder=5))
    ax.text(3.4, yf - 0.8, "P-101", ha="center", fontsize=9)
    line([3.85, 5.35], [yf, yf], color=COLD); hx(5.9, yf)
    ax.text(5.9, yf + 0.75, f"E-101 Preheater\nQ = {pre:,.1f} kW", ha="center", fontsize=9)
    line([5.9, 5.9], [yf - 0.55, yf - 0.85]); ax.text(5.9, yf - 1.05, "hot utility", ha="center", fontsize=7.5)
    line([6.45, 8.0], [yf, yf], color=COLD); arrow(6.9, yf, 7.3, yf, color=COLD)

    # ---- column -----------------------------------------------------------------------------
    ax.add_patch(FancyBboxPatch((8.0, 1.6), 1.4, 6.0, boxstyle="round,pad=0.0,rounding_size=0.5",
                                fc="white", ec="k", lw=1.6, zorder=3))
    for y in np.arange(2.4, 7.0, 0.6):
        ax.plot([8.0, 9.4], [y, y], color="grey", lw=0.8, ls="--", zorder=3)
    ax.text(7.85, 6.9, "C-101\nColumn /\nevaporator", ha="right", va="center", fontsize=9)

    # ---- overhead: condenser, distillate cooler, distillate tank ------------------------------
    line([8.7, 8.7], [7.6, 8.6], color=HOT); line([8.7, 11.0], [8.6, 8.6], color=HOT); line([11.0, 11.0], [8.6, 7.95], color=HOT)
    arrow(9.6, 8.6, 10.0, 8.6, color=HOT)
    hx(11.0, 7.4)
    ax.text(10.9, 8.75, f"E-103 Condenser\nQ = {res.Q_latent_cooling:,.1f} kW", ha="right", va="bottom", fontsize=9)
    line([11.55, 12.4], [7.6, 7.6], lw=1.2); line([11.55, 12.4], [7.2, 7.2], lw=1.2)
    ax.text(12.5, 7.6, "cold utility in", va="center", fontsize=7.5); ax.text(12.5, 7.2, "return", va="center", fontsize=7.5)
    line([11.0, 11.0], [6.85, 6.2], color=HOT); line([11.0, 13.85], [6.2, 6.2], color=HOT); arrow(12.4, 6.2, 12.8, 6.2, color=HOT)
    hx(14.4, 6.2)
    ax.text(14.4, 5.15, f"E-104 Distillate cooler\nQ = {res.Q_sensible_cooling_distillate:,.1f} kW", ha="center", fontsize=9)
    line([14.4, 14.4], [6.75, 7.0]); ax.text(14.4, 7.15, "cold utility", ha="center", fontsize=7.5)
    line([14.95, 17.6], [6.2, 6.2], color=HOT); arrow(16.8, 6.2, 17.2, 6.2, color=HOT)
    ax.add_patch(Rectangle((17.6, 5.6), 2.0, 1.2, fc="#eef3f8", ec="k", lw=1.6, zorder=3))
    ax.text(18.6, 6.2, f"T-102 Distillate\n{res.evaporated_flow_kg_h:,.0f} kg/h", ha="center", va="center", fontsize=8.5)
    line([16.2, 16.2], [6.2, 6.78], ls=":", lw=1.1)
    bubble(16.2, 7.2, "TIC", "102", f"{v['T_out']:.1f} degC", gid="T_out")

    # ---- bottom: reboiler with steam utility, residue cooler, residue tank ---------------------
    line([8.7, 8.7], [1.6, 0.6], color=HOT); line([8.7, 13.85], [0.6, 0.6], color=HOT); arrow(12.4, 0.6, 12.8, 0.6, color=HOT)
    line([10.2, 10.2], [0.6, 2.4], color=COLD); line([10.2, 10.45], [2.4, 2.4], color=COLD)
    hx(11.0, 2.4)
    line([11.0, 11.0], [2.95, 3.2], color=COLD); line([11.0, 9.4], [3.2, 3.2], color=COLD); arrow(10.2, 3.2, 9.8, 3.2, color=COLD)
    ax.text(10.6, 1.3, f"E-102 Reboiler\nQ = {res.Q_latent_heating:,.1f} kW", ha="left", va="center", fontsize=9)
    T_ui, T_uo = v.get("T_utility_in"), v.get("T_utility_out")
    line([11.55, 13.2], [2.6, 2.6]); line([11.55, 13.2], [2.2, 2.2])
    valve_h(12.5, 2.6)
    ax.text(13.3, 2.6, "steam / hot utility in" + (f", {T_ui:.0f} degC" if T_ui is not None else ""), va="center", fontsize=7.5)
    ax.text(13.3, 2.2, "return" + (f", {T_uo:.0f} degC" if T_uo is not None else ""), va="center", fontsize=7.5)
    bubble(13.7, 3.75, "TIC", "101", f"T_v = {v['T_v']:.1f} degC", gid="T_v")
    line([12.7, 13.3], [3.25, 3.6], ls="--", lw=1.1)
    hx(14.4, 0.6)
    ax.text(14.4, 1.35, f"E-105 Residue cooler\nQ = {res.Q_sensible_cooling_residue:,.1f} kW", ha="center", fontsize=9)
    line([14.4, 14.4], [0.05, -0.15]); ax.text(14.4, -0.32, "cold utility", ha="center", fontsize=7.5)
    line([14.95, 17.6], [0.6, 0.6], color=HOT); arrow(16.8, 0.6, 17.2, 0.6, color=HOT)
    ax.add_patch(Rectangle((17.6, 0.0), 2.0, 1.2, fc="#eef3f8", ec="k", lw=1.6, zorder=3))
    m_res = v["mass_flow_kg_h"] - res.evaporated_flow_kg_h
    ax.text(18.6, 0.6, f"T-103 Residue\n{m_res:,.0f} kg/h", ha="center", va="center", fontsize=8.5)

    # ---- feed instruments ---------------------------------------------------------------------
    line([2.5, 2.5], [yf, yf + 0.58], ls=":", lw=1.1)
    bubble(2.5, yf + 1.0, "TI", "101", f"{v['T_in']:.1f} degC", gid="T_in")
    line([4.4, 4.4], [yf, yf + 0.58], ls=":", lw=1.1)
    bubble(4.4, yf + 1.0, "FIC", "101", f"{v['mass_flow_kg_h']:,.0f} kg/h", gid="mass_flow_kg_h")

    ax.text(0.3, -1.25, "Simplified P&ID (ISA-5.1 style tags), generated from the demand model - not for construction. "
            "One boiling temperature T_v (manuscript); reflux, heat losses and heat recovery are not modelled.\n"
            f"m = {v['mass_flow_kg_h']:,.0f} kg/h, w = {v['w']:.3f}, cp1 = {v['cp_evaporated']:.2f}, "
            f"cp2 = {v['cp_residue']:.2f} kJ/(kg K), h_v = {v['h_v']:,.0f} kJ/kg",
            fontsize=8.5, color="dimgrey", va="bottom")
    ax.set_title("Thermal phase change (distillation / evaporation) - simplified P&ID", fontsize=12)
    return fig
