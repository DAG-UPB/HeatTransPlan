/** A zoom on one side of the integration region, beside its circuit in the
 *  upright heat pump drawing: the sink's part of the curve next to circuit 3
 *  on top, the source's next to circuit 1 at the bottom. The profile light,
 *  the part between the pump's inlet and outlet bold with its direction, the
 *  two temperatures as dots. The hot end is on the right, as in the drawing
 *  (the source mirrored, as in the optimization chart). Drawn in the drawing's
 *  own coordinates (a <g>), on the shifted scale T*. */

import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { Profile } from '../../types/analysis';
import { SINK, SINK_LOOP, SOURCE, SOURCE_LOOP } from './heatPumpGeometry';

export interface CurveMark {
  /** Where it stands on the curve (shifted scale). */
  tStar: number;
  /** The name, e.g. T_Sink,out. */
  label: ReactNode;
  /** What the drawing shows for it (the temperature the pump sees), °C. */
  value: number;
}

interface Props {
  side: 'source' | 'sink';
  x: number;
  y: number;
  w: number;
  h: number;
  profile?: Profile;
  inlet: CurveMark | null;
  outlet: CurveMark;
  /** Where the drawing's inlet and outlet pipes stand: each runs on from
   *  there to its dot on the curve. */
  xIn: number;
  xOut: number;
}

/** The profile's points sorted by temperature. */
function sorted(p?: Profile): [number, number][] {
  if (!p?.T?.length) return [];
  return p.T.map((t, i) => [p.H[i] ?? 0, t] as [number, number]).sort((a, b) => a[1] - b[1]);
}

/** Heat on the profile at a temperature; held at the ends outside it. */
function hAt(pts: [number, number][], T: number): number {
  if (!pts.length) return 0;
  if (T <= pts[0][1]) return pts[0][0];
  const last = pts[pts.length - 1];
  if (T >= last[1]) return last[0];
  for (let i = 0; i < pts.length - 1; i++) {
    const [h0, t0] = pts[i];
    const [h1, t1] = pts[i + 1];
    if (T >= t0 && T <= t1) return t1 === t0 ? h1 : h0 + ((h1 - h0) * (T - t0)) / (t1 - t0);
  }
  return last[0];
}

/** The profile between two temperatures, from `from` to `to` (either way). */
function between(pts: [number, number][], from: number, to: number): [number, number][] {
  const lo = Math.min(from, to);
  const hi = Math.max(from, to);
  const inner = pts.filter(([, t]) => t > lo && t < hi);
  const seg: [number, number][] = [[hAt(pts, lo), lo], ...inner, [hAt(pts, hi), hi]];
  return from <= to ? seg : seg.reverse();
}

const f1 = (v: number) => v.toFixed(1);

export default function PinchCurveSection({
  side,
  x,
  y,
  w,
  h,
  profile,
  inlet,
  outlet,
  xIn,
  xOut,
}: Props) {
  const { t } = useTranslation();
  const pts = sorted(profile);
  const strong = side === 'sink' ? SINK : SOURCE;
  const light = side === 'sink' ? SINK_LOOP : SOURCE_LOOP;
  const marker = side === 'sink' ? 'url(#hpv-a-snk)' : 'url(#hpv-a-src)';

  // A fixed scale: the whole profile of this side (and the marks, should
  // one lie off it), so the bold part and the dots move along the curve
  // from one heat pump to the next.
  const temps = [...pts.map(([, T]) => T), outlet.tStar, ...(inlet ? [inlet.tStar] : [])];
  const pad = Math.max(2, (Math.max(...temps) - Math.min(...temps)) * 0.06);
  const tLo = Math.min(...temps) - pad;
  const tHi = Math.max(...temps) + pad;
  const top = y + 30;
  const bottom = y + h - 12;
  const left = x + 40;
  const right = x + w - 14;
  const Y = (T: number) => bottom - ((T - tLo) / (tHi - tLo)) * (bottom - top);
  // Heat to the right, as in the optimization chart (the sink rises, the
  // source falls).
  const hs = pts.map(([H]) => H);
  const hMin = Math.min(0, ...hs);
  const hMax = Math.max(hMin + 1, ...hs);
  const X = (H: number) => left + ((H - hMin) / (hMax - hMin)) * (right - left);
  const line = (p: [number, number][]) =>
    p.map(([H, T]) => `${X(H).toFixed(1)},${Y(T).toFixed(1)}`).join(' ');

  const step = tHi - tLo > 80 ? 20 : tHi - tLo > 40 ? 10 : 5;
  const ticks: number[] = [];
  for (let T = Math.ceil(tLo / step) * step; T <= tHi; T += step) ticks.push(T);
  const clipId = `hpi-zoom-${side}`;

  // A dot with its name and value, and the pipe from the drawing: from where
  // it leaves the circuit (px at the zoom's edge) to the dot.
  const pipeY = side === 'sink' ? y + h : y;
  const dot = (m: CurveMark, px: number) => {
    const cx = X(hAt(pts, m.tStar));
    const cy = Y(m.tStar);
    const onRight = cx > right - 160;
    return (
      <g>
        <line x1={px} x2={cx} y1={pipeY} y2={cy} stroke={strong} strokeWidth={2.5} opacity={0.75} />
        <circle cx={cx} cy={cy} r={6.5} fill="var(--surface, #fff)" stroke={strong} strokeWidth={3} />
        <text
          x={cx + (onRight ? -12 : 12)}
          y={cy + (side === 'sink' ? 18 : -10)}
          textAnchor={onRight ? 'end' : 'start'}
          className="hpi-curve-name"
          fill={strong}
        >
          {m.label} <tspan className="hpi-curve-value">{f1(m.value)} °C</tspan>
        </text>
      </g>
    );
  };

  return (
    <g className="hpi-curve">
      <rect x={x} y={y} width={w} height={h} className="hpv-frame" />
      <text x={x + 12} y={y + 20} className="hpv-circuit">
        {t(side === 'sink' ? 'hp_int.zoom_sink' : 'hp_int.zoom_source')}
        <title>{t('hp_int.curve_hint')}</title>
      </text>
      <defs>
        <clipPath id={clipId}>
          <rect x={left} y={top - 4} width={right - left} height={bottom - top + 8} />
        </clipPath>
      </defs>
      {ticks.map((T) => (
        <g key={T}>
          <line x1={left} x2={right} y1={Y(T)} y2={Y(T)} className="hpi-curve-grid" />
          <text x={left - 6} y={Y(T) + 4} textAnchor="end" className="hpi-curve-tick">
            {T}
          </text>
        </g>
      ))}
      <text x={x + w - 12} y={y + 20} textAnchor="end" className="hpi-curve-tick">
        {t('hp_int.curve_axis')} [°C]
      </text>
      <g clipPath={`url(#${clipId})`}>
        {pts.length > 1 && <polyline points={line(pts)} fill="none" stroke={light} strokeWidth={3} />}
        {inlet && (
          <polyline
            points={line(between(pts, inlet.tStar, outlet.tStar))}
            fill="none"
            stroke={strong}
            strokeWidth={5}
            strokeLinejoin="round"
            markerEnd={marker}
          />
        )}
      </g>
      {inlet && dot(inlet, xIn)}
      {dot(outlet, xOut)}
    </g>
  );
}
