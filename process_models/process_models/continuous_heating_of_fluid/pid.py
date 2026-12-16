"""Simplified P&ID of this model, drawn from a model result: the example's
in the notebook (saved as pid.svg), the user's values in the app.
Kept in step with the notebook's draw_pid."""
from __future__ import annotations

from ..pid_kit import (  # noqa: F401
    COLD, FOOT, HOT, Circle, FancyBboxPatch, Polygon, Rectangle, Sketch, footer, new_pid, np, subplots,
)


def draw_pid(res):
    """Simplified P&ID of the continuous heating line (ISA-5.1 style tags). Duties come from the demand model."""
    v = res.inputs
    fig, ax = subplots(figsize=(16, 7.3))
    ax.set_xlim(0, 20); ax.set_ylim(-0.9, 7.2); ax.set_aspect("equal"); ax.axis("off")
    LW, y0 = 1.8, 3.5                # line width, y of the product line

    def line(xs, ys, ls="-", lw=LW, color="k"):
        ax.plot(xs, ys, ls=ls, lw=lw, color=color, solid_capstyle="butt", zorder=2)

    def arrow(x0, y0_, x1, y1_, color="k"):
        ax.annotate("", xy=(x1, y1_), xytext=(x0, y0_), zorder=3,
                    arrowprops=dict(arrowstyle="-|>", lw=LW, color=color, mutation_scale=14))

    def zig(x0, x1, y, amp=0.16, n=8):
        xs = np.linspace(x0, x1, 2 * n + 1)
        ys = y + amp * np.array([0] + [(-1) ** i for i in range(2 * n - 1)] + [0])
        ax.plot(xs, ys, color="k", lw=1.3, zorder=4)

    def bubble(x, y, tag, num, temp=None, r=0.42, text_above=True, gid=None):
        ax.add_patch(Circle((x, y), r, fc="white", ec="k", lw=1.4, zorder=5))
        ax.text(x, y + 0.1, tag, ha="center", va="center", fontsize=8.5, fontweight="bold", zorder=6)
        ax.text(x, y - 0.16, num, ha="center", va="center", fontsize=8, zorder=6)
        if temp is not None:
            ty = y + r + 0.25 if text_above else y - r - 0.25
            ax.text(x, ty, temp, ha="center", va="center", fontsize=9, color="firebrick", fontweight="bold", gid=gid)

    def valve(x, y, side=+1):
        for sgn in (+1, -1):
            ax.add_patch(Polygon([(x - .25, y + sgn * .22), (x + .25, y + sgn * .22), (x, y)],
                                 fc="white", ec="k", lw=1.4, zorder=5))
        ax.plot([x, x + side * 0.45], [y, y], color="k", lw=1.2, zorder=5)
        ax.add_patch(Circle((x + side * 0.65, y), 0.2, fc="white", ec="k", lw=1.2, zorder=5))

    # ---- equipment -----------------------------------------------------------------------
    ax.add_patch(FancyBboxPatch((0.4, 2.5), 1.8, 2.0, boxstyle="round,pad=0.02,rounding_size=0.3",
                                fc="#eef3f8", ec="k", lw=1.6, zorder=3))
    ax.text(1.3, y0, "T-101\nFeed tank", ha="center", va="center", fontsize=9)
    ax.add_patch(Circle((4.0, y0), 0.45, fc="white", ec="k", lw=1.6, zorder=4))
    ax.add_patch(Polygon([(3.8, y0 - .28), (3.8, y0 + .28), (4.3, y0)], fc="k", zorder=5))
    ax.text(4.0, y0 - 0.8, "P-101", ha="center", fontsize=9)
    ax.add_patch(Circle((7.5, y0), 0.6, fc="white", ec="k", lw=1.6, zorder=4)); zig(7.05, 7.95, y0, 0.15, 3)
    ax.text(7.5, y0 + 0.95, f"E-102 Heater\nQ_heating = {res.Q_heating:,.1f} kW", ha="center", fontsize=9)
    ax.add_patch(FancyBboxPatch((9.8, y0 - 0.3), 3.0, 0.6, boxstyle="round,pad=0.0,rounding_size=0.3",
                                fc="white", ec="k", lw=1.6, zorder=4))
    zig(10.2, 12.4, y0, 0.14, 6)
    ax.text(11.3, y0 + 0.7, f"HT-101 Holding tube\nT = {res.T_process_eff:.1f} degC", ha="center", fontsize=9)
    ax.add_patch(Circle((15.0, y0), 0.6, fc="white", ec="k", lw=1.6, zorder=4)); zig(14.55, 15.45, y0, 0.15, 3)
    ax.text(15.0, y0 - 1.3, f"E-103 Cooler\nQ_cooling = {res.Q_cooling:,.1f} kW", ha="center", fontsize=9)
    ax.add_patch(Rectangle((18.0, y0 - 0.6), 1.8, 1.2, fc="#eef3f8", ec="k", lw=1.6, zorder=3))
    ax.text(18.9, y0, "To filling /\nstorage", ha="center", va="center", fontsize=8.5)

    # ---- product line ---------------------------------------------------------------------
    # heated up to the holding tube (heat sink, blue), cooled after it (heat source, red)
    line([2.2, 3.55], [y0, y0], color=COLD); line([4.45, 6.9], [y0, y0], color=COLD); line([8.1, 9.8], [y0, y0], color=COLD)
    line([12.8, 14.4], [y0, y0], color=HOT); line([15.6, 18.0], [y0, y0], color=HOT)
    arrow(4.7, y0, 5.1, y0, color=COLD); arrow(8.6, y0, 9.0, y0, color=COLD)
    arrow(13.3, y0, 13.7, y0, color=HOT); arrow(16.3, y0, 16.7, y0, color=HOT)

    # ---- heater utility (from below) with control valve TV-101 ----------------------------
    line([8.0, 8.0], [0.5, y0 - 0.6]); line([7.0, 7.0], [0.5, y0 - 0.6])
    valve(8.0, 1.5, side=+1); ax.text(7.65, 1.5, "TV-101", ha="right", va="center", fontsize=8)
    ax.text(8.0, 0.25, "Hot utility in", ha="center", fontsize=8); ax.text(7.0, 0.25, "return", ha="center", fontsize=8)
    line([9.6, 9.6], [1.92, y0], ls=":", lw=1.1)
    bubble(9.6, 1.5, "TIC", "101", f"{res.T_process_eff:.1f} degC", text_above=False)
    line([8.85, 9.18], [1.5, 1.5], ls="--", lw=1.1)

    # ---- cooler utility (from above) with control valve TV-102 ----------------------------
    line([15.5, 15.5], [y0 + 0.6, 6.4]); line([14.5, 14.5], [y0 + 0.6, 6.4])
    valve(15.5, 5.2, side=+1); ax.text(15.15, 5.2, "TV-102", ha="right", va="center", fontsize=8)
    ax.text(15.5, 6.65, "Cold utility in", ha="center", fontsize=8); ax.text(14.5, 6.65, "return", ha="center", fontsize=8)
    line([17.1, 17.1], [4.78, y0], ls=":", lw=1.1)
    bubble(17.1, 5.2, "TIC", "102", f"{v['T_out']:.1f} degC", gid="T_out")
    line([16.35, 16.68], [5.2, 5.2], ls="--", lw=1.1)

    # ---- inlet instruments ------------------------------------------------------------------
    line([2.9, 2.9], [y0, y0 + 0.58], ls=":", lw=1.1)
    bubble(2.9, y0 + 1.0, "TI", "101", f"{v['T_in']:.1f} degC", gid="T_in")
    line([5.3, 5.3], [y0, y0 + 0.58], ls=":", lw=1.1)
    bubble(5.3, y0 + 1.0, "FIC", "101", f"{v['mass_flow_kg_h']:,.0f} kg/h", gid="mass_flow_kg_h")

    ax.text(0.3, -0.85, "Simplified P&ID (ISA-5.1 style tags), generated from the demand model - not for construction. "
            "Heat recovery is not part of this model.\n"
            f"m = {v['mass_flow_kg_h']:,.0f} kg/h, cp = {v['cp']:.2f} kJ/(kg K)", fontsize=8.5, color="dimgrey", va="bottom")
    ax.set_title("Continuous heating of fluid - simplified P&ID", fontsize=12)
    return fig
