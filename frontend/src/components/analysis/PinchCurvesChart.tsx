/** PinchCurvesChart — composite curves (left) and grand composite curve (right)
 *  as one figure on one temperature axis: one pinch line across both, one
 *  legend, and the hovered temperature drawn through both. */

import { useRef, useState } from 'react';
import Plot from './Plot';
import { useTranslation } from 'react-i18next';
import { useAnalysisStore } from '../../store/analysisStore';
import { useUIStore } from '../../store/uiStore';
import ChartHelpButton from '../ui/ChartHelpButton';
import { pairedTempRange } from './pairedTempRange';
import { regionTraces } from './pinchRegions';
import { atRecoveryShare } from './recoveryShare';
import { formatDe } from '../../utils/numberFormat';
import { COLD, HOT } from '../../utils/streamColors';
import {
  hAtT,
  shiftedRange,
  tempUnderMouse,
  usePinchLink,
  type LinkStream,
} from '../../store/pinchLinkStore';
import { useProjectStore } from '../../store/projectStore';
import { chartStreams } from '../../utils/streamUtils';

// A number per object, for dataRevision: the same object, the same number.
const objIds = new WeakMap<object, number>();
let nextObjId = 0;
function idOf(o: object | null | undefined): number {
  if (!o) return 0;
  let id = objIds.get(o);
  if (id === undefined) objIds.set(o, (id = ++nextObjId));
  return id;
}
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const LINKED = ['surplus', 'deficit', 'recovery'];
// Darker text versions of the band colours, for the labels on the chart.
const LABEL_INK: Record<string, string> = {
  surplus: '#1D4ED8',
  deficit: '#B91C1C',
  recovery: '#2E7D32',
};

export default function PinchCurvesChart() {
  const { t, i18n } = useTranslation();
  const pinchResult = useAnalysisStore((s) => s.pinchResult);
  const showShifted = useAnalysisStore((s) => s.showShifted);
  // Share of the maximum heat recovery credited. At 0 the heat pump works on
  // all hot and all cold streams, so the right plot shows those profiles.
  const recoveryPct = useAnalysisStore((s) => s.recoveryPct);
  const noRecovery = recoveryPct === 0;
  const isDark = useUIStore((s) => s.theme) === 'dark';
  const gd = useRef<any>(null);
  // Where the plots sit, for the hover line drawn over them.
  const [axes, setAxes] = useState<Axes | null>(null);
  // Set while the mouse is on the pinch line, so a hover on the band under it
  // does not take the highlight away.
  const onPinch = useRef(false);
  const { hoverT, region, hidden, stream, explain, setHoverT, setRegion, toggle } = usePinchLink();
  const processes = useProjectStore((s) => s.state.processes);
  const selection = useAnalysisStore((s) => s.selectedStreams);
  // The streams under the mouse on a composite curve, anywhere along the
  // line (Plotly itself only reacts near a point): their whole piece is
  // marked as for a stream hovered in the list.
  const [onCurve, setOnCurve] = useState<{ key: string; streams: LinkStream[] } | null>(null);

  if (!pinchResult) return null;

  const ink = isDark ? '#F8FAFC' : '#1A1C1E';
  const muted = isDark ? '#CBD5E1' : '#334155';
  const axis = {
    automargin: true,
    gridcolor: isDark ? '#334155' : '#E2E8F0',
    tickfont: { color: isDark ? '#94A3B8' : '#5F6368' },
  };
  const kw = (v: number, d = 1) => `${formatDe(v, d)} kW`;
  const half = pinchResult.T_min / 2;
  const yRange = pairedTempRange(pinchResult, showShifted);
  const ccTitle = showShifted
    ? t('analysis.charts.shifted_composite_curves')
    : t('analysis.charts.composite_curves');
  const gccTitle = t('optimization.title_grand_composite_curve');

  // ---- Left: composite curves, with the recovery, surplus and deficit bands.
  const base = showShifted ? pinchResult.shifted_composite_diagram : pinchResult.composite_diagram;
  // Heat not recovered, d = (1 − p) · maximum recovery. Each kW of it has to be
  // heated in and cooled away: the cold curve slides d to the right (less
  // overlap, wider surplus and deficit bands) and the GCC moves d right, so d
  // flows through the pinch. At 0 % the two curves no longer overlap.
  const d = atRecoveryShare(pinchResult, recoveryPct).unrecovered;
  const diagram = d ? { ...base, cold: { ...base.cold, H: base.cold.H.map((h) => h + d) } } : base;
  // What a point stands for, for its hover: the streams running through its
  // temperature, and whether one of them begins or ends there. A point where
  // none of its curve's streams begins or ends is an in-between point: its
  // temperature comes from the other curve (ΔTmin apart), since both curves
  // are cut at the same temperature intervals.
  const streams = chartStreams(processes, selection);
  const medium = (m: string) => t(`stream.types.${m}`, m);
  const pointInfo = (T: number, side: 'Hot' | 'Cold' | 'both', shifted: boolean) => {
    const eps = 0.05;
    const span = streams
      .filter((s) => side === 'both' || s.type === side)
      .map((s) => {
        const k = shifted ? (s.type === 'Hot' ? -half : half) : 0;
        const lo = Math.min(s.Tin, s.Tout) + k;
        const hi = Math.max(s.Tin, s.Tout) + k;
        return { s, lo, hi, end: Math.abs(lo - T) < eps || Math.abs(hi - T) < eps };
      })
      .filter((x) => x.lo - eps <= T && T <= x.hi + eps);
    const own = span.some((x) => x.end);
    const lines = span
      .slice(0, 8)
      .map(
        ({ s, end }) =>
          `${end ? '◆' : '•'} ${esc(s.name)} (${medium(s.medium)}) ${formatDe(s.Tin, 1)} → ${formatDe(s.Tout, 1)} °C, CP ${formatDe(s.CP, 2)} kW/K`
      );
    if (span.length > 8) lines.push(t('analysis.charts.pt_more', { n: span.length - 8 }));
    const head = t('analysis.charts.pt_streams');
    return { own, text: `${head}<br>${lines.join('<br>') || t('analysis.charts.pt_none')}` };
  };
  // Only the points where a stream of the curve begins or ends: an
  // in-between point (a temperature of the other curve) lies on a straight
  // stretch, so leaving it out does not change the line.
  const curve = (c: { H: number[]; T: number[] }, side: 'Hot' | 'Cold', color: string) => {
    const keep = c.T.map(
      (T, i) => i === 0 || i === c.T.length - 1 || pointInfo(T, side, showShifted).own
    );
    const T = c.T.filter((_, i) => keep[i]);
    return {
      x: c.H.filter((_, i) => keep[i]),
      y: T,
      customdata: T.map((v) => pointInfo(v, side, showShifted).text),
      marker: { size: 6, color },
      hovertemplate: `<b>%{y:.1f} °C · %{x:.1f} kW</b><br>%{customdata}<extra></extra>`,
    };
  };
  const hotPts = curve(diagram.hot, 'Hot', HOT);
  const coldPts = curve(diagram.cold, 'Cold', COLD);

  const left: any[] = [
    // The explanations switch takes every marking off, leaving the curves.
    ...(!explain
      ? []
      : regionTraces(diagram.hot, diagram.cold, yRange, {
          recovery: t('analysis.charts.cc_recovery'),
          surplus: t('analysis.charts.cc_surplus'),
          deficit: t('analysis.charts.cc_deficit'),
        })),
    {
      mode: 'lines+markers',
      name: t('analysis.charts.heat_sources'),
      meta: 'hot',
      legendrank: 1,
      line: { color: HOT, width: 2 },
      ...hotPts,
    },
    {
      mode: 'lines+markers',
      name: t('analysis.charts.heat_sinks'),
      meta: 'cold',
      legendrank: 2,
      line: { color: COLD, width: 2 },
      ...coldPts,
    },
  ];

  // Each band labelled at its top, inside it; narrow bands get upright text.
  const labels: any[] = [];
  const allH = [...diagram.hot.H, ...diagram.cold.H];
  const spanH = Math.max(...allH) - Math.min(...allH) || 1;
  for (const tr of left)
    if (LINKED.includes(tr.meta) && !hidden[tr.meta]) {
      const [a, b] = [tr.x[0], tr.x[2]];
      const narrow = (b - a) / spanH < 0.25;
      labels.push({
        xref: 'x',
        x: (a + b) / 2,
        yref: 'paper',
        y: 0.99,
        yanchor: 'top',
        xanchor: 'center',
        textangle: narrow ? -90 : 0,
        showarrow: false,
        text: tr.name,
        font: { size: 10, color: LABEL_INK[tr.meta] },
      });
    }

  // ---- Right: grand composite curve, segment by segment so each interval
  // shows whether it has heat to spare (red) or needs heat (blue).
  const gccShift = noRecovery ? 0 : d;
  const gccH = pinchResult.grand_composite_curve.H.map((h) => h + gccShift);
  const gccT = pinchResult.grand_composite_curve.T;
  const right: any[] = [];
  const legendShown = { red: false, blue: false };
  for (let i = 0; i < gccH.length - 1; i++) {
    const dh = pinchResult.heat_cascade[i]?.deltaH ?? 0;
    const color = dh > 0 ? 'red' : dh < 0 ? 'blue' : 'gray';
    const keyed = color === 'gray' ? null : (color as 'red' | 'blue');
    const shade = keyed === 'red' ? HOT : keyed === 'blue' ? COLD : 'gray';
    // Only the first segment of a colour carries the legend entry.
    const showThis = keyed !== null && !legendShown[keyed];
    if (keyed) legendShown[keyed] = true;
    right.push({
      x: [gccH[i], gccH[i + 1]],
      y: [gccT[i], gccT[i + 1]],
      mode: 'lines+markers',
      line: { color: shade, width: 2 },
      marker: { size: 6, color: shade },
      name: keyed === 'red' ? t('analysis.charts.gcc_surplus') : t('analysis.charts.gcc_deficit'),
      showlegend: showThis,
      // Every segment of a colour shares the key, so its legend entry hides them all.
      meta: keyed ? `gcc_${keyed}` : undefined,
      legendrank: 3,
      // Every point of the GCC is a temperature where some stream, hot or
      // cold, begins or ends (shifted temperatures).
      customdata: [gccT[i], gccT[i + 1]].map((T) => pointInfo(T, 'both', true).text),
      hovertemplate: `<b>%{y:.1f} °C · ΔH %{x:.1f} kW</b><br>%{customdata}<extra></extra>`,
    });
  }

  // Pockets: heat exchanged within the temperature ranges where the curve
  // doubles back. Only a part of the total recovery, so neutral and unlinked.
  const pockets = pinchResult.gcc_pockets;
  if (explain && !noRecovery && pockets.heat > 0)
    right.unshift({
      x: pockets.x.map((x) => (x === null ? null : x + gccShift)),
      y: pockets.y,
      fill: 'toself',
      fillcolor: 'rgba(100,116,139,0.3)',
      line: { width: 0 },
      mode: 'lines',
      name: `${t('analysis.charts.gcc_pocket')}: ${kw(pockets.heat)}`,
      hoverinfo: 'skip',
      meta: 'pockets',
      legendrank: 4,
    });

  // No heat recovery: the source is every hot stream (heat released below the
  // hottest point, mirrored left of zero as in the optimization chart), the
  // sink every cold stream (heat taken up above the coldest point). Both on
  // shifted temperatures, like the GCC, which stays as a faint reference.
  const sd = pinchResult.shifted_composite_diagram;
  const hotTop = Math.max(...sd.hot.H);
  const coldBottom = Math.min(...sd.cold.H);
  const source = { H: sd.hot.H.map((h) => hotTop - h), T: sd.hot.T };
  const sink = { H: sd.cold.H.map((h) => h - coldBottom), T: sd.cold.T };
  if (noRecovery)
    right.splice(
      0,
      right.length,
      {
        x: gccH,
        y: gccT,
        mode: 'lines',
        line: { color: isDark ? '#64748B' : '#94A3B8', width: 1, dash: 'dot' },
        name: gccTitle,
        hoverinfo: 'skip',
        legendrank: 3,
      },
      {
        x: source.H.map((h) => -h),
        y: source.T,
        mode: 'lines+markers',
        line: { color: HOT, width: 2 },
        marker: { size: 6 },
        name: t('analysis.charts.source_profile'),
        legendrank: 3,
        hovertemplate: `T: %{y:.1f}°C<br>Q: %{customdata:.1f} kW<extra></extra>`,
        customdata: source.H,
      },
      {
        x: sink.H,
        y: sink.T,
        mode: 'lines+markers',
        line: { color: COLD, width: 2 },
        marker: { size: 6 },
        name: t('analysis.charts.sink_profile'),
        legendrank: 3,
        hovertemplate: `T: %{y:.1f}°C<br>Q: %{x:.1f} kW<extra></extra>`,
      }
    );

  // Where the curve ends: minimum heating at the top, minimum cooling at the
  // bottom, as bars from the axis. They share the bands' keys, so the bands'
  // legend entries cover them and they carry none of their own.
  const byT = gccH.map((h, k) => [h, gccT[k]]).sort((a, b) => a[1] - b[1]);
  if (explain && byT.length > 1) {
    // Without recovery: all heating at the top of the sink, all cooling at the
    // bottom of the source (left of zero).
    const [[hBottom, tBottom], [hTop, tTop]] = noRecovery
      ? [
          [-Math.max(...source.H), Math.min(...source.T)],
          [Math.max(...sink.H), Math.max(...sink.T)],
        ]
      : [byT[0], byT[byT.length - 1]];
    for (const [h, tt, color, name, meta] of [
      [hTop, tTop, 'rgba(220,38,38,0.4)', t('analysis.charts.cc_deficit'), 'deficit'],
      [hBottom, tBottom, 'rgba(37,99,235,0.4)', t('analysis.charts.cc_surplus'), 'surplus'],
    ] as const)
      if (h !== 0) {
        // Written above the top bar and below the bottom one.
        if (!hidden[meta])
          labels.push({
            xref: 'x2',
            x: h / 2,
            y: tt,
            yanchor: meta === 'deficit' ? 'bottom' : 'top',
            yshift: meta === 'deficit' ? 6 : -6,
            showarrow: false,
            text: `${name}: ${kw(Math.abs(h))}`,
            font: { size: 10, color: LABEL_INK[meta] },
          });
        right.push({
          // Points all along the bar: Plotly only reports a hover near a data
          // point, so with just the two ends most of the bar would not react.
          x: Array.from({ length: 41 }, (_, k) => (h * k) / 40),
          y: Array(41).fill(tt),
          mode: 'lines',
          line: { color, width: 10 },
          name: `${name}: ${kw(Math.abs(h))}`,
          hoverinfo: 'skip',
          showlegend: false,
          meta,
        });
      }
  }

  // A stream hovered in the stream list, or the streams under the mouse on a
  // curve: their piece of the hot or cold composite curve drawn over thick,
  // and their temperature range shaded on the GCC (always shifted).
  const streamShapes: any[] = [];
  const marked: LinkStream[] = stream ? [stream] : (onCurve?.streams ?? []);
  if (explain && marked.length) {
    const hot = marked[0].hot;
    const curve = hot ? diagram.hot : diagram.cold;
    const color = hot ? 'rgba(220,38,38,0.45)' : 'rgba(37,99,235,0.45)';
    let mid: number[] | null = null;
    for (const m of marked) {
      const [sLo, sHi] = shiftedRange(m, half);
      const [lo, hi] = showShifted
        ? [sLo, sHi]
        : [Math.min(m.tin, m.tout), Math.max(m.tin, m.tout)];
      const seg = [
        ...curve.H.map((h, k) => [h, curve.T[k]]).filter(([, tt]) => tt > lo && tt < hi),
        ...[lo, hi].map((tt) => [hAtT(curve.H, curve.T, tt), tt]).filter(([h]) => h !== null),
      ].sort((a, b) => (a[1] as number) - (b[1] as number)) as number[][];
      if (seg.length > 1) {
        left.push({
          x: seg.map(([h]) => h),
          y: seg.map(([, tt]) => tt),
          mode: 'lines',
          line: { color, width: 9 },
          hoverinfo: 'skip',
          showlegend: false,
        });
        mid ??= seg[Math.floor(seg.length / 2)];
      }
      streamShapes.push({
        type: 'rect',
        xref: 'x2 domain',
        x0: 0,
        x1: 1,
        y0: sLo,
        y1: sHi,
        fillcolor: hot ? 'rgba(220,38,38,0.1)' : 'rgba(37,99,235,0.1)',
        line: { width: 0 },
        layer: 'below',
      });
    }
    if (mid)
      labels.push({
        xref: 'x',
        x: mid[0],
        y: mid[1],
        xanchor: hot ? 'right' : 'left',
        xshift: hot ? -10 : 10,
        showarrow: false,
        align: 'left',
        text: marked
          .map(
            (m) =>
              `<b>${esc(m.name)}</b><br>${formatDe(m.tin, 1)} → ${formatDe(m.tout, 1)} °C · ${kw(m.Q, 0)}`
          )
          .join('<br>'),
        font: { size: 10, color: hot ? '#B91C1C' : '#1D4ED8' },
        bgcolor: isDark ? 'rgba(15,23,42,0.85)' : 'rgba(255,255,255,0.9)',
      });
  }

  // Legend entries switched off, and the area hovered here or on a card lit up.
  const traces = [
    ...left.map((tr) => ({ ...tr, xaxis: 'x', yaxis: 'y' })),
    ...right.map((tr) => ({ ...tr, xaxis: 'x2', yaxis: 'y' })),
  ].map((tr) => {
    const lit = tr.meta === region;
    return {
      ...tr,
      visible: hidden[tr.meta] ? 'legendonly' : true,
      ...(lit && tr.fill ? { fillcolor: tr.fillcolor.replace(/[\d.]+\)$/, '0.35)') } : {}),
      ...(lit && !tr.fill && tr.line?.width === 10
        ? { line: { ...tr.line, color: tr.line.color.replace('0.4)', '0.8)') } }
        : {}),
    };
  });

  // Which inputs the curves are drawn from. Plotly redraws the curves when
  // this changes and otherwise only the layout (the hovered temperature's
  // line, every mouse move); without it, it recalculated every curve on
  // every move. Everything the traces above read must be in here.
  const dataRevision = [
    idOf(pinchResult),
    showShifted,
    recoveryPct,
    explain,
    idOf(hidden),
    region ?? '',
    idOf(stream),
    onCurve?.key ?? '',
    isDark,
    idOf(processes),
    idOf(selection),
    i18n.language,
  ].join('|');

  // ---- The hovered temperature, kept on the shifted scale. With shifted
  // temperatures it is one line through both plots; with real ones the hot
  // curve sits ΔTmin/2 above it and the cold curve ΔTmin/2 below, so the left
  // plot gets one line for each.
  // Drawn over the chart (HoverLayer below), not into Plotly's layout: a
  // layout change on every mouse move made Plotly redraw and drop its own
  // hover label, so a point's label never showed.
  const hoverLines: HoverLine[] = [];
  const hoverNotes: HoverNote[] = [];
  if (explain && hoverT !== null) {
    const line = (xref: string, y: number, color: string) =>
      hoverLines.push({
        side: xref === 'paper' ? 'all' : xref === 'x2 domain' ? 'right' : 'left',
        y,
        color,
      });
    const note = (xref: string, x: number, y: number, color: string, text: string, below = false) =>
      hoverNotes.push({
        side: xref === 'x2 domain' ? 'right' : 'left',
        align: x === 0 ? 'start' : 'end',
        y,
        color,
        text,
        below,
      });
    const hAt = (c: { H: number[]; T: number[] }, temp: number) => {
      const h = hAtT(c.H, c.T, temp);
      return h === null ? '–' : kw(h, 0);
    };
    const gccText = noRecovery
      ? `${t('analysis.charts.source_profile')}: ${hAt(source, hoverT)} · ${t('analysis.charts.sink_profile')}: ${hAt(sink, hoverT)}`
      : `ΔH: ${hAt({ H: gccH, T: gccT }, hoverT)}`;
    if (showShifted) {
      line('paper', hoverT, muted);
      note(
        'x domain',
        0,
        hoverT,
        muted,
        `${formatDe(hoverT, 1)} °C · ${t('analysis.charts.cc_hot_at')}: ${hAt(diagram.hot, hoverT)} · ${t('analysis.charts.cc_cold_at')}: ${hAt(diagram.cold, hoverT)}`
      );
    } else {
      const hotT = hoverT + half;
      const coldT = hoverT - half;
      line('x domain', hotT, '#DC2626');
      line('x domain', coldT, '#2563EB');
      line('x2 domain', hoverT, muted);
      note(
        'x domain',
        0,
        hotT,
        '#DC2626',
        `${formatDe(hotT, 1)} °C · ${t('analysis.charts.cc_hot_at')}: ${hAt(diagram.hot, hotT)}`
      );
      note(
        'x domain',
        0,
        coldT,
        '#2563EB',
        `${formatDe(coldT, 1)} °C · ${t('analysis.charts.cc_cold_at')}: ${hAt(diagram.cold, coldT)}`,
        true
      );
    }
    note('x2 domain', 1, hoverT, muted, `${formatDe(hoverT, 1)} °C · ${gccText}`);
  }

  // The pinch in the purple of its card above.
  const pinchInk = isDark ? '#A855F7' : '#7C3AED';

  const layout: any = {
    datarevision: dataRevision,
    // A zoom stays while only the hover changes; new data starts afresh.
    uirevision: [idOf(pinchResult), showShifted, recoveryPct, idOf(selection)].join('|'),
    height: 600,
    separators: ',.',
    paper_bgcolor: 'rgba(0,0,0,0)',
    plot_bgcolor: 'rgba(0,0,0,0)',
    margin: { l: 80, r: 30, t: 80, b: 110 },
    hovermode: 'closest',
    xaxis: {
      ...axis,
      domain: [0, 0.48],
      anchor: 'y',
      // Fixed from the curves alone (with Plotly's usual margin): drawn by
      // itself, the thick line of a hovered stream widened the axis, and the
      // whole plot jumped with every hover.
      range: [Math.min(...allH) - 0.063 * spanH, Math.max(...allH) + 0.063 * spanH],
      autorange: false,
      title: { text: t('analysis.charts.enthalpy_flow'), font: { color: ink } },
    },
    xaxis2: {
      ...axis,
      domain: [0.52, 1],
      anchor: 'y',
      title: {
        text: noRecovery ? t('analysis.charts.profiles_axis') : t('analysis.charts.net_enthalpy'),
        font: { color: ink },
      },
    },
    yaxis: {
      ...axis,
      range: yRange,
      title: { text: t('analysis.charts.temp'), font: { color: ink } },
    },
    legend: {
      orientation: 'h',
      x: 0.5,
      y: -0.15,
      xanchor: 'center',
      yanchor: 'top',
      font: { size: 10, color: ink },
      itemwidth: 30,
    },
    shapes: [
      // One pinch line through both plots.
      {
        type: 'line',
        xref: 'paper',
        x0: 0,
        x1: 1,
        y0: pinchResult.pinch_temperature,
        y1: pinchResult.pinch_temperature,
        line: { dash: 'dash', color: pinchInk, width: 1.5 },
      },
      // The arrow from one title to the other: the GCC is what the composite
      // curves leave over. Its head is the annotation below.
      ...(!explain || noRecovery
        ? []
        : [
            {
              type: 'line',
              xref: 'paper',
              yref: 'paper',
              x0: 0.36,
              x1: 0.635,
              y0: 1.05,
              y1: 1.05,
              line: { color: muted, width: 1.5 },
            },
          ]),
      // The GCC's zero line: left of it nothing, the curve's distance from it
      // is the heat flowing through that temperature.
      {
        type: 'line',
        xref: 'x2',
        x0: 0,
        x1: 0,
        yref: 'paper',
        y0: 0,
        y1: 1,
        line: { color: isDark ? '#94A3B8' : 'black', width: 1 },
        opacity: 0.3,
      },
      ...streamShapes,
    ],
    annotations: [
      // Plot titles. The GCC is always on shifted temperatures; said so when
      // the composite curves beside it are not.
      ...(
        [
          [0.24, ccTitle],
          [
            0.76,
            ((title) =>
              showShifted ? title : `${title} (${t('analysis.charts.shifted_temp_short')})`)(
              noRecovery ? t('analysis.charts.profiles_no_recovery') : gccTitle
            ),
          ],
        ] as const
      ).map(([x, text]) => ({
        xref: 'paper',
        yref: 'paper',
        x,
        y: 1.02,
        xanchor: 'center',
        yanchor: 'bottom',
        showarrow: false,
        text,
        font: { size: 14, color: ink },
      })),
      ...(!explain || noRecovery
        ? []
        : [
            {
              xref: 'paper',
              yref: 'paper',
              x: 0.64,
              y: 1.05,
              ax: -12,
              ay: 0,
              showarrow: true,
              arrowhead: 2,
              arrowsize: 1.2,
              arrowwidth: 1.5,
              arrowcolor: muted,
              text: '',
            },
            {
              xref: 'paper',
              yref: 'paper',
              x: 0.5,
              y: 1.05,
              yanchor: 'bottom',
              yshift: 2,
              showarrow: false,
              text: t('analysis.charts.cc_to_gcc'),
              hovertext: t('analysis.charts.cc_to_gcc_hint'),
              font: { size: 11, color: muted },
            },
          ]),
      // The pinch, labelled once where the two plots meet.
      {
        xref: 'paper',
        x: 0.5,
        xanchor: 'center',
        y: pinchResult.pinch_temperature,
        yanchor: 'bottom',
        showarrow: false,
        text: `${t('analysis.charts.pinch')}${pinchResult.pinch_temperature.toFixed(1)} °C`,
        font: { size: 11, color: pinchInk },
        bgcolor: isDark ? 'rgba(15,23,42,0.85)' : 'rgba(255,255,255,0.85)',
      },
      ...labels,
    ],
  };

  return (
    <div
      className="pa-chart"
      // Its own stacking context: the hover layer sits behind the chart (whose
      // background is transparent), so Plotly's labels stay on top.
      style={{ position: 'relative', isolation: 'isolate' }}
      onMouseMove={(e) => {
        const temp = tempUnderMouse(gd.current, e.clientY);
        const fl = gd.current?._fullLayout;
        const x = e.clientX - (gd.current?.getBoundingClientRect().left ?? 0);
        // Left of the GCC on real temperatures: read as a hot-curve temperature.
        const onGcc = fl?.xaxis2 && x >= fl.xaxis2._offset;
        setHoverT(temp === null || !explain ? null : showShifted || onGcc ? temp : temp - half);
        // Within 2 % of the axis of the pinch line: the pinch is what is hovered.
        const near =
          temp !== null &&
          Math.abs(temp - pinchResult.pinch_temperature) < 0.02 * (yRange[1] - yRange[0]);
        if (near) setRegion('pinch');
        else if (onPinch.current) setRegion(null);
        onPinch.current = near;
        // On a composite curve (within 8 px of it): the streams through
        // that temperature on that curve.
        let hit: LinkStream[] = [];
        const xa = fl?.xaxis;
        if (explain && temp !== null && xa && !onGcc) {
          const px = x - xa._offset;
          const dist = (c: { H: number[]; T: number[] }) => {
            const h = hAtT(c.H, c.T, temp);
            return h === null ? Infinity : Math.abs(xa.l2p(h) - px);
          };
          const dHot = hidden.hot ? Infinity : dist(diagram.hot);
          const dCold = hidden.cold ? Infinity : dist(diagram.cold);
          const side = Math.min(dHot, dCold) > 8 ? null : dHot <= dCold ? 'Hot' : 'Cold';
          if (side)
            hit = streams
              .filter((st) => st.type === side)
              .filter((st) => {
                const k = showShifted ? (side === 'Hot' ? -half : half) : 0;
                return (
                  Math.min(st.Tin, st.Tout) + k <= temp && temp <= Math.max(st.Tin, st.Tout) + k
                );
              })
              .map((st) => ({
                name: st.name,
                tin: st.Tin,
                tout: st.Tout,
                Q: st.Q ?? st.CP * Math.abs(st.Tout - st.Tin),
                hot: side === 'Hot',
              }));
        }
        const key = hit.map((h) => h.name).join('|');
        if (key !== (onCurve?.key ?? '')) setOnCurve(key ? { key, streams: hit } : null);
      }}
      onMouseLeave={() => {
        setHoverT(null);
        setRegion(null);
        setOnCurve(null);
      }}
    >
      <ChartHelpButton
        title={`${ccTitle} · ${gccTitle}`}
        description={
          <>
            <p>
              {t('optimization.desc_cc_chart_p1a')}
              <strong>{t('optimization.desc_cc_chart_p1b')}</strong>
              {t('optimization.desc_cc_chart_p1c')}
            </p>
            <p>{t('optimization.desc_cc_chart_p2')}</p>
            <p>{t('optimization.desc_cc_chart_p3')}</p>
            <p>{t('optimization.desc_cc_points')}</p>
            <p>{t('optimization.desc_cc_shifted')}</p>
            <p>
              {t('optimization.desc_gcc_chart_p1a')}
              <strong>{t('optimization.desc_gcc_chart_p1b')}</strong>
              {t('optimization.desc_gcc_chart_p1c')}
            </p>
            <p>{t('optimization.desc_gcc_chart_p2')}</p>
            <p>{t('optimization.desc_gcc_chart_p3')}</p>
            <p>{t('optimization.desc_gcc_points')}</p>
            <p>{t('optimization.desc_hover')}</p>
          </>
        }
      />
      <Plot
        data={traces}
        layout={layout}
        config={CONFIG}
        style={{ width: '100%' }}
        onInitialized={(_, div) => {
          gd.current = div;
          setAxes(axesOf(div));
        }}
        onUpdate={(_, div) => {
          gd.current = div;
          const a = axesOf(div);
          if (!sameAxes(a, axes)) setAxes(a);
        }}
        onRelayout={() => setAxes(axesOf(gd.current))}
        onHover={(e: any) => {
          if (onPinch.current) return;
          const meta = e.points?.[0]?.data?.meta;
          setRegion(LINKED.includes(meta) ? meta : null);
        }}
        // A legend click hides the area everywhere it is drawn (band and bar).
        onLegendClick={(e: any) => {
          const meta = e.data[e.curveNumber].meta;
          if (meta) toggle(meta);
          return false;
        }}
        onLegendDoubleClick={() => false}
      />
      <HoverLayer axes={axes} lines={hoverLines} notes={hoverNotes} isDark={isDark} />
    </div>
  );
}

const CONFIG = { responsive: true };

interface HoverLine {
  side: 'all' | 'left' | 'right';
  y: number;
  color: string;
}
interface HoverNote {
  side: 'left' | 'right';
  align: 'start' | 'end';
  y: number;
  color: string;
  text: string;
  below: boolean;
}
/** Where Plotly put the two plots, in px within the chart div. */
interface Axes {
  left: { x: number; w: number };
  right: { x: number; w: number };
  y: { top: number; h: number; lo: number; hi: number };
}

function axesOf(div: any): Axes | null {
  const fl = div?._fullLayout;
  const x = fl?.xaxis;
  const x2 = fl?.xaxis2;
  const y = fl?.yaxis;
  if (!x || !x2 || !y || !Array.isArray(y.range)) return null;
  // Plotly's offsets are within the chart div; the layer covers the box
  // around it, where the help button sits above the chart.
  const dx = div.offsetLeft ?? 0;
  const dy = div.offsetTop ?? 0;
  return {
    left: { x: dx + x._offset, w: x._length },
    right: { x: dx + x2._offset, w: x2._length },
    y: { top: dy + y._offset, h: y._length, lo: y.range[0], hi: y.range[1] },
  };
}

function sameAxes(a: Axes | null, b: Axes | null) {
  return JSON.stringify(a) === JSON.stringify(b);
}

/** The hovered temperature: dotted lines across the plots and their notes,
 *  placed on Plotly's axes; the mouse passes through to the chart. */
function HoverLayer({
  axes,
  lines,
  notes,
  isDark,
}: {
  axes: Axes | null;
  lines: HoverLine[];
  notes: HoverNote[];
  isDark: boolean;
}) {
  if (!axes || (!lines.length && !notes.length)) return null;
  const py = (t: number) => axes.y.top + ((axes.y.hi - t) / (axes.y.hi - axes.y.lo)) * axes.y.h;
  const inside = (t: number) =>
    t >= Math.min(axes.y.lo, axes.y.hi) && t <= Math.max(axes.y.lo, axes.y.hi);
  const span = (side: HoverLine['side']) =>
    side === 'left'
      ? axes.left
      : side === 'right'
        ? axes.right
        : { x: axes.left.x, w: axes.right.x + axes.right.w - axes.left.x };
  return (
    <div className="pa-hover-layer" aria-hidden="true">
      {lines
        .filter((l) => inside(l.y))
        .map((l, k) => {
          const s = span(l.side);
          return (
            <div
              key={`l${k}`}
              className="pa-hover-line"
              style={{ left: s.x, width: s.w, top: py(l.y), borderTopColor: l.color }}
            />
          );
        })}
      {notes
        .filter((n) => inside(n.y))
        .map((n, k) => {
          const s = n.side === 'left' ? axes.left : axes.right;
          return (
            <div
              key={`n${k}`}
              className={`pa-hover-note${n.below ? ' below' : ''}`}
              style={{
                ...(n.align === 'start'
                  ? { left: s.x }
                  : { left: s.x + s.w, transform: 'translateX(-100%)' }),
                top: py(n.y),
                color: n.color,
                background: isDark ? 'rgba(15,23,42,0.85)' : 'rgba(255,255,255,0.85)',
              }}
            >
              {n.text}
            </div>
          );
        })}
    </div>
  );
}
