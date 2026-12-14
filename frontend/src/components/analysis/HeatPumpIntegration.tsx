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

import { useEffect, useState, type ReactNode } from 'react';
import DeferredNumberInput from '../ui/DeferredNumberInput';
import { useTranslation } from 'react-i18next';
import {
  INTEGRATIONS,
  type CopModel,
  type Integration,
  type OptimizedIntegrationPoint,
} from '../../types/analysis';
import ChartHelpButton from '../ui/ChartHelpButton';
import { getStreamInfo, type IntegrationReason } from '../../utils/streamUtils';
import { useAnalysisStore } from '../../store/analysisStore';
import { formatDe } from '../../utils/numberFormat';
import { useProjectStore } from '../../store/projectStore';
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
  modelSpan,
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
  /** The case the selected streams call for, and why. */
  suggestion: { integration: Integration; reasons: IntegrationReason[] };
  /** True while the case follows the streams. */
  auto: boolean;
  onFollowStreams: () => void;
  /** True while the link to the chart's "HP" box is drawn (see
   *  HPIOptimizationPanel); onToggleLink shows or hides it. */
  linked?: boolean;
  onToggleLink?: () => void;
  /** Only the head (title, buttons, cases) or only the drawing; both when
   *  not given. */
  part?: 'head' | 'drawing' | 'calc';
  /** The drawing as the pump or as its COP model. */
  mode?: 'pump' | 'model';
  /** The trained model the optimization rates the pumps with. */
  copModel?: CopModel;
  /** The pinch (T*, shifted scale): the inlets are worked out from it. */
  pinch?: number;
  /** All the demand above the pinch and all the waste heat below it, kW. */
  sinkTotal?: number;
  sourceTotal?: number;
  /** What a water circuit costs on its side, in K; null = ΔTmin/2. */
  circuitDt: number | null;
  onCircuitDt: (v: number | null) => void;
}

const f1 = (v: number) => v.toFixed(1);
/** Electricity, in the chart's green. */
const EL = '#16A34A';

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

type Seg = { v: number; color: string; label?: string };

/** One vertical stack of the energy balance; segments from the bottom up. */
function BalanceColumn({
  title,
  head,
  headColor,
  segs,
  scale,
  sub,
}: {
  title: string;
  head: string;
  headColor: string;
  segs: Seg[];
  scale: number;
  sub: ReactNode;
}) {
  const H = 170;
  return (
    <div className="hpi-bal-col">
      <div className="hpi-bal-title">{title}</div>
      <b className="hpi-bal-head" style={{ color: headColor }}>
        {head}
      </b>
      <div className="hpi-bal-stack" style={{ height: H }}>
        {segs
          .filter((g) => g.v > 0)
          .map((g, i) => {
            const h = (g.v / scale) * H;
            return (
              <div
                key={i}
                className={`hpi-bal-seg${g.color === REST ? ' hpi-bal-rest' : ''}`}
                style={{ height: h, background: g.color === REST ? undefined : g.color }}
              >
                {h >= 18 && g.label && <span>{g.label}</span>}
              </div>
            );
          })}
      </div>
      <div className="hpi-bal-sub">{sub}</div>
    </div>
  );
}

const REST = 'rest';

function CoverBalance({
  used,
  sourceTotal,
  delivered,
  sinkTotal,
  pEl,
  cop,
  kw,
}: {
  used: number;
  sourceTotal?: number;
  delivered: number;
  sinkTotal?: number;
  pEl: number | null;
  cop: number;
  kw: (v: number | null | undefined) => string;
}) {
  const { t } = useTranslation();
  const src = sourceTotal && sourceTotal > 0 ? sourceTotal : null;
  const snk = sinkTotal && sinkTotal > 0 ? sinkTotal : null;
  const u = src ? Math.min(used, src) : used;
  const d = snk ? Math.min(delivered, snk) : delivered;
  const scale = Math.max(src ?? 0, snk ?? 0, delivered, used + (pEl ?? 0), 1e-9);
  const pct = (a: number, b: number) => Math.round((a / b) * 100);
  const arrow = <div className="hpi-bal-arrow">→</div>;
  return (
    <div className="hpi-cover hpi-bal">
      {src && (
        <>
          <BalanceColumn
            title={t('hp_int.cover.col_source')}
            head={t('hp_int.cover.used', { p: pct(u, src) })}
            headColor={SOURCE}
            scale={scale}
            segs={[
              { v: u, color: SOURCE, label: kw(u) },
              { v: src - u, color: REST, label: t('hp_int.cover.rest_source', { q: kw(src - u) }) },
            ]}
            sub={t('hp_int.cover.of', { part: kw(u), total: kw(src) })}
          />
          {arrow}
        </>
      )}
      <BalanceColumn
        title={t('hp_int.cover.col_hp')}
        head={`COP ${cop.toFixed(2)}`}
        headColor="var(--text-main)"
        scale={scale}
        segs={[
          { v: used, color: SOURCE, label: t('hp_int.cover.waste', { q: kw(used) }) },
          ...(pEl != null
            ? [{ v: pEl, color: EL, label: t('hp_int.cover.el', { q: kw(pEl) }) }]
            : []),
        ]}
        sub={t('hp_int.cover.delivered', { q: kw(delivered) })}
      />
      {snk && (
        <>
          {arrow}
          <BalanceColumn
            title={t('hp_int.cover.col_sink')}
            head={t('hp_int.cover.covered', { p: pct(d, snk) })}
            headColor={SINK}
            scale={scale}
            segs={[
              { v: d, color: SINK, label: kw(d) },
              { v: snk - d, color: REST, label: t('hp_int.cover.rest_sink', { q: kw(snk - d) }) },
            ]}
            sub={t('hp_int.cover.of', { part: kw(d), total: kw(snk) })}
          />
        </>
      )}
    </div>
  );
}

/** The selected streams on one side of the heat pump: the sink side gets the
 *  streams that are heated, the source side those that are cooled (the same
 *  split as the suggested connection, suggestIntegration). */
interface SideStream {
  key: string;
  /** Selected for the analysis. */
  on: boolean;
  name: string;
  process: string;
  medium: string;
  tin: number;
  tout: number;
  CP: number;
  Q: number;
}
function useSideStreams(): { sink: SideStream[]; source: SideStream[] } {
  const processes = useProjectStore((st) => st.state.processes);
  const selection = useAnalysisStore((st) => st.selectedStreams);
  const sink: SideStream[] = [];
  const source: SideStream[] = [];
  // Every stream of the project, selected or not, so a deselected one can be
  // switched back on here. Unset means selected, as everywhere.
  processes.forEach((proc, pi) =>
    (proc.streams ?? []).forEach((stream, si) => {
      const info = getStreamInfo(stream);
      if (info.tin === null || info.tout === null || info.CP === null) return;
      const key = `stream_${pi}_${si}`;
      const row = {
        key,
        on: selection[key] !== false,
        name: stream.name || proc.name || key,
        process: proc.name ?? '',
        medium: stream.type ?? 'water',
        tin: info.tin,
        tout: info.tout,
        CP: info.CP,
        Q: info.Q ?? info.CP * Math.abs(info.tout - info.tin),
      };
      (info.tin > info.tout ? source : sink).push(row);
    })
  );
  // By name, numbers in order: #1, #2, … #10.
  const byName = (x: SideStream, y: SideStream) =>
    x.name.localeCompare(y.name, undefined, { numeric: true });
  return { sink: sink.sort(byName), source: source.sort(byName) };
}

/** The rows' names without the words they all start with ("Wärmesenke 1",
 *  "Wärmesenke 2" → "#1", "#2"): the heading already says what they are. */
function shortNames(names: string[]): string[] {
  if (names.length < 2) return names;
  const words = names.map((n) => n.split(/\s+/));
  let common = 0;
  while (words.every((w) => w.length > common + 1 && w[common] === words[0][common])) common++;
  // A bare number left over reads as part of the temperature: #3.
  return words.map((w) =>
    w
      .slice(common)
      .join(' ')
      .replace(/^(\d+)$/, '#$1')
  );
}

/** A short list of a side's streams in a free corner of its circuit: at most
 *  three rows, the largest first, then "+ n weitere"; each row tells more on
 *  hover (process, medium, temperatures, CP, duty). */
/** A row's details as shown on hover, placed inside the panel. */
interface StreamTip {
  title: string;
  lines: string[];
  x: number;
  y: number;
  w: number;
  h: number;
}

function StreamList({
  x,
  y,
  title,
  rows,
  color,
  onTip,
  pending,
  onToggle,
  dirty,
  onApply,
}: {
  x: number;
  y: number;
  title: string;
  rows: SideStream[];
  color: string;
  onTip: (tip: StreamTip | null) => void;
  /** Clicks not yet applied, shared by both lists. */
  pending: Record<string, boolean>;
  onToggle: (key: string, on: boolean) => void;
  /** Some change in either list waits for "Übernehmen". */
  dirty: boolean;
  onApply: () => void;
}) {
  const { t } = useTranslation();
  // The title's drawn width, so the button sits right after it.
  const [titleW, setTitleW] = useState(0);
  const titleRef = (el: SVGTextElement | null) => {
    if (!el) return;
    const w = el.getComputedTextLength();
    if (w && Math.abs(w - titleW) > 0.5) setTitleW(w);
  };
  if (!rows.length) return null;
  const isOn = (r: SideStream) => pending[r.key] ?? r.on;
  const toggle = (r: SideStream) => onToggle(r.key, !isOn(r));
  const apply = onApply;
  const shown = rows.slice(0, 3);
  const onCount = rows.filter((r) => r.on).length;
  const titleText = `${title} (${onCount === rows.length ? rows.length : `${onCount}/${rows.length}`})`;
  // Until measured: about 5.8 px per character at 11 px bold.
  const btnX = x + (titleW || titleText.length * 5.8) + 6;
  const btnW = t('hp_int.streams_apply').length * 6 + 12;
  const more = rows.length - shown.length;
  const names = shortNames(rows.map((r) => r.name));
  const short = (n: string) => (n.length > 16 ? `${n.slice(0, 15)}…` : n);
  const f0 = (v: number) => formatDe(v);
  const detail = (r: SideStream) =>
    [
      r.process && `${t('hp_int.streams_process')}: ${r.process}`,
      `${t('hp_int.streams_medium')}: ${t(`stream.types.${r.medium}`, { defaultValue: r.medium })}`,
      `T: ${f0(r.tin)} → ${f0(r.tout)} °C`,
      `CP: ${formatDe(r.CP, 2)} kW/K`,
      `Q: ${f0(r.Q)} kW`,
    ].filter(Boolean) as string[];
  // Shown at once on hover, next to the row (a browser's own tooltip on
  // SVG comes late or not at all).
  const show = (e: React.MouseEvent, tipTitle: string, lines: string[]) => {
    const box = (e.currentTarget as Element).closest('.hpi-panel')?.getBoundingClientRect();
    if (!box) return;
    onTip({
      title: tipTitle,
      lines,
      x: e.clientX - box.left,
      y: e.clientY - box.top,
      w: box.width,
      h: box.height,
    });
  };
  return (
    <g className="hpi-streams">
      <text ref={titleRef} x={x} y={y} className="hpi-streams-title">
        {titleText}
      </text>
      {dirty && (
        <g
          className="hpi-streams-apply ready"
          role="button"
          tabIndex={0}
          onClick={apply}
          onKeyDown={(e) => {
            if (e.key === ' ' || e.key === 'Enter') {
              e.preventDefault();
              apply();
            }
          }}
        >
          <title>{t('hp_int.streams_apply_hint')}</title>
          <rect x={btnX} y={y - 11} width={btnW} height={15} rx={3} />
          <text x={btnX + btnW / 2} y={y} textAnchor="middle">
            {t('hp_int.streams_apply')}
          </text>
        </g>
      )}
      {shown.map((r, k) => {
        const on = isOn(r);
        return (
          <g
            key={r.key}
            className={`hpi-streams-item${on ? '' : ' off'}${on !== r.on ? ' pending' : ''}`}
            role="checkbox"
            aria-checked={on}
            aria-label={r.name}
            tabIndex={0}
            // A click selects or deselects the stream for the analysis.
            onClick={() => toggle(r)}
            onKeyDown={(e) => {
              if (e.key === ' ' || e.key === 'Enter') {
                e.preventDefault();
                toggle(r);
              }
            }}
            onMouseEnter={(e) => show(e, r.name, detail(r))}
            onMouseMove={(e) => show(e, r.name, detail(r))}
            onMouseLeave={() => onTip(null)}
          >
            {/* A row wide enough to hover and click anywhere on it. */}
            <rect x={x - 2} y={y + 7 + 16 * k} width={210} height={16} fill="transparent" />
            <rect
              x={x}
              y={y + 11 + 16 * k}
              width={10}
              height={10}
              rx={2}
              fill={on ? color : 'var(--surface, #fff)'}
              stroke={color}
              strokeWidth={1.2}
            />
            {on && (
              <path
                d={`M${x + 2.5},${y + 16 + 16 * k} l2,2.2 l3.5,-4.4`}
                fill="none"
                stroke="#fff"
                strokeWidth={1.4}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            )}
            <text x={x + 15} y={y + 20 + 16 * k} className="hpi-streams-row">
              {short(names[rows.indexOf(r)])} {f0(r.tin)}→{f0(r.tout)} °C {f0(r.Q)} kW
            </text>
          </g>
        );
      })}
      {more > 0 && (
        <text
          x={x + 13}
          y={y + 20 + 16 * shown.length}
          className="hpi-streams-more hpi-streams-item"
          onMouseEnter={(e) =>
            show(
              e,
              t('hp_int.streams_more', { n: more }),
              rows.slice(3).map((r) => `${r.name}: ${f0(r.tin)} → ${f0(r.tout)} °C, ${f0(r.Q)} kW`)
            )
          }
          onMouseLeave={() => onTip(null)}
        >
          {t('hp_int.streams_more', { n: more })}
        </text>
      )}
    </g>
  );
}

export default function HeatPumpIntegration({
  point,
  tMin,
  integration,
  onIntegration,
  suggestion,
  auto,
  onFollowStreams,
  linked = false,
  onToggleLink,
  part,
  sinkTotal,
  sourceTotal,
  mode = 'pump',
  copModel = '4t',
  pinch,
  circuitDt,
  onCircuitDt,
}: Props) {
  const { t } = useTranslation();
  const sideStreams = useSideStreams();
  // Clicks in the stream lists are only marked; "Übernehmen" applies the
  // changes of both lists at once, so nothing is recalculated per click.
  const setSelectedStreams = useAnalysisStore((st) => st.setSelectedStreams);
  const [pendingStreams, setPendingStreams] = useState<Record<string, boolean>>({});
  // A change of the selection elsewhere (stream table, Reset) drops
  // the marks not yet applied.
  const selectedStreams = useAnalysisStore((st) => st.selectedStreams);
  useEffect(() => setPendingStreams({}), [selectedStreams]);
  const allSide = [...sideStreams.sink, ...sideStreams.source];
  const changedSide = allSide.filter(
    (r) => pendingStreams[r.key] !== undefined && pendingStreams[r.key] !== r.on
  );
  const toggleSide = (key: string, on: boolean) => setPendingStreams((p) => ({ ...p, [key]: on }));
  const applySide = () => {
    if (changedSide.length) {
      const next = { ...useAnalysisStore.getState().selectedStreams };
      changedSide.forEach((r) => (next[r.key] = pendingStreams[r.key]));
      setSelectedStreams(next);
    }
    setPendingStreams({});
  };
  const listProps = {
    pending: pendingStreams,
    onToggle: toggleSide,
    dirty: changedSide.length > 0,
    onApply: applySide,
  };
  const [streamTip, setStreamTip] = useState<StreamTip | null>(null);
  // The pump (0) or its COP model (1): the tabs beside the chart glide
  // between them (mode), the drawing staying in place.
  const morphState = useMorph(mode === 'model' ? 1 : 0);
  const { glide } = morphState;
  useEffect(() => {
    // To the model: the pump turns into it. Back: no reverse morph (it
    // looked muddled); the pump is simply there again and fades in.
    setInfo(null);
    if (mode === 'model') glide(1);
    else morphState.setMorph(0);
    // Only a change of tab moves it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode]);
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
  // The right box: the condenser, or the evaporator when the pump raises
  // steam: its sink medium is steam, or the sink side is one steam stream.
  const steamSink =
    suggestion.reasons.includes('sink_steam') && !suggestion.reasons.includes('sink_many');
  // The pump's own sink medium (it sets the 60 K steam spread below).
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
  // the source side, T_Sink,out on the sink side; the 4-temperature model
  // reads the two inlets too.
  const four = copModel === '4t';
  const inletInputs: ModelInput[] = [
    {
      key: 'sourceIn',
      color: SOURCE,
      from: srcIndirect ? at(580, 620) : at(640, 768),
      symbol: <>T{sub('Source,in', 9)}</>,
      value: pumpIn.source != null ? `${f1(pumpIn.source)} °C` : '–',
      name: t('hp_view.name.sourceIn'),
      column: 'T_Vorlauf_Quelle',
    },
    {
      key: 'sinkIn',
      color: SINK,
      from: snkIndirect ? at(420, 115) : at(360, 20),
      symbol: <>T{sub('Sink,in', 9)}</>,
      value: pumpIn.sink != null ? `${f1(pumpIn.sink)} °C` : '–',
      name: t('hp_view.name.sinkIn'),
      column: 'T_Rücklauf_Senke',
    },
  ];
  const baseInputs: ModelInput[] = [
    {
      key: 'source',
      color: SOURCE,
      from: srcIndirect ? at(420, 650) : at(360, 768),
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
  const inputs: ModelInput[] = four
    ? [inletInputs[0], baseInputs[0], inletInputs[1], ...baseInputs.slice(1)]
    : baseInputs;
  const pumpOpacity = 1 - smooth(0.3, 0.7, morph);
  // Glides from the pump's cut to the model's full width with the slider.
  // and from the pump's height to the model's 450 in the middle.
  const viewX = PUMP_X + (VIEW_X - PUMP_X) * morph;
  const viewW = PUMP_W + (VIEW_W - PUMP_W) * morph;
  const pumpY = -6 - CIRCUIT_EXTRA;
  const pumpH = H + 12 + 2 * CIRCUIT_EXTRA;
  const span = modelSpan(inputs.length);
  const viewY = pumpY + (OY + span.top - pumpY) * morph;
  const viewH = pumpH + (span.bottom - span.top - pumpH) * morph;
  const modelOpacity = smooth(0.55, 0.9, morph);

  // Where the temperatures stand, as in the sketch: source in at the top left,
  // source out at the bottom left, sink out at the top right, sink in at the
  // bottom right. Two names kept apart: Prozess-Temp. is what the process
  // needs (on its own line, at the edge); T_Source,out / T_Sink,out is what
  // the heat pump reaches, the model's input, with its training column. With a
  // water circuit on a side the pump's value sits at that circuit, next to the
  // pump, and the process line keeps its own temperature (108 there, 113 here).
  // The small ⓘ next to each temperature: a click opens why it is that value
  // (infoBody below), placed where it was clicked inside the panel.
  type InfoKey =
    | 'sinkIn'
    | 'sinkOut'
    | 'sourceIn'
    | 'sourceOut'
    | 'procSinkIn'
    | 'procSinkOut'
    | 'procSourceIn'
    | 'procSourceOut'
    | 'cop';
  const [info, setInfo] = useState<{
    key: InfoKey;
    x: number;
    y: number;
    w: number;
    h: number;
  } | null>(null);
  const infoMark = (key: InfoKey) => (
    <tspan
      className="hpi-info"
      role="button"
      aria-label={t('hp_int.info.open')}
      onClick={(e) => {
        e.stopPropagation();
        const box = (e.currentTarget as Element).closest('.hpi-panel')?.getBoundingClientRect();
        if (!box) return;
        setInfo((cur) =>
          cur?.key === key
            ? null
            : { key, x: e.clientX - box.left, y: e.clientY - box.top, w: box.width, h: box.height }
        );
      }}
    >
      {' ⓘ'}
    </tspan>
  );
  const degC = (v: number | null | undefined) => (v != null ? `${f1(v)} °C` : '–');
  const pumpT = (name: string, v: number | null | undefined) => (
    <>
      T{sub(name)} {degC(v)}
    </>
  );
  // The hot end of each side on the right, as on the curve beside it: the
  // sink comes in (cold) on the left and leaves (hot) upwards on the right;
  // the source comes in (hot) from below on the right and leaves (cold)
  // downwards on the left. Each end shows a temperature, no names: connected
  // directly, the pump's T at the process pipe (the process's own, the same
  // value); with a water circuit, T at the process pipe (what the system
  // delivers or takes) and the inner circuit's temperature as a number.
  const pipeEnd = (
    x: number,
    anchor: 'start' | 'end',
    y0: number,
    color: string,
    procValue: number | null | undefined,
    name: string,
    pumpValue: number | null | undefined,
    loop: { x: number; anchor: 'start' | 'end'; y: number } | null,
    procKey: InfoKey,
    pumpKey: InfoKey
  ) => {
    const label = (
      at: { x: number; y: number; anchor: 'start' | 'end' },
      key: InfoKey,
      body: ReactNode
    ) => (
      <text x={at.x} y={at.y} textAnchor={at.anchor} className="hpi-temp" fill={color}>
        {at.anchor === 'end' && infoMark(key)}
        {at.anchor === 'end' && ' '}
        {body}
        {at.anchor === 'start' && infoMark(key)}
      </text>
    );
    const pipe = { x, y: y0 + 22, anchor };
    return loop ? (
      <>
        {label(pipe, procKey, pumpT(name, procValue))}
        {label(loop, pumpKey, degC(pumpValue))}
      </>
    ) : (
      label(pipe, pumpKey, pumpT(name, pumpValue))
    );
  };
  const sinkLabels = (
    <>
      {pipeEnd(
        408,
        'end',
        -20,
        SINK,
        needIn.sink,
        'Sink,in',
        pumpIn.sink,
        snkIndirect ? { x: 468, anchor: 'end', y: 120 } : null,
        'procSinkIn',
        'sinkIn'
      )}
      {pipeEnd(
        592,
        'start',
        -20,
        SINK,
        need?.sink,
        'Sink,out',
        pump?.sink,
        snkIndirect ? { x: 532, anchor: 'start', y: 130 } : null,
        'procSinkOut',
        'sinkOut'
      )}
    </>
  );
  const sourceLabels = (
    <>
      {pipeEnd(
        592,
        'start',
        728,
        SOURCE,
        needIn.source,
        'Source,in',
        pumpIn.source,
        srcIndirect ? { x: 532, anchor: 'start', y: 630 } : null,
        'procSourceIn',
        'sourceIn'
      )}
      {pipeEnd(
        408,
        'end',
        728,
        SOURCE,
        need?.source,
        'Source,out',
        pump?.source,
        srcIndirect ? { x: 468, anchor: 'end', y: 656 } : null,
        'procSourceOut',
        'sourceOut'
      )}
    </>
  );
  // How the inlets follow from the outlets (backend capped_inlets): toward
  // the pinch, which raises the COP, but no further than the training data's
  // largest spread (source 10 K, water sink 30 K); a steam sink always 60 K.
  // The pinch on the scale the model reads: T* moved like the outlets.
  const pinchSrc = pinch != null ? pinch + (half - (srcIndirect ? extra : 0)) : null;
  const pinchSnk = pinch != null ? pinch - (half - (snkIndirect ? extra : 0)) : null;
  // The head: title, buttons, the cases and the suggestion. The drawing: the
  // pump (or its COP model) and the calculation. The optimization panel
  // shows the head above the chart and the drawing beside it only while
  // the zoom on the chart's "HP" box is open.
  // The help: the suggestion's rule as two small tables (each side, then the
  // four cases), the row in use marked, and how to override it.
  const sideRule: Array<[string, 'direct' | 'circuit']> = [
    [t('hp_int.helpx.one_stream'), 'direct'],
    [t('hp_int.helpx.many_streams'), 'circuit'],
    [t('hp_int.helpx.other_medium'), 'circuit'],
  ];
  const caseRule: Array<['direct' | 'circuit', 'direct' | 'circuit', Integration]> = [
    ['direct', 'direct', 'direct'],
    ['direct', 'circuit', 'indirect_sink'],
    ['circuit', 'direct', 'indirect_source'],
    ['circuit', 'circuit', 'indirect_both'],
  ];
  const helpContent = (
    <div className="hpi-help">
      <p>{t('hp_int.helpx.intro')}</p>
      <table className="hpi-help-table">
        <thead>
          <tr>
            <th>{t('hp_int.helpx.if_side')}</th>
            <th>{t('hp_int.helpx.then')}</th>
          </tr>
        </thead>
        <tbody>
          {sideRule.map(([cond, res]) => (
            <tr key={cond}>
              <td>{cond}</td>
              <td>{t(`hp_int.helpx.${res}`)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <table className="hpi-help-table">
        <thead>
          <tr>
            <th>{t('hp_int.helpx.source')}</th>
            <th>{t('hp_int.helpx.sink')}</th>
            <th>{t('hp_int.helpx.suggestion')}</th>
          </tr>
        </thead>
        <tbody>
          {caseRule.map(([src, snk, c]) => (
            <tr key={c} className={suggestion.integration === c ? 'hpi-help-now' : ''}>
              <td>{t(`hp_int.helpx.${src}`)}</td>
              <td>{t(`hp_int.helpx.${snk}`)}</td>
              <td>
                {t(`hp_int.case.${c}`)}
                {suggestion.integration === c && ` · ${t('hp_int.helpx.now')}`}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p>{t('hp_int.helpx.circuit_cost')}</p>
      <p>{t('hp_int.helpx.override')}</p>
    </div>
  );
  // What a water circuit costs on its side: ΔTmin/2 unless typed in.
  const circuitInput = integration !== 'direct' && (
    <div className="hpi-circuit">
      <label>
        {t('hp_int.circuit_dt')} ΔT<sub>{t('hp_int.circuit_sub')}</sub>
        <DeferredNumberInput
          min={0}
          max={100}
          step={0.5}
          value={extra}
          onCommit={onCircuitDt}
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
  );
  const head = (
    <>
      <div className="hpi-cases" role="radiogroup" aria-label={t('hp_int.title')}>
        {/* The title in the row of the cases: the card stays low, so the
            drawing below starts level with the chart beside it. */}
        <span className="hpi-head">
          <span className="hpi-title">{t('hp_int.title')}</span>
          <ChartHelpButton inline title={t('hp_int.title')} description={helpContent} />
        </span>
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
        {/* Without a result box the water circuit's ΔT stays in this row. */}
        {!(point && pump && need) && circuitInput}
      </div>

      {/* In short: what the pump reaches against what the process needs,
          and the way to the drawing (a zoom on the chart's "HP" box). */}
      {point && pump && need && (
        <div className="hpi-short">
          <div className="hpi-short-text">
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
            <p
              className="hpi-suggest"
              title={
                suggestion.reasons.length
                  ? suggestion.reasons.map((r) => t(`hp_int.reason.${r}`)).join('; ')
                  : t('hp_int.reason.none')
              }
            >
              {auto ? t('hp_int.suggest_auto') : t('hp_int.suggest_manual')}{' '}
              <b>{t(`hp_int.case.${suggestion.integration}`)}</b>
              {!auto && (
                <>
                  {' '}
                  <button type="button" className="hpi-follow" onClick={onFollowStreams}>
                    {t('hp_int.follow')}
                  </button>
                </>
              )}
              {circuitInput && <> · {circuitInput}</>}
            </p>
          </div>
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

      {/* The case the streams suggest, why, and a way back to it; inside
          the box above when there is a result. */}
      {!(point && pump && need) && (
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
      )}

      {/* At a glance, as one energy balance on a shared kW scale: the waste
          heat below the pinch (used / left), the pump (waste heat + power)
          and the demand above the pinch (covered / left). Hidden while the
          details are open beside the chart. */}
      {point && !linked && (
        <CoverBalance
          // The waste heat the pump takes: Q_sink − P_el = Q_sink·(COP−1)/COP.
          // point.Q_source is what the source offers there, which is more for
          // a pump limited by the demand.
          used={pEl != null ? point.Q_demand - pEl : point.Q_source}
          sourceTotal={sourceTotal}
          delivered={point.Q_demand}
          sinkTotal={sinkTotal}
          pEl={pEl}
          cop={point.COP}
          kw={kw}
        />
      )}
    </>
  );
  const drawing = (
    <>
      <div className="hpi-drawing" key={mode}>
        <svg
          className="hpv-diagram hpi-diagram"
          onClick={() => setInfo(null)}
          viewBox={`${viewX} ${viewY} ${viewW} ${viewH}`}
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
              {/* Which streams the heat pump serves, in each circuit's free corner. */}
              <StreamList
                x={690}
                y={112}
                title={t('hp_int.streams_sink')}
                rows={sideStreams.sink}
                color={SINK}
                onTip={setStreamTip}
                {...listProps}
              />
              <StreamList
                x={124}
                y={634}
                title={t('hp_int.streams_source')}
                rows={sideStreams.source}
                color={SOURCE}
                onTip={setStreamTip}
                {...listProps}
              />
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
                  <CirculationPump cx={480} cy={160} color={SINK_LOOP} dir={1} />
                  <text x={458} y={164} textAnchor="end" className="hpv-small">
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
                    points="580,816 580,710 534,710"
                    className="hpv-pipe"
                    stroke={SOURCE}
                    markerEnd="url(#hpv-a-src)"
                  />
                  <polyline
                    points="466,710 420,710 420,812"
                    className="hpv-pipe"
                    stroke={SOURCE}
                    markerEnd="url(#hpv-a-src)"
                  />
                  <Exchanger cx={500} cy={710} color={SOURCE} />
                  <text x={500} y={758} textAnchor="middle" className="hpv-small">
                    {t('hp_int.hex')}
                  </text>
                  <polyline
                    points="480,557 480,682"
                    className="hpv-pipe hpi-loop"
                    stroke={SOURCE_LOOP}
                    markerEnd="url(#hpv-a-srcl)"
                  />
                  <polyline
                    points="520,687 520,559"
                    className="hpv-pipe hpi-loop"
                    stroke={SOURCE_LOOP}
                    markerEnd="url(#hpv-a-srcl)"
                  />
                  <CirculationPump cx={480} cy={612} color={SOURCE_LOOP} dir={1} />
                  <text x={458} y={616} textAnchor="end" className="hpv-small">
                    {t('hp_int.loop')}
                  </text>
                </>
              ) : (
                <>
                  <polyline
                    points="580,816 580,557"
                    className="hpv-pipe"
                    stroke={SOURCE}
                    markerEnd="url(#hpv-a-src)"
                  />
                  <polyline
                    points="420,555 420,812"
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
                label={steam || steamSink ? t('hp_view.evaporator') : t('hp_view.condenser')}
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
                {infoMark('cop')}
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
              kind={t(four ? 'hp_view.model.kind_4t' : 'hp_view.model.kind_2t')}
            />
            <TravelLayer inputs={inputs} cop={cop} copFrom={at(500, 370)} morph={morph} />
          </g>
        </svg>
      </div>

      {/* The numbers behind the drawing, folded away until asked for. */}
    </>
  );
  // The numbers behind the drawing: process temperatures, outlets, inlets.
  // The integration temperatures in plain steps, one card per side (sink on
  // top, as in the drawing): what the process needs, the pump's outlet
  // (plus a water circuit) and its inlet (toward the pinch, as far as the
  // training data reaches).
  type SideCalc = {
    key: 'sink' | 'source';
    color: string;
    name: 'Sink' | 'Source';
    star: number;
    need: number;
    out: number;
    inlet: number | null;
    indirect: boolean;
    gap: number | null;
    cap: number | null;
  };
  const sides: SideCalc[] =
    star && pump && need
      ? [
          {
            key: 'sink',
            color: SINK,
            name: 'Sink',
            star: star.sink,
            need: need.sink,
            out: pump.sink,
            inlet: pumpIn.sink,
            indirect: snkIndirect,
            gap: pinchSnk != null ? pump.sink - pinchSnk : null,
            cap: steam ? null : 30,
          },
          {
            key: 'source',
            color: SOURCE,
            name: 'Source',
            star: star.source,
            need: need.source,
            out: pump.source,
            inlet: pumpIn.source,
            indirect: srcIndirect,
            gap: pinchSrc != null ? pinchSrc - pump.source : null,
            cap: 10,
          },
        ]
      : [];
  const inletText = (c: SideCalc) => {
    if (c.inlet == null) return '';
    if (c.cap == null) return t('hp_int.calc2.in_steam');
    const spread = Math.abs(c.out - c.inlet);
    const vars = {
      spread: f1(spread),
      dir: t(`hp_int.calc2.dir_${c.key}`),
      pinch: f1(c.key === 'sink' ? (pinchSnk ?? 0) : (pinchSrc ?? 0)),
      gap: f1(c.gap ?? 0),
      cap: c.cap,
    };
    return c.gap != null && c.gap > c.cap + 0.05
      ? t('hp_int.calc2.in_capped', vars)
      : t('hp_int.calc2.in_pinch', vars);
  };
  const row = (label: ReactNode, value: number | null, sub: string, color?: string) => (
    <div className="hpi-c2-row">
      <div>
        <div className="hpi-c2-label">{label}</div>
        <div className="hpi-c2-sub">{sub}</div>
      </div>
      <div className="hpi-c2-value" style={color ? { color } : undefined}>
        {value != null ? `${f1(value)} °C` : '–'}
      </div>
    </div>
  );
  const calc = (
    <div className="hpi-calc">
      {sides.length ? (
        <>
          <div className="hpi-c2-grid">
            {sides.map((c) => (
              <section key={c.key} className="hpi-c2-card" style={{ borderTopColor: c.color }}>
                <h5 style={{ color: c.color }}>{t(`hp_int.calc2.side_${c.key}`)}</h5>
                {/* Where it starts: the pump's point on the shifted curves. */}
                {row(
                  <>
                    {t('hp_int.calc2.star')} · T*<sub>{c.name}</sub>
                  </>,
                  c.star,
                  t(`hp_int.calc2.star_sub_${c.key}`, { half: f1(half), tmin: f1(tMin) })
                )}
                {row(
                  <>
                    {t(`hp_int.calc2.process_${c.key}`)} · T<sub>{c.name},out</sub>
                  </>,
                  c.need,
                  t(`hp_int.calc2.process_sub_${c.key}`, {
                    star: f1(c.star),
                    half: f1(half),
                    need: f1(c.need),
                  })
                )}
                {row(
                  t('hp_int.calc2.out'),
                  c.out,
                  c.indirect
                    ? t(`hp_int.calc2.out_circ_${c.key}`, { dt: f1(extra) })
                    : t('hp_int.calc2.out_direct'),
                  c.color
                )}
                {row(t('hp_int.calc2.in'), c.inlet, inletText(c), c.color)}
              </section>
            ))}
          </div>
          <div className="hpi-c2-lift">
            <span>{t('hp_int.lift_pump')}</span>
            <b>{f1(pump!.sink - pump!.source)} K</b>
            <span className="hpi-c2-arrow">→</span>
            <span>COP</span>
            <b className="hpi-c2-cop">{cop != null ? cop.toFixed(2) : '–'}</b>
          </div>
          <p className="hpi-c2-why">{t('hp_int.calc2.why')}</p>
        </>
      ) : (
        <p className="cf-muted">{t('hp_int.no_point')}</p>
      )}
    </div>
  );
  // Why each temperature is what it is, with this pump's numbers.
  const sideOf = (k: 'sink' | 'source') => sides.find((c) => c.key === k);
  const infoBody = (key: InfoKey): { title: string; text: string } | null => {
    const snk = sideOf('sink');
    const src = sideOf('source');
    if (!snk || !src || !pump || !need) return null;
    const dt = f1(extra);
    // The T names belong to the process (the top of the drawing). Connected
    // directly the pump's temperature is the process's own, so it has the
    // name too; with a water circuit it is the inner circuit's temperature.
    const pumpTitle = (name: string, indirect: boolean, into: boolean) =>
      indirect ? t(into ? 'hp_int.info.loop_in' : 'hp_int.info.loop_out') : `T ${name}`;
    switch (key) {
      case 'sinkOut':
        return {
          title: pumpTitle('Sink,out', snkIndirect, false),
          text: t('hp_int.info.sinkOut', {
            star: f1(snk.star),
            how: snkIndirect
              ? t('hp_int.info.how_circ_sink', { need: f1(need.sink), dt, v: f1(pump.sink) })
              : t('hp_int.info.how_direct_sink', {
                  star: f1(snk.star),
                  half: f1(half),
                  v: f1(pump.sink),
                }),
          }),
        };
      case 'sourceOut':
        return {
          title: pumpTitle('Source,out', srcIndirect, false),
          text: t('hp_int.info.sourceOut', {
            star: f1(src.star),
            how: srcIndirect
              ? t('hp_int.info.how_circ_source', { need: f1(need.source), dt, v: f1(pump.source) })
              : t('hp_int.info.how_direct_source', {
                  star: f1(src.star),
                  half: f1(half),
                  v: f1(pump.source),
                }),
          }),
        };
      case 'sinkIn':
        return {
          title: pumpTitle('Sink,in', snkIndirect, true),
          text: `${inletText(snk)} ${t('hp_int.calc2.why')}`,
        };
      case 'sourceIn':
        return {
          title: pumpTitle('Source,in', srcIndirect, true),
          text: `${inletText(src)} ${t('hp_int.calc2.why')}`,
        };
      case 'procSinkOut':
        return {
          title: 'T Sink,out',
          text: t('hp_int.info.procSinkOut', {
            star: f1(snk.star),
            half: f1(half),
            v: f1(need.sink),
          }),
        };
      case 'procSourceOut':
        return {
          title: 'T Source,out',
          text: t('hp_int.info.procSourceOut', {
            star: f1(src.star),
            half: f1(half),
            v: f1(need.source),
          }),
        };
      case 'procSinkIn':
        return {
          title: 'T Sink,in',
          text: snkIndirect
            ? t('hp_int.info.procSinkIn_circ', {
                pin: f1(pumpIn.sink ?? 0),
                dt,
                v: f1(needIn.sink ?? 0),
              })
            : t('hp_int.info.procSinkIn_direct'),
        };
      case 'procSourceIn':
        return {
          title: 'T Source,in',
          text: srcIndirect
            ? t('hp_int.info.procSourceIn_circ', {
                pin: f1(pumpIn.source ?? 0),
                dt,
                v: f1(needIn.source ?? 0),
              })
            : t('hp_int.info.procSourceIn_direct'),
        };
      case 'cop':
        return {
          title: 'COP',
          text: t('hp_int.info.cop', {
            model: t(copModel === '4t' ? 'hp_view.case_4t' : 'hp_view.case_2t'),
            lift: f1(pump.sink - pump.source),
            cop: cop != null ? cop.toFixed(2) : '–',
          }),
        };
    }
  };
  const shownInfo = info && part !== 'head' && part !== 'calc' ? infoBody(info.key) : null;
  const infoPopup = info && shownInfo && (
    <div
      className="hpi-info-pop"
      role="dialog"
      aria-label={shownInfo.title}
      // Inside the panel: centred on the click, above it in the lower half.
      style={{
        left: Math.max(8, Math.min(info.x - 150, info.w - 308)),
        top: info.y > info.h / 2 ? info.y - 12 : info.y + 12,
        transform: info.y > info.h / 2 ? 'translateY(-100%)' : undefined,
      }}
    >
      <div className="hpi-info-head">
        <b>{shownInfo.title}</b>
        <button type="button" onClick={() => setInfo(null)} aria-label={t('cop_modal.close')}>
          ×
        </button>
      </div>
      <p>{shownInfo.text}</p>
    </div>
  );
  return (
    <section
      className={`hpi-panel ${part === 'drawing' ? (mode === 'model' ? 'hpi-model-panel' : 'hpi-drawing-panel') : ''}`}
      aria-label={t('hp_int.title')}
    >
      {(part == null || part === 'head') && head}
      {(part == null || part === 'drawing') && drawing}
      {infoPopup}
      {streamTip && (
        <div
          className="hpi-info-pop hpi-stream-tip"
          role="tooltip"
          style={{
            left: Math.max(8, Math.min(streamTip.x + 14, streamTip.w - 248)),
            top: streamTip.y > streamTip.h / 2 ? streamTip.y - 10 : streamTip.y + 14,
            transform: streamTip.y > streamTip.h / 2 ? 'translateY(-100%)' : undefined,
          }}
        >
          <b>{streamTip.title}</b>
          {streamTip.lines.map((l) => (
            <div key={l}>{l}</div>
          ))}
        </div>
      )}
      {(part == null || part === 'calc') && calc}
    </section>
  );
}
