/** The economic analysis charts as Plotly specs (data + layout): investment,
 *  price paths, price sensitivity, economic pump size and net present value
 *  over time. Drawn from the backend's numbers (EconNumbers) by buildEconomics. */

import type { TFunction } from 'i18next';
import { formatDe } from '../../utils/numberFormat';
import type { OptimizedIntegrationPoint } from '../../types/analysis';
import type { EconInputs, EconNumbers, SensVar } from '../../types/economics';
import { GREEN, RED, pointName, type Form } from './econConfig';

export type Fig = { data: any[]; layout: any };

/** What every chart is drawn from: the backend's numbers plus wording and theme. */
export type ChartCtx = Pick<
  EconNumbers,
  'refSys' | 'ref' | 'variants' | 'results' | 'breakEven' | 'points'
> & {
  n: EconNumbers;
  inp: EconInputs;
  t: TFunction;
  form: Form;
  isDark: boolean;
  fuel: string;
  refName: string;
  istName: string;
};

const COLORS = ['#7C3AED', '#2563EB', '#059669', '#D97706', '#DC2626', '#0891B2'];

// Soft tones, so the black values stay easy to read.
const NPV_REDS = ['#E57373', '#EF9A9A', '#FFCDD2', '#FDECEC']; // darkest → lightest
const NPV_GREENS = ['#E8F5E9', '#C8E6C9', '#A5D6A7', '#66BB6A']; // lightest → darkest

/** Red below 0, green above, with the break at p0 (0..1 along the scale).
 *  The ends and the break are set exactly, not computed: p0 + (1 − p0) can
 *  round to 0.999…, (p0 · 3) / 3 to a hair above p0, and Plotly then drops the
 *  whole scale for its default blue-to-brown one. */
export function npvColorscale(p0: number): [number, string][] {
  const m = NPV_REDS.length - 1;
  const n = NPV_GREENS.length - 1;
  return [
    ...NPV_REDS.map((col, k): [number, string] => [k === m ? p0 : (p0 * k) / m, col]),
    ...NPV_GREENS.map((col, k): [number, string] => [
      k === 0 ? p0 : k === n ? 1 : p0 + ((1 - p0) * k) / n,
      col,
    ]),
  ];
}

/** Colours and the shared layout of every chart, light or dark. */
export function chartTheme(isDark: boolean) {
  const text = isDark ? '#F8FAFC' : '#1A1C1E';
  const surface = isDark ? '#1e293b' : '#ffffff';
  const axis = {
    automargin: true,
    gridcolor: isDark ? '#334155' : '#E2E8F0',
    tickfont: { color: isDark ? '#94A3B8' : '#5F6368' },
  };
  const layout = (title: string, extra: any = {}): any => ({
    title: { text: title, font: { size: 14, color: text } },
    height: 300,
    separators: ',.', // decimal ",", thousands "."
    paper_bgcolor: 'rgba(0,0,0,0)',
    plot_bgcolor: 'rgba(0,0,0,0)',
    margin: { l: 64, r: 10, t: 32, b: 40 },
    legend: { orientation: 'h', y: -0.2, font: { color: text } },
    ...extra,
    xaxis: { ...axis, ...extra.xaxis },
    yaxis: { ...axis, ...extra.yaxis },
  });
  return { text, surface, layout };
}

/** The "WP"/"HP" box marking the analysed pump, as on the optimization chart. */
const hpColors = (isDark: boolean) => ({
  hpStroke: isDark ? '#A78BFA' : '#7C3AED',
  hpFill: isDark ? 'rgba(49,46,129,0.75)' : 'rgba(237,233,254,0.95)',
});

/** Investment and cumulative cost, reference against the pump. */
export function investmentChart(c: ChartCtx): Fig {
  const { t, inp, ref, variants, results, points, isDark, istName, refName } = c;
  const { surface, layout } = chartTheme(isDark);
  // Short names under the bars, so they fit side by side without tilting into
  // the legend: the heater ("Erdgaskessel") and "WP", numbered when several
  // pumps are compared. The full names show on hover.
  const hp = t('economics.charts.hp_short');
  const names = [refName, ...points.map((_, k) => (points.length > 1 ? `${hp} ${k + 1}` : hp))];
  const fullNames = [istName, ...points.map(pointName)];
  const hovertemplate = '%{hovertext}<br>%{y:,.0f} €<extra>%{fullData.name}</extra>';
  // Replacement case: the reference has to buy its boiler (sized as the
  // largest pump compared, as in the net present value).
  const invRef = inp.boilerInvest * Math.max(0, ...variants.map((v) => v.Q));
  const totals = [ref.cumCost + invRef, ...variants.map((v, k) => v.capex + results[k].cumCost)];
  const invest = [invRef, ...variants.map((v) => v.capex)];
  // The investment's share of each bar's total, written on its segment.
  const shares = invest.map((v, k) =>
    v > 0 ? `${formatDe((100 * v) / Math.max(totals[k], 1), 0)} %` : ''
  );

  const bar: Fig = {
    data: [
      {
        type: 'bar',
        name: t('economics.charts.cum_cost'),
        x: names,
        y: [ref.cumCost, ...results.map((r) => r.cumCost)],
        hovertext: fullNames,
        hovertemplate,
        marker: { color: isDark ? '#B0558C' : '#8E3B6E', line: { color: surface, width: 2 } },
      },
      {
        type: 'bar',
        name: t('economics.charts.invest_with_share'),
        x: names,
        y: invest,
        hovertext: fullNames,
        hovertemplate,
        text: shares,
        textposition: 'inside',
        insidetextanchor: 'middle',
        textfont: { color: '#1A1C1E' },
        // Gold / plum: hues no other chart here uses (blue and orange are the
        // electricity and gas lines next to it) that stay apart for colour-blind
        // readers. The surface-coloured outline leaves a gap between the parts.
        marker: { color: isDark ? '#C98500' : '#E0A100', line: { color: surface, width: 2 } },
      },
      // The total above each bar.
      {
        type: 'scatter',
        mode: 'text',
        x: names,
        y: totals,
        text: totals.map((v) => `${formatDe(v)} €`),
        textposition: 'top center',
        cliponaxis: false,
        showlegend: false,
        hoverinfo: 'skip',
      },
    ],
    layout: layout(t('economics.charts.bar_title', { T: inp.T }), {
      barmode: 'stack',
      xaxis: { tickangle: 0 },
      // Headroom for the totals above the bars.
      yaxis: {
        title: { text: '€' },
        tickformat: ',.0f',
        range: [0, 1.15 * Math.max(1, ...totals)],
      },
    }),
  };
  return bar;
}

/** Fuel and electricity price over the period. */
export function priceChart(c: ChartCtx): Fig {
  const { t, form, inp, fuel } = c;
  const { layout } = chartTheme(c.isDark);
  const years = Array.from({ length: inp.T + 1 }, (_, k) => form.year + k);

  const price: Fig = {
    data: (
      [
        [t('economics.charts.fuel_incl_co2', { fuel }), c.n.prices.fuel, '#D97706'],
        [t('economics.charts.el'), c.n.prices.el, '#2563EB'],
      ] as const
    ).map(([name, prices, color]) => ({
      type: 'scatter',
      mode: 'lines+markers',
      name,
      x: years,
      y: years.map((_, k) => prices[k] * 100),
      line: { color, width: 3 },
    })),
    layout: layout(t('economics.charts.price_title'), { yaxis: { title: { text: 'ct/kWh' } } }),
  };
  return price;
}

/** Units and decimals of the sensitivity variables (form units). */
export const SENS_UNIT: Record<SensVar, string> = {
  pFuel: 'ct/kWh',
  pEl: 'ct/kWh',
  co2Price: '€/t',
  specCost: '€/kW',
  funding: '%',
  hours: 'h/a',
  i: '%',
  rFuel: '%/a',
  rEl: '%/a',
  rCo2: '%/a',
  T: 'a',
  cop: '',
};

/** The unit large euro amounts are shown in: Mio. € from a million on,
 *  otherwise Tsd. € (k€ in English), with the digits that keep them short. */
export function euroScale(t: TFunction, maxAbs: number) {
  const mio = maxAbs >= 1e6;
  return {
    div: mio ? 1e6 : 1e3,
    unit: t(mio ? 'economics.charts.m_eur' : 'economics.charts.k_eur'),
    digits: mio ? 1 : 0,
  };
}

/** How a sensitivity variable is named and shown: the prices with their CO₂
 *  cost of the base year added (as on the bill and the price chart), the rest
 *  as entered. The values in the data stay the form's, so a click writes back
 *  what the form holds. */
export function sensLabels(c: Pick<ChartCtx, 't' | 'inp' | 'fuel'>) {
  const { t, inp, fuel } = c;
  const co2Gas = inp.co2Priced ? (inp.co2Fuel / inp.hsHi / 1000) * inp.co2Price * 100 : 0;
  const co2El = inp.co2ElPriced ? (inp.co2El / 1000) * inp.co2Price * 100 : 0;
  const label = (v: SensVar) =>
    v === 'pFuel'
      ? t(co2Gas > 0 ? 'economics.charts.fuel_price_incl' : 'economics.charts.fuel_price_plain', {
          fuel,
        })
      : v === 'pEl'
        ? t(co2El > 0 ? 'economics.charts.el_incl' : 'economics.charts.el')
        : t(`economics.sens_vars.${v}`, { fuel });
  const shown = (v: SensVar, x: number) =>
    v === 'pFuel' ? x + co2Gas : v === 'pEl' ? x + co2El : x;
  const fmt = (v: SensVar, x: number) => formatDe(shown(v, x), 2);
  const withUnit = (v: SensVar, x: number) =>
    `${fmt(v, x)}${SENS_UNIT[v] ? ` ${SENS_UNIT[v]}` : ''}`;
  const axisTitle = (v: SensVar) => (SENS_UNIT[v] ? `${label(v)} [${SENS_UNIT[v]}]` : label(v));
  return { label, shown, fmt, withUnit, axisTitle };
}

/** Net present value over two inputs (fuel × electricity price by default),
 *  with the break-even line. */
export function sensitivityChart(c: ChartCtx): { sens: Fig; sensExplain: string } {
  const { t, form, breakEven, isDark, fuel, refName } = c;
  const { text, layout } = chartTheme(isDark);
  const idx = 0;
  // The backend lays out the window (around today's values, or around where
  // the first click left it) and computes every cell.
  const s = c.n.sensitivity;
  const xVar: SensVar = s.x ?? 'pFuel';
  const yVar: SensVar = s.y ?? 'pEl';
  const xs = s.xVals ?? s.gasCt ?? [];
  const ys = s.yVals ?? s.elCt ?? [];
  const xStep = s.xStep ?? s.gasStep ?? 1;
  const yStep = s.yStep ?? s.elStep ?? 1;
  const xToday = s.xToday ?? form.pFuel;
  const yToday = s.yToday ?? form.pEl;
  const linear = s.linear ?? true;
  const z = s.z;
  const L = sensLabels(c);
  const xLabel = L.label(xVar);
  const yLabel = L.label(yVar);
  const pos = (i: number, j: number) => (z[i]?.[j] ?? 1) > 0;
  // The break-even as a dashed edge along every side where a green cell meets a
  // red one. One trace (pieces split by null) so it can be hovered: each piece
  // carries the value pair where the net present value is 0 between its two
  // cells (exact when it is linear in both, interpolated otherwise), as the
  // form's values (click) and as shown (hover).
  const edgeX: Array<number | null> = [];
  const edgeY: Array<number | null> = [];
  const edgeAt: Array<[number, number, string, string] | null> = [];
  z.forEach((row, i) =>
    row.forEach((a, j) => {
      if (!pos(i, j)) return;
      const xl = xs[j] - xStep / 2;
      const xr = xs[j] + xStep / 2;
      const yt = ys[i] - yStep / 2;
      const yb = ys[i] + yStep / 2;
      const sides: Array<[number, number, number, number, number, number]> = [
        [i, j - 1, xl, yt, xl, yb],
        [i, j + 1, xr, yt, xr, yb],
        [i - 1, j, xl, yt, xr, yt],
        [i + 1, j, xl, yb, xr, yb],
      ];
      sides.forEach(([ni, nj, x0, y0, x1, y1]) => {
        const b = z[ni]?.[nj];
        if (b === undefined || b > 0) return;
        const f = a / (a - b);
        const rx = xs[j] + (xs[nj] - xs[j]) * f;
        const ry = ys[i] + (ys[ni] - ys[i]) * f;
        for (let k = 0; k <= 4; k++) {
          edgeX.push(x0 + ((x1 - x0) * k) / 4);
          edgeY.push(y0 + ((y1 - y0) * k) / 4);
          edgeAt.push([rx, ry, L.withUnit(xVar, rx), L.withUnit(yVar, ry)]);
        }
        edgeX.push(null);
        edgeY.push(null);
        edgeAt.push(null);
      });
    })
  );
  const { hpStroke, hpFill } = hpColors(isDark);
  const p = c.points[idx];
  // The sentence above the heatmap, with today's numbers.
  const pricePair = xVar === 'pFuel' && yVar === 'pEl';
  const beNow = breakEven[idx];
  const sensExplain = !pricePair
    ? t('economics.sens_explain_any', { x: xLabel, y: yLabel })
    : beNow === null || beNow <= 0
      ? t('economics.sens_never', { fuel: xLabel, pf: L.fmt('pFuel', form.pFuel), ref: refName })
      : t('economics.sens_explain', {
          fuel: xLabel,
          el: yLabel,
          pf: L.fmt('pFuel', form.pFuel),
          pe: L.fmt('pEl', 100 * beNow),
        });
  const xLo = xs[0] - xStep / 2;
  const xHi = xs[xs.length - 1] + xStep / 2;
  const yLo = ys[0] - yStep / 2;
  const yHi = ys[ys.length - 1] + yStep / 2;
  const sensTitle = t('economics.charts.sens_title', {
    funding: form.funding,
    fuel,
    x: xLabel,
    y: yLabel,
  });
  // Each side spans its own range: the biggest loss is the darkest red and the
  // biggest gain the darkest green, with a hard break at 0 (position p0).
  const zs = z.flat();
  const zMin = Math.min(...zs);
  const zMax = Math.max(...zs);
  const p0 = zMax > zMin ? Math.min(1, Math.max(0, -zMin / (zMax - zMin))) : 0.5;
  const colorscale = npvColorscale(p0);
  const cellText = ys.map((y) =>
    xs.map((x) => `${xLabel}: ${L.withUnit(xVar, x)}<br>${yLabel}: ${L.withUnit(yVar, y)}`)
  );
  // Cells and colour bar in thousands (Tsd. € / k€), so the numbers fit the
  // cells; the hover keeps the full euros (customdata).
  const sc = euroScale(t, Math.max(Math.abs(zMin), Math.abs(zMax)));
  const zK = z.map((row) => row.map((v) => v / sc.div));
  const npvHover = `%{text}<br>${t('economics.rows.npv')}: %{customdata:,.0f} €<extra></extra>`;
  const xaxis = {
    title: { text: L.axisTitle(xVar), standoff: 8 },
    side: 'top',
    tickvals: xs,
    ticktext: xs.map((x) => L.fmt(xVar, x)),
    range: [xLo, xHi],
    fixedrange: true,
    showgrid: false,
  };
  // The second variable runs top-down.
  const yaxis = {
    title: { text: L.axisTitle(yVar) },
    tickvals: ys,
    ticktext: ys.map((y) => L.fmt(yVar, y)),
    range: [yHi, yLo],
    fixedrange: true,
    showgrid: false,
  };
  const hpBox = {
    x: xToday,
    y: yToday,
    xref: 'x',
    yref: 'y',
    text: `<b>${t('economics.charts.hp_short')}</b>`,
    showarrow: false,
    // Right of the centred cell value instead of on top of it.
    xanchor: 'left',
    xshift: 28,
    font: { size: 10, color: hpStroke },
    bgcolor: hpFill,
    bordercolor: hpStroke,
    borderwidth: 2,
    borderpad: 2,
    hovertext: [
      p ? `${pointName(p)} · COP ${formatDe(p.COP, 2)} · ${formatDe(p.Q_demand)} kW` : '',
      `${xLabel}: ${L.withUnit(xVar, xToday)}`,
      `${yLabel}: ${L.withUnit(yVar, yToday)}`,
    ]
      .filter(Boolean)
      .join('<br>'),
  };
  const hpLegend = {
    type: 'scatter',
    mode: 'markers',
    x: [null],
    y: [null],
    name: t('economics.charts.today'),
    marker: { symbol: 'square', size: 12, color: hpFill, line: { color: hpStroke, width: 2 } },
    hoverinfo: 'skip',
  };
  const beName = t('economics.charts.breakeven');
  const height = Math.max(520, 150 + 30 * ys.length);
  const sens: Fig = {
    data: [
      {
        type: 'heatmap',
        x: xs,
        y: ys,
        z: zK,
        customdata: z,
        text: cellText,
        zmin: zMin / sc.div,
        zmax: zMax / sc.div,
        colorscale,
        // Thin gaps in the surface colour draw the cell borders.
        xgap: 1,
        ygap: 1,
        texttemplate: `%{z:,.${sc.digits}f}`,
        textfont: { size: 9, color: text },
        colorbar: { title: { text: sc.unit }, tickformat: `,.${sc.digits}f`, thickness: 12 },
        hovertemplate: npvHover,
        showlegend: false,
      },
      {
        type: 'scatter',
        mode: 'lines',
        x: edgeX,
        y: edgeY,
        customdata: edgeAt,
        name: beName,
        line: { color: text, width: 3, dash: 'dash' },
        hovertemplate: `<b>${beName}</b>${linear ? '' : ` (${t('economics.charts.interpolated')})`}<br>${t('economics.rows.npv')}: 0 €<br>${xLabel}: %{customdata[2]}<br>${yLabel}: %{customdata[3]}<extra></extra>`,
      },
      hpLegend,
      // Legend-only entries explaining the cell colours.
      ...(
        [
          [NPV_REDS[1], t('economics.charts.side_ref', { ref: refName })],
          [NPV_GREENS[2], t('economics.charts.side_hp')],
        ] as const
      ).map(([color, name]) => ({
        type: 'scatter',
        mode: 'markers',
        x: [null],
        y: [null],
        name,
        marker: { symbol: 'square', size: 12, color },
        hoverinfo: 'skip',
      })),
    ],
    layout: layout(sensTitle, {
      // Taller when there are more rows, so written values stay readable.
      height,
      // ~95 px per column instead of stretching the cells across the card:
      // the most it takes. In a narrower card it shrinks to fit
      // (EconomicAnalysis drops the width from the layout and uses it as
      // max-width).
      width: 230 + 95 * xs.length,
      // The top axis and its title need room below the chart title.
      margin: { l: 90, r: 20, t: 110, b: 30 },
      title: { text: sensTitle, font: { size: 14, color: text }, y: 0.98 },
      xaxis,
      yaxis,
      legend: { orientation: 'h', y: -0.04, font: { color: text } },
      annotations: [hpBox],
    }),
  };
  return { sens, sensExplain };
}

/** Impact bars: each input raised one step on its own (+10 %, or points and
 *  years), how far the net present value moves. Green helps the heat pump, red
 *  hurts it; the largest change on top. */
type ImpactBar = NonNullable<EconNumbers['impact']>['bars'][number];

/** The unit of an input's step on the impact bars: % of today's value,
 *  percentage points, or years (SENS_VARS in the backend). */
export function impactStepUnit(t: TFunction, v: SensVar, kind?: 'rel' | 'abs'): string {
  const abs = kind ? kind === 'abs' : ['funding', 'i', 'rFuel', 'rEl', 'rCo2', 'T'].includes(v);
  return !abs ? '%' : v === 'T' ? t('economics.impact.unit_years') : t('economics.impact.unit_pts');
}

/** "(+10 %)", "(+1 %-Pkt.)", "(+5 Jahre)": the step a bar used. */
export function impactStepLabel(t: TFunction, b: ImpactBar, relStep = 10): string {
  const n =
    b.step ??
    (b.var === 'funding' ? 10 : b.var === 'T' ? 5 : impactStepUnit(t, b.var) === '%' ? relStep : 1);
  const key =
    impactStepUnit(t, b.var, b.kind) === '%'
      ? 'step_rel'
      : b.var === 'T'
        ? 'step_years'
        : 'step_pts';
  return t(`economics.impact.${key}`, { n: formatDe(n) });
}

/** The impact chart's margins: the page puts each input's name and its step
 *  box in the left margin, one row per bar (the plot area is split evenly). */
export const IMPACT_MARGIN = { l: 230, r: 30, t: 64, b: 56 };

/** How the impact bars write a change: in Tsd. or Mio. € (by the largest
 *  bar) and as a share of the net present value as entered. */
function impactFormat(c: ChartCtx) {
  const imp = c.n.impact!;
  const sc = euroScale(c.t, Math.max(...imp.bars.map((b) => Math.abs(b.delta))));
  // The change as a share of the net present value as entered: +3,8 Mio. €
  // on −17,8 Mio. € is (+21 %). None when that value is (near) zero.
  const share = (x: number) => {
    if (Math.abs(imp.base) < 1) return '';
    const pct = (100 * x) / Math.abs(imp.base);
    const digits = Math.abs(pct) < 10 ? 1 : 0;
    return ` (${pct > 0 ? '+' : pct < 0 ? '−' : '±'}${formatDe(Math.abs(pct), digits)} %)`;
  };
  const kEuro = (x: number) =>
    `${x > 0 ? '+' : x < 0 ? '−' : '±'}${formatDe(Math.abs(x) / sc.div, sc.digits + (sc.div === 1e6 ? 1 : 0))} ${sc.unit}`;
  return { sc, share, kEuro };
}

/** The sum of all impact bars, written like a bar ("+1.023 Tsd. € (+111 %)"):
 *  each input raised on its own, added up. */
export function impactSum(c: ChartCtx): string | null {
  const imp = c.n.impact;
  if (!imp || !imp.bars.length) return null;
  const { share, kEuro } = impactFormat(c);
  const sum = imp.bars.reduce((a, b) => a + b.delta, 0);
  return `${kEuro(sum)}${share(sum)}`;
}

export function impactChart(c: ChartCtx): Fig | null {
  const imp = c.n.impact;
  if (!imp || !imp.bars.length) return null;
  const { t, isDark } = c;
  const { text, layout } = chartTheme(isDark);
  const L = sensLabels(c);
  const names = imp.bars.map((b) => `${L.label(b.var)} ${impactStepLabel(t, b, imp.relStep)}`);
  const good = isDark ? '#4ADE80' : '#16A34A';
  const bad = isDark ? '#F87171' : '#DC2626';
  const { sc, share, kEuro } = impactFormat(c);
  // Room beyond the longest bars for their "+196 k€" labels, so a label left
  // of a red bar does not run into the input names.
  const deltas = imp.bars.map((b) => b.delta / sc.div);
  const lo = Math.min(0, ...deltas);
  const hi = Math.max(0, ...deltas);
  const pad = 0.3 * (hi - lo || 1);
  const inside = (d: number) => Math.abs(d) > 0.45 * (hi - lo || 1);

  return {
    data: [
      {
        type: 'bar',
        orientation: 'h',
        y: names,
        x: deltas,
        marker: { color: imp.bars.map((b) => (b.delta >= 0 ? good : bad)) },
        // Inside a long bar on one line; beside a short one the share goes
        // on a second line, so the label stays clear of the step boxes.
        text: imp.bars.map((b, k) =>
          inside(deltas[k])
            ? `${kEuro(b.delta)}${share(b.delta)}`
            : `${kEuro(b.delta)}<br>${share(b.delta).trim()}`
        ),
        // A long bar carries its label inside (white), a short one beside it.
        textposition: deltas.map((d) =>
          Math.abs(d) > 0.45 * (hi - lo || 1) ? 'inside' : 'outside'
        ),
        insidetextanchor: 'middle',
        cliponaxis: false,
        textfont: {
          size: 11,
          color: deltas.map((d) => (inside(d) ? '#FFFFFF' : text)),
        },
        customdata: imp.bars.map((b) => [
          L.withUnit(b.var, b.today),
          L.withUnit(b.var, b.hi),
          `${formatDe(b.npv)} €`,
          `${kEuro(b.delta)}${share(b.delta)}`,
        ]),
        hovertemplate: `<b>%{y}</b><br>%{customdata[0]} → %{customdata[1]}<br>${t('economics.rows.npv')}: %{customdata[2]} · %{customdata[3]}<extra></extra>`,
        showlegend: false,
      },
    ],
    layout: layout(t('economics.impact.title', { npv: formatDe(imp.base) }), {
      height: 110 + 30 * imp.bars.length,
      // Two title lines, clear of the chart's tool buttons at the top right.
      // Fixed margins: the step boxes on the page line up with the bars.
      margin: IMPACT_MARGIN,
      showlegend: false,
      xaxis: {
        title: { text: t('economics.impact.axis', { unit: sc.unit }) },
        range: [lo - (lo < 0 ? pad : 0), hi + (hi > 0 ? pad : 0)],
        tickformat: `,.${sc.digits}f`,
        tickangle: 0,
        nticks: 6,
        automargin: false,
        zeroline: true,
        zerolinecolor: text,
        zerolinewidth: 1.5,
      },
      // The names are on the page beside the chart, with their step boxes.
      yaxis: { autorange: 'reversed', automargin: false, showticklabels: false },
    }),
  };
}

/** Net present value of every pump size on the optimization curve. */
export function sizeChart(c: ChartCtx): {
  size: Fig;
  sizeExplain: string;
  sizes: { p: OptimizedIntegrationPoint; npv: number }[];
} {
  const { t, refSys, results, points, isDark, refName } = c;
  const { layout } = chartTheme(isDark);
  // Economic heat pump size: every working pump on the optimisation curve,
  // costed with the same inputs. A smaller pump costs less but leaves more of
  // the demand on the old heater; the Kapitalwert weighs both. Per size (1 %
  // of the demand) the backend keeps the best machine, so the line is the best
  // you can do at each size and its peak is the economic optimum.
  // The line runs over every kind of pump; a diamond marks a theoretical one
  // (an archetype such as Carnot), as on the optimization chart.
  const sizes = c.n.size.sizes.map((s) => ({ p: s.point, npv: s.npv }));
  const optimum = c.n.size.optimum && { p: c.n.size.optimum.point, npv: c.n.size.optimum.npv };
  const analysed = points[0];
  const analysedNpv = results[0]?.npv;
  const { hpStroke, hpFill } = hpColors(isDark);
  const sizeHover = (p: OptimizedIntegrationPoint) =>
    [
      pointName(p),
      `${t('economics.charts.size_hp')}: ${formatDe(p.Q_demand)} kW (${formatDe((100 * p.Q_demand) / refSys.Q, 0)} %)`,
      `${t('economics.charts.size_rest', { ref: refName })}: ${formatDe(Math.max(refSys.Q - p.Q_demand, 0))} kW`,
      `COP: ${formatDe(p.COP, 2)}`,
    ].join('<br>');
  const size: Fig = {
    data: [
      {
        type: 'scatter',
        mode: 'lines+markers',
        x: sizes.map((s) => s.p.Q_demand),
        y: sizes.map((s) => s.npv),
        name: t('economics.charts.size_curve'),
        line: { color: isDark ? '#94A3B8' : '#9AA0A6', width: 2 },
        marker: {
          size: 7,
          color: sizes.map((s) => (s.npv < 0 ? RED : GREEN)),
          symbol: sizes.map((s) => (s.p.theoretical ? 'diamond' : 'circle')),
        },
        customdata: sizes.map((s) => sizeHover(s.p)),
        hovertemplate: `%{customdata}<br>${t('economics.rows.npv')}: %{y:,.0f} €<extra></extra>`,
      },
      ...(optimum
        ? [
            {
              type: 'scatter',
              mode: 'markers',
              x: [optimum.p.Q_demand],
              y: [optimum.npv],
              name: t('economics.charts.size_optimum'),
              // An open ring larger than the "WP" box: when the analysed pump is
              // the optimum, the ring sits around the box and both stay visible.
              marker: {
                symbol: 'circle-open',
                size: 40,
                color: '#E0A100',
                line: { color: '#E0A100', width: 3 },
              },
              // The big ring would take hover and clicks from the points around
              // it; the curve point under it carries the same tooltip.
              hoverinfo: 'skip',
            },
          ]
        : []),
      ...(analysed && analysedNpv !== undefined
        ? [
            {
              type: 'scatter',
              mode: 'markers',
              x: [analysed.Q_demand],
              y: [analysedNpv],
              name: t('economics.charts.size_analysed'),
              marker: {
                symbol: 'square',
                size: 12,
                color: hpFill,
                line: { color: hpStroke, width: 2 },
              },
              customdata: [sizeHover(analysed)],
              hovertemplate: `<b>${t('economics.charts.size_analysed')}</b><br>%{customdata}<br>${t('economics.rows.npv')}: %{y:,.0f} €<extra></extra>`,
            },
          ]
        : []),
    ],
    layout: layout(t('economics.charts.size_title', { ref: refName }), {
      height: 360,
      // The analysed pump as the "WP" box, on its point.
      annotations:
        analysed && analysedNpv !== undefined
          ? [
              {
                x: analysed.Q_demand,
                y: analysedNpv,
                xref: 'x',
                yref: 'y',
                text: `<b>${t('economics.charts.hp_short')}</b>`,
                showarrow: false,
                font: { size: 10, color: hpStroke },
                bgcolor: hpFill,
                bordercolor: hpStroke,
                borderwidth: 2,
                borderpad: 2,
                hovertext: sizeHover(analysed),
              },
            ]
          : [],
      xaxis: {
        title: { text: t('economics.charts.size_x', { q: formatDe(refSys.Q) }) },
        ticksuffix: ' kW',
        tickformat: ',.0f',
      },
      yaxis: {
        title: { text: `${t('economics.rows.npv')} [€]` },
        tickformat: ',.0f',
        zeroline: true,
        zerolinewidth: 2,
      },
    }),
  };
  const sizeExplain = optimum
    ? t('economics.size_explain', {
        q: formatDe(refSys.Q),
        ref: refName,
        qopt: formatDe(optimum.p.Q_demand),
        pct: formatDe((100 * optimum.p.Q_demand) / refSys.Q, 0),
        name: pointName(optimum.p),
        cop: formatDe(optimum.p.COP, 2),
        npv: formatDe(optimum.npv),
      })
    : t('economics.size_none');
  // Every point that can be clicked to analyse it: the curve and the reference.
  return { size, sizeExplain, sizes };
}

/** Net present value year by year, with the year each pump pays off. */
export function npvChart(c: ChartCtx): Fig {
  const { t, form, inp, points, fuel } = c;
  const { text, layout } = chartTheme(c.isDark);
  // Kapitalwert over time for every pump at the selected prices (clicking the
  // heatmap changes them). Run past T up to the payback horizon, so the year a
  // pump turns profitable shows even when that is after T.
  // Up to T the curve is the period's own, so its last point is the Kapitalwert:
  // the longer run would buy a replacement at the end of the service life
  // (year T when T = life), which the period does not.
  // Each run's zero crossing is interpolated between the two years around it.
  const { runs, crossings, kMax } = c.n.npv;
  const horizon = c.n.horizon;
  const tYears = Array.from({ length: kMax + 1 }, (_, j) => form.year + j);
  const crossingText = (c: number | null) =>
    c === null
      ? t('economics.charts.never', { years: horizon })
      : t('economics.charts.profitable_from', {
          year: formatDe(form.year + c, 1, false),
          years: formatDe(c, 1),
        });
  const npv: Fig = {
    data: runs
      .map((r, k) => {
        const y = r.slice(0, kMax + 1);
        return {
          type: 'scatter',
          mode: 'lines+markers',
          // The legend says when each pump pays off, so it reads without hovering.
          name: `${pointName(points[k])} – ${crossingText(crossings[k])}`,
          x: tYears,
          y,
          line: { color: COLORS[k % COLORS.length], width: 2 },
          // Red while the investment is not yet paid back, green from then on.
          marker: { size: 7, color: y.map((v) => (v < 0 ? RED : GREEN)) },
          hovertemplate: `${pointName(points[k])}<br>%{x}: %{y:,.0f} €<extra></extra>`,
        } as any;
      })
      .concat(
        // Legend-only entries for the marker colours and the period line.
        [
          {
            type: 'scatter',
            mode: 'markers',
            marker: { size: 9, color: RED },
            name: t('economics.charts.not_paid_back'),
          },
          {
            type: 'scatter',
            mode: 'markers',
            marker: { size: 9, color: GREEN },
            name: t('economics.charts.paid_back'),
          },
          {
            type: 'scatter',
            mode: 'lines',
            line: { color: text, width: 1, dash: 'dot' },
            name: t('economics.charts.period_line', { T: inp.T }),
          },
        ].map((tr) => ({ ...tr, x: [null], y: [null], hoverinfo: 'skip' }))
      ),
    layout: layout(
      t('economics.charts.time_title', {
        fuel,
        gas: formatDe(form.pFuel, 2),
        el: formatDe(form.pEl, 2),
      }),
      {
        showlegend: true,
        yaxis: { title: { text: '€' }, tickformat: ',.0f', zeroline: true, zerolinewidth: 2 },
        // Whole years, spaced by Plotly to fit the width (the report draws it narrower).
        xaxis: { tickformat: 'd' },
        shapes: [
          // End of the Betrachtungszeitraum, named in the legend. A text label
          // here would stretch the axis to fit it.
          {
            type: 'line',
            x0: form.year + inp.T,
            x1: form.year + inp.T,
            yref: 'paper',
            y0: 0,
            y1: 1,
            line: { color: text, width: 1, dash: 'dot' },
          },
        ],
        annotations: [
          // One arrow per pump at its break-even year, staggered so they don't stack.
          ...crossings.flatMap((c, k) =>
            c === null
              ? []
              : [
                  {
                    x: form.year + c,
                    y: 0,
                    text: formatDe(form.year + c, 1, false),
                    showarrow: true,
                    arrowhead: 2,
                    arrowcolor: COLORS[k % COLORS.length],
                    ay: -30 - 22 * k,
                    font: { color: text, size: 11 },
                  },
                ]
          ),
        ],
      }
    ),
  };
  return npv;
}
