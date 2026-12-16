"""Drawing kit for the simplified P&IDs (ISA-5.1 style tags), shared by the
models' pid.py. Drawn with matplotlib's object API (no pyplot), so the app
can draw a P&ID with the user's values while serving other requests."""
from __future__ import annotations

import io

import matplotlib
import numpy as np
from matplotlib.figure import Figure
from matplotlib.patches import Circle, FancyBboxPatch, Polygon, Rectangle

# The app's colours for the process streams (frontend/src/utils/streamColors.ts): a heat source (hot
# stream, gives off heat) red, a heat sink (cold stream, takes up heat) blue. Utility lines stay black.
HOT = "#DC2626"
COLD = "#2563EB"

__all__ = ["HOT", "COLD", "Sketch", "FOOT", "new_pid", "footer", "subplots", "to_svg",
           "Circle", "FancyBboxPatch", "Polygon", "Rectangle", "np"]


def subplots(figsize):
    """A figure and its axes, as plt.subplots(figsize=...) gives them."""
    fig = Figure(figsize=figsize)
    return fig, fig.subplots()


def to_svg(fig) -> str:
    """The figure as SVG text, cropped as in the notebooks; no date and fixed
    ids in it, so the same values give the same file."""
    buf = io.StringIO()
    with matplotlib.rc_context({"svg.hashsalt": "heattransplan-pid"}):
        fig.savefig(buf, format="svg", bbox_inches="tight", metadata={"Date": None})
    return buf.getvalue()


class Sketch:
    """Small drawing kit for the simplified P&IDs (ISA-5.1 style tags)."""

    def __init__(self, ax, lw=1.8):
        self.ax, self.lw = ax, lw

    def line(self, xs, ys, ls="-", lw=None, color="k"):
        self.ax.plot(xs, ys, ls=ls, lw=lw or self.lw, color=color, solid_capstyle="butt", zorder=2)

    def arrow(self, x0, y0, x1, y1, color="k"):
        self.ax.annotate("", xy=(x1, y1), xytext=(x0, y0), zorder=3,
                         arrowprops=dict(arrowstyle="-|>", lw=self.lw, color=color, mutation_scale=14))

    def text(self, x, y, s, **kw):
        kw.setdefault("fontsize", 9); kw.setdefault("ha", "center"); kw.setdefault("va", "center")
        self.ax.text(x, y, s, **kw)

    def hx(self, x, y, r=0.55):
        """Heat exchanger: circle with zigzag."""
        self.ax.add_patch(Circle((x, y), r, fc="white", ec="k", lw=1.6, zorder=4))
        self.ax.plot(np.linspace(x - 0.42, x + 0.42, 7), y + 0.14 * np.array([0, 1, -1, 1, -1, 1, 0]),
                     color="k", lw=1.3, zorder=5)

    def box(self, x, y, w, h, s="", fc="#eef3f8", rounded=False, fontsize=8.5, gid=None):
        patch = (FancyBboxPatch((x, y), w, h, boxstyle="round,pad=0.02,rounding_size=0.3", fc=fc, ec="k", lw=1.6, zorder=3)
                 if rounded else Rectangle((x, y), w, h, fc=fc, ec="k", lw=1.6, zorder=3))
        self.ax.add_patch(patch)
        if s:
            self.text(x + w / 2, y + h / 2, s, fontsize=fontsize, zorder=4, gid=gid)

    def pump(self, x, y, tag, r=0.45):
        """Pump or fan."""
        self.ax.add_patch(Circle((x, y), r, fc="white", ec="k", lw=1.6, zorder=4))
        self.ax.add_patch(Polygon([(x - .2, y - .28), (x - .2, y + .28), (x + .3, y)], fc="k", zorder=5))
        self.text(x, y - r - 0.3, tag)

    def bubble(self, x, y, tag, num, value=None, r=0.42, below=False, gid=None):
        """Instrument bubble with tag, loop number and the value it measures or controls
        (gid: the input that value is, so the app can edit it there)."""
        self.ax.add_patch(Circle((x, y), r, fc="white", ec="k", lw=1.4, zorder=5))
        self.text(x, y + 0.1, tag, fontsize=8.5, fontweight="bold", zorder=6)
        self.text(x, y - 0.16, num, fontsize=8, zorder=6)
        if value is not None:
            self.text(x, y - r - 0.25 if below else y + r + 0.25, value, color="firebrick", fontweight="bold",
                      gid=gid)

    def valve_h(self, x, y):
        """Control valve on a horizontal line, actuator on top."""
        for sgn in (+1, -1):
            self.ax.add_patch(Polygon([(x + sgn * .22, y + .25), (x + sgn * .22, y - .25), (x, y)],
                                      fc="white", ec="k", lw=1.4, zorder=5))
        self.ax.plot([x, x], [y, y + 0.45], color="k", lw=1.2, zorder=5)
        self.ax.add_patch(Circle((x, y + 0.65), 0.2, fc="white", ec="k", lw=1.2, zorder=5))

    def valve_v(self, x, y, side=+1):
        """Control valve on a vertical line, actuator to the side."""
        for sgn in (+1, -1):
            self.ax.add_patch(Polygon([(x - .25, y + sgn * .22), (x + .25, y + sgn * .22), (x, y)],
                                      fc="white", ec="k", lw=1.4, zorder=5))
        self.ax.plot([x, x + side * 0.45], [y, y], color="k", lw=1.2, zorder=5)
        self.ax.add_patch(Circle((x + side * 0.65, y), 0.2, fc="white", ec="k", lw=1.2, zorder=5))

    def signal(self, xs, ys):
        self.line(xs, ys, ls=":", lw=1.1)


FOOT = "Simplified P&ID (ISA-5.1 style tags), generated from the demand model - not for construction."


def new_pid(title, ymin=-1.3, ymax=9.6):
    fig, ax = subplots(figsize=(16, 16 * (ymax - ymin) / 20))
    ax.set_xlim(0, 20); ax.set_ylim(ymin, ymax); ax.set_aspect("equal"); ax.axis("off")
    ax.set_title(title, fontsize=12)
    return fig, ax, Sketch(ax)


def footer(ax, s):
    ax.text(0.3, ax.get_ylim()[0] + 0.05, s, fontsize=8.5, color="dimgrey", va="bottom")


# ---- The drawing as parts for the app ---------------------------------------------------------------------
# The app draws the P&ID itself (lines, shapes, real text) instead of showing a picture. Nothing is drawn twice:
# the figure is laid out by matplotlib as for the SVG file, and every part is read back from it with the
# position matplotlib gave it (in points, y downwards, cropped like bbox_inches="tight").

_DPI = 72.0  # one unit = one point, as in matplotlib's own SVG
_PAD = 0.1 * _DPI  # savefig's pad_inches


def _color(c, alpha=None):
    """'#rrggbb' or None for no colour; the opacity separately."""
    from matplotlib.colors import to_rgba

    if c is None or (isinstance(c, str) and c.lower() == "none"):
        return None, 1.0
    r, g, b, a = to_rgba(c, alpha)
    if a == 0:
        return None, 1.0
    return "#{:02x}{:02x}{:02x}".format(round(r * 255), round(g * 255), round(b * 255)), round(a, 3)


def _d(path, to_out):
    """A matplotlib path (display coordinates) as SVG path data."""
    from matplotlib.path import Path

    out, k = [], 0
    for verts, code in path.iter_segments(simplify=False, curves=True):
        pts = [to_out(verts[i], verts[i + 1]) for i in range(0, len(verts), 2)]
        flat = " ".join(f"{x:.2f},{y:.2f}" for x, y in pts)
        if code == Path.MOVETO:
            out.append(f"M{flat}")
        elif code == Path.LINETO:
            out.append(f"L{flat}")
        elif code == Path.CURVE3:
            out.append(f"Q{flat}")
        elif code == Path.CURVE4:
            out.append(f"C{flat}")
        elif code == Path.CLOSEPOLY:
            out.append("Z")
        k += 1
    return " ".join(out)


def to_shapes(fig) -> dict:
    """Every part of the figure, in drawing order, for the app to draw:
    {"width", "height", "parts": [...]}, a part being
    {"kind": "path", "d", "fill", "stroke", "width", "dash", "hatch"} or
    {"kind": "text", "lines": [{"text", "x", "y", "w", "key"}], "size", "weight", "color", "align"}.
    A text's x is the anchor given by align (start / middle / end) and y its baseline, so a line sits
    where matplotlib put it even in another font. A line's "key" is the input it shows, if any (from the
    text's gid, "|a|b" = one slot per line)."""
    from matplotlib.backends.backend_agg import FigureCanvasAgg
    from matplotlib.lines import Line2D
    from matplotlib.patches import Patch
    from matplotlib.text import Annotation, Text
    import matplotlib.hatch as mhatch

    fig.set_dpi(_DPI)
    canvas = FigureCanvasAgg(fig)
    renderer = canvas.get_renderer()
    fig.draw(renderer)  # lays out texts and arrows
    tight = fig.get_tightbbox(renderer)  # inches
    x0 = tight.x0 * _DPI - _PAD
    top = tight.y1 * _DPI + _PAD

    def to_out(x, y):
        return x - x0, top - y

    parts = []

    def add_path(path, fill, stroke, width, dash=None, hatch=None, cap="butt", join="miter"):
        d = _d(path, to_out)
        if d:
            parts.append({"kind": "path", "d": d, "fill": fill, "stroke": stroke, "width": width,
                          "dash": dash, "hatch": hatch, "cap": cap, "join": join})

    for ax in fig.axes:
        skip = {id(ax.patch), *(id(s) for s in ax.spines.values()), id(ax.xaxis), id(ax.yaxis)}
        children = [a for a in ax.get_children() if id(a) not in skip and a.get_visible()]
        for a in sorted(children, key=lambda a: a.get_zorder()):  # matplotlib's own drawing order
            if isinstance(a, Line2D):
                stroke, alpha = _color(a.get_color(), a.get_alpha())
                offset, seq = a._dash_pattern  # in points, scaled with the line width
                add_path(a.get_transform().transform_path(a.get_path()), None,
                         stroke and {"color": stroke, "opacity": alpha}, a.get_linewidth(),
                         dash=[round(s, 2) for s in seq] if seq else None,
                         cap=str(a.get_solid_capstyle() if not seq else a.get_dash_capstyle()),
                         join=str(a.get_solid_joinstyle() if not seq else a.get_dash_joinstyle()))
            elif isinstance(a, Patch):
                fill, fa = _color(a.get_facecolor()) if a.get_fill() else (None, 1.0)
                stroke, sa = _color(a.get_edgecolor())
                hatch = None
                if a.get_hatch():
                    # matplotlib's hatch: its pattern in a 72 pt square, repeated
                    hp = mhatch.get_path(a.get_hatch(), 6)
                    hatch = {"d": _d(hp.transformed(__import__("matplotlib").transforms.Affine2D().scale(_DPI)),
                                     lambda x, y: (x, _DPI - y)),
                             "size": _DPI, "color": _color(a.get_hatchcolor() if hasattr(a, "get_hatchcolor")
                                                           else a.get_edgecolor())[0],
                             "width": a.get_hatch_linewidth() if hasattr(a, "get_hatch_linewidth") else 1.0}
                add_path(a.get_transform().transform_path(a.get_path()),
                         fill and {"color": fill, "opacity": fa},
                         stroke and a.get_linewidth() > 0 and {"color": stroke, "opacity": sa},
                         a.get_linewidth(), hatch=hatch, cap=str(a.get_capstyle()), join=str(a.get_joinstyle()))
            elif isinstance(a, Text):
                if isinstance(a, Annotation) and a.arrow_patch is not None:
                    ap = a.arrow_patch
                    paths, fillable = ap._get_path_in_displaycoord()
                    fill, _ = _color(ap.get_facecolor())
                    stroke, _ = _color(ap.get_edgecolor())
                    for p, f in zip(paths, fillable if __import__("numpy").iterable(fillable) else [fillable] * len(paths)):
                        add_path(p, {"color": fill, "opacity": 1.0} if f and fill else None,
                                 {"color": stroke, "opacity": 1.0}, ap.get_linewidth(),
                                 cap=str(ap.get_capstyle()), join=str(ap.get_joinstyle()))
                _add_text(a, renderer, to_out, parts)
        for t in (ax.title, ax._left_title, ax._right_title):
            _add_text(t, renderer, to_out, parts)

    width = (tight.x1 - tight.x0) * _DPI + 2 * _PAD
    height = (tight.y1 - tight.y0) * _DPI + 2 * _PAD
    return {"width": round(width, 2), "height": round(height, 2), "parts": parts}


def _add_text(t, renderer, to_out, parts):
    if not t.get_visible() or not t.get_text():
        return
    _, info, _ = t._get_layout(renderer)
    posx, posy = t.get_transform().transform(t.get_unitless_position())
    align = {"left": "start", "center": "middle", "right": "end"}[t.get_horizontalalignment()]
    # gid "|a|b": the input each line shows (one slot per line, empty = none)
    slots = (t.get_gid() or "").split("|")
    lines = []
    for k, (line, (w, _a, _dsc), (x, y)) in enumerate(info):
        if not line:
            continue
        left = posx + x
        ax_ = left if align == "start" else left + w / 2 if align == "middle" else left + w
        ox, oy = to_out(ax_, posy + y)
        lines.append({"text": line, "x": round(ox, 2), "y": round(oy, 2), "w": round(w, 2),
                      "key": slots[k] if k < len(slots) and slots[k] else None})
    color, _ = _color(t.get_color())
    weight = t.get_fontweight()
    parts.append({"kind": "text", "lines": lines, "size": round(t.get_fontsize(), 2),
                  "weight": "bold" if weight in ("bold", 700, "heavy") or (isinstance(weight, int) and weight >= 600)
                  else "normal",
                  "color": color, "align": align})
