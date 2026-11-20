/** How the heat pump is connected to the process, next to the optimization
 *  chart: the four cases of the EUSI sketch as small options on top, with the
 *  one the streams suggest preselected; the pump drawn with its components
 *  (and the water circuit with its extra heat exchanger on an indirect side);
 *  the temperatures named and placed as in the sketch; the formulas with the
 *  selected pump's numbers; and the slider to the COP model itself.
 *
 *  Direct: the pump works at the process requirement, T_Source,out =
 *  T*_Source + ΔTmin/2 and T_Sink,out = T*_Sink − ΔTmin/2 (steam on the sink
 *  side too; the right box is then the process's evaporator). A water circuit
 *  on a side costs another ΔTmin/2 there: the pump reaches T* (108 → 113). */

import { useTranslation } from 'react-i18next';
import {
  INTEGRATIONS,
  type Integration,
  type OptimizedIntegrationPoint,
  type Profile,
} from '../../types/analysis';
import PinchCurveSection from './PinchCurveSection';
import ChartHelpButton from '../ui/ChartHelpButton';
import type { IntegrationReason } from '../../utils/streamUtils';
import {
  CirculationPump,
  CoilExchanger,
  Compressor,
  Exchanger,
  ModelLayer,
  TravelLayer,
  Valve,
} from './heatPumpDrawing';
import {
  FLUID,
  SINK,
  SINK_LOOP,
  SOURCE,
  SOURCE_LOOP,
  arrowMarker,
  smooth,
  splitRefrigerant,
  useMorph,
  type ModelInput,
  indirectSource,
  indirectSink,
  processTemperatures,
  pumpTemperatures,
} from './heatPumpGeometry';
import './CopFormulaModal.css';
import './HeatPumpView.css';
import './HeatPumpIntegration.css';

interface Props {
  /** The pump the chart boxes; its temperatures are on the shifted scale. */
  point: OptimizedIntegrationPoint | null;
  tMin: number;
  integration: Integration;
  onIntegration: (next: Integration) => void;
  /** Opens the COP model window (HeatPumpView). */
  /** The case the selected streams call for, and why. */
  suggestion: { integration: Integration; reasons: IntegrationReason[] };
  /** True while the case follows the streams. */
  auto: boolean;
  onFollowStreams: () => void;
  onOpenDialog: () => void;
  /** What a water circuit costs on its side, in K; null = ΔTmin/2. */
  circuitDt: number | null;
  onCircuitDt: (v: number | null) => void;
  /** The profiles the optimization searched (shifted scale): their part
   *  around the pump drawn as a zoom beside each circuit. */
  sourceProfile?: Profile;
  sinkProfile?: Profile;
}

const f1 = (v: number) => v.toFixed(1);

/** A pictogram of a case: the process's heat exchanger as a circle at each
 *  end, the pump as the square in the middle; a water circuit is one more
 *  small square between the circle and the pump on its side. */
function CaseIcon({ c }: { c: Integration }) {
  return (
    <svg viewBox="0 0 56 16" className="hpi-case-icon" aria-hidden="true">
      <line x1={5} y1={8} x2={51} y2={8} stroke="currentColor" strokeWidth={1.2} />
      <circle cx={5} cy={8} r={4} fill="var(--bg-card, #fff)" stroke={SOURCE} strokeWidth={1.6} />
      <circle cx={51} cy={8} r={4} fill="var(--bg-card, #fff)" stroke={SINK} strokeWidth={1.6} />
      {indirectSource(c) && (
        <rect
          x={13}
          y={4.5}
          width={7}
          height={7}
          rx={1}
          fill="var(--bg-card, #fff)"
          stroke={SOURCE_LOOP}
          strokeWidth={1.4}
        />
      )}
      {indirectSink(c) && (
        <rect
          x={36}
          y={4.5}
          width={7}
          height={7}
          rx={1}
          fill="var(--bg-card, #fff)"
          stroke={SINK_LOOP}
          strokeWidth={1.4}
        />
      )}
      <rect x={23} y={3} width={10} height={10} rx={2} fill={FLUID} />
    </svg>
  );
}

/** The drawing stands upright: the sink (process heat, Kreis 3) on top, the
 *  refrigerant circuit (Kreis 2) in the middle, the source (waste heat,
 *  Kreis 1) at the bottom. H is its height; the COP model (drawn for a
 *  1000 × 450 box) sits OY lower, in the middle. */
const H = 760;
const OY = (H - 450) / 2;
/** The drawing's box: the pump from x 110 to 890, the curve section beside it
 *  from 905 to 1285. The COP model (drawn for 0–1000) is moved MX to the right. */
const VIEW_X = 0;
const VIEW_W = 1000;
const MX = 0;
/** The zooms on the curve: the sink's above circuit 3, the source's below
 *  circuit 1, each ZH high, so the pipes run on into them. */
const ZH = 160;
/** The model's coordinates for a point of the upright drawing. */
const at = (x: number, y: number): [number, number] => [x - MX, y - OY];

export default function HeatPumpIntegration({
  point,
  tMin,
  integration,
  onIntegration,
  suggestion,
  auto,
  onFollowStreams,
  onOpenDialog,
  circuitDt,
  onCircuitDt,
  sourceProfile,
  sinkProfile,
}: Props) {
  const { t } = useTranslation();
  const morphState = useMorph();
  const { morph } = morphState;
  const half = tMin / 2;
  const extra = circuitDt ?? half;
  const srcIndirect = indirectSource(integration);
  const snkIndirect = indirectSink(integration);

  const star = point ? { source: point.T_source, sink: point.T_sink } : null;
  const pump = star ? pumpTemperatures(star.source, star.sink, tMin, integration, extra) : null;
  const need = star ? processTemperatures(star.source, star.sink, tMin) : null;
  // The inlets the optimization chose (toward the pinch, at most the data's
  // largest spread), as the model sees them; the process's own inlet is
  // ΔT_circ further off on a side with a water circuit.
  const pumpIn = {
    source: point?.T_vorlauf_quelle ?? null,
    sink: point?.T_ruecklauf_senke ?? null,
  };
  const needIn = {
    source: pumpIn.source != null ? pumpIn.source + (srcIndirect ? extra : 0) : null,
    sink: pumpIn.sink != null ? pumpIn.sink - (snkIndirect ? extra : 0) : null,
  };
  // From the model's scale back to the curve's (T*).
  const kSrc = half - (srcIndirect ? extra : 0);
  const kSnk = half - (snkIndirect ? extra : 0);
  // The right box: the condenser, or the evaporator when the pump's sink
  // medium is steam (it raises the steam itself).
  const steam = point?.medium_sink === 'Steam';
  const cop = point?.COP ?? null;
  const pEl = point && point.COP > 0 ? point.Q_demand / point.COP : null;
  const [refrigerant, stages] = splitRefrigerant(point?.refrigerant);
  const kw = (v: number | null | undefined) => (v == null ? '–' : `${f1(v)} kW`);

  const sub = (s: string, size = 11) => (
    <tspan baselineShift="sub" fontSize={size}>
      {s}
    </tspan>
  );
  // The sketch's names: T_Source,out is what the 2-temperature model reads on
  // the source side, T_Sink,out on the sink side.
  const inputs: ModelInput[] = [
    {
      key: 'source',
      color: SOURCE,
      from: srcIndirect ? at(580, 590) : at(640, 708),
      symbol: <>T{sub('Source,out', 9)}</>,
      value: pump ? `${f1(pump.source)} °C` : '–',
      name: t('hp_view.name.sourceOut'),
      column: 'T_Rücklauf_Quelle',
    },
    {
      key: 'sink',
      color: SINK,
      from: snkIndirect ? at(580, 162) : at(640, 80),
      symbol: <>T{sub('Sink,out', 9)}</>,
      value: pump ? `${f1(pump.sink)} °C` : '–',
      name: t('hp_view.name.sinkOut'),
      column: 'T_Vorlauf_Senke',
    },
    {
      key: 'stages',
      color: FLUID,
      from: at(770, 380),
      symbol: t('hp_view.model.stages'),
      value: stages,
      name: t('hp_view.model.stages'),
      column: 'Kältemittel_stufen',
    },
    {
      key: 'refrigerant',
      color: FLUID,
      from: at(500, 402),
      symbol: t('hp_view.model.refrigerant'),
      value: refrigerant || '–',
      name: t('hp_view.model.refrigerant'),
      column: 'Kältemittel_stufen',
    },
    {
      key: 'medium',
      color: SINK,
      from: at(500, 245),
      symbol: t('hp_view.model.medium_short'),
      value: point?.medium_sink ?? '–',
      name: t('hp_view.model.medium'),
      column: 'Medium_Senke',
    },
  ];
  const pumpOpacity = 1 - smooth(0.3, 0.7, morph);
  const modelOpacity = smooth(0.55, 0.9, morph);

  // One side's formula. Direct: the process requirement, T* + ΔTmin/2 on the
  // source, T* − ΔTmin/2 on the sink. With a water circuit another ΔTmin/2:
  // the requirement − ΔTmin/2 on the source, + ΔTmin/2 on the sink, = T*.
  const formula = (
    side: 'Source' | 'Sink',
    indirect: boolean,
    tStar: number,
    tNeed: number,
    tPump: number
  ) => {
    const toReal = side === 'Source' ? '+' : '−';
    const back = side === 'Source' ? '−' : '+';
    return indirect ? (
      <>
        T<sub>{side},out</sub> = T<sub>{t('hp_int.process')}</sub> {back}{' '}
        <span className="hpi-extra">
          ΔT<sub>{t('hp_int.circuit_sub')}</sub>
        </span>{' '}
        = {f1(tNeed)} {back} <span className="hpi-extra">{f1(extra)}</span> = <b>{f1(tPump)} °C</b>
      </>
    ) : (
      <>
        T<sub>{side},out</sub> = T*<sub>{side}</sub> {toReal} ΔT<sub>min</sub>/2 = T
        <sub>{t('hp_int.process')}</sub> = {f1(tStar)} {toReal} {f1(half)} = <b>{f1(tPump)} °C</b>
      </>
    );
  };

  // Where the temperatures stand, as in the sketch: source in at the top left,
  // source out at the bottom left, sink out at the top right, sink in at the
  // bottom right. Two names kept apart: Prozess-Temp. is what the process
  // needs (on its own line, at the edge); T_Source,out / T_Sink,out is what
  // the heat pump reaches, the model's input, with its training column. With a
  // water circuit on a side the pump's value sits at that circuit, next to the
  // pump, and the process line keeps its own temperature (108 there, 113 here).
  const procTemp = (v: number | null | undefined) =>
    `${t('hp_int.process_temp')} ${v != null ? `${f1(v)} °C` : '–'}`;
  const pumpT = (name: string, v: number | null | undefined) => (
    <>
      T{sub(name)} {v != null ? `${f1(v)} °C` : '–'}
    </>
  );
  // The hot end of each side on the right, as on the curve beside it: the
  // sink comes in (cold) on the left and leaves (hot) upwards on the right;
  // the source comes in (hot) from below on the right and leaves (cold)
  // downwards on the left. Each end: its name, the process temperature, and
  // what the pump sees with its training column, at the process line when
  // connected directly, at the water circuit otherwise.
  const pipeEnd = (
    x: number,
    anchor: 'start' | 'end',
    y0: number,
    color: string,
    title: string,
    procValue: number | null | undefined,
    name: string,
    pumpValue: number | null | undefined,
    column: string,
    loop: { x: number; anchor: 'start' | 'end'; y: number } | null
  ) => (
    <>
      <text x={x} y={y0} textAnchor={anchor} className="hpv-small" fill={color}>
        {title}
      </text>
      <text x={x} y={y0 + 22} textAnchor={anchor} className="hpi-temp" fill={color}>
        {procTemp(procValue)}
      </text>
      <text
        x={loop ? loop.x : x}
        y={loop ? loop.y : y0 + 46}
        textAnchor={loop ? loop.anchor : anchor}
        className="hpi-temp"
        fill={color}
      >
        {pumpT(name, pumpValue)}
      </text>
      <text
        x={loop ? loop.x : x}
        y={(loop ? loop.y : y0 + 46) + 18}
        textAnchor={loop ? loop.anchor : anchor}
        className="hpi-column"
        fill={color}
      >
        {column}
      </text>
    </>
  );
  const sinkLabels = (
    <>
      {pipeEnd(408, 'end', 40, SINK, t('hp_int.sink_in'), needIn.sink, 'Sink,in', pumpIn.sink,
        'T_Rücklauf_Senke', snkIndirect ? { x: 468, anchor: 'end', y: 140 } : null)}
      {pipeEnd(592, 'start', 40, SINK, t('hp_int.sink_out'), need?.sink, 'Sink,out', pump?.sink,
        'T_Vorlauf_Senke', snkIndirect ? { x: 532, anchor: 'start', y: 160 } : null)}
    </>
  );
  const sourceLabels = (
    <>
      {pipeEnd(408, 'end', 668, SOURCE, t('hp_int.source_in'), needIn.source, 'Source,in', pumpIn.source,
        'T_Vorlauf_Quelle', srcIndirect ? { x: 468, anchor: 'end', y: 612 } : null)}
      {pipeEnd(592, 'start', 668, SOURCE, t('hp_int.source_out'), need?.source, 'Source,out', pump?.source,
        'T_Rücklauf_Quelle', srcIndirect ? { x: 532, anchor: 'start', y: 592 } : null)}
    </>
  );
  // Where the four temperatures stand on the curve (T*), for the zooms
  // beside circuit 3 (sink) and circuit 1 (source).
  const zoom =
    point && pump
      ? {
          sinkOut: { tStar: point.T_sink, label: <>T{sub('Sink,out', 9)}</>, value: pump.sink },
          sinkIn:
            pumpIn.sink != null
              ? { tStar: pumpIn.sink + kSnk, label: <>T{sub('Sink,in', 9)}</>, value: pumpIn.sink }
              : null,
          sourceOut: { tStar: point.T_source, label: <>T{sub('Source,out', 9)}</>, value: pump.source },
          sourceIn:
            pumpIn.source != null
              ? { tStar: pumpIn.source - kSrc, label: <>T{sub('Source,in', 9)}</>, value: pumpIn.source }
              : null,
        }
      : null;

  return (
    <section className="hpi-panel" aria-label={t('hp_int.title')}>
      <div className="hpi-head">
        <span className="hpi-title">{t('hp_int.title')}</span>
        <ChartHelpButton inline title={t('hp_int.title')} description={<p>{t('hp_int.help')}</p>} />
        <span className="cf-spacer" />
        {/* One button instead of the slider: glides between the pump and
            its COP model, and says which way it goes next. */}
        <button
          type="button"
          className="cf-trigger hpi-open"
          onClick={() => morphState.glide(morph >= 0.5 ? 0 : 1)}
        >
          {morph >= 0.5 ? t('hp_int.show_pump') : t('hp_int.show_model')}
        </button>
        <button
          type="button"
          className="cf-trigger hpi-open"
          onClick={onOpenDialog}
          title={t('hp_view.open_hint')}
        >
          {t('hp_view.open')}
        </button>
      </div>

      <div className="hpi-cases" role="radiogroup" aria-label={t('hp_int.title')}>
        {INTEGRATIONS.map((c) => (
          <button
            key={c}
            type="button"
            role="radio"
            aria-checked={integration === c}
            className={`hpi-case ${integration === c ? 'active' : ''}`}
            onClick={() => onIntegration(c)}
            title={t(`hp_int.case_desc.${c}`)}
          >
            <CaseIcon c={c} />
            {t(`hp_int.case.${c}`)}
          </button>
        ))}
        {/* What a water circuit costs on its side: ΔTmin/2 unless typed in. */}
        {integration !== 'direct' && (
          <div className="hpi-circuit">
            <label>
              {t('hp_int.circuit_dt')} ΔT<sub>{t('hp_int.circuit_sub')}</sub>
              <input
                type="number"
                min={0}
                max={100}
                step={0.5}
                value={extra}
                onChange={(e) => {
                  const v = parseFloat(e.target.value);
                  if (Number.isFinite(v) && v >= 0 && v <= 100) onCircuitDt(v);
                }}
                title={t('hp_int.circuit_hint')}
              />
              K
            </label>
            {circuitDt != null && circuitDt !== half && (
              <button type="button" className="hpi-follow" onClick={() => onCircuitDt(null)}>
                {t('hp_int.circuit_reset', { v: f1(half) })}
              </button>
            )}
          </div>
        )}
      </div>

      {/* The case the streams suggest, why, and a way back to it. */}
      <p className="hpi-suggest">
        {auto ? t('hp_int.suggest_auto') : t('hp_int.suggest_manual')}{' '}
        <b>{t(`hp_int.case.${suggestion.integration}`)}</b>
        {' – '}
        {suggestion.reasons.length
          ? suggestion.reasons.map((r) => t(`hp_int.reason.${r}`)).join('; ')
          : t('hp_int.reason.none')}
        {!auto && (
          <>
            {' '}
            <button type="button" className="hpi-follow" onClick={onFollowStreams}>
              {t('hp_int.follow')}
            </button>
          </>
        )}
      </p>

      <div className="hpi-drawing">
        <svg
          className="hpv-diagram hpi-diagram"
          viewBox={`${VIEW_X} ${-ZH - 6} ${VIEW_W} ${H + 2 * ZH + 12}`}
          role="img"
          aria-label={`${t(`hp_int.case.${integration}`)}: ${t(`hp_int.case_desc.${integration}`)}`}
        >
          <defs>
            {arrowMarker('hpv-a-src', SOURCE)}
            {arrowMarker('hpv-a-snk', SINK)}
            {arrowMarker('hpv-a-srcl', SOURCE_LOOP)}
            {arrowMarker('hpv-a-snkl', SINK_LOOP)}
            {arrowMarker('hpv-a-fl', FLUID)}
            {arrowMarker('hpm-a', '#64748B')}
          </defs>

          {pumpOpacity > 0 && (
            <g opacity={pumpOpacity}>
              {/* The process circuits as dashed bands, top and bottom; the heat
                  pump itself (Kreis 2) as the same lilac box the chart draws
                  as "HP", around evaporator, compressor, condenser and valve.
                  All three the same width. */}
              <rect x={110} y={20} width={780} height={170} className="hpv-frame" />
              <text x={122} y={42} className="hpv-circuit">
                {t('hp_view.circuit3')}
              </text>
              <rect x={110} y={570} width={780} height={170} className="hpv-frame" />
              <text x={122} y={592} className="hpv-circuit">
                {t('hp_view.circuit1')}
              </text>
              <rect x={110} y={196} width={780} height={368} rx={4} className="hpi-hp-band" />
              <text x={250} y={330} className="hpv-circuit hpi-hp-text">
                {t('hp_view.circuit2')}
              </text>

              {/* Sink, on top: directly through the condenser, or through a
                  heat exchanger and a water circuit. */}
              {snkIndirect ? (
                <>
                  <polyline
                    points="420,4 420,110 466,110"
                    className="hpv-pipe"
                    stroke={SINK}
                    markerEnd="url(#hpv-a-snk)"
                  />
                  <polyline
                    points="532,110 580,110 580,8"
                    className="hpv-pipe"
                    stroke={SINK}
                    markerEnd="url(#hpv-a-snk)"
                  />
                  <Exchanger cx={500} cy={110} color={SINK} />
                  <text x={500} y={72} textAnchor="middle" className="hpv-small">
                    {t('hp_int.hex')}
                  </text>
                  <polyline
                    points="520,203 520,138"
                    className="hpv-pipe hpi-loop"
                    stroke={SINK_LOOP}
                    markerEnd="url(#hpv-a-snkl)"
                  />
                  <polyline
                    points="480,133 480,201"
                    className="hpv-pipe hpi-loop"
                    stroke={SINK_LOOP}
                    markerEnd="url(#hpv-a-snkl)"
                  />
                  <CirculationPump cx={480} cy={176} color={SINK_LOOP} dir={1} />
                  <text x={458} y={180} textAnchor="end" className="hpv-small">
                    {t('hp_int.loop')}
                  </text>
                </>
              ) : (
                <>
                  <polyline
                    points="420,4 420,203"
                    className="hpv-pipe"
                    stroke={SINK}
                    markerEnd="url(#hpv-a-snk)"
                  />
                  <polyline
                    points="580,205 580,8"
                    className="hpv-pipe"
                    stroke={SINK}
                    markerEnd="url(#hpv-a-snk)"
                  />
                </>
              )}
              {sinkLabels}

              {/* Source, at the bottom, mirrored. */}
              {srcIndirect ? (
                <>
                  <polyline
                    points="420,756 420,650 466,650"
                    className="hpv-pipe"
                    stroke={SOURCE}
                    markerEnd="url(#hpv-a-src)"
                  />
                  <polyline
                    points="532,650 580,650 580,752"
                    className="hpv-pipe"
                    stroke={SOURCE}
                    markerEnd="url(#hpv-a-src)"
                  />
                  <Exchanger cx={500} cy={650} color={SOURCE} />
                  <text x={500} y={698} textAnchor="middle" className="hpv-small">
                    {t('hp_int.hex')}
                  </text>
                  <polyline
                    points="520,557 520,622"
                    className="hpv-pipe hpi-loop"
                    stroke={SOURCE_LOOP}
                    markerEnd="url(#hpv-a-srcl)"
                  />
                  <polyline
                    points="480,627 480,559"
                    className="hpv-pipe hpi-loop"
                    stroke={SOURCE_LOOP}
                    markerEnd="url(#hpv-a-srcl)"
                  />
                  <CirculationPump cx={480} cy={584} color={SOURCE_LOOP} dir={-1} />
                  <text x={458} y={588} textAnchor="end" className="hpv-small">
                    {t('hp_int.loop')}
                  </text>
                </>
              ) : (
                <>
                  <polyline
                    points="420,756 420,557"
                    className="hpv-pipe"
                    stroke={SOURCE}
                    markerEnd="url(#hpv-a-src)"
                  />
                  <polyline
                    points="580,555 580,752"
                    className="hpv-pipe"
                    stroke={SOURCE}
                    markerEnd="url(#hpv-a-src)"
                  />
                </>
              )}
              {sourceLabels}

              {/* Refrigerant: evaporator → compressor (right, upwards) →
                  condenser → valve (left, downwards) → evaporator. */}
              <polyline points="620,495 770,495 770,406" className="hpv-pipe" stroke={FLUID} />
              <polyline
                points="770,354 770,265 622,265"
                className="hpv-pipe"
                stroke={FLUID}
                markerEnd="url(#hpv-a-fl)"
              />
              <polyline points="380,265 230,265 230,364" className="hpv-pipe" stroke={FLUID} />
              <polyline
                points="230,396 230,495 378,495"
                className="hpv-pipe"
                stroke={FLUID}
                markerEnd="url(#hpv-a-fl)"
              />
              <g transform="rotate(-90 770 380)">
                <Compressor cx={770} cy={380} />
              </g>
              <text x={732} y={376} textAnchor="end" className="hpv-small" fill={FLUID}>
                {t('hp_view.compressor')}
              </text>
              <text x={732} y={396} textAnchor="end" className="hpv-small" fill={FLUID}>
                P{sub('el', 9)} {kw(pEl)}
              </text>
              <g transform="rotate(90 230 380)">
                <Valve cx={230} cy={380} s={16} />
              </g>
              <text x={252} y={385} className="hpv-small" fill={FLUID}>
                {t('hp_view.valve')}
              </text>

              <CoilExchanger
                x={380}
                y={205}
                w={240}
                h={80}
                label={steam ? t('hp_view.evaporator') : t('hp_view.condenser')}
              >
                <text x={500} y={252} textAnchor="middle" className="hpv-label" fill={SINK}>
                  Q{sub('sink')} {kw(point?.Q_demand)}
                </text>
              </CoilExchanger>
              <CoilExchanger x={380} y={475} w={240} h={80} label={t('hp_view.evaporator')}>
                <text x={500} y={522} textAnchor="middle" className="hpv-label" fill={SOURCE}>
                  Q{sub('source')} {kw(point?.Q_source)}
                </text>
              </CoilExchanger>

              {/* The chart's two points, with the same marker and numbers
                  (duty, T*), next to the boxes they stand for. */}
              {point && (
                <>
                  <circle cx={642} cy={226} r={6} fill={SINK} className="hpi-mark" />
                  <text x={654} y={230} className="hpv-small" fill={SINK}>
                    {f1(point.Q_demand)} kW
                  </text>
                  <text x={654} y={246} className="hpv-small" fill={SINK}>
                    {f1(point.T_sink)} °C
                  </text>
                  <circle cx={642} cy={516} r={6} fill={SOURCE} className="hpi-mark" />
                  <text x={654} y={520} className="hpv-small" fill={SOURCE}>
                    {f1(point.Q_source)} kW
                  </text>
                  <text x={654} y={536} className="hpv-small" fill={SOURCE}>
                    {f1(point.T_source)} °C
                  </text>
                </>
              )}

              <text x={500} y={350} textAnchor="middle" className="hpi-hp-text hpi-hp-name">
                HP
              </text>
              <text x={500} y={384} textAnchor="middle" className="hpi-cop">
                {cop != null ? `COP ${cop.toFixed(2)}` : 'COP –'}
              </text>
              {point && (
                <text x={500} y={408} textAnchor="middle" className="hpv-small">
                  {point.refrigerant} · {point.medium_sink}
                </text>
              )}

              {/* Beside each circuit: a zoom on its part of the curve. */}
              {zoom && (
                <>
                  <PinchCurveSection
                    side="sink"
                    x={110}
                    y={-ZH}
                    w={780}
                    h={ZH}
                    xIn={420}
                    xOut={580}
                    profile={sinkProfile}
                    inlet={zoom.sinkIn}
                    outlet={zoom.sinkOut}
                  />
                  <PinchCurveSection
                    side="source"
                    x={110}
                    y={H}
                    w={780}
                    h={ZH}
                    xIn={420}
                    xOut={580}
                    profile={sourceProfile}
                    inlet={zoom.sourceIn}
                    outlet={zoom.sourceOut}
                  />
                </>
              )}
            </g>
          )}

          {/* The model, drawn for 1000 × 450, in the middle of the upright drawing. */}
          <g transform={`translate(${MX} ${OY})`}>
            <ModelLayer
              inputs={inputs}
              cop={cop}
              opacity={modelOpacity}
              kind={t('hp_view.model.kind_2t')}
            />
            <TravelLayer inputs={inputs} cop={cop} copFrom={at(500, 370)} morph={morph} />
          </g>
        </svg>
      </div>

      {/* The numbers behind the drawing, folded away until asked for. */}
      <details className="hpi-calc">
        <summary>{t('hp_int.calc')}</summary>
        {need && (
          <div className="hpi-need">
            {t('hp_int.need')}:{' '}
            <b style={{ color: SINK }}>{t('hp_int.need_sink', { t: f1(need.sink) })}</b>
            {' · '}
            <span style={{ color: SOURCE }}>{t('hp_int.need_source', { t: f1(need.source) })}</span>
            {steam && <> · {t('hp_int.need_steam')}</>}
          </div>
        )}
        {star && pump ? (
          <div className="hpi-formulas">
            <div style={{ color: SOURCE }}>
              {formula('Source', srcIndirect, star.source, need!.source, pump.source)}
            </div>
            <div style={{ color: SINK }}>
              {formula('Sink', snkIndirect, star.sink, need!.sink, pump.sink)}
            </div>
            <div>
              {t('hp_int.lift')} = T<sub>Sink,out</sub> − T<sub>Source,out</sub> ={' '}
              <b>{f1(pump.sink - pump.source)} K</b>
              {cop != null && (
                <>
                  , COP <b>{cop.toFixed(2)}</b>
                </>
              )}
            </div>
            <div className="cf-muted">{t('hp_int.note')}</div>
          </div>
        ) : (
          <p className="cf-muted">{t('hp_int.no_point')}</p>
        )}
      </details>
    </section>
  );
}
