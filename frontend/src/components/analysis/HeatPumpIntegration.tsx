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
} from '../../types/analysis';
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
  /** True while the link to the chart's "HP" box is drawn (see
   *  HPIOptimizationPanel); onToggleLink shows or hides it. */
  linked?: boolean;
  onToggleLink?: () => void;
  /** Only the head (title, buttons, cases) or only the drawing; both when
   *  not given. */
  part?: 'head' | 'drawing';
  /** What a water circuit costs on its side, in K; null = ΔTmin/2. */
  circuitDt: number | null;
  onCircuitDt: (v: number | null) => void;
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
/** How much taller the two process circuits are drawn than the 170 they
 *  started at, upward for the sink and downward for the source, so their
 *  labels have room. */
const CIRCUIT_EXTRA = 60;
/** The drawing's box: the pump from x 110 to 890, the curve section beside it
 *  from 905 to 1285. The COP model (drawn for 0–1000) is moved MX to the right. */
const VIEW_X = 0;
const VIEW_W = 1000;
/** The pump alone spans only 110–890 (its frames): shown, the view is cut to
 *  that, so it fills the width; the COP model needs the whole 0–1000. */
const PUMP_X = 104;
const PUMP_W = 792;
const MX = 0;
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
  linked = false,
  onToggleLink,
  part,
  circuitDt,
  onCircuitDt,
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
      from: srcIndirect ? at(580, 618) : at(640, 768),
      symbol: <>T{sub('Source,out', 9)}</>,
      value: pump ? `${f1(pump.source)} °C` : '–',
      name: t('hp_view.name.sourceOut'),
      column: 'T_Rücklauf_Quelle',
    },
    {
      key: 'sink',
      color: SINK,
      from: snkIndirect ? at(580, 130) : at(640, 20),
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
  // Glides from the pump's cut to the model's full width with the slider.
  const viewX = PUMP_X + (VIEW_X - PUMP_X) * morph;
  const viewW = PUMP_W + (VIEW_W - PUMP_W) * morph;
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
    </>
  );
  const sinkLabels = (
    <>
      {pipeEnd(
        408,
        'end',
        -20,
        SINK,
        t('hp_int.sink_in'),
        needIn.sink,
        'Sink,in',
        pumpIn.sink,
        snkIndirect ? { x: 468, anchor: 'end', y: 120 } : null
      )}
      {pipeEnd(
        592,
        'start',
        -20,
        SINK,
        t('hp_int.sink_out'),
        need?.sink,
        'Sink,out',
        pump?.sink,
        snkIndirect ? { x: 532, anchor: 'start', y: 130 } : null
      )}
    </>
  );
  const sourceLabels = (
    <>
      {pipeEnd(
        408,
        'end',
        728,
        SOURCE,
        t('hp_int.source_in'),
        needIn.source,
        'Source,in',
        pumpIn.source,
        srcIndirect ? { x: 468, anchor: 'end', y: 640 } : null
      )}
      {pipeEnd(
        592,
        'start',
        728,
        SOURCE,
        t('hp_int.source_out'),
        need?.source,
        'Source,out',
        pump?.source,
        srcIndirect ? { x: 532, anchor: 'start', y: 620 } : null
      )}
    </>
  );
  // The head: title, buttons, the cases and the suggestion. The drawing: the
  // pump (or its COP model) and the calculation. The optimization panel
  // shows the head above the chart and the drawing beside it only while
  // the zoom on the chart's "HP" box is open.
  const head = (
    <>
      <div className="hpi-head">
        <span className="hpi-title">{t('hp_int.title')}</span>
        <ChartHelpButton inline title={t('hp_int.title')} description={<p>{t('hp_int.help')}</p>} />
        <span className="cf-spacer" />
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

      {/* In short: what the pump reaches against what the process needs,
          and the way to the drawing (a zoom on the chart's "HP" box). */}
      {point && pump && need && (
        <div className="hpi-short">
          <p>
            {t(`hp_int.short.${integration}`, { dt: f1(extra) })}{' '}
            {t('hp_int.short_temps', {
              pump: point.refrigerant,
              srcPump: f1(pump.source),
              srcNeed: f1(need.source),
              snkPump: f1(pump.sink),
              snkNeed: f1(need.sink),
              cop: point.COP.toFixed(2),
            })}
          </p>
          {onToggleLink && (
            <button
              type="button"
              className={`cf-trigger hpi-open hpi-more ${linked ? 'hpi-linked' : ''}`}
              aria-pressed={linked}
              onClick={onToggleLink}
              title={t('hp_int.show_in_chart_hint')}
            >
              {linked ? t('hp_int.hide_zoom') : t('hp_int.show_in_chart')}
            </button>
          )}
        </div>
      )}
    </>
  );
  const drawing = (
    <>
      <div className="hpi-drawing-head">
        {/* One button instead of the slider: glides between the pump and
              its COP model, and says which way it goes next. */}
        <button
          type="button"
          className="cf-trigger hpi-open"
          onClick={() => morphState.glide(morph >= 0.5 ? 0 : 1)}
        >
          {morph >= 0.5 ? t('hp_int.show_pump') : t('hp_int.show_model')}
        </button>
      </div>
      <div className="hpi-drawing">
        <svg
          className="hpv-diagram hpi-diagram"
          viewBox={`${viewX} ${-6 - CIRCUIT_EXTRA} ${viewW} ${H + 12 + 2 * CIRCUIT_EXTRA}`}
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
              <rect x={110} y={-40} width={780} height={230} className="hpv-frame" />
              <text x={122} y={-18} className="hpv-circuit">
                {t('hp_view.circuit3')}
              </text>
              <rect x={110} y={570} width={780} height={230} className="hpv-frame" />
              <text x={122} y={592} className="hpv-circuit">
                {t('hp_view.circuit1')}
              </text>
              <rect
                x={110}
                y={196}
                width={780}
                height={368}
                rx={4}
                className={`hpi-hp-band ${onToggleLink && point ? 'hpi-hp-band-link' : ''}`}
                onClick={point ? onToggleLink : undefined}
              >
                <title>{t('hp_int.show_in_chart_hint')}</title>
              </rect>
              <text x={250} y={330} className="hpv-circuit hpi-hp-text">
                {t('hp_view.circuit2')}
              </text>

              {/* Sink, on top: directly through the condenser, or through a
                  heat exchanger and a water circuit. */}
              {snkIndirect ? (
                <>
                  <polyline
                    points="420,-56 420,50 466,50"
                    className="hpv-pipe"
                    stroke={SINK}
                    markerEnd="url(#hpv-a-snk)"
                  />
                  <polyline
                    points="532,50 580,50 580,-52"
                    className="hpv-pipe"
                    stroke={SINK}
                    markerEnd="url(#hpv-a-snk)"
                  />
                  <Exchanger cx={500} cy={50} color={SINK} />
                  <text x={500} y={12} textAnchor="middle" className="hpv-small">
                    {t('hp_int.hex')}
                  </text>
                  <polyline
                    points="520,203 520,78"
                    className="hpv-pipe hpi-loop"
                    stroke={SINK_LOOP}
                    markerEnd="url(#hpv-a-snkl)"
                  />
                  <polyline
                    points="480,73 480,201"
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
                    points="420,-56 420,203"
                    className="hpv-pipe"
                    stroke={SINK}
                    markerEnd="url(#hpv-a-snk)"
                  />
                  <polyline
                    points="580,205 580,-52"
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
                    points="420,816 420,710 466,710"
                    className="hpv-pipe"
                    stroke={SOURCE}
                    markerEnd="url(#hpv-a-src)"
                  />
                  <polyline
                    points="532,710 580,710 580,812"
                    className="hpv-pipe"
                    stroke={SOURCE}
                    markerEnd="url(#hpv-a-src)"
                  />
                  <Exchanger cx={500} cy={710} color={SOURCE} />
                  <text x={500} y={758} textAnchor="middle" className="hpv-small">
                    {t('hp_int.hex')}
                  </text>
                  <polyline
                    points="520,557 520,682"
                    className="hpv-pipe hpi-loop"
                    stroke={SOURCE_LOOP}
                    markerEnd="url(#hpv-a-srcl)"
                  />
                  <polyline
                    points="480,687 480,559"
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
                    points="420,816 420,557"
                    className="hpv-pipe"
                    stroke={SOURCE}
                    markerEnd="url(#hpv-a-src)"
                  />
                  <polyline
                    points="580,555 580,812"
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
    </>
  );
  return (
    <section
      className={`hpi-panel ${part === 'drawing' ? 'hpi-drawing-panel' : ''}`}
      aria-label={t('hp_int.title')}
    >
      {part !== 'drawing' && head}
      {part !== 'head' && drawing}
    </section>
  );
}
