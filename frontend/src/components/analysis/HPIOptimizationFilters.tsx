/** The optimization panel's filters, small, under the heat pump drawing: the
 *  four list filters (refrigerant type, refrigerant, compressors, sink
 *  medium), select or clear the listed pumps, where the COP comes from (own
 *  formula, own trained model) and which points the chart shows. */

import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import type { CopFormulaSpec, CopModel } from '../../types/analysis';
import type { CustomCopModelSpec } from '../../types/copTraining';
import { formatDe } from '../../utils/numberFormat';
import ChartHelpButton from '../ui/ChartHelpButton';

/** The list filters: what the table and the chart show. */
export interface ListFilters {
  options: {
    mediumSinks: string[];
    refrigerantTypes: string[];
    refrigerants: string[];
    hpLevels: string[];
  };
  mediumSink: string;
  onMediumSink: (v: string) => void;
  refrigerantType: string;
  onRefrigerantType: (v: string) => void;
  refrigerants: string[];
  onToggleRefrigerant: (v: string) => void;
  hpLevels: string[];
  onToggleHpLevel: (v: string) => void;
}

interface Props {
  isDark: boolean;
  lists: ListFilters;
  onSelectAll: () => void;
  onClear: () => void;
  theoreticalCount: number;
  showTheoretical: boolean;
  onShowTheoretical: (v: boolean) => void;
  sourceLimitedCount: number;
  showSourceLimited: boolean;
  onShowSourceLimited: (v: boolean) => void;
  demandLimitedCount: number;
  showDemandLimited: boolean;
  onShowDemandLimited: (v: boolean) => void;
  feasibleCount: number;
  shownCount: number;
  copFormula: CopFormulaSpec | null;
  onOpenFormula: () => void;
  /** The trained model that rates the real heat pumps. */
  copModel: CopModel;
  onCopModel: (m: CopModel) => void;
  // COP training module; off when the server does not run it.
  trainingAvailable: boolean;
  customModel: CustomCopModelSpec | null;
  onOpenTraining: () => void;
  onToggleCustomModel: (enabled: boolean) => void;
}

/** A dropdown of checkboxes; nothing ticked means all. Closes on a click
 *  anywhere outside it. */
function MultiSelect({
  className,
  label,
  values,
  selected,
  onToggle,
  isDark,
  selectStyle,
  labelStyle,
}: {
  label: string;
  values: string[];
  selected: string[];
  onToggle: (v: string) => void;
  isDark: boolean;
  selectStyle: CSSProperties;
  labelStyle: CSSProperties;
  className?: string;
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (ref.current && !ref.current.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  return (
    <div ref={ref} className={className} style={{ position: 'relative' }}>
      <label style={labelStyle}>{label}</label>
      <div
        style={{
          ...selectStyle,
          cursor: 'pointer',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          width: '100%',
        }}
        onClick={() => setOpen(!open)}
      >
        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {selected.length === 0 ? t('optimization.panel.filters.all') : selected.join(', ')}
        </span>
        <span style={{ fontSize: '0.8em', marginLeft: '8px' }}>▼</span>
      </div>
      {open && (
        <div
          style={{
            position: 'absolute',
            top: '100%',
            left: 0,
            marginTop: '4px',
            background: isDark ? '#1E293B' : '#FFF',
            border: `1px solid ${isDark ? '#475569' : '#CBD5E1'}`,
            borderRadius: '4px',
            zIndex: 10,
            width: '100%',
            padding: '0.5rem',
            boxShadow: '0 4px 6px -1px rgba(0, 0, 0, 0.1)',
            maxHeight: '200px',
            overflowY: 'auto',
          }}
        >
          {values.map((v) => (
            <label
              key={v}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.5rem',
                padding: '0.25rem 0',
                cursor: 'pointer',
                color: isDark ? '#F8FAFC' : '#0F172A',
              }}
            >
              <input type="checkbox" checked={selected.includes(v)} onChange={() => onToggle(v)} />
              {v}
            </label>
          ))}
        </div>
      )}
    </div>
  );
}

/** A single option checkbox with its count and a line of explanation. */
function Toggle({
  checked,
  onChange,
  label,
  count,
  desc,
  isDark,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
  count: number;
  desc: string;
  isDark: boolean;
}) {
  return (
    <label
      style={{
        marginTop: '0.5rem',
        display: 'flex',
        alignItems: 'flex-start',
        gap: '0.4rem',
        fontSize: '0.8rem',
        color: isDark ? '#94A3B8' : '#64748B',
        cursor: 'pointer',
      }}
    >
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        style={{ marginTop: '0.15rem' }}
      />
      <span>
        {label} ({count})
        <br />
        <span style={{ fontSize: '0.75rem' }}>{desc}</span>
      </span>
    </label>
  );
}

/** What a custom COP formula may use, with worked examples. */
function CopFormulaHelp() {
  const { t } = useTranslation();
  return (
    <>
      <p>
        {t('optimization.desc_opt_panel_c1')} <strong>{t('optimization.desc_opt_panel_c2')}</strong>
        {t('optimization.desc_opt_panel_c3')}
      </p>
      <p>{t('optimization.desc_opt_panel_c4')}</p>
      <ul style={{ margin: '4px 0 8px 16px', padding: 0 }}>
        <li>
          <code>T_source</code>, <code>T_sink</code>
          {t('optimization.desc_opt_panel_c5')}
        </li>
        <li>
          <code>T_lift</code>
          {t('optimization.desc_opt_panel_c6')}
        </li>
        <li>
          <code>carnot</code>
          {t('optimization.desc_opt_panel_c7')}
        </li>
      </ul>
      <p>
        {t('optimization.desc_opt_panel_c8')} <code>0.5 * (T_sink + 273.15) / T_lift</code>
        {t('optimization.desc_opt_panel_c9')}
        <code>0.5 * carnot</code>
        {t('optimization.desc_opt_panel_c10')}
      </p>
      <p>
        {t('optimization.desc_opt_panel_c11')}
        <strong>{t('optimization.desc_opt_panel_c12')}</strong>
        {t('optimization.desc_opt_panel_c13')}{' '}
        <code>
          (0.5 * (T_sink + 273.15) / T_lift) if T_sink &lt;= 100 else (0.4 * (T_sink + 273.15) /
          T_lift)
        </code>
        {t('optimization.desc_opt_panel_c14')}
      </p>
      <p>
        {t('optimization.desc_opt_panel_c15')}
        <strong>{t('optimization.desc_opt_panel_c16')}</strong>
        {t('optimization.desc_opt_panel_c17')}
      </p>
    </>
  );
}

export default function HPIOptimizationFilters(p: Props) {
  const { t } = useTranslation();
  const { isDark } = p;
  // The 2-temperature model is hidden: a project still set to it moves to 4.
  const { copModel, onCopModel } = p;
  useEffect(() => {
    if (copModel === '2t') onCopModel('4t');
  }, [copModel, onCopModel]);

  const selectStyle: CSSProperties = {
    padding: '1px 4px',
    borderRadius: '4px',
    border: `1px solid ${isDark ? '#475569' : '#CBD5E1'}`,
    background: isDark ? '#1E293B' : '#FFF',
    color: isDark ? '#F8FAFC' : '#0F172A',
    fontSize: '0.75rem',
    minHeight: '24px',
    width: '100%',
  };
  const single = (
    label: string,
    value: string,
    onChange: (v: string) => void,
    values: string[],
    name: (v: string) => string = (v) => v
  ) => (
    <div className="pa-opt-list">
      <label style={labelStyle}>{label}</label>
      <select value={value} onChange={(e) => onChange(e.target.value)} style={selectStyle}>
        <option value="All">{t('optimization.panel.filters.all')}</option>
        {values.map((m) => (
          <option key={m} value={m}>
            {name(m)}
          </option>
        ))}
      </select>
    </div>
  );
  const labelStyle = {
    fontSize: '0.85rem',
    color: isDark ? '#94A3B8' : '#64748B',
    display: 'block',
    marginBottom: '0.25rem',
    fontWeight: 500,
  };

  const button = (label: string, onClick: () => void, bg: string) => (
    <button
      onClick={onClick}
      style={{
        padding: '0.2rem 0.6rem',
        background: bg,
        color: '#FFF',
        border: 'none',
        borderRadius: '4px',
        cursor: 'pointer',
        fontWeight: 600,
        fontSize: '0.75rem',
        whiteSpace: 'nowrap',
      }}
    >
      {label}
    </button>
  );

  return (
    <div
      className="pa-opt-filters pa-opt-filters-row"
      style={{
        gap: '0.4rem 0.75rem',
        background: isDark ? '#0F172A' : '#F8FAFC',
        padding: '0.5rem 0.75rem',
        borderRadius: '8px',
        border: `1px solid ${isDark ? '#334155' : '#E2E8F0'}`,
      }}
    >
      {single(
        t('optimization.panel.filters.refrigerant_type'),
        p.lists.refrigerantType,
        p.lists.onRefrigerantType,
        p.lists.options.refrigerantTypes,
        (m) => t(`optimization.refrigerant_types.${m}`, { defaultValue: m })
      )}
      <MultiSelect
        className="pa-opt-list"
        label={t('optimization.panel.filters.refrigerant')}
        values={p.lists.options.refrigerants}
        selected={p.lists.refrigerants}
        onToggle={p.lists.onToggleRefrigerant}
        isDark={isDark}
        selectStyle={selectStyle}
        labelStyle={labelStyle}
      />
      <MultiSelect
        className="pa-opt-list"
        label={t('optimization.panel.filters.hp_stages')}
        values={p.lists.options.hpLevels}
        selected={p.lists.hpLevels}
        onToggle={p.lists.onToggleHpLevel}
        isDark={isDark}
        selectStyle={selectStyle}
        labelStyle={labelStyle}
      />
      {single(
        t('optimization.panel.filters.medium_sink'),
        p.lists.mediumSink,
        p.lists.onMediumSink,
        p.lists.options.mediumSinks
      )}
      {/* The counts only as a tooltip; the COP source sits in their place. */}
      <div
        className="pa-opt-filter-actions"
        title={`${t('optimization.panel.filters.feasible')} ${p.feasibleCount} · ${t(
          'optimization.panel.filters.shown'
        )} ${p.shownCount}`}
      >
        {button(
          t('optimization.panel.filters.select_all'),
          p.onSelectAll,
          isDark ? '#3B82F6' : '#2563EB'
        )}
        {button(t('optimization.panel.filters.clear'), p.onClear, isDark ? '#EF4444' : '#DC2626')}
      </div>
      {/* Second line: the COP source, then the further options. */}
      <div className="pa-opt-break" />
      <div className="cf-cop-row">
        <div className="cf-trigger-block">
          <div className="cf-trigger-head">
            <label style={labelStyle}>{t('optimization.panel.filters.cop_source')}</label>
            <ChartHelpButton
              inline
              title={t('optimization.title_custom_cop_formula')}
              description={<CopFormulaHelp />}
            />
          </div>
          {/* Both ways to bring your own COP, side by side; the line under a
            name appears once one is in use. */}
          <div className="cf-trigger-row">
            {/* The trained model for the real heat pumps: 4 temperatures
                (standard) or only the two outlets. */}
            <div
              className="cf-model-switch"
              role="radiogroup"
              aria-label={t('optimization.panel.filters.cop_model')}
              title={t('optimization.panel.filters.cop_model_hint')}
            >
              {/* Only the 4-temperature model; the 2-temperature one is
                  hidden (to be switched off), a project still set to it
                  moves to 4 (effect above). */}
              {(['4t'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  role="radio"
                  aria-checked={p.copModel === m}
                  className={p.copModel === m ? 'active' : ''}
                  onClick={() => p.onCopModel(m)}
                >
                  {t(`optimization.panel.filters.cop_model_${m}`)}
                </button>
              ))}
            </div>
            <button
              className={`cf-trigger ${p.copFormula ? 'active' : ''}`}
              onClick={p.onOpenFormula}
              title={t('optimization.panel.filters.custom_cop_desc')}
            >
              ƒ {p.copFormula ? p.copFormula.name : t('optimization.panel.filters.custom_cop_btn')}
              {p.copFormula && <span className="cf-trigger-sub">{p.copFormula.expression}</span>}
            </button>
            {p.trainingAvailable && (
              <button
                className={`cf-trigger ${p.customModel?.enabled ? 'active' : ''}`}
                onClick={p.onOpenTraining}
                title={t('optimization.train.desc')}
              >
                {p.customModel ? p.customModel.name : t('optimization.train.btn')}
                {p.customModel && (
                  <span className="cf-trigger-sub">
                    R² {formatDe(p.customModel.metrics.r2 ?? NaN, 3)} · MAE{' '}
                    {formatDe(p.customModel.metrics.mae ?? NaN, 3)}
                  </span>
                )}
              </button>
            )}
          </div>
          {p.trainingAvailable && p.customModel && (
            <label className="cf-trigger-toggle">
              <input
                type="checkbox"
                checked={p.customModel.enabled}
                onChange={(e) => p.onToggleCustomModel(e.target.checked)}
              />
              {t('optimization.train.use')}
            </label>
          )}
        </div>
      </div>
      <details>
        <summary style={{ ...labelStyle, cursor: 'pointer' }}>
          {t('optimization.panel.filters.more_options')}
        </summary>
        {/* Which points the chart shows: rarely changed, so kept here. */}
        <div
          className="pa-opt-toggles"
          style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', marginTop: '0.75rem' }}
        >
          {p.theoreticalCount > 0 && (
            <Toggle
              checked={p.showTheoretical}
              onChange={p.onShowTheoretical}
              label={t('optimization.panel.filters.show_theoretical')}
              count={p.theoreticalCount}
              desc={t('optimization.panel.filters.show_theoretical_desc')}
              isDark={isDark}
            />
          )}
          {p.sourceLimitedCount > 0 && (
            <Toggle
              checked={p.showSourceLimited}
              onChange={p.onShowSourceLimited}
              label={t('optimization.panel.filters.source_limited')}
              count={p.sourceLimitedCount}
              desc={t('optimization.panel.filters.source_limited_desc')}
              isDark={isDark}
            />
          )}
          {p.demandLimitedCount > 0 && (
            <Toggle
              checked={p.showDemandLimited}
              onChange={p.onShowDemandLimited}
              label={t('optimization.panel.filters.demand_limited')}
              count={p.demandLimitedCount}
              desc={t('optimization.panel.filters.demand_limited_desc')}
              isDark={isDark}
            />
          )}
        </div>
      </details>
    </div>
  );
}
