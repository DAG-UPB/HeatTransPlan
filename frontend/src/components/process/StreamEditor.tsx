import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { getStreamInfo } from '../../utils/streamUtils';
import { CP_WATER, HFG, saturationPressure } from '../../utils/steam';
import type { Stream, StreamType } from '../../types/stream';
import './StreamEditor.css';

interface Props {
  id?: string;
  stream: Stream;
  onChange: (updated: Stream) => void;
  onDelete: () => void;
}

const ALL_VARS = [
  'Tin',
  'Tout',
  'ṁ',
  'cp',
  'CP',
  'Water Content In',
  'Water Content Out',
  'Density',
  'Pressure',
];

const DEFAULT_VARS: Record<StreamType, string[]> = {
  product: ['Tin', 'Tout', 'ṁ', 'cp'],
  // The minimum for steam: by its pressure the app finds T_s and the heat of
  // vaporisation; Tin (feed water) makes it a demand. For waste heat Tin is
  // switched off and Tout (condensate) on.
  steam: ['Pressure', 'ṁ', 'Tin'],
  water: ['Tin', 'Tout', 'ṁ', 'cp'],
  air: ['Tin', 'ṁ', 'Water Content In', 'Water Content Out'],
  thermal_oil: ['Tin', 'Tout', 'ṁ', 'cp'],
};

const STREAM_TYPES: StreamType[] = ['product', 'steam', 'air', 'water', 'thermal_oil'];

const UNIT_OPTIONS: Record<string, string[]> = {
  Tin: ['°C', '°F', 'K'],
  Tout: ['°C', '°F', 'K'],
  ṁ: ['kg/s', 'kg/min', 'kg/h', 't/min', 't/h', 't/d'],
  cp: ['kJ/(kg·K)', 'J/(kg·K)'],
  CP: ['kW/K', 'W/K'],
  Density: ['kg/m³', 'g/cm³'],
  'Water Content In': ['%', 'g/kg', 'kg/kg'],
  'Water Content Out': ['%', 'g/kg', 'kg/kg'],
  // bar ü (gauge) first, as plants state it; plain bar is absolute.
  Pressure: ['bar ü', 'bar a', 'bar', 'Pa', 'atm'],
};

// The variables as written in thermodynamics; the key stays the stored name.
// c_p and C_P look alike, so each also says what it is on hover.
const SYMBOL: Record<string, ReactNode> = {
  Tin: (
    <>
      T<sub>in</sub>
    </>
  ),
  Tout: (
    <>
      T<sub>out</sub>
    </>
  ),
  // Plain letters: lower-case cp (specific, kJ/(kg·K)), upper-case CP
  // (ṁ·cp, kW/K); the hover says which is which.
  cp: 'cp',
  CP: 'CP',
};

export default function StreamEditor({ id, stream, onChange, onDelete }: Props) {
  const { t } = useTranslation();
  const varLabel = (v: string) => SYMBOL[v] ?? t(`stream.vars.${v}`, v);
  const varHelp = (v: string) => t(`stream.var_help.${v}`, { defaultValue: '' }) || undefined;

  const update = (partial: Partial<Stream>) => {
    onChange({ ...stream, ...partial });
  };

  const handleTypeChange = (type: StreamType) => {
    update({
      type,
      display_vars: DEFAULT_VARS[type],
    });
  };

  const toggleVar = (varName: string) => {
    const current = [...displayVars];
    const idx = current.indexOf(varName);
    if (idx >= 0) {
      current.splice(idx, 1);
    } else {
      current.push(varName);
    }
    update({ display_vars: current });
  };

  const updateValue = (key: string, value: string) => {
    const sv = { ...(stream.stream_values || {}) };
    sv[key] = value;
    update({ stream_values: sv });
  };

  const updateUnit = (key: string, unit: string) => {
    const su = { ...(stream.stream_units || {}) };
    su[key] = unit;
    update({ stream_units: su });
  };

  const getStreamValue = (key: string): string => {
    if (stream.stream_values && stream.stream_values[key] !== undefined) {
      return stream.stream_values[key] as string;
    }
    // fallback 1: properties/values mapping
    if (stream.properties && stream.values) {
      const propEntry = Object.entries(stream.properties).find(([, v]) => v === key);
      if (propEntry) {
        const valKey = propEntry[0].replace('prop', 'val');
        if ((stream.values as Record<string, string>)[valKey] !== undefined) {
          return (stream.values as Record<string, string>)[valKey];
        }
      }
    }
    // fallback 2: direct legacy fields
    const s = stream as any;
    if (key === 'Tin' && s.temp_in !== undefined) return String(s.temp_in);
    if (key === 'Tout' && s.temp_out !== undefined) return String(s.temp_out);
    if (key === 'ṁ' && s.mdot !== undefined) return String(s.mdot);
    if (key === 'cp' && s.cp !== undefined) return String(s.cp);

    return '';
  };

  // The fields shown: as chosen; never chosen, the type's defaults plus every
  // field that holds a value, so a stream entered another way (e.g. steam
  // with T in, T out and cp from before steam took its pressure) shows all
  // of its data.
  const displayVars = stream.display_vars?.length
    ? stream.display_vars
    : ALL_VARS.filter(
        (v) =>
          (DEFAULT_VARS[stream.type] || DEFAULT_VARS.product).includes(v) ||
          getStreamValue(v).trim() !== ''
      );

  return (
    <div className="se-card" id={id}>
      {/* Header row */}
      <div className="se-header">
        <input
          type="text"
          className="se-name"
          value={stream.name}
          onChange={(e) => update({ name: e.target.value })}
          placeholder={t('stream.name_placeholder')}
        />
        <select
          className="se-type"
          value={stream.type}
          onChange={(e) => handleTypeChange(e.target.value as StreamType)}
        >
          {STREAM_TYPES.map((typeKey) => (
            <option key={typeKey} value={typeKey}>
              {t(`stream.types.${typeKey}`)}
            </option>
          ))}
        </select>
        <button className="btn btn-sm" onClick={onDelete} title={t('stream.delete_stream')}>
          ✕
        </button>
      </div>

      {/* Made by a standard process model: which one, so it can be traced. */}
      {stream.source_model && (
        <div
          className="se-source-model"
          title={Object.entries(stream.source_model.inputs)
            .map(([k, v]) => `${k} = ${v}`)
            .join('\n')}
        >
          <div>
            {t('process_model.from_model', {
              name: stream.source_model.name,
              version: stream.source_model.version,
              stream: stream.source_model.stream,
            })}
          </div>
          {Object.keys(stream.source_model.assumed ?? {}).length > 0 && (
            <div className="se-pfa-assumed">
              <b>{t('stream.pfa_assumed')}</b>{' '}
              {Object.entries(stream.source_model.assumed ?? {})
                .map(([k, v]) => `${k}: ${v}`)
                .join(' · ')}
            </div>
          )}
        </div>
      )}

      {/* Describes a source reported to the Plattform für Abwärme: which, what
          the PfA says and what was assumed on top. */}
      {stream.source_pfa && (
        <div className="se-source-model se-source-pfa">
          <div>
            {t('stream.from_pfa', {
              company: stream.source_pfa.company,
              town: stream.source_pfa.town,
              source: stream.source_pfa.source,
            })}
          </div>
          <div>
            <b>{t('stream.pfa_reported')}</b>{' '}
            {Object.entries(stream.source_pfa.reported)
              .map(([k, v]) => `${k} ${v}`)
              .join(' · ')}
          </div>
          {Object.keys(stream.source_pfa.assumed).length > 0 && (
            <div className="se-pfa-assumed">
              <b>{t('stream.pfa_assumed')}</b>{' '}
              {Object.entries(stream.source_pfa.assumed)
                .map(([k, v]) => `${k}: ${v}`)
                .join(' · ')}
            </div>
          )}
        </div>
      )}

      {/* Variable selector */}
      <div className="se-var-selector">
        {ALL_VARS.map((v) => {
          const isSelected = displayVars.includes(v);
          return (
            <button
              key={v}
              className={`se-var-pill ${isSelected ? 'active' : ''}`}
              onClick={() => toggleVar(v)}
              title={varHelp(v)}
            >
              {varLabel(v)}
            </button>
          );
        })}
      </div>

      {/* Value inputs */}
      <div className="se-values">
        {displayVars.map((v) => {
          const hasUnits = UNIT_OPTIONS[v] !== undefined;
          const currentUnit = stream.stream_units?.[v] || (hasUnits ? UNIT_OPTIONS[v][0] : '');

          return (
            <div key={v} className="se-value-field">
              <div className="se-label-row">
                <label title={varHelp(v)}>{varLabel(v)}</label>
                {hasUnits && (
                  <select
                    className="se-unit-select"
                    value={currentUnit}
                    onChange={(e) => updateUnit(v, e.target.value)}
                  >
                    {UNIT_OPTIONS[v].map((u) => (
                      <option key={u} value={u}>
                        {u}
                      </option>
                    ))}
                  </select>
                )}
              </div>
              <input
                type="text"
                value={getStreamValue(v)}
                onChange={(e) => updateValue(v, e.target.value)}
                placeholder="—"
              />
            </div>
          );
        })}
      </div>

      {/* Steam by its pressure: what the app makes of it. */}
      {stream.type === 'steam' && <SteamNote stream={stream} />}
    </div>
  );
}

/** The steam table the app reads: per 10 °C the saturation pressure and the
 *  heat of vaporisation; the two rows around this stream's T_s marked. */
function SteamTable({ tSat }: { tSat: number | null }) {
  const { t } = useTranslation();
  const f = (v: number, d: number) =>
    v.toLocaleString(undefined, { minimumFractionDigits: d, maximumFractionDigits: d });
  return (
    <div className="se-steam-table">
      <table>
        <thead>
          <tr>
            <th>T_s [°C]</th>
            <th>p [bar a]</th>
            <th>p [bar ü]</th>
            <th>r [kJ/kg]</th>
          </tr>
        </thead>
        <tbody>
          {HFG.map((r, i) => {
            const T = i * 10;
            const p = saturationPressure(T) ?? 0;
            const near = tSat !== null && Math.abs(T - tSat) < 10;
            return (
              <tr key={T} className={near ? 'near' : ''}>
                <td>{T}</td>
                <td>{f(p, p < 1 ? 4 : 3)}</td>
                <td>{p > 1.01325 ? f(p - 1.01325, 3) : '–'}</td>
                <td>{f(r, 1)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p>{t('stream.steam.table_note')}</p>
    </div>
  );
}

function SteamNote({ stream }: { stream: Stream }) {
  const { t } = useTranslation();
  const info = getStreamInfo(stream);
  const [showTable, setShowTable] = useState(false);
  const f = (v: number, d = 1) => v.toLocaleString(undefined, { maximumFractionDigits: d });
  const tableButton = (
    <button type="button" className="se-steam-btn" onClick={() => setShowTable(!showTable)}>
      {t(showTable ? 'stream.steam.hide_table' : 'stream.steam.show_table')}
    </button>
  );
  if (!info.steam)
    return (
      <div className="se-steam-note">
        {/* Complete without a pressure (T in, T out, cp): read as before. */}
        {t(info.Q !== null ? 'stream.steam.without_pressure' : 'stream.steam.need')} {tableButton}
        {showTable && <SteamTable tSat={null} />}
      </div>
    );
  const { tSat, hFg, pAbs, segments } = info.steam;
  const hot = segments[0].part === 'condensing';
  const water = hot ? segments[segments.length - 1].tout : segments[0].tin;
  const mdot = info.mdot ?? 0;
  const cpw = info.cp ?? CP_WATER;
  const pIn = stream.stream_values?.Pressure;
  const pUnit = stream.stream_units?.Pressure || 'bar ü';
  // The table rows: what goes in, the formula with the numbers, the result.
  const lo = Math.floor(tSat / 10) * 10;
  const rows: [string, string, string][] = [
    [
      t('stream.steam.row_p'),
      pUnit === 'bar ü' ? `${pIn} bar ü + 1,01325` : `${pIn} ${pUnit}`,
      `${f(pAbs, 3)} bar a`,
    ],
    [t('stream.steam.row_tsat'), 'IAPWS-IF97', `${f(tSat, 2)} °C`],
    [
      t('stream.steam.row_r'),
      t('stream.steam.row_r_how', { lo, hi: lo + 10 }),
      `${f(hFg, 1)} kJ/kg`,
    ],
    [t('stream.steam.row_m'), '', `${f(mdot, 3)} kg/s`],
    ...segments.map((g): [string, string, string] => {
      const q = g.CP * Math.abs(g.tout - g.tin);
      const latent = g.part === 'condensing' || g.part === 'evaporating';
      return [
        `${t(`stream.steam.part_${g.part}`)} (${f(g.tin)} → ${f(g.tout)} °C)`,
        latent
          ? `ṁ · r = ${f(mdot, 3)} · ${f(hFg, 1)}`
          : `ṁ · cp · ΔT = ${f(mdot, 3)} · ${f(cpw, 2)} · ${f(Math.abs(g.tout - g.tin))}`,
        `${f(q)} kW`,
      ];
    }),
    [t('stream.steam.row_sum'), '', `${f(info.Q ?? 0)} kW`],
  ];
  return (
    <div className="se-steam-note">
      {t(hot ? 'stream.steam.hot' : 'stream.steam.cold', {
        p: f(pAbs, 2),
        t: f(tSat),
        r: f(hFg, 0),
        w: f(water),
        q: f(info.Q ?? 0),
      })}{' '}
      {tableButton}
      {showTable && <SteamTable tSat={tSat} />}
      <details className="se-steam-calc">
        <summary>{t('stream.steam.show_calc')}</summary>
        <table>
          <tbody>
            {rows.map(([a, b, c]) => (
              <tr key={a}>
                <td>
                  {a}
                  {b && <small>{b}</small>}
                </td>
                <td>{c}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p>{t('stream.steam.calc_note')}</p>
      </details>
    </div>
  );
}
