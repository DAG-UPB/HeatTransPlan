/** EconomicAnalysis — Kapitalwert, payback and sensitivity of the selected heat
 *  pump against the heater (and cooling) it replaces: Randbedingungen table,
 *  cost bars, Barwertverlauf, Strom-/Gaspreis sensitivity. The numbers and
 *  charts come from econModel.ts, the
 *  formulas in backend/app/services/economics/formulas.py. */

import { LoaderCircle, RotateCcw } from 'lucide-react';
import { Fragment, useEffect, useState, type ReactNode } from 'react';
import Plot from './Plot';
import { useTranslation } from 'react-i18next';
import { useAnalysisStore } from '../../store/analysisStore';
import { useUIStore } from '../../store/uiStore';
import ChartHelpButton from '../ui/ChartHelpButton';
import EconAssumptions from './EconAssumptions';
import Part from '../ui/Part';
import { buildEconomics } from './econModel';
import DeferredNumberInput from '../ui/DeferredNumberInput';
import { IMPACT_MARGIN, SENS_UNIT, impactStepUnit, sensLabels } from './econCharts';
import { stepsAt } from './econConfig';
import { SENS_VARS, type SensBase, type SensVar } from '../../types/economics';
import { useEconomics } from '../../hooks/useEconomics';
import { loadEconDefaults } from '../../api/analysis';
import {
  BOOL_FIELDS,
  type EconDefaults,
  FIELDS,
  type Group,
  GREEN,
  RED,
  REF_TYPES,
  RESULT_ROWS_ENERGY,
  RESULT_ROWS_MONEY,
  SIGNED_ROWS,
  SWITCHED_BY,
  SWITCHES,
  pointKey,
  pointName,
  type Form,
  type Range,
  type RefType,
} from './econConfig';
import { formatDe, parseDe } from '../../utils/numberFormat';
import { formulaHtml } from '../../utils/formulaHtml';
import type { OptimizedIntegrationPoint } from '../../types/analysis';

// Specific investment cost references for industrial high-temperature heat
// pumps, shown in the help bulb. Citations, so not translated.
const CAPEX_SOURCES = [
  {
    label: 'Danish Energy Agency (2026): Technology Data – Industrial Process Heat, v0006',
    note: 'installed, 2025: HTHP 1,200 €/kW ≤125 °C, 1,550 €/kW ≤150 °C; steam HP 1,400 / 1,750 €/kW',
    url: 'https://ens.dk/media/8517/download',
  },
  {
    label:
      'Energy (2024): Economic and environmental considerations for VHTHPs in European markets',
    note: '~200–1,500 €/kW, ≥600 €/kW for lifts >100 K',
    url: 'https://www.sciencedirect.com/science/article/pii/S0360544224029220',
  },
  {
    label: 'Högnabba et al. (2023), 14th IEA Heat Pump Conference',
    note: 'VHTHP economics in European markets',
    url: 'https://research.abo.fi/en/publications/economic-and-environmental-considerations-for-the-deployment-of-v/',
  },
  {
    label: 'TNO / energy.nl: Industrial high-temperature heat pump factsheet',
    note: '300–900 €/kW up to 160 °C; ~50 % equipment / 50 % installation',
    url: 'https://energy.nl/wp-content/uploads/industrial-high-temperature-heat-pump-2-7.pdf',
  },
];

// Help text with its symbols written with real indices (P_el → P<sub>el</sub>).
const html = (text: string) => ({ dangerouslySetInnerHTML: { __html: formulaHtml(text) } });

const formulaStyle = {
  fontFamily: 'monospace',
  fontSize: '0.8rem',
  lineHeight: 1.6,
  margin: '0.25rem 0 0.5rem',
};

// Per-row formulas as computed in backend/app/services/economics, and the symbols each one
// uses. Symbols are language-neutral; their explanations come from the locale.
const FORMULAS: Record<string, { f: string[]; terms: string[] }> = {
  capex: {
    f: ['I = c_spez · F_PI · F_Per · Q'],
    terms: ['I', 'c_spez', 'F_PI', 'F_Per', 'Q'],
  },
  spec_total: {
    f: ['c_inst = c_spez · F_PI · F_Per'],
    terms: ['c_inst', 'c_spez', 'F_PI', 'F_Per'],
  },
  q: { f: ['Ist: Q_ref = max(Q_demand_total)', 'WP: Q = Q_demand'], terms: ['Q_ref', 'Q'] },
  qsrc: {
    f: ['Ist: Q_src,ref = max(Q_source)', 'WP: Q_src = Q_source'],
    terms: ['Q_src,ref', 'Q_src'],
  },
  cop: { f: ['COP = Q / P_el'], terms: ['COP', 'P_el'] },
  fuel: {
    f: ['E_fuel,Ist = Q_ref · h / η', 'E_fuel,WP = (Q_ref − Q) · h / η   [kWh Hs]'],
    terms: ['E_fuel', 'Q_ref', 'Q', 'h', 'η'],
  },
  el: { f: ['E_el = Q · h / COP'], terms: ['E_el', 'Q', 'h', 'COP'] },
  elCool: {
    f: ['E_cool,Ist = Q_src,ref · h · a / EER', 'E_cool,WP = (Q_src,ref − Q_src) · h · a / EER'],
    terms: ['E_cool', 'Q_src,ref', 'Q_src', 'h', 'a', 'EER'],
  },
  opex1: {
    f: [
      'K(t) = E_fuel · p_fuel(t) + (E_el + E_cool) · p_el(t) + f_W · I + t_AB · w + p_L · P_el − f_k,ref · I_ref − F_B(t)',
      'F_B(t) = f_B · Q · h  (t ≤ t_B, else 0)',
      'p_fuel(t) = p_fuel,0 · (1 + r_fuel)^t + c_CO2 / (Hs/Hi) · p_CO2,0 · (1 + r_CO2)^t',
      'p_el(t) = p_el,0 · (1 + r_el)^t  [+ c_CO2,el · p_CO2(t), if CO₂ on electricity]',
    ],
    terms: [
      'K',
      'E_fuel',
      'E_el',
      'E_cool',
      'p_0',
      'r',
      'c_CO2',
      'p_CO2',
      'f_W',
      'I',
      'p_L',
      'P_el',
      'f_B',
      't_B',
      't_AB',
      'w',
      'I_ref',
      'f_k,ref',
      'Hs/Hi',
    ],
  },
  energy_saving: {
    f: ['ΔE = (E_fuel + E_cool)_Ist − (E_fuel + E_el + E_cool)_WP'],
    terms: ['E_fuel', 'E_el', 'E_cool'],
  },
  saving1: { f: ['S(1) = K_Ist(1) − K_WP(1)'], terms: ['K'] },
  co2: {
    f: ['CO2 = E_fuel / (Hs/Hi) · c_CO2 + (E_el + E_cool) · c_CO2,el'],
    terms: ['E_fuel', 'Hs/Hi', 'E_el', 'E_cool', 'c_CO2', 'c_CO2,el'],
  },
  co2_saving: { f: ['ΔCO2 = CO2_Ist − CO2_WP'], terms: ['c_CO2', 'c_CO2,el'] },
  payback: {
    f: [
      't_A = min { k : KW(k) ≥ 0 }',
      'KW(k) = −(1 − φ) · I + I_ref + Σ_{t=1..k} (CF(t) − R(t)) / (1 + i)^t',
    ],
    terms: ['t_A', 'k', 'KW', 'φ', 'I', 'I_ref', 'CF', 'R', 'i'],
  },
  residual: {
    f: ['RW = I · (1 + r_inv)^(n·L) · ((n + 1) · L − T) / L', 'n = ⌈T / L⌉ − 1'],
    terms: ['RW', 'I', 'r_inv', 'n', 'T', 'L'],
  },
  npv: {
    f: [
      'KW = −(1 − φ) · I + I_ref + Σ_{t=1..T} (CF(t) − R(t)) / (1 + i)^t + RW / (1 + i)^T',
      'CF(t) = K_Ist(t) − K_WP(t)',
      'R(t) = I · (1 + r_inv)^t at t = L, 2L, … (< T) + manual reinvestment',
    ],
    terms: ['KW', 'φ', 'I', 'I_ref', 'CF', 'K', 'R', 'RW', 'r_inv', 'L', 'i', 'T', 't'],
  },
  payback_static: {
    f: ['PP = ((1 − φ) · I − I_ref) / S(1)'],
    terms: ['PP', 'φ', 'I', 'I_ref', 'K'],
  },
  irr: {
    f: ['IRR: KW(i = IRR) = 0'],
    terms: ['IRR', 'KW'],
  },
  lcoh_hp: {
    f: [
      'LCOH_WP = a_T · PV(capital + f_W · I + t_AB · w + p_L · P_el + α · E_el · p_el(t) − F_B) / (Q · h)',
      'a_T = i / (1 − (1 + i)^−T)',
      'α = (COP / η) / (COP / η + a · (COP − 1) / EER)',
    ],
    terms: ['LCOH', 'a_T', 'α', 'E_el', 'I', 'Q', 'h', 'i', 'T', 'COP', 'η', 'a', 'EER'],
  },
  lcoh_ref: {
    f: ['LCOH_Ist = a_T · PV(Q · h / η · p_fuel(t) + f_k,ref · I_ref) / (Q · h)'],
    terms: ['LCOH', 'a_T', 'η', 'I_ref', 'f_k,ref'],
  },
  alpha: {
    f: ['α = (COP / η) / (COP / η + a · COP_KA / EER)', 'COP_KA = COP − 1;  COP_α = COP / α'],
    terms: ['α', 'COP', 'η', 'a', 'EER'],
  },
  capex_vdi: {
    f: ['k_Inv = F_WP · Q^E_WP · F_PI · F_Per / Q'],
    terms: ['F_WP', 'E_WP', 'F_PI', 'F_Per', 'Q'],
  },
  breakeven: { f: ['p_el* : KW(p_fuel, p_el*) = 0'], terms: ['p_el*', 'KW'] },
};
// Formula symbols are German abbreviations (KW = Kapitalwert, WP = Wärmepumpe,
// …); the English UI shows their English counterparts instead.
const SYMBOLS_EN: Array<[RegExp, string]> = [
  [/(?<![A-Za-z_])KW(?![A-Za-z])/g, 'NPV'],
  [/(?<![A-Za-z_])RW(?![A-Za-z])/g, 'RV'],
  [/(?<![A-Za-z])Ist(?![A-Za-z])/g, 'ref'],
  [/(?<![A-Za-z])WP(?![A-Za-z])/g, 'HP'],
  [/c_spez/g, 'c_spec'],
  [/f_W(?![A-Za-z])/g, 'f_M'],
  [/t_A(?![A-Za-z])/g, 't_P'],
  [/F_B(?![A-Za-z])/g, 'F_op'],
  [/f_B(?![A-Za-z])/g, 'f_op'],
  [/t_B(?![A-Za-z])/g, 't_op'],
  [/p_L(?![A-Za-z])/g, 'p_C'],
];
const symbolsEn = (text: string) => SYMBOLS_EN.reduce((acc, [re, to]) => acc.replace(re, to), text);
// Locale keys for symbols: Greek letters spelled out, commas and stars dropped.
const termKey = (sym: string) =>
  ({ η: 'eta', φ: 'phi', α: 'alpha', 'p_el*': 'p_el_star', 'Hs/Hi': 'hs_hi' })[sym] ??
  sym.replace(/,/g, '_');

// The inputs shown up front; all others sit under "More assumptions".
// Left the general inputs, in the middle the reference and electricity, on
// the right the heat pump. The reference card is placed before pFuel.
// Full-load hours are up front too: they move the result as much as a price.
// The two investment factors (planning & installation, integration) sit in
// the investment card, in its formula: price × factors × output = investment.
const KEY_FIELDS: Array<keyof Form> = [
  'T',
  'i',
  'hours',
  'pFuel',
  'co2Price',
  'pEl',
  'specCost',
  'funding',
];
// Each price card also carries its yearly price change, next to the price.
const PRICE_CHANGE: Partial<Record<keyof Form, keyof Form>> = {
  pFuel: 'rFuel',
  co2Price: 'rCo2',
  pEl: 'rEl',
};
// Short values that get a narrower number box.
const NARROW_KEYS: Array<keyof Form> = ['funding', 'T', 'i'];
// Left the general inputs and options, in the middle the reference and
// electricity, on the right the heat pump.
const INPUT_COLUMNS: Group[][] = [
  ['general', 'funding', 'cooling', 'replace'],
  ['reference', 'electricity'],
  ['hp'],
];
/** Key inputs with a fractional step always show one decimal (6,0 ct/kWh). */
const decimals = (r: Range) => (r.step % 1 ? 1 : 0);
// The results shown up front, one line per pump.

/** Text input showing the value German-style (3.222.575 / 0,07). The typed
 *  text is kept while editing so the cursor does not jump; it is reformatted
 *  on blur. A number input cannot show thousands separators. */
function NumInput({
  value,
  onChange,
  range,
  width = 80,
  grouping = true,
  disabled = false,
  minDigits = 0,
}: {
  value: number;
  onChange: (v: number) => void;
  range: Range;
  width?: number;
  grouping?: boolean;
  /** Always show this many decimals, e.g. 6,0. */
  minDigits?: number;
  /** Shown but greyed: an option that is switched off. */
  disabled?: boolean;
}) {
  const { step } = range;
  const [draft, setDraft] = useState<string | null>(null);
  const [grown, setGrown] = useState(range.max);
  const max = range.open ? Math.max(grown, range.max, value) : range.max;
  // toFixed drops float noise, so 0,07 + 0,01 stays 0,08.
  const nudge = (dir: number) => onChange(Number((value + dir * step).toFixed(6)));
  return (
    <span className="econ-num">
      <button type="button" onClick={() => nudge(-1)} aria-label="−" disabled={disabled}>
        −
      </button>
      <input
        type="text"
        inputMode="decimal"
        disabled={disabled}
        className="pa-number-input"
        style={{ width }}
        value={draft ?? formatDe(value, 4, grouping, minDigits)}
        onFocus={() => setDraft(formatDe(value, 4, grouping, minDigits))}
        onChange={(e) => {
          setDraft(e.target.value);
          const v = parseDe(e.target.value);
          if (Number.isFinite(v)) onChange(v);
        }}
        onBlur={() => setDraft(null)}
      />
      <button type="button" onClick={() => nudge(1)} aria-label="+" disabled={disabled}>
        +
      </button>
      <input
        type="range"
        min={range.min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(Number(e.target.value))}
        onPointerUp={() => range.open && value >= max && setGrown(max * 2)}
      />
    </span>
  );
}

/** Waits for the backend's default inputs (the first time only), then shows
 *  the analysis. */
export default function EconomicAnalysis() {
  const { t } = useTranslation();
  const defaults = useAnalysisStore((s) => s.econDefaults);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!defaults) loadEconDefaults().catch(() => setFailed(true));
  }, [defaults]);
  if (!defaults)
    return (
      <Part
        n={4}
        title={t('analysis.parts.costs')}
        sub={t('analysis.parts.costs_sub')}
        input={t('analysis.parts.costs_in')}
      >
        <p className="econ-note">
          {failed ? t('economics.defaults_failed') : <span className="spinner" />}
        </p>
      </Part>
    );
  return <EconomicAnalysisInputs defaults={defaults} />;
}

function EconomicAnalysisInputs({ defaults }: { defaults: EconDefaults }) {
  const { t, i18n } = useTranslation();
  const sym = (text: string) => (i18n.language.startsWith('en') ? symbolsEn(text) : text);
  const selected = useAnalysisStore((s) => s.selectedHPPoints);
  const opt = useAnalysisStore((s) => s.hpiOptimizationResult);
  const setSelectedHPPoints = useAnalysisStore((s) => s.setSelectedHPPoints);
  const isDark = useUIStore((s) => s.theme) === 'dark';
  // Inputs live in the store, so they survive navigation and reach the report.
  const form = useAnalysisStore((s) => s.econForm) ?? defaults.form;
  const refType = useAnalysisStore((s) => s.econRefType);
  const setEcon = useAnalysisStore((s) => s.setEcon);
  const setForm = (f: Form) => setEcon(f, refType);
  // Bumped by the reset button; remounts the inputs so stretched slider ranges reset too.
  const [resetCount, setResetCount] = useState(0);
  // Prices the heatmap window is centred on. Set on the first click and kept,
  // so clicking only moves the dot; typing or sliding a price clears it.
  const [sensBase, setSensBase] = useState<SensBase | null>(null);
  // The heatmap's two inputs (fuel × electricity price by default).
  const [sensAxes, setSensAxes] = useState<[SensVar, SensVar]>(['pFuel', 'pEl']);
  // How far (%) prices, hours and COP rise on the impact bars; the field keeps
  // what is typed, the analysis only takes a valid step.
  const [impactStep, setImpactStep] = useState(10);
  const [impactDraft, setImpactDraft] = useState('10');
  // A step typed beside one bar, in that input's unit; the common step above
  // sets every relative one again (and clears what was typed beside them).
  const [impactSteps, setImpactSteps] = useState<Partial<Record<SensVar, number>>>({});
  const pickAxis = (k: 0 | 1, v: SensVar) => {
    const next: [SensVar, SensVar] = [...sensAxes];
    next[k] = v;
    // The same input on both axes: swap them instead.
    if (next[0] === next[1]) next[1 - k] = sensAxes[k];
    setSensAxes(next);
    setSensBase(null);
  };
  const setPrice = (patch: Partial<Form>) => {
    setForm({ ...form, ...patch });
    setSensBase(null);
  };
  const reset = () => {
    setEcon({ ...defaults.form }, 'gas');
    setSensBase(null);
    setResetCount((n) => n + 1);
  };

  // The part's banner is the title; it carries the help bulb and reset.
  const header = (
    <>
      <ChartHelpButton
        title={t('economics.title')}
        inline
        description={
          <>
            <p {...html(t('economics.help_1'))} />
            <p {...html(t('economics.help_2'))} />
            <p {...html(t('economics.help_3'))} />
            <p {...html(t('economics.help_4'))} />
            <p>{t('economics.help_4_source')}</p>
            <ul>
              {CAPEX_SOURCES.map((s) => (
                <li key={s.url}>
                  <a href={s.url} target="_blank" rel="noreferrer">
                    {s.label}
                  </a>{' '}
                  — {s.note}
                </li>
              ))}
            </ul>
          </>
        }
      />
      <button
        type="button"
        className="econ-reset"
        onClick={reset}
        title={t('economics.reset_hint')}
      >
        <RotateCcw size={13} /> {t('economics.reset')}
      </button>
    </>
  );

  // The numbers come from the backend; until the first answer arrives there
  // is a pump to analyse but nothing to show yet.
  const { numbers } = useEconomics(
    form,
    refType,
    selected,
    opt,
    sensBase,
    sensAxes,
    impactStep,
    impactSteps
  );
  const hasPump = selected.length > 0 || Boolean(opt?.max_q_point);
  const e = buildEconomics(t, form, refType, hasPump ? numbers : null, isDark);
  if (!e) {
    return (
      <Part
        n={4}
        title={t('analysis.parts.costs')}
        sub={t('analysis.parts.costs_sub')}
        input={t('analysis.parts.costs_in')}
        actions={header}
      >
        {hasPump ? (
          <LoaderCircle size={18} className="pa-spin" />
        ) : (
          <p style={{ fontSize: '0.85rem' }}>{t('economics.empty')}</p>
        )}
      </Part>
    );
  }

  const {
    points,
    inp,
    fuel,
    refName,
    istName,
    unitLabel,
    rows,
    kpis,
    summaries,
    sensExplain,
    sizeExplain,
    sizes,
    figures,
    impactTotal,
    capexOf,
  } = e;
  const sensLabel = (v: SensVar) => sensLabels({ t, inp, fuel }).label(v);
  // Editing the investment sets c_spez, so both always agree.
  // The input is the heat pump's own price, so the factors are taken back out.
  const setCapexOf = (p: OptimizedIntegrationPoint, v: number) =>
    p.Q_demand > 0 &&
    setForm({
      ...form,
      specCost: Math.round((100 * v) / (p.Q_demand * form.fPI * form.fPer)) / 100,
    });

  // Row label with a bulb showing the row's formula and what each term means.
  const rowLabel = (key: string, label: string) => (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.25rem' }}>
      {label}
      <ChartHelpButton
        title={label}
        inline
        description={
          <>
            <div style={formulaStyle}>
              {FORMULAS[key].f.map((line) => (
                <div key={line} {...html(sym(line))} />
              ))}
            </div>
            <ul style={{ margin: 0, paddingLeft: '1.1rem' }}>
              {FORMULAS[key].terms.map((s) => (
                <li key={s}>
                  <code {...html(sym(s))} /> —{' '}
                  <span {...html(t(`economics.terms.${termKey(s)}`))} />
                </li>
              ))}
            </ul>
            {i18n.exists(`economics.row_notes.${key}`) && (
              <p style={{ margin: '0.5rem 0 0' }}>{t(`economics.row_notes.${key}`)}</p>
            )}
          </>
        }
      />
    </span>
  );

  // Input label with a bulb explaining the value, typical numbers and how it
  // enters the calculation. One paragraph per line of the locale text.
  const inputLabel = (key: string, label: string) => (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.25rem' }}>
      {label}
      <ChartHelpButton
        title={label}
        inline
        description={
          <>
            {t(`economics.input_help.${key}`, { fuel })
              .split('\n')
              .map((line) => (
                <p key={line} {...html(line)} />
              ))}
          </>
        }
      />
    </span>
  );

  const plot = (
    { data, layout }: { data: any[]; layout: any },
    onClick?: (e: any) => void,
    overlay?: ReactNode
  ) => {
    // A width in the layout is the most the chart takes: it sits centred at
    // that width, and in a narrower card it shrinks to fit instead of
    // reaching past the card's edge. The others fill the card.
    const { width, ...fitted } = layout;
    return (
      <div className="pa-chart">
        {/* The box the overlay (e.g. the axis pickers) is placed in. */}
        <div style={{ position: 'relative', maxWidth: width, margin: '0 auto' }}>
          <Plot
            data={data}
            layout={fitted}
            config={{ responsive: true }}
            style={{ width: '100%' }}
            onClick={onClick}
          />
          {overlay}
        </div>
      </div>
    );
  };

  const barChart = plot(figures.bar);
  const priceChart = plot(figures.price);
  const npvChart = plot(figures.npv);
  // Clicking a cell adopts its prices, so the table and charts follow it.
  // The heatmap's axis titles are pickers on the page: each sits where its
  // title would, so what is compared is chosen right on the axis. The figure
  // keeps its titles for the report.
  const sensFig = figures.sens;
  const m = sensFig.layout.margin;
  const axisPicker = (k: 0 | 1) => (
    <select
      id={`econ-sens-axis-${k}`}
      className="econ-axis-pick"
      value={sensAxes[k]}
      onChange={(ev) => pickAxis(k, ev.target.value as SensVar)}
      title={t('economics.sens_pick_hint')}
      aria-label={t(k === 0 ? 'economics.sens_axis_x' : 'economics.sens_axis_y')}
    >
      {SENS_VARS.map((v) => (
        <option key={v} value={v}>
          {sensLabel(v)}
          {SENS_UNIT[v] ? ` [${SENS_UNIT[v]}]` : ''}
        </option>
      ))}
    </select>
  );
  const sensPickers = (
    <>
      <div className="econ-axis-x" style={{ top: m.t - 64, left: m.l, right: m.r + 70 }}>
        {axisPicker(0)}
      </div>
      <div className="econ-axis-y" style={{ top: m.t + (sensFig.layout.height - m.t - m.b) / 2 }}>
        {axisPicker(1)}
      </div>
    </>
  );
  const sensLayout = {
    ...sensFig.layout,
    xaxis: { ...sensFig.layout.xaxis, title: { text: '' } },
    yaxis: { ...sensFig.layout.yaxis, title: { text: '' } },
  };
  const sensChart = plot(
    { data: sensFig.data, layout: sensLayout },
    (ev) => {
      const pt = ev.points?.[0];
      if (!pt) return;
      const s = numbers?.sensitivity;
      const xVar: SensVar = s?.x ?? 'pFuel';
      const yVar: SensVar = s?.y ?? 'pEl';
      setSensBase(
        (b) =>
          b ?? {
            [xVar]: s?.xToday ?? form[xVar as keyof Form],
            [yVar]: s?.yToday ?? form[yVar as keyof Form],
          }
      );
      // The break-even line carries its exact value pair in customdata.
      const [xv, yv] = pt.customdata ?? [pt.x, pt.y];
      // The COP is the pump's, not an input: a click only adopts the other value.
      const patch: Partial<Form> = {};
      if (xVar !== 'cop') (patch as Record<string, number>)[xVar] = Number(xv);
      if (yVar !== 'cop') (patch as Record<string, number>)[yVar] = Number(yv);
      setForm({ ...form, ...patch });
    },
    sensPickers
  );
  // Beside the heatmap and as tall as it, so the two boxes line up. Each
  // input's name and step box sit in the chart's left margin, one row per
  // bar: the plot area is split evenly, so row i is bar i.
  const impactBars = numbers?.impact?.bars ?? [];
  const impactHeight: number = sensFig.layout.height;
  const impactInputs = (
    <div
      className="econ-impact-inputs"
      style={{
        top: IMPACT_MARGIN.t,
        height: impactHeight - IMPACT_MARGIN.t - IMPACT_MARGIN.b,
        width: IMPACT_MARGIN.l - 8,
        gridTemplateRows: `repeat(${impactBars.length}, 1fr)`,
      }}
    >
      {impactBars.map((b) => {
        const unit = impactStepUnit(t, b.var, b.kind);
        return (
          <div key={b.var} className="econ-impact-row">
            <span className="econ-impact-name" title={sensLabel(b.var)}>
              {sensLabel(b.var)}
            </span>
            <span>+</span>
            <DeferredNumberInput
              value={b.step ?? 0}
              min={0.1}
              max={unit === '%' ? 100 : 50}
              step={unit === '%' ? 1 : b.var === 'T' ? 1 : 0.5}
              onCommit={(v) => setImpactSteps((s) => ({ ...s, [b.var]: v }))}
            />
            <span className="econ-impact-unit">{unit}</span>
          </div>
        );
      })}
    </div>
  );
  const impactChart = figures.impact
    ? plot(
        {
          ...figures.impact,
          layout: { ...figures.impact.layout, height: impactHeight },
        },
        undefined,
        impactInputs
      )
    : null;
  // Clicking a size analyses that pump in everything above.
  const sizeChart = plot(figures.size, (ev) => {
    const x = Number(ev.points?.[0]?.x);
    const hit = sizes.find((s) => s.p.Q_demand === x);
    if (hit) setSelectedHPPoints([hit.p]);
  });

  const refSelect = (
    <select
      value={refType}
      onChange={(ev) => {
        const type = ev.target.value as RefType;
        setEcon({ ...form, ...defaults.presets[type] }, type);
      }}
    >
      {REF_TYPES.map((type) => (
        <option key={type} value={type}>
          {t(`economics.ref.${type}`)}
        </option>
      ))}
    </select>
  );

  // One key-input card.
  const keyCard = (key: keyof Form) => {
    const [, unit, , range] = FIELDS.find((f) => f[0] === key)!;
    // Specific investment and investment share one card: € per kW × kW = €.
    if (key === 'specCost')
      return (
        <div key={key} className="econ-key-card econ-invest">
          {rowLabel('capex', t('economics.invest_card'))}
          <div className="econ-invest-row">
            <div>
              <span className="econ-capex-name">
                {inputLabel('specCost', `${t('economics.inputs.specCost')} [€/kW]`)}
              </span>
              <NumInput
                width={70}
                value={form.specCost}
                range={range}
                onChange={(v) => setForm({ ...form, specCost: v })}
              />
            </div>
            {/* The investment as its formula, every term editable:
                price × planning & installation × integration × output. */}
            {(['fPI', 'fPer'] as const).map((f) => {
              const [, , , fRange] = FIELDS.find((x) => x[0] === f)!;
              return (
                <div key={f} className="econ-invest-factor">
                  <span className="econ-capex-name">
                    × {inputLabel(f, t(`economics.inputs.${f}`))}
                  </span>
                  <NumInput
                    width={56}
                    value={form[f]}
                    range={fRange}
                    minDigits={2}
                    onChange={(v) => setForm({ ...form, [f]: v })}
                  />
                </div>
              );
            })}
            <div className="econ-invest-pumps">
              {points.map((p) => (
                <div key={pointKey(p)}>
                  <span className="econ-capex-name">
                    × {formatDe(p.Q_demand)} {t('economics.kw_th')} = {t('economics.rows.capex')}{' '}
                    [€]
                    {points.length > 1 && ` · ${pointName(p)}`}
                  </span>
                  <NumInput
                    width={90}
                    // Starts at 3.000 €/kW installed.
                    range={{
                      step: 10000,
                      min: 0,
                      max: Math.round(3000 * p.Q_demand),
                      open: true,
                    }}
                    value={capexOf(p)}
                    onChange={(v) => setCapexOf(p, v)}
                  />
                </div>
              ))}
            </div>
          </div>
        </div>
      );
    // Price cards: the price and its yearly change side by side.
    const rKey = PRICE_CHANGE[key];
    if (rKey) {
      const [, rUnit, , rRange] = FIELDS.find((f) => f[0] === rKey)!;
      return (
        <div key={key} className="econ-key-card econ-pair">
          <div className="econ-invest-row">
            <div>
              {inputLabel(key, `${t(`economics.inputs.${key}`, { fuel })} [${unitLabel(unit)}]`)}
              <NumInput
                width={70}
                value={form[key]}
                range={range}
                minDigits={decimals(range)}
                onChange={(v) => setPrice({ [key]: v })}
              />
            </div>
            <div>
              {inputLabel(rKey, `${t('economics.inputs.change_short')} [${unitLabel(rUnit)}]`)}
              <NumInput
                width={60}
                value={form[rKey]}
                range={rRange}
                minDigits={decimals(rRange)}
                onChange={(v) => setForm({ ...form, [rKey]: v })}
              />
            </div>
          </div>
        </div>
      );
    }
    return (
      <div key={key} className="econ-key-card">
        {inputLabel(key, `${t(`economics.inputs.${key}`, { fuel })} [${unitLabel(unit)}]`)}
        <NumInput
          width={NARROW_KEYS.includes(key) ? 56 : 70}
          value={form[key]}
          range={range}
          minDigits={decimals(range)}
          onChange={(v) => setForm({ ...form, [key]: v })}
        />
      </div>
    );
  };

  return (
    <Part
      n={4}
      title={t('analysis.parts.costs')}
      sub={t('analysis.parts.costs_sub')}
      input={t('analysis.parts.costs_in')}
      actions={header}
    >
      {/* 1. The few inputs people actually change, as cards in one row. */}
      <div className="econ-card">
        <div className="econ-card-title" style={{ display: 'flex', alignItems: 'center' }}>
          {t('economics.blocks.inputs')}
          <EconAssumptions
            form={form}
            refType={refType}
            fuel={fuel}
            refName={refName}
            unitLabel={unitLabel}
          />
        </div>
        <div className="econ-key" key={`key-${resetCount}`}>
          {KEY_FIELDS.map((key) => {
            if (key === 'pFuel')
              return (
                <Fragment key={key}>
                  <div className="econ-key-card econ-ref">
                    {inputLabel('refType', t('economics.inputs.refType'))}
                    {refSelect}
                  </div>
                  {keyCard(key)}
                </Fragment>
              );
            return keyCard(key);
          })}
        </div>
      </div>

      {/* 2. The other inputs, folded away right under the key ones. */}
      <details className="econ-card econ-more">
        <summary>
          {t('economics.more_inputs')}
          <span className="econ-more-hint">{t('economics.click_to_open')}</span>
        </summary>
        <div className="econ-blocks econ-assumptions" key={`in-${resetCount}`}>
          {/* Three fixed columns: general and options, reference and electricity, heat pump. */}
          {INPUT_COLUMNS.map((col) => (
            <div key={col[0]}>
              {col.map((g) => {
                const fields = FIELDS.filter(
                  (f) =>
                    f[2] === g &&
                    !KEY_FIELDS.includes(f[0]) &&
                    !Object.values(PRICE_CHANGE).includes(f[0])
                );
                if (!fields.length) return null;
                return (
                  <table key={g} className="pa-table econ-table">
                    {/* Fixed input and unit columns: every table lines up. */}
                    <colgroup>
                      <col />
                      <col className="econ-col-input" />
                      <col className="econ-col-unit" />
                    </colgroup>
                    <thead>
                      <tr>
                        <th colSpan={3}>{t(`economics.groups.${g}`)}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {fields.map(([key, unit, , range]) => (
                        <tr key={key} className="econ-input-row">
                          <td>{inputLabel(key, t(`economics.inputs.${key}`, { fuel }))}</td>
                          <td>
                            {BOOL_FIELDS.includes(key) ? (
                              <span className="econ-switch">
                                <input
                                  type="checkbox"
                                  checked={Boolean(form[key])}
                                  aria-label={t(`economics.inputs.${key}`, { fuel })}
                                  onChange={(e) =>
                                    setForm({ ...form, [key]: e.target.checked ? 1 : 0 })
                                  }
                                />
                                {/* What switching it on adds: the CO₂ cost on a kWh of
                                electricity in the base year, greyed while off. */}
                                {key === 'co2ElPriced' && (
                                  <span
                                    className={`econ-switch-value${form[key] ? '' : ' is-off'}`}
                                  >
                                    {formatDe((form.co2El * form.co2Price) / 10, 2)}
                                  </span>
                                )}
                              </span>
                            ) : (
                              <span className="econ-switch">
                                {/* An option off by default: on fills in its typical value. */}
                                {SWITCHES[key] !== undefined && (
                                  <input
                                    type="checkbox"
                                    checked={Boolean(form[key])}
                                    aria-label={t(`economics.inputs.${key}`, { fuel })}
                                    onChange={(e) =>
                                      setForm({
                                        ...form,
                                        [key]: e.target.checked ? SWITCHES[key]! : 0,
                                      })
                                    }
                                  />
                                )}
                                {/* Off: shown greyed at 0, as are the inputs that
                                only count while their option is on. */}
                                <NumInput
                                  width={64}
                                  // Off: the value it would get, greyed; 0 is what counts.
                                  value={
                                    SWITCHES[key] !== undefined && !form[key]
                                      ? SWITCHES[key]!
                                      : form[key]
                                  }
                                  range={range}
                                  grouping={key !== 'year' && key !== 'reinvestYear'}
                                  disabled={
                                    (SWITCHES[key] !== undefined && !form[key]) ||
                                    (SWITCHED_BY[key] !== undefined && !form[SWITCHED_BY[key]!])
                                  }
                                  onChange={(v) => setForm({ ...form, [key]: v })}
                                />
                              </span>
                            )}
                          </td>
                          <td className="econ-unit-cell">
                            {/* The switch shows the surcharge it adds; the report keeps "-". */}
                            {unitLabel(key === 'co2ElPriced' ? 'ct/kWh' : unit)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                );
              })}
            </div>
          ))}
        </div>
      </details>

      {/* 3. The answer: key results as cards, for the pump analysed. */}
      <div className="econ-card">
        <div className="econ-card-title">
          {t('economics.blocks.results')}
          {points[0] && <span className="econ-card-sub"> · {pointName(points[0])}</span>}
        </div>
        <div className="econ-kpis">
          {kpis.map((k) => (
            <div
              key={k.key}
              className="econ-kpi-card"
              style={{ borderLeftColor: k.color, background: `${k.color}0F` }}
            >
              <div className="econ-kpi-label">{rowLabel(k.key, k.label)}</div>
              <div className="econ-kpi-value" style={{ color: k.valueColor }}>
                {k.value} {k.unit && <span className="econ-unit">{k.unit}</span>}
              </div>
              {k.sub && <div className="econ-kpi-sub">{k.sub}</div>}
            </div>
          ))}
        </div>
      </div>

      <details className="econ-card econ-more">
        <summary>
          {t('economics.more_results')}
          <span className="econ-more-hint">{t('economics.click_to_open')}</span>
        </summary>
        <div className="econ-blocks econ-results" key={`out-${resetCount}`}>
          {[RESULT_ROWS_ENERGY, RESULT_ROWS_MONEY].map((keys, half) => (
            <table key={half} className="pa-table econ-table">
              <thead>
                <tr>
                  <th>{t(half === 0 ? 'economics.section_energy' : 'economics.section_money')}</th>
                  <th>{t('economics.unit')}</th>
                  <th>{istName}</th>
                  {points.map((p) => (
                    <th key={pointKey(p)}>{pointName(p)}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {keys
                  .map((k) => rows.find((r) => r[0] === k)!)
                  .filter(Boolean)
                  .map(([key, label, unit, ist, vals]) => (
                    <tr key={key}>
                      <td>{rowLabel(key, label)}</td>
                      <td>{unitLabel(unit)}</td>
                      <td>{ist}</td>
                      {vals.map((v, k) => (
                        <td
                          key={k}
                          style={
                            SIGNED_ROWS.has(key) && v !== '–'
                              ? { color: v.startsWith('-') ? RED : GREEN, fontWeight: 600 }
                              : undefined
                          }
                        >
                          {v}
                        </td>
                      ))}
                    </tr>
                  ))}
              </tbody>
            </table>
          ))}
        </div>
      </details>

      {/* One row: narrow cost bars, prices, and the wider Kapitalwert chart,
          tight together so the heatmap is in view right below. */}
      <div className="econ-card">
        <div className="econ-card-title">{t('economics.blocks.charts')}</div>
        <div
          style={{
            display: 'grid',
            // Three equal parts.
            gridTemplateColumns: 'repeat(3, minmax(280px, 1fr))',
            gap: '0.25rem',
            overflowX: 'auto',
          }}
        >
          {barChart}
          {priceChart}
          {npvChart}
        </div>
      </div>

      {/* The heatmap and, beside it, which inputs matter most. */}
      <div className="econ-sens-row">
        <div className="econ-card">
          <div className="econ-card-title">{t('economics.blocks.sensitivity')}</div>

          <div
            style={{
              fontSize: '0.85rem',
              margin: '0.25rem 0 0',
              display: 'flex',
              alignItems: 'center',
              gap: '0.35rem',
            }}
          >
            <span>{sensExplain}</span>
            <ChartHelpButton
              title={t('economics.sens_help_title')}
              inline
              description={
                <>
                  {t('economics.sens_help', { fuel, ref: refName, T: inp.T })
                    .split('\n')
                    .map((line) => (
                      <p key={line} {...html(line)} />
                    ))}
                </>
              }
            />
          </div>
          <div className="econ-sens-axes">
            <span style={{ opacity: 0.8 }}>{t('economics.sens_pick_hint')}</span>
            {(sensAxes[0] !== 'pFuel' || sensAxes[1] !== 'pEl') && (
              <button
                type="button"
                className="econ-sens-reset"
                onClick={() => {
                  setSensAxes(['pFuel', 'pEl']);
                  setSensBase(null);
                }}
              >
                {t('economics.sens_axes_reset')}
              </button>
            )}
          </div>
          <p style={{ fontSize: '0.75rem', opacity: 0.75, margin: '0.1rem 0 0' }}>
            {t('economics.sens_click')}
          </p>
          {sensChart}
        </div>

        {impactChart && (
          <div className="econ-card">
            <div className="econ-card-title">{t('economics.impact.block')}</div>
            <p style={{ fontSize: '0.85rem', margin: '0.25rem 0 0' }}>
              {t('economics.impact.explain', { n: formatDe(impactStep) })}
            </p>
            <label className="econ-impact-step">
              {t('economics.impact.step_input')}
              <input
                type="number"
                min={1}
                max={100}
                step={1}
                value={impactDraft}
                onChange={(ev) => {
                  setImpactDraft(ev.target.value);
                  const v = Number(ev.target.value);
                  if (ev.target.value !== '' && v > 0 && v <= 100) {
                    setImpactStep(v);
                    // Sets every step at once, also those typed beside a bar:
                    // the % ones to v %, the others (points, years) scaled
                    // with it from their own step at 10 % (stepsAt).
                    setImpactSteps(stepsAt(v));
                  }
                }}
                onBlur={() => setImpactDraft(String(impactStep))}
              />
              %
            </label>
            {impactChart}
            {/* Under the bars: all of them added up. */}
            {impactTotal && (
              <div className="econ-impact-sum">
                {t('economics.impact.sum')}: <b>{impactTotal}</b>
                <span>{t('economics.impact.sum_note')}</span>
              </div>
            )}
            <div className="econ-impact-legend">
              <span>
                <i style={{ background: isDark ? '#F87171' : '#DC2626' }} />
                {t('economics.impact.worse')}
              </span>
              <span>
                <i style={{ background: isDark ? '#4ADE80' : '#16A34A' }} />
                {t('economics.impact.better')}
              </span>
            </div>
          </div>
        )}
      </div>

      <div className="econ-card">
        <div className="econ-card-title">{t('economics.blocks.size')}</div>
        <div
          style={{
            fontSize: '0.85rem',
            margin: '0.25rem 0 0',
            display: 'flex',
            alignItems: 'center',
            gap: '0.35rem',
          }}
        >
          <span>{sizeExplain}</span>
          <ChartHelpButton
            title={t('economics.blocks.size')}
            inline
            description={
              <>
                {t('economics.size_help', { ref: refName })
                  .split('\n')
                  .map((line) => (
                    <p key={line} {...html(line)} />
                  ))}
              </>
            }
          />
        </div>
        <p style={{ fontSize: '0.75rem', opacity: 0.75, margin: '0.1rem 0 0' }}>
          {t('economics.size_click')}
        </p>
        {sizeChart}
      </div>

      <details className="pa-summary">
        <summary>
          <h5>{t('economics.blocks.summary')}</h5>
          <span className="econ-more-hint">{t('economics.click_to_open')}</span>
        </summary>
        <div>
          {summaries.map((sm) => (
            <p
              key={sm.name}
              style={{
                fontSize: '0.85rem',
                lineHeight: 1.5,
                margin: '0 0 0.5rem',
                paddingLeft: '0.6rem',
                borderLeft: `4px solid ${sm.good ? GREEN : RED}`,
              }}
            >
              <b>{sm.name}:</b> {sm.text}
            </p>
          ))}
        </div>
      </details>
    </Part>
  );
}
