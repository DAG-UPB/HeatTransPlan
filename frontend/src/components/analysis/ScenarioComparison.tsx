/** The saved scenarios side by side, as one table: a click on a column
 *  heading sorts by it (again: the other way, a third time: back to the
 *  saved order), a click on a row loads that scenario (the loaded one is
 *  marked). The economics: each scenario's pump with its own inputs. */

import React, { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useAnalysisStore } from '../../store/analysisStore';
import { useEconomicsList } from '../../hooks/useEconomics';
import { GREEN, RED } from './econConfig';
import { formatDe } from '../../utils/numberFormat';
import './ScenarioComparison.css';

type SortKey =
  | 'name'
  | 'tMin'
  | 'heatSq'
  | 'heatMin'
  | 'coolSq'
  | 'coolMin'
  | 'savKw'
  | 'savPct'
  | 'cop'
  | 'cov'
  | 'capex'
  | 'npv'
  | 'payback'
  | 'saving1'
  | 'pEl'
  | 'pFuel'
  | 'years';

const ScenarioComparison: React.FC = () => {
  const { t } = useTranslation();
  const scenarios = useAnalysisStore((s) => s.scenarios);
  const activeScenarioId = useAnalysisStore((s) => s.activeScenarioId);
  const loadScenario = useAnalysisStore((s) => s.loadScenario);
  const econForm = useAnalysisStore((s) => s.econForm);
  const econRefType = useAnalysisStore((s) => s.econRefType);
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 } | null>(null);

  // Economics of each scenario's pump with its own inputs (prices, funding,
  // …); scenarios saved before they had their own use the current ones.
  const jobs = useMemo(
    () =>
      scenarios.map((sc) => ({
        selected: sc.selectedHPPoints ?? [],
        opt: sc.hpiOptimizationResult,
        form: sc.econForm ?? null,
        refType: sc.econRefType,
      })),
    [scenarios]
  );
  const econ = useEconomicsList(jobs, econForm, econRefType).numbers;

  // One row per scenario with every value the table shows (and sorts by).
  const rows = useMemo(
    () =>
      scenarios.map((sc, idx) => {
        const ec = econ[idx];
        const sq = sc.statusQuoResult;
        const pr = sc.pinchResult;
        const bestHP = sc.hpiResult?.heat_pumps
          ?.filter((hp) => hp.available)
          .sort((a, b) => (b.cop ?? 0) - (a.cop ?? 0))[0];
        const cov =
          bestHP && pr && pr.hot_utility > 0
            ? Math.min(100, ((bestHP.q_sink ?? 0) / pr.hot_utility) * 100)
            : 0;
        return {
          idx,
          sc,
          ec,
          v: {
            name: sc.name,
            tMin: sc.tMin,
            heatSq: sq?.total_current_heating ?? 0,
            heatMin: pr?.hot_utility ?? 0,
            coolSq: sq?.total_current_cooling ?? 0,
            coolMin: pr?.cold_utility ?? 0,
            savKw: sq?.heating_savings_kW ?? 0,
            savPct: sq?.heating_savings_pct ?? 0,
            cop: bestHP?.cop ?? null,
            cov,
            capex: ec ? ec.variants[0].capex : null,
            npv: ec ? ec.results[0].npv : null,
            payback: ec ? (ec.results[0].payback ?? null) : null,
            saving1: ec ? ec.results[0].saving1 : null,
            // The inputs it was computed with (its own, or the current ones).
            pEl: (sc.econForm ?? econForm)?.pEl ?? null,
            pFuel: (sc.econForm ?? econForm)?.pFuel ?? null,
            years: (sc.econForm ?? econForm)?.T ?? null,
          } as Record<SortKey, string | number | null>,
        };
      }),
    [scenarios, econ, econForm]
  );
  const sorted = useMemo(() => {
    if (!sort) return rows;
    const { key, dir } = sort;
    return [...rows].sort((a, b) => {
      const x = a.v[key];
      const y = b.v[key];
      // Empty values (no pump, never pays back) last, whichever way.
      if (x == null || y == null) return x == null ? (y == null ? 0 : 1) : -1;
      return (typeof x === 'string' ? x.localeCompare(String(y)) : x - (y as number)) * dir;
    });
  }, [rows, sort]);

  if (scenarios.length < 2) return null;

  // Ascending, descending, then the saved order again.
  const sortBy = (key: SortKey) =>
    setSort((s) => (!s || s.key !== key ? { key, dir: 1 } : s.dir === 1 ? { key, dir: -1 } : null));
  const head = (
    key: SortKey,
    label: React.ReactNode,
    style: React.CSSProperties,
    rowSpan?: number
  ) => (
    <th
      rowSpan={rowSpan}
      style={style}
      className="sc-sort"
      onClick={() => sortBy(key)}
      aria-sort={sort?.key === key ? (sort.dir === 1 ? 'ascending' : 'descending') : 'none'}
      title={t('scenario_cmp.sort_hint')}
    >
      {label}
      <span className="sc-sort-mark">
        {sort?.key === key ? (sort.dir === 1 ? ' ▲' : ' ▼') : ''}
      </span>
    </th>
  );
  const RED_HEAD = { background: '#fee2e2', color: '#b91c1c' };
  const BLUE_HEAD = { background: '#dbeafe', color: '#1d4ed8' };
  const GREEN_HEAD = { background: '#d1fae5', color: '#047857' };
  const VIOLET_HEAD = { background: '#ede9fe', color: '#6d28d9' };
  const AMBER_HEAD = { background: '#fef3c7', color: '#92400e' };

  return (
    <div className="scenario-comparison">
      <div className="sc-header">
        <h2>{t('scenario_cmp.title')}</h2>
        <p className="sc-subtitle">
          {t('scenario_cmp.table_note')} {t('economics.compare_note')}
        </p>
      </div>
      <div className="scroll-x">
        <table className="pa-table" style={{ width: '100%', minWidth: '800px' }}>
          <thead>
            <tr>
              {head(
                'name',
                t('scenario_cmp.scenario'),
                { textAlign: 'left', background: '#f1f5f9', color: '#334155' },
                2
              )}
              {head('tMin', 'ΔTmin', { background: '#f1f5f9', color: '#334155' }, 2)}
              <th
                colSpan={2}
                style={{ textAlign: 'center', background: '#fecaca', color: '#991b1b' }}
              >
                {t('scenario_cmp.heating')}
              </th>
              <th
                colSpan={2}
                style={{ textAlign: 'center', background: '#bfdbfe', color: '#1e40af' }}
              >
                {t('scenario_cmp.cooling')}
              </th>
              <th
                colSpan={2}
                style={{ textAlign: 'center', background: '#a7f3d0', color: '#065f46' }}
              >
                {t('scenario_cmp.recovery')}
              </th>
              <th
                colSpan={2}
                style={{ textAlign: 'center', background: '#ddd6fe', color: '#5b21b6' }}
              >
                {t('scenario_cmp.hpi')}
              </th>
              <th
                colSpan={7}
                style={{ textAlign: 'center', background: '#fde68a', color: '#78350f' }}
              >
                {t('economics.title')}
              </th>
            </tr>
            <tr>
              {head('heatSq', t('scenario_cmp.status_quo'), RED_HEAD)}
              {head('heatMin', t('scenario_cmp.pinch_min'), RED_HEAD)}
              {head('coolSq', t('scenario_cmp.status_quo'), BLUE_HEAD)}
              {head('coolMin', t('scenario_cmp.pinch_min'), BLUE_HEAD)}
              {head('savKw', t('scenario_cmp.savings_kw'), GREEN_HEAD)}
              {head('savPct', t('scenario_cmp.savings_pct'), GREEN_HEAD)}
              {head('cop', t('scenario_cmp.best_cop'), VIOLET_HEAD)}
              {head('cov', t('scenario_cmp.coverage'), VIOLET_HEAD)}
              {head('capex', <>{t('economics.rows.capex')} (€)</>, AMBER_HEAD)}
              {head('npv', <>{t('economics.rows.npv')} (€)</>, AMBER_HEAD)}
              {head('payback', t('economics.rows.payback'), AMBER_HEAD)}
              {head(
                'saving1',
                <>
                  {t('economics.rows.saving1')} (€/{t('economics.year')})
                </>,
                AMBER_HEAD
              )}
              {head('pEl', t('scenario_cmp.p_el'), AMBER_HEAD)}
              {head('pFuel', t('scenario_cmp.p_fuel'), AMBER_HEAD)}
              {head('years', t('scenario_cmp.years'), AMBER_HEAD)}
            </tr>
          </thead>
          <tbody>
            {sorted.map(({ idx, sc, ec, v }) => {
              const active = sc.id === activeScenarioId;
              const npv = v.npv as number | null;
              const payback = v.payback as number | null;
              return (
                <tr
                  key={sc.id}
                  className={`sc-row${active ? ' active' : ''}`}
                  onClick={() => loadScenario(idx)}
                  title={active ? t('scenario_cmp.selected') : t('scenario_cmp.load_hint')}
                  aria-selected={active}
                >
                  <td style={{ fontWeight: 600 }}>
                    <span className="sc-dot" aria-hidden="true">
                      {active ? '●' : '○'}
                    </span>{' '}
                    {sc.name}{' '}
                    {active && <span className="sc-active">{t('scenario_cmp.active')}</span>}
                  </td>
                  <td style={{ textAlign: 'right' }}>{sc.tMin} K</td>
                  <td style={{ textAlign: 'right' }}>{(v.heatSq as number).toFixed(1)}</td>
                  <td style={{ textAlign: 'right', color: '#dc2626', fontWeight: 600 }}>
                    {(v.heatMin as number).toFixed(1)}
                  </td>
                  <td style={{ textAlign: 'right' }}>{(v.coolSq as number).toFixed(1)}</td>
                  <td style={{ textAlign: 'right', color: '#2563eb', fontWeight: 600 }}>
                    {(v.coolMin as number).toFixed(1)}
                  </td>
                  <td style={{ textAlign: 'right', fontWeight: 600 }}>
                    {(v.savKw as number).toFixed(1)}
                  </td>
                  <td
                    style={{
                      textAlign: 'right',
                      background: '#d1fae5',
                      color: '#059669',
                      fontWeight: 700,
                    }}
                  >
                    {(v.savPct as number).toFixed(1)}%
                  </td>
                  <td style={{ textAlign: 'right' }}>
                    {v.cop != null ? (v.cop as number).toFixed(2) : '—'}
                  </td>
                  <td
                    style={{
                      textAlign: 'right',
                      background: '#ede9fe',
                      color: '#7c3aed',
                      fontWeight: 700,
                    }}
                  >
                    {(v.cov as number).toFixed(1)}%
                  </td>
                  <td style={{ textAlign: 'right' }}>
                    {ec ? formatDe(ec.variants[0].capex) : '—'}
                  </td>
                  <td
                    style={{
                      textAlign: 'right',
                      fontWeight: 700,
                      color: npv == null ? undefined : npv < 0 ? RED : GREEN,
                    }}
                  >
                    {npv == null ? '—' : formatDe(npv)}
                  </td>
                  <td style={{ textAlign: 'right' }}>
                    {!ec
                      ? '—'
                      : payback == null
                        ? t('economics.payback_never_short')
                        : `${formatDe(payback, 1, true, 1)} ${t('economics.years')}`}
                  </td>
                  <td style={{ textAlign: 'right' }}>
                    {ec ? formatDe(ec.results[0].saving1) : '—'}
                  </td>
                  <td style={{ textAlign: 'right' }}>
                    {v.pEl == null ? '—' : formatDe(v.pEl as number, 1, true, 1)}
                  </td>
                  <td style={{ textAlign: 'right' }}>
                    {v.pFuel == null ? '—' : formatDe(v.pFuel as number, 1, true, 1)}
                  </td>
                  <td style={{ textAlign: 'right' }}>
                    {v.years == null ? '—' : formatDe(v.years as number)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
};

export default ScenarioComparison;
