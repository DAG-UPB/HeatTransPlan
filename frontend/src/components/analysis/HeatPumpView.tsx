/** The COP model window. On top, the COP model to try out: a heat pump and
 *  the two temperatures the 2-temperature model reads (source out, sink
 *  out), with its COP next to the 4-temperature model's and Carnot's, and
 *  inputs the training data never had named. Below, the optimization: how
 *  big the search was, its steps, where this point stands on the profiles
 *  and what is calculated there. */

import { X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { rateCopPoint } from '../../api/analysis';
import type {
  CopPointResult,
  Integration,
  OptimizedIntegrationPoint,
  Profile,
  SearchTemp,
} from '../../types/analysis';
import SearchSize from './SearchSize';
import { SINK, SOURCE, indirectSink, indirectSource } from './heatPumpGeometry';
import './CopFormulaModal.css';
import './HeatPumpView.css';

type Temp = 'sourceIn' | 'sourceOut' | 'sinkIn' | 'sinkOut';
type Side = 'source' | 'sink';
const SIDE: Record<Temp, Side> = {
  sourceIn: 'source',
  sourceOut: 'source',
  sinkIn: 'sink',
  sinkOut: 'sink',
};
// The names the optimization request uses (search_temps).
const API: Record<Temp, SearchTemp> = {
  sourceIn: 'source_in',
  sourceOut: 'source_out',
  sinkIn: 'sink_in',
  sinkOut: 'sink_out',
};
const TEMPS: Temp[] = ['sourceIn', 'sourceOut', 'sinkIn', 'sinkOut'];
// The trained models' own column names for the temperatures.
const GERMAN: Record<Temp, string> = {
  sourceIn: 'T_vorlauf_Quelle',
  sourceOut: 'T_rücklauf_Quelle',
  sinkIn: 'T_rücklauf_Senke',
  sinkOut: 'T_Vorlauf_Senke',
};

export interface PumpOption {
  refrigerant: string;
  medium_sink: string;
}

interface Props {
  point: OptimizedIntegrationPoint;
  pinchTemperature: number;
  tMin: number;
  pumps: PumpOption[];
  /** The profiles the optimization searched along (shifted scale, ascending T). */
  sourceProfile: Profile;
  sinkProfile: Profile;
  /** Which temperatures the optimization searches; the rest sit at the pinch. */
  searchTemps: SearchTemp[];
  /** Changes the optimization's search (it re-runs). */
  onSearchTemps: (next: SearchTemp[]) => void;
  /** How the pump is connected: the COP is rated as the optimization does. */
  integration?: Integration;
  /** What a water circuit costs on its side, in K; null = ΔTmin/2. */
  circuitDt?: number | null;
  onClose: () => void;
}

export default function HeatPumpView({
  point,
  pinchTemperature,
  tMin,
  pumps,
  sourceProfile,
  sinkProfile,
  searchTemps,
  onSearchTemps,
  integration,
  circuitDt,
  onClose,
}: Props) {
  const { t } = useTranslation();
  const half = tMin / 2;
  // Where the search stands on each profile (shifted scale): a searched
  // temperature follows its side, a fixed one keeps its own value, which starts
  // at the pinch.
  const startGrid = { source: point.T_source, sink: point.T_sink };
  // The inlets start where the optimization put them (toward the pinch, at
  // most the data's largest spread); the point carries them on the model's
  // scale, so they are moved back to the shifted one here.
  const modelOffset = (side: Side) => {
    if (!integration) return 0;
    const extra = circuitDt ?? half;
    if (side === 'source') return half - (indirectSource(integration) ? extra : 0);
    return -(half - (indirectSink(integration) ? extra : 0));
  };
  const startFixed: Record<Temp, number> = {
    sourceIn:
      point.T_vorlauf_quelle != null
        ? point.T_vorlauf_quelle - modelOffset('source')
        : pinchTemperature,
    sourceOut: pinchTemperature,
    sinkIn:
      point.T_ruecklauf_senke != null
        ? point.T_ruecklauf_senke - modelOffset('sink')
        : pinchTemperature,
    sinkOut: pinchTemperature,
  };
  const [grid, setGrid] = useState<Record<Side, number>>(startGrid);
  const [fixed, setFixed] = useState(startFixed);
  // The text of the field being typed in, so "6" on the way to "66" stays put.
  const [editing, setEditing] = useState<{ k: Temp; raw: string } | null>(null);
  const searched = (k: Temp) => searchTemps.includes(API[k]);
  // What is shown and typed is what the model reads: the process (real)
  // temperature, T* + ΔTmin/2 on the source and T* − ΔTmin/2 on the sink,
  // except on a side with a water circuit, which stays at T*. The state and
  // the request keep the shifted scale; the backend moves it the same way.
  const shown = (k: Temp) => modelOffset(SIDE[k]);
  const value = (k: Temp) => (searched(k) ? grid[SIDE[k]] : fixed[k]);
  const display = (k: Temp) => value(k) + shown(k);
  const temps: Record<Temp, number> = {
    sourceIn: value('sourceIn'),
    sourceOut: value('sourceOut'),
    sinkIn: value('sinkIn'),
    sinkOut: value('sinkOut'),
  };

  // The pump shown: the selected one when it is a real machine (the trained
  // models need one), otherwise the first real one in the results.
  const startPump = point.theoretical
    ? pumps[0]
    : (pumps.find(
        (p) => p.refrigerant === point.refrigerant && p.medium_sink === point.medium_sink
      ) ?? pumps[0]);
  const [pump, setPump] = useState<PumpOption | undefined>(startPump);
  const [result, setResult] = useState<CopPointResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const { sourceIn, sourceOut, sinkIn, sinkOut } = temps;
  useEffect(() => {
    if (!pump) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      rateCopPoint({
        refrigerant: pump.refrigerant,
        medium_sink: pump.medium_sink,
        T_source_in: sourceIn,
        T_source_out: sourceOut,
        T_sink_in: sinkIn,
        T_sink_out: sinkOut,
        delta_t_min: tMin,
        integration,
        circuit_dt: circuitDt ?? undefined,
        // The backend reads demand and waste heat off the profiles and
        // balances them at its COP, as the optimization does.
        source_profile: sourceProfile,
        sink_profile: sinkProfile,
        T_source_profile: grid.source,
        T_sink_profile: grid.sink,
        q_sink_default: point.Q_demand,
      })
        .then((r) => !cancelled && (setResult(r), setError(null)))
        .catch(() => !cancelled && setError(t('hp_view.error')));
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [
    pump,
    sourceIn,
    sourceOut,
    sinkIn,
    sinkOut,
    tMin,
    t,
    sourceProfile,
    sinkProfile,
    grid.source,
    grid.sink,
    point.Q_demand,
    integration,
    circuitDt,
  ]);

  const reset = () => {
    setGrid(startGrid);
    setFixed(startFixed);
    setEditing(null);
    setPump(startPump);
  };
  const edit = (k: Temp, raw: string) => {
    setEditing({ k, raw });
    const typed = parseFloat(raw.replace(',', '.'));
    if (!Number.isFinite(typed)) return;
    const v = typed - shown(k);
    if (searched(k)) setGrid((g) => ({ ...g, [SIDE[k]]: v }));
    else setFixed((f) => ({ ...f, [k]: v }));
  };
  const toggle = (k: Temp) =>
    onSearchTemps(searched(k) ? searchTemps.filter((s) => s !== API[k]) : [...searchTemps, API[k]]);

  // Only what the 2-temperature model reads: source out and sink out ranges.
  const rangeChecks = result?.checks.filter((c) => c.code.endsWith('_range')) ?? [];
  const cop = result?.cop_2t;
  // The optimization's own steps: the demand above the sink position off the
  // sink profile, the waste heat down to the source position off the source
  // profile, and whether the COP makes them meet.
  // Read off the profiles by the backend with the COP. Until its first answer
  // the view stands on the optimization's own point, which lies on both.
  const atPoint = grid.source === point.T_source && grid.sink === point.T_sink;
  const qSink = result ? (result.q_sink ?? null) : atPoint ? point.Q_demand : null;
  const qAvailable = result ? (result.q_available ?? null) : atPoint ? point.Q_source : null;
  const bal = cop != null ? (result?.balance ?? null) : null;
  const pEl = bal ? bal.p_el : null;
  const kw = (v: number | null) => (v === null ? '–' : `${v.toFixed(1)} kW`);
  const range = (p: Profile) => [Math.min(...p.T), Math.max(...p.T)] as const;
  type Slider = { side: Side; color: string; r: readonly [number, number] };
  const sliders = (
    [
      { side: 'source', color: SOURCE, r: range(sourceProfile) },
      { side: 'sink', color: SINK, r: range(sinkProfile) },
    ] as Slider[]
  ).filter((s) => Number.isFinite(s.r[0]) && s.r[1] > s.r[0]);

  const field = (k: Temp, color: string) => (
    <div className="hpv-temp" style={{ color }}>
      <div className="hpv-name">
        T<sub>{t(`hp_view.sub.${k}`)}</sub>
        <label
          className={`hpv-badge ${searched(k) ? 'hpv-searched' : ''}`}
          title={t('hp_view.toggle_hint')}
        >
          <input
            type="checkbox"
            checked={searched(k)}
            onChange={() => toggle(k)}
            aria-label={t('hp_view.search_this', { name: `T ${t(`hp_view.sub.${k}`)}` })}
          />
          {searched(k) ? t('hp_view.searched') : t('hp_view.fixed')}
        </label>
      </div>
      <div className="hpv-german">{GERMAN[k]}</div>
      <label className="hpv-value">
        <input
          type="text"
          inputMode="decimal"
          value={editing?.k === k ? editing.raw : display(k).toFixed(1)}
          onChange={(e) => edit(k, e.target.value)}
          onBlur={() => setEditing(null)}
          style={{ color }}
          aria-label={t(`hp_view.name.${k}`)}
        />
        °C
      </label>
    </div>
  );
  // The same pump rated every way the optimization can: the trained models
  // and the Carnot reference.
  const predictions: Array<{ key: string; value: number | null | undefined; main?: boolean }> = [
    { key: 'cop_2t', value: result?.cop_2t, main: true },
    { key: 'cop_4t', value: result?.cop_4t },
    { key: 'carnot_50', value: result?.carnot_50 },
    { key: 'carnot_ideal', value: result?.carnot_ideal },
  ];
  return (
    <div className="cf-backdrop" role="presentation" onClick={onClose}>
      <div
        className="cf-modal hpv-modal"
        role="dialog"
        aria-modal="true"
        aria-label={t('hp_view.title')}
        onClick={(e) => e.stopPropagation()}
      >
        <header className="cf-header">
          <h3>{t('hp_view.title')}</h3>
          <button className="cf-close" onClick={onClose} aria-label={t('cop_modal.close')}>
            <X size={16} />
          </button>
        </header>

        <div className="cf-body">
          {/* The COP model to try out. */}
          <section className="hpv-test" aria-label={t('hp_view.test_title')}>
            <h4>{t('hp_view.test_title')}</h4>
            <p className="cf-muted hpv-test-intro">
              {t(integration ? 'hp_view.scale_model' : 'hp_view.scale', { half: half.toFixed(1) })}
            </p>
            <div className="hpv-test-row">
              <label className="hpv-test-pump">
                <span>{t('hp_view.pump')}</span>
                <select
                  value={pump ? `${pump.refrigerant}|${pump.medium_sink}` : ''}
                  onChange={(e) => {
                    const [refrigerant, medium_sink] = e.target.value.split('|');
                    setPump({ refrigerant, medium_sink });
                  }}
                >
                  {pumps.map((p) => (
                    <option
                      key={`${p.refrigerant}|${p.medium_sink}`}
                      value={`${p.refrigerant}|${p.medium_sink}`}
                    >
                      {p.refrigerant} · {p.medium_sink}
                    </option>
                  ))}
                </select>
              </label>
              {field('sourceOut', SOURCE)}
              {field('sinkOut', SINK)}
            </div>
            <div className="hpv-predictions">
              {predictions.map(({ key, value, main }) => (
                <div key={key} className={`hpv-pred ${main ? 'hpv-pred-main' : ''}`}>
                  <span className="hpv-pred-value">{value != null ? value.toFixed(2) : '–'}</span>
                  <span className="hpv-pred-name">{t(`hp_view.pred.${key}`)}</span>
                </div>
              ))}
            </div>
            {error && <p className="hpv-warn">{error}</p>}
            {rangeChecks.length > 0 && (
              <ul className="hpv-warn">
                {rangeChecks.map((c) => (
                  <li key={c.code}>
                    {t(`hp_view.check.${c.code}`, {
                      value: c.value?.toFixed(1),
                      min: c.min?.toFixed(0),
                      max: c.max?.toFixed(0),
                    })}
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* The optimization: how big, how it works, and this point in it. */}
          <section className="hpv-opt" aria-label={t('hp_view.opt_title')}>
            <h4>{t('hp_view.opt_title')}</h4>
            <SearchSize />
            <ol className="hpv-algo">
              {(['grid', 'inlets', 'cop', 'balance', 'best'] as const).map((k) => (
                <li key={k}>
                  <b>{t(`hp_view.algo.${k}_title`)}</b> {t(`hp_view.algo.${k}`)}
                </li>
              ))}
            </ol>
          </section>

          <div className="hpv-calc-row">
            <section className="hpv-search">
              <h4>{t('hp_view.search_title')}</h4>
              {sliders.map(({ side, color, r }) => {
                const follow = TEMPS.filter((k) => SIDE[k] === side && searched(k));
                return (
                  <label key={side} className="hpv-slider" style={{ color }}>
                    <span>
                      {t(`hp_view.search_${side}`)} {grid[side].toFixed(1)} °C
                    </span>
                    <input
                      type="range"
                      min={r[0]}
                      max={r[1]}
                      step={0.1}
                      value={Math.min(r[1], Math.max(r[0], grid[side]))}
                      onChange={(e) => {
                        setEditing(null);
                        setGrid((g) => ({ ...g, [side]: parseFloat(e.target.value) }));
                      }}
                      style={{ accentColor: color }}
                    />
                    <span className="cf-muted">
                      {r[0].toFixed(1)} – {r[1].toFixed(1)} °C {t('hp_view.along_profile')} ·{' '}
                      {follow.length
                        ? t('hp_view.follows', {
                            names: follow.map((k) => `T ${t(`hp_view.sub.${k}`)}`).join(', '),
                          })
                        : t('hp_view.follows_none')}
                    </span>
                  </label>
                );
              })}
            </section>

            <section className="hpv-calc">
              <h4>{t('hp_view.calc_title')}</h4>
              <ol>
                <li>
                  {t('hp_view.step_qsink', { t: grid.sink.toFixed(1) })} <b>{kw(qSink)}</b>
                </li>
                <li>
                  {t('hp_view.step_cop', { name: t('hp_view.case_2t') })}{' '}
                  <b>{cop != null ? cop.toFixed(2) : '–'}</b>
                </li>
                <li>
                  {t('hp_view.step_needed')} <code>Q_sink · (COP − 1) / COP</code> ={' '}
                  <b>{kw(bal ? bal.needed : null)}</b>
                </li>
                <li>
                  {t('hp_view.step_available', { t: grid.source.toFixed(1) })}{' '}
                  <b>{kw(qAvailable)}</b>
                </li>
                <li>
                  {t('hp_view.step_pel')} <code>Q_sink / COP</code> = <b>{kw(pEl)}</b>
                </li>
              </ol>
              {bal && (
                <p className={`hpv-verdict hpv-${bal.state}`}>
                  {t(`hp_view.state.${bal.state}`, {
                    gap: Math.abs(bal.gap).toFixed(1),
                    possible: bal.q_sink_possible.toFixed(1),
                  })}
                </p>
              )}
            </section>
          </div>

          <p className="cf-muted hpv-note">{t('hp_view.optimization_note')}</p>
        </div>

        <footer className="cf-footer">
          <button className="cf-btn" onClick={reset}>
            {t('hp_view.reset')}
          </button>
          <span className="cf-spacer" />
          <button className="cf-btn cf-btn-primary" onClick={onClose}>
            {t('hp_view.close')}
          </button>
        </footer>
      </div>
    </div>
  );
}
