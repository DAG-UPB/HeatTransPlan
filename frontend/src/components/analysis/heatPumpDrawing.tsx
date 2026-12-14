/** Pieces shared by the heat pump drawings (HeatPumpView, HeatPumpIntegration):
 *  the colours, the symbols of the pump's components, the slider from the pump
 *  to its COP model, and the model itself as inputs → rectangle → COP. All in
 *  a 1000 × 450 drawing. */

import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import {
  FLUID,
  FRAME,
  INPUT_R,
  INPUT_X,
  MODEL,
  OUTPUT,
  bubble,
  inputY,
  lerp,
  smooth,
  useMorph,
  type ModelInput,
} from './heatPumpGeometry';

/** "Heat pump ——o—— COP model": the slider between the two pictures. */
export function MorphSlider({
  morph,
  setMorph,
  glide,
  className = '',
}: ReturnType<typeof useMorph> & { className?: string }) {
  const { t } = useTranslation();
  return (
    <div className={`hpv-morph ${className}`}>
      <button type="button" className="hpv-morph-end" onClick={() => glide(0)}>
        {t('hp_view.tab_pump')}
      </button>
      <input
        type="range"
        min={0}
        max={1}
        step={0.01}
        value={morph}
        onChange={(e) => setMorph(Number(e.target.value))}
        aria-label={t('hp_view.morph_label')}
        aria-valuetext={morph < 0.5 ? t('hp_view.tab_pump') : t('hp_view.tab_model')}
      />
      <button type="button" className="hpv-morph-end" onClick={() => glide(1)}>
        {t('hp_view.tab_model')}
      </button>
    </div>
  );
}

/** Compressor: a circle with the two lines narrowing in the flow direction. */
export function Compressor({ cx, cy, r = 26 }: { cx: number; cy: number; r?: number }) {
  const a = r * 0.72;
  return (
    <g className="hp-sym">
      <circle cx={cx} cy={cy} r={r} className="hpv-box" stroke={FLUID} />
      <path
        d={`M${cx - a} ${cy - a * 0.75} L${cx + a} ${cy - a * 0.3} M${cx - a} ${cy + a * 0.75} L${
          cx + a
        } ${cy + a * 0.3}`}
        stroke={FLUID}
        strokeWidth={2}
        fill="none"
      />
    </g>
  );
}

/** Expansion valve: two triangles tip to tip. */
export function Valve({ cx, cy, s = 20 }: { cx: number; cy: number; s?: number }) {
  return (
    <path
      d={`M${cx - s},${cy - s * 0.6} L${cx},${cy} L${cx - s},${cy + s * 0.6} Z M${cx + s},${
        cy - s * 0.6
      } L${cx},${cy} L${cx + s},${cy + s * 0.6} Z`}
      className="hpv-box"
      stroke={FLUID}
    />
  );
}

/** Evaporator or condenser: the box with the refrigerant coil inside. */
export function CoilExchanger({
  x,
  y,
  w,
  h,
  label,
  children,
}: {
  x: number;
  y: number;
  w: number;
  h: number;
  label: string;
  children?: ReactNode;
}) {
  const n = 7;
  const top = y + h * 0.68;
  const bottom = y + h * 0.88;
  const step = (w - 30) / n;
  const coil = Array.from(
    { length: n + 1 },
    (_, i) => `${x + 15 + i * step},${i % 2 ? bottom : top}`
  );
  return (
    <g>
      <rect x={x} y={y} width={w} height={h} rx={6} className="hpv-box" stroke={FRAME} />
      <polyline points={coil.join(' ')} fill="none" stroke={FLUID} strokeWidth={2} />
      <text x={x + w / 2} y={y + h * 0.3} textAnchor="middle" className="hpv-label">
        {label}
      </text>
      {children}
    </g>
  );
}

/** A plain heat exchanger between two water/process circuits: a circle with
 *  the zigzag of the second stream through it. */
export function Exchanger({
  cx,
  cy,
  r = 30,
  color,
}: {
  cx: number;
  cy: number;
  r?: number;
  color: string;
}) {
  const a = r * 0.7;
  return (
    <g>
      <circle cx={cx} cy={cy} r={r} className="hpv-box" stroke={FRAME} />
      <polyline
        points={`${cx - a},${cy + a * 0.45} ${cx - a / 2},${cy - a * 0.45} ${cx},${cy + a * 0.45} ${
          cx + a / 2
        },${cy - a * 0.45} ${cx + a},${cy + a * 0.45}`}
        fill="none"
        stroke={color}
        strokeWidth={2}
      />
    </g>
  );
}

/** Circulation pump of a water circuit: a circle with a triangle. */
export function CirculationPump({
  cx,
  cy,
  color,
  dir = 1,
}: {
  cx: number;
  cy: number;
  color: string;
  dir?: 1 | -1;
}) {
  // The P&ID symbol of a centrifugal pump: a circle, and two lines from
  // either side to the outlet on the circle, which points along the flow
  // (down the loop for dir 1, up for -1).
  const r = 11;
  const tip = cy + r * dir;
  return (
    <g>
      <circle cx={cx} cy={cy} r={r} className="hpv-box" stroke={color} strokeWidth={1.6} />
      <path
        d={`M${cx - r},${cy} L${cx},${tip} L${cx + r},${cy}`}
        fill="none"
        stroke={color}
        strokeWidth={1.6}
        strokeLinejoin="round"
      />
    </g>
  );
}

/** The model: its inputs' names and columns, the links, the rectangle, the COP. */
export function ModelLayer({
  inputs,
  cop,
  opacity,
  kind,
}: {
  inputs: ModelInput[];
  cop: number | null | undefined;
  opacity: number;
  kind: string;
}) {
  const { t } = useTranslation();
  if (opacity <= 0) return null;
  return (
    <g opacity={opacity}>
      <text x={INPUT_X} y={inputY(0, inputs.length) - 40} textAnchor="middle" className="hpm-head">
        {t('hp_view.model.inputs')}
      </text>
      <text x={OUTPUT.x} y={OUTPUT.y - OUTPUT.r - 16} textAnchor="middle" className="hpm-head">
        {t('hp_view.model.output')}
      </text>
      {inputs.map((v, i) => (
        <g key={v.key}>
          <text
            x={INPUT_X - INPUT_R - 14}
            y={inputY(i, inputs.length) - 2}
            textAnchor="end"
            className="hpm-name"
          >
            {v.name}
          </text>
          <text
            x={INPUT_X - INPUT_R - 14}
            y={inputY(i, inputs.length) + 14}
            textAnchor="end"
            className="hpm-column"
          >
            {v.column}
          </text>
          <path
            d={`M${INPUT_X + INPUT_R} ${inputY(i, inputs.length)} C ${INPUT_X + 110} ${inputY(
              i,
              inputs.length
            )}, ${
              MODEL.x - 80
            } ${lerp(MODEL.y + 25, MODEL.y + MODEL.h - 25, i / (inputs.length - 1))}, ${
              MODEL.x - 4
            } ${lerp(MODEL.y + 25, MODEL.y + MODEL.h - 25, i / (inputs.length - 1))}`}
            className="hpv-pipe hpm-link"
            markerEnd="url(#hpm-a)"
          />
        </g>
      ))}
      <rect
        x={MODEL.x}
        y={MODEL.y}
        width={MODEL.w}
        height={MODEL.h}
        rx={12}
        className="hpm-model"
        stroke={FLUID}
      />
      <text
        x={MODEL.x + MODEL.w / 2}
        y={MODEL.y + MODEL.h / 2 - 6}
        textAnchor="middle"
        className="hpm-model-name"
        fill={FLUID}
      >
        {t('hp_view.model.name')}
      </text>
      <text
        x={MODEL.x + MODEL.w / 2}
        y={MODEL.y + MODEL.h / 2 + 18}
        textAnchor="middle"
        className="hpv-small"
      >
        {kind}
      </text>
      <text
        x={MODEL.x + MODEL.w / 2}
        y={MODEL.y + MODEL.h + 22}
        textAnchor="middle"
        className="hpm-column"
      >
        {t('hp_view.model.one_column_note')}
      </text>
      <path
        d={`M${MODEL.x + MODEL.w} ${OUTPUT.y} L ${OUTPUT.x - OUTPUT.r - 4} ${OUTPUT.y}`}
        className="hpv-pipe"
        stroke={FLUID}
        markerEnd="url(#hpv-a-fl)"
      />
      <text x={OUTPUT.x} y={OUTPUT.y + OUTPUT.r + 22} textAnchor="middle" className="hpv-small">
        {t('hp_view.model.cop_name')}
      </text>
      <text
        x={500}
        y={Math.max(440, inputY(inputs.length - 1, inputs.length) + 60)}
        textAnchor="middle"
        className="hpm-meaning"
      >
        {cop != null
          ? t('hp_view.model.cop_meaning', { cop: cop.toFixed(2) })
          : t('hp_view.model.cop_meaning_none')}
      </text>
    </g>
  );
}

/** The variables on their way: each a circle that grows as it moves from its
 *  place in the pump to its place at the model; the COP from copFrom to the
 *  model's output. Only a picture: it never takes the pump's clicks. */
export function TravelLayer({
  inputs,
  cop,
  copFrom,
  morph,
}: {
  inputs: ModelInput[];
  cop: number | null | undefined;
  copFrom: [number, number];
  morph: number;
}) {
  if (morph <= 0) return null;
  const travel = smooth(0.05, 0.85, morph);
  return (
    <g opacity={smooth(0, 0.15, morph)} style={{ pointerEvents: 'none' }}>
      {inputs.map((v, i) => (
        <g
          key={v.key}
          transform={`translate(${lerp(v.from[0], INPUT_X, travel)} ${lerp(
            v.from[1],
            inputY(i, inputs.length),
            travel
          )}) scale(${lerp(0.45, 1, travel)})`}
        >
          {bubble(v.color, INPUT_R, v.symbol, v.value)}
        </g>
      ))}
      <g
        transform={`translate(${lerp(copFrom[0], OUTPUT.x, travel)} ${lerp(
          copFrom[1],
          OUTPUT.y,
          travel
        )}) scale(${lerp(0.6, 1, travel)})`}
      >
        {bubble(FLUID, OUTPUT.r, 'COP', cop != null ? cop.toFixed(2) : '–', true)}
      </g>
    </g>
  );
}
