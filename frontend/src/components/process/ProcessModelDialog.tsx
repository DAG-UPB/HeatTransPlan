/** Streams from a standard process model: pick a model (pasteurization,
 *  drying, autoclaving, ...), see its P&ID, enter its parameters, and the
 *  model gives the energy demand and the process streams (T in / out, CP, Q)
 *  to add to the subprocess. The models and their equations are in the
 *  repository folder process_models/ (manuscript references in the form). */

import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import {
  listProcessModels,
  processModelPid,
  processModelPidParts,
  type PidParts,
  runProcessModel,
  type ProcessModelInfo,
  type ProcessModelInput,
  type ProcessModelRun,
} from '../../api/processModels';
import type { Stream } from '../../types/stream';
import PidDrawing from './PidDrawing';
import './ProcessModelDialog.css';

interface Props {
  onClose: () => void;
  /** The streams to add to the subprocess. */
  onAdd: (streams: Stream[]) => void;
}

type Values = Record<string, string>;

const fmt = (v: unknown, digits = 2) =>
  typeof v === 'number'
    ? v.toLocaleString(undefined, { maximumFractionDigits: digits })
    : String(v ?? '–');

/** The form's start: a required input at its example; an optional one empty
 *  when the model has a default or works it out (shown as the placeholder),
 *  otherwise at its example too (e.g. one of two inputs the model needs). So
 *  "Calculate" works on a model's own example straight away. */
function startValues(m: ProcessModelInfo): Values {
  const out: Values = {};
  for (const i of m.inputs) {
    const useExample = i.required || (i.default === null && !i.derived);
    out[i.key] = useExample && i.example !== null ? String(i.example) : '';
  }
  return out;
}

type Inputs = Record<string, number | string | null>;

/** The form's values as the model takes them: empty → null (default or
 *  derived), numbers with a comma or point. */
function toInputs(m: ProcessModelInfo, values: Values): Inputs {
  const inputs: Inputs = {};
  for (const i of m.inputs) {
    const v = values[i.key]?.trim() ?? '';
    inputs[i.key] = v === '' ? null : i.kind === 'float' ? Number(v.replace(',', '.')) : v;
  }
  return inputs;
}

export default function ProcessModelDialog({ onClose, onAdd }: Props) {
  const { t } = useTranslation();
  const [models, setModels] = useState<ProcessModelInfo[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [key, setKey] = useState<string | null>(null);
  const [values, setValues] = useState<Values>({});
  // The P&ID drawn here from its parts; the stored picture (pid) only if
  // drawing fails before there is one.
  const [drawing, setDrawing] = useState<PidParts | null>(null);
  const [pid, setPid] = useState<string | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  // An input being changed right in the drawing: which, and where (relative
  // to the drawing's box).
  const pidBox = useRef<HTMLDivElement>(null);
  const [editing, setEditing] = useState<{
    key: string;
    left: number;
    top: number;
    width: number;
    height: number;
  } | null>(null);
  // The inputs the P&ID is drawn with: the form's start values, then those
  // of each calculation. If drawing fails, the stored drawing is shown.
  const [pidInputs, setPidInputs] = useState<Inputs | null>(null);
  const [run, setRun] = useState<ProcessModelRun | null>(null);
  const [running, setRunning] = useState(false);
  const [picked, setPicked] = useState<boolean[]>([]);

  useEffect(() => {
    listProcessModels()
      .then((m) => {
        setModels(m);
        if (m.length) choose(m[0]);
      })
      .catch(() => setError(t('process_model.load_failed')));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', esc);
    return () => document.removeEventListener('keydown', esc);
  }, [onClose]);

  // The P&ID with the form's values: drawn anew for each set of inputs; the
  // last drawing stays until the next is there, and stays when the model
  // refuses the values.
  useEffect(() => {
    if (!key || !pidInputs) return;
    let live = true;
    processModelPidParts(key, pidInputs)
      .then((d) => live && setDrawing(d))
      .catch(() => {
        if (!live || drawingKey.current === key) return;
        // Nothing drawn for this model yet: the stored picture instead.
        processModelPid(key)
          .then((u) => (live ? setPid(u) : URL.revokeObjectURL(u)))
          .catch(() => undefined);
      });
    return () => {
      live = false;
    };
  }, [key, pidInputs]);
  // Which model the drawing shown belongs to.
  const drawingKey = useRef<string | null>(null);
  useEffect(() => {
    if (drawing) drawingKey.current = key;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drawing]);
  // The stored picture's object URL is freed when it is replaced.
  useEffect(() => () => void (pid && URL.revokeObjectURL(pid)), [pid]);
  // A click on the drawing opens it large in a new tab.
  const openLarge = () => {
    const svg = svgRef.current?.outerHTML;
    if (!svg) return;
    const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
    window.open(url, '_blank', 'noopener');
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  };

  const model = models?.find((m) => m.key === key) ?? null;

  // The P&ID follows the form while typing: redrawn half a second after the
  // last change. Values the model refuses keep the last drawing.
  useEffect(() => {
    if (!model) return;
    const id = setTimeout(() => setPidInputs(toInputs(model, values)), 500);
    return () => clearTimeout(id);
  }, [model, values]);
  // The processes a model covers, in the page's language (the package has
  // them in English).
  // Batch models: the streams are averages of a profile that changes in time.
  const batchNote = model ? t(`process_model.batch_note.${model.key}`, { defaultValue: '' }) : '';
  const examplesOf = (m: ProcessModelInfo) =>
    t(`process_model.examples.${m.key}`, { defaultValue: (m.examples ?? []).join(', ') });
  function choose(m: ProcessModelInfo) {
    if (m.key !== key) {
      setDrawing(null);
      setPid(null);
      drawingKey.current = null;
    }
    const start = startValues(m);
    setPidInputs(toInputs(m, start));
    setKey(m.key);
    setValues(start);
    setRun(null);
    setError(null);
  }

  // Models grouped as in the manuscript's Fig. 1: process type, then category.
  const groups = useMemo(() => {
    const g = new Map<string, ProcessModelInfo[]>();
    for (const m of models ?? []) g.set(m.process_type, [...(g.get(m.process_type) ?? []), m]);
    return [...g.entries()];
  }, [models]);

  const calculate = async () => {
    if (!model) return;
    setRunning(true);
    setError(null);
    const inputs = toInputs(model, values);
    try {
      const r = await runProcessModel(model.key, inputs);
      setRun(r);
      setPicked(r.streams.map(() => true));
      setPidInputs(inputs);
    } catch (e: unknown) {
      const detail = (e as { response?: { data?: { detail?: string } } }).response?.data?.detail;
      setError(detail || t('process_model.run_failed'));
      setRun(null);
    } finally {
      setRunning(false);
    }
  };

  const add = () => {
    if (!run || !model) return;
    const given: Record<string, string> = {};
    for (const i of model.inputs) if (values[i.key]?.trim()) given[i.key] = values[i.key].trim();
    onAdd(
      run.streams
        .filter((_, k) => picked[k])
        .map((s) => ({
          name: `${run.name}: ${s.stream}`,
          type: 'product',
          display_vars: ['Tin', 'Tout', 'CP'],
          stream_values: {
            Tin: String(s.T_supply_degC),
            Tout: String(s.T_target_degC),
            CP: String(s.CP_kW_per_K),
          },
          stream_units: { Tin: '°C', Tout: '°C', CP: 'kW/K' },
          source_model: {
            key: run.key,
            name: run.name,
            version: run.version,
            stream: s.stream,
            inputs: given,
          },
        }))
    );
    onClose();
  };

  const field = (i: ProcessModelInput) => (
    <label key={i.key} className="pm-field" title={[i.ref, i.note].filter(Boolean).join(' · ')}>
      <span className="pm-field-label">
        {i.label}
        {i.symbol && <small> {i.symbol}</small>}
      </span>
      {i.kind === 'choice' ? (
        <select
          value={values[i.key] ?? ''}
          onChange={(e) => setValues({ ...values, [i.key]: e.target.value })}
        >
          {!i.required && (
            <option value="">
              {t('process_model.default_is', { v: String(i.default ?? '') })}
            </option>
          )}
          {i.choices.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
      ) : (
        <input
          inputMode="decimal"
          value={values[i.key] ?? ''}
          placeholder={
            i.required
              ? ''
              : i.default !== null
                ? t('process_model.default_is', { v: String(i.default) })
                : t('process_model.derived')
          }
          onChange={(e) => setValues({ ...values, [i.key]: e.target.value })}
        />
      )}
      <span className="pm-unit">{i.unit === '-' ? '' : i.unit.replace('degC', '°C')}</span>
    </label>
  );

  return createPortal(
    <div className="pm-backdrop" onClick={onClose}>
      <div
        className="pm-modal"
        role="dialog"
        aria-label={t('process_model.title')}
        onClick={(e) => e.stopPropagation()}
      >
        <header className="pm-header">
          <strong>{t('process_model.title')}</strong>
          <button className="pm-close" onClick={onClose} aria-label={t('process_model.close')}>
            <X size={18} />
          </button>
        </header>
        <div className="pm-body">
          <nav className="pm-list">
            {models === null && !error && <span className="spinner" />}
            {groups.map(([type, ms]) => (
              <div key={type} className="pm-group">
                <div className="pm-group-title">{type}</div>
                {ms.map((m) => (
                  <button
                    key={m.key}
                    type="button"
                    className={m.key === key ? 'active' : ''}
                    onClick={() => choose(m)}
                  >
                    {m.name}
                    <small className="pm-examples">{examplesOf(m)}</small>
                  </button>
                ))}
              </div>
            ))}
          </nav>
          {model && (
            <section className="pm-main">
              <div className="pm-title">
                <strong>{model.name}</strong>
                <span>
                  {t('process_model.examples_label')}: {examplesOf(model)}
                </span>
              </div>
              <div className="pm-meta">
                {model.category} · {t('process_model.refs')}: {model.manuscript_refs} · v
                {model.version}
              </div>
              {batchNote && <p className="pm-batch-note">{batchNote}</p>}
              {drawing ? (
                <>
                  <div className="pm-pid" ref={pidBox}>
                    <PidDrawing
                      ref={svgRef}
                      drawing={drawing}
                      label={t('process_model.pid_alt', { name: model.name })}
                      editable={new Set(model.inputs.map((i) => i.key))}
                      hint={(k) => {
                        const i = model.inputs.find((x) => x.key === k);
                        return i ? `${i.label}${i.unit ? ` (${i.unit})` : ''}` : k;
                      }}
                      onEdit={(k, at) => {
                        const box = pidBox.current?.getBoundingClientRect();
                        if (!box) return;
                        setEditing({
                          key: k,
                          left: at.left - box.left,
                          top: at.top - box.top,
                          width: at.width,
                          height: at.height,
                        });
                      }}
                    />
                    <button
                      type="button"
                      className="pm-pid-open"
                      onClick={openLarge}
                      title={t('process_model.pid_open')}
                      aria-label={t('process_model.pid_open')}
                    >
                      ⤢
                    </button>
                    {editing && (
                      <PidValueEditor
                        input={model.inputs.find((i) => i.key === editing.key)!}
                        value={values[editing.key] ?? ''}
                        at={editing}
                        onDone={(v) => {
                          if (v !== null) setValues((old) => ({ ...old, [editing.key]: v }));
                          setEditing(null);
                        }}
                      />
                    )}
                  </div>
                  <div className="pm-pid-note">{t('process_model.pid_live')}</div>
                </>
              ) : (
                pid && (
                  <a href={pid} target="_blank" rel="noopener noreferrer" className="pm-pid">
                    <img src={pid} alt={t('process_model.pid_alt', { name: model.name })} />
                  </a>
                )
              )}
              <div className="pm-section">{t('process_model.required')}</div>
              <div className="pm-form">{model.inputs.filter((i) => i.required).map(field)}</div>
              <details className="pm-optional">
                <summary>{t('process_model.optional')}</summary>
                <div className="pm-form">{model.inputs.filter((i) => !i.required).map(field)}</div>
              </details>
              <div className="pm-actions">
                <button className="btn btn-primary" onClick={calculate} disabled={running}>
                  {running ? t('process_model.running') : t('process_model.calculate')}
                </button>
              </div>
              {error && <div className="pm-error">{error}</div>}
              {run && (
                <>
                  {run.warnings.map((w) => (
                    <div key={w} className="pm-warning">
                      {w}
                    </div>
                  ))}
                  <div className="pm-section">{t('process_model.energy')}</div>
                  <table className="pm-table">
                    <tbody>
                      {run.summary.map((r, k) => (
                        <tr key={k}>
                          <td>{String(r['Quantity'] ?? '')}</td>
                          <td className="pm-num">{fmt(r['Value'])}</td>
                          <td>{String(r['Unit'] ?? '')}</td>
                          <td className="pm-ref">{String(r['Manuscript ref.'] ?? '')}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  <div className="pm-section">{t('process_model.streams')}</div>
                  {batchNote && <p className="pm-batch-note">{batchNote}</p>}
                  <table className="pm-table">
                    <thead>
                      <tr>
                        <th />
                        <th>{t('process_model.stream')}</th>
                        <th>{t('process_model.kind')}</th>
                        <th className="pm-num">{t('stream_selector.col_tin')}</th>
                        <th className="pm-num">{t('stream_selector.col_tout')}</th>
                        <th className="pm-num">CP [kW/K]</th>
                        <th className="pm-num">{t('stream_selector.col_Q')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {run.streams.map((s, k) => (
                        <tr key={k}>
                          <td>
                            <input
                              type="checkbox"
                              checked={picked[k] ?? false}
                              onChange={() => setPicked(picked.map((p, j) => (j === k ? !p : p)))}
                            />
                          </td>
                          <td>{s.stream}</td>
                          <td className={s.type === 'hot' ? 'pm-hot' : 'pm-cold'}>
                            {t(`process_model.${s.type}`)}
                          </td>
                          <td className="pm-num">{fmt(s.T_supply_degC, 1)}</td>
                          <td className="pm-num">{fmt(s.T_target_degC, 1)}</td>
                          <td className="pm-num">{fmt(s.CP_kW_per_K, 3)}</td>
                          <td className="pm-num">{fmt(s.Q_kW, 1)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  <div className="pm-actions">
                    <span className="pm-note">{t('process_model.medium_note')}</span>
                    <button
                      className="btn btn-primary"
                      onClick={add}
                      disabled={!picked.some(Boolean)}
                    >
                      {t('process_model.add', { n: picked.filter(Boolean).length })}
                    </button>
                  </div>
                </>
              )}
            </section>
          )}
          {error && !model && <div className="pm-error">{error}</div>}
        </div>
      </div>
    </div>,
    document.body
  );
}

/** The small field over a number in the drawing: Enter or leaving it keeps
 *  the value (the form and the drawing follow), Esc drops it. */
function PidValueEditor({
  input,
  value,
  at,
  onDone,
}: {
  input: ProcessModelInput;
  value: string;
  at: { left: number; top: number; width: number; height: number };
  onDone: (value: string | null) => void;
}) {
  const [v, setV] = useState(value);
  const done = useRef(false);
  const finish = (x: string | null) => {
    if (done.current) return;
    done.current = true;
    onDone(x);
  };
  const style = {
    left: at.left - 4,
    top: at.top + at.height / 2,
    minWidth: Math.max(90, at.width + 16),
  };
  return (
    <span className="pm-pid-editor" style={style}>
      {input.kind === 'choice' ? (
        <select
          autoFocus
          value={v}
          onChange={(e) => finish(e.target.value)}
          onBlur={() => finish(null)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.stopPropagation(); // only the field, not the dialog
              finish(null);
            }
          }}
        >
          {input.choices.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
      ) : (
        <input
          autoFocus
          inputMode="decimal"
          value={v}
          aria-label={input.label}
          onFocus={(e) => e.target.select()}
          onChange={(e) => setV(e.target.value)}
          onBlur={() => finish(v)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') finish(v);
            if (e.key === 'Escape') {
              e.stopPropagation(); // only the field, not the dialog
              finish(null);
            }
          }}
        />
      )}
      {input.unit && <small>{input.unit}</small>}
    </span>
  );
}
