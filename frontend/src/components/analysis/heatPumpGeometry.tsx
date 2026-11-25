/** The geometry, colours and helpers of the heat pump drawings
 *  (heatPumpDrawing.tsx holds their components): the morph between the pump
 *  and its COP model, the model's layout in the 1000 × 450 drawing, and the
 *  temperatures the COP model sees in each way of connecting the pump. */

import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { Integration } from '../../types/analysis';

// As in the other charts: the heat source (waste heat, hot side) red, the
// sink (heat delivered) blue; a water circuit in a lighter tone of its side.
// As in every chart (utils/streamColors): the heat source red, the sink
// blue; a water circuit in a lighter tone of its side.
// Literal values (react-refresh lint rule), the same as utils/streamColors.
export const SOURCE = '#DC2626';
export const SINK = '#2563EB';
export const SOURCE_LOOP = '#E9A8A8';
export const SINK_LOOP = '#A8BFE4';
export const FLUID = '#7E3FA8';
export const FRAME = '#181C62';

// 0 shows the pump, 1 the model. Between, each input travels from where it
// sits in the pump to its circle in front of the model, the pump fades out
// and the model fades in.
export const smooth = (from: number, to: number, x: number) => {
  const k = Math.min(1, Math.max(0, (x - from) / (to - from)));
  return k * k * (3 - 2 * k);
};
export const lerp = (a: number, b: number, k: number) => a + (b - a) * k;

// The model's inputs as circles (radius INPUT_R) in a column, the model a
// rectangle, the COP a circle on the right.
export const INPUT_X = 250;
export const INPUT_R = 38;
export const MODEL = { x: 440, y: 160, w: 200, h: 170 };
export const OUTPUT = { x: 850, y: 245, r: 52 };
/** The i-th of n inputs, the column centred on the model (5 inputs: 56–384). */
export const inputY = (i: number, n = 5) => 220 + (i - (n - 1) / 2) * 82;
/** The model's drawing from top to bottom, for n inputs (5: −8 to 455). */
export const modelSpan = (n: number) => ({
  top: inputY(0, n) - 64,
  bottom: Math.max(440, inputY(n - 1, n) + 60) + 15,
});

/** The slider's position and a glide to either end (a click on an end
 *  glides there instead of jumping). */
export function useMorph(initial = 0) {
  const [morph, setMorph] = useState(initial);
  const frame = useRef(0);
  const glide = (to: number) => {
    cancelAnimationFrame(frame.current);
    const from = morph;
    const start = performance.now();
    const step = (now: number) => {
      const k = Math.min(1, (now - start) / 700);
      setMorph(lerp(from, to, smooth(0, 1, k)));
      if (k < 1) frame.current = requestAnimationFrame(step);
    };
    frame.current = requestAnimationFrame(step);
  };
  const set = (v: number) => {
    cancelAnimationFrame(frame.current);
    setMorph(v);
  };
  useEffect(() => () => cancelAnimationFrame(frame.current), []);
  return { morph, setMorph: set, glide };
}

export const arrowMarker = (id: string, color: string) => (
  <marker
    key={id}
    id={id}
    viewBox="0 0 10 10"
    refX="9"
    refY="5"
    markerWidth="12"
    markerHeight="12"
    markerUnits="userSpaceOnUse"
    orient="auto"
  >
    <path d="M0,0 L10,5 L0,10 z" fill={color} />
  </marker>
);

export interface ModelInput {
  key: string;
  color: string;
  /** Where it sits in the pump drawing. */
  from: [number, number];
  symbol: ReactNode;
  value: string;
  name: string;
  column: string;
}

/** One circle at full size, drawn around (0, 0): moved and scaled by its
 *  group, so it grows as it travels. */
export const bubble = (color: string, r: number, symbol: ReactNode, value: string, big = false) => (
  <>
    <circle r={r} className="hpm-input" stroke={color} />
    <text y={big ? -8 : -6} textAnchor="middle" className="hpm-symbol" fill={color}>
      {symbol}
    </text>
    <text
      y={big ? 20 : 14}
      textAnchor="middle"
      className={big ? 'hpv-cop' : 'hpm-value'}
      fill={color}
    >
      {value}
    </text>
  </>
);

/** Splits "Butane_2" into refrigerant and number of compressors. */
export function splitRefrigerant(name: string | undefined): [string, string] {
  const n = name ?? '';
  const cut = n.lastIndexOf('_');
  return cut > 0 ? [n.slice(0, cut), n.slice(cut + 1)] : [n, '–'];
}

export const indirectSource = (c: Integration) => c === 'indirect_source' || c === 'indirect_both';
export const indirectSink = (c: Integration) => c === 'indirect_sink' || c === 'indirect_both';

/** The process requirement of a point on the shifted scale: its real
 *  temperatures, source T* + ΔTmin/2, sink T* − ΔTmin/2. */
export function processTemperatures(tSource: number, tSink: number, tMin: number) {
  return { source: tSource + tMin / 2, sink: tSink - tMin / 2 };
}

/** The temperatures the COP model sees: the process requirement when the
 *  pump is connected directly; with a water circuit on a side `extra` K more
 *  there (ΔTmin/2 by default, back to T*: 108 °C needed → 113 °C). */
export function pumpTemperatures(
  tSource: number,
  tSink: number,
  tMin: number,
  c: Integration,
  extra: number = tMin / 2
) {
  const need = processTemperatures(tSource, tSink, tMin);
  return {
    source: need.source - (indirectSource(c) ? extra : 0),
    sink: need.sink + (indirectSink(c) ? extra : 0),
  };
}
