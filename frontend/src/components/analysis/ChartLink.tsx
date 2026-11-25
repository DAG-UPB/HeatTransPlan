/** The link between the optimization chart's "HP" box and the heat pump
 *  drawing beside it, which is a zoom on that box: the box outlined, and two
 *  dashed lines from its corners to the drawing's lilac band, like the lines
 *  of a detail view. Drawn over the row holding both, on demand. */

import { useEffect, useState, type RefObject } from 'react';

type Box = { left: number; top: number; right: number; bottom: number };

/** Half the chart box's size in px (hpSchematic: halfW, halfH). */
const HALF_W = 30;
const HALF_H = 22;

function measure(row: HTMLElement): { hp: Box; band: Box } | null {
  // Plotly draws the box as a shape and its text as an annotation; the
  // annotation sits in the box's middle, so the box is found from it.
  const notes = row.querySelectorAll<SVGGElement>('.pa-opt-chart g.annotation');
  const note = Array.from(notes).find(
    (g) => /HP/.test(g.textContent ?? '') && /COP/.test(g.textContent ?? '')
  );
  const band = row.querySelector<SVGRectElement>('.pa-opt-side .hpi-hp-band');
  if (!note || !band) return null;
  const origin = row.getBoundingClientRect();
  const n = note.getBoundingClientRect();
  const b = band.getBoundingClientRect();
  if (!n.width || !b.width) return null;
  const cx = n.left + n.width / 2 - origin.left;
  const cy = n.top + n.height / 2 - origin.top;
  return {
    hp: { left: cx - HALF_W, right: cx + HALF_W, top: cy - HALF_H, bottom: cy + HALF_H },
    band: {
      left: b.left - origin.left,
      right: b.right - origin.left,
      top: b.top - origin.top,
      bottom: b.bottom - origin.top,
    },
  };
}

export default function ChartLink({ rowRef }: { rowRef: RefObject<HTMLElement | null> }) {
  const [geo, setGeo] = useState<{ hp: Box; band: Box } | null>(null);

  useEffect(() => {
    const row = rowRef.current;
    if (!row) return;
    let frame = 0;
    // Plotly redraws on its own (filters, hover, resize): measure again on
    // any change in the row, once per frame.
    const update = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        // Only a real move sets it: the overlay itself sits in the row, and
        // redrawing it unchanged must not start another round.
        const next = measure(row);
        setGeo((prev) => (JSON.stringify(prev) === JSON.stringify(next) ? prev : next));
      });
    };
    update();
    // Not in every environment (the tests' DOM has none).
    const resize = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(update) : null;
    resize?.observe(row);
    const mutate = new MutationObserver(update);
    mutate.observe(row, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ['transform', 'x', 'y', 'width', 'height'],
    });
    window.addEventListener('resize', update);
    return () => {
      cancelAnimationFrame(frame);
      resize?.disconnect();
      mutate.disconnect();
      window.removeEventListener('resize', update);
    };
  }, [rowRef]);

  if (!geo) return null;
  const { hp, band } = geo;
  // Beside the chart: from the box's right corners to the band's left ones.
  // Stacked below it (narrow screens): from its bottom corners to the top ones.
  const beside = band.left >= hp.right;
  const [a1, a2, b1, b2]: Array<[number, number]> = beside
    ? [
        [hp.right, hp.top],
        [hp.right, hp.bottom],
        [band.left, band.top],
        [band.left, band.bottom],
      ]
    : [
        [hp.left, hp.bottom],
        [hp.right, hp.bottom],
        [band.left, band.top],
        [band.right, band.top],
      ];
  const pt = (p: [number, number]) => `${p[0]},${p[1]}`;
  return (
    <svg className="hpi-link" aria-hidden="true">
      <polygon className="hpi-link-fill" points={[a1, b1, b2, a2].map(pt).join(' ')} />
      <line className="hpi-link-line" x1={a1[0]} y1={a1[1]} x2={b1[0]} y2={b1[1]} />
      <line className="hpi-link-line" x1={a2[0]} y1={a2[1]} x2={b2[0]} y2={b2[1]} />
      <rect
        className="hpi-link-box"
        x={hp.left - 3}
        y={hp.top - 3}
        width={hp.right - hp.left + 6}
        height={hp.bottom - hp.top + 6}
        rx={3}
      />
    </svg>
  );
}
