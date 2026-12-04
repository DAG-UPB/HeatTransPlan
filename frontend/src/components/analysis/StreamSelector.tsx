/** StreamSelector — the streams as a table (process, subprocess, stream,
 *  medium, Tin, Tout, CP, Q) with a small filter button in every header. */

import { useEffect, useCallback, useMemo, useRef, useState, type ReactNode } from 'react';
import { Filter } from 'lucide-react';
import { useProjectStore } from '../../store/projectStore';
import { useAnalysisStore } from '../../store/analysisStore';
import { getStreamInfo } from '../../utils/streamUtils';
import { orphanProcesses } from '../../utils/processIndex';
import type { Stream } from '../../types/stream';
import ChartHelpButton from '../ui/ChartHelpButton';
import { useTranslation } from 'react-i18next';
import { shiftedRange, usePinchLink } from '../../store/pinchLinkStore';

type NumKey = 'tin' | 'tout' | 'CP' | 'Q';
type ListKey = 'proc' | 'sub' | 'medium';
type Range = [number | null, number | null];
interface Filters {
  proc: string[] | null;
  sub: string[] | null;
  medium: string[] | null;
  name: string;
  tin: Range;
  tout: Range;
  CP: Range;
  Q: Range;
}
const NO_FILTERS: Filters = {
  proc: null,
  sub: null,
  medium: null,
  name: '',
  tin: [null, null],
  tout: [null, null],
  CP: [null, null],
  Q: [null, null],
};
const NUM_COLS: { key: NumKey; digits: number }[] = [
  { key: 'tin', digits: 1 },
  { key: 'tout', digits: 1 },
  { key: 'CP', digits: 2 },
  { key: 'Q', digits: 1 },
];

interface Row {
  key: string;
  proc: string;
  sub: string;
  pi: number;
  name: string;
  medium: string;
  hot: boolean;
  dir: 'Hot' | 'Cold' | null;
  tin: number | null;
  tout: number | null;
  CP: number | null;
  Q: number | null;
}

const fmt = (v: number | null, digits: number) =>
  v === null ? '–' : v.toLocaleString(undefined, { maximumFractionDigits: digits });

/** applyOnClose: when the table goes away (the side panel closes), changes
 *  not yet applied are applied. */
export default function StreamSelector({ applyOnClose = false }: { applyOnClose?: boolean }) {
  const { t } = useTranslation();
  const processes = useProjectStore((s) => s.state.processes);
  const groupsRaw = useProjectStore((s) => s.state.proc_groups);
  const groupNamesRaw = useProjectStore((s) => s.state.proc_group_names);
  const selectedStreams = useAnalysisStore((s) => s.selectedStreams);
  const setSelectedStreams = useAnalysisStore((s) => s.setSelectedStreams);
  // Ticks are collected here and only go to the analysis on "Übernehmen":
  // every change reruns pinch, heat pump and economics, so a few clicks in a
  // row should not each start that.
  const [draft, setDraft] = useState<Record<string, boolean> | null>(null);
  const sel = draft ?? selectedStreams;
  const draftRef = useRef(draft);
  draftRef.current = draft;
  useEffect(
    () => () => {
      if (applyOnClose && draftRef.current) setSelectedStreams(draftRef.current);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );
  // Linked with the pinch charts: hovering a stream marks it on the curves,
  // hovering a temperature on the curves marks the streams running through it.
  const half = useAnalysisStore((s) => (s.pinchResult?.T_min ?? 0) / 2);
  const hoverT = usePinchLink((s) => s.hoverT);
  const setStream = usePinchLink((s) => s.setStream);
  const [filters, setFilters] = useState<Filters>(NO_FILTERS);
  const [open, setOpen] = useState<string | null>(null);

  // Initialize any streams that haven't been seen yet as "selected" by default
  useEffect(() => {
    const keysToEnable: string[] = [];
    processes.forEach((proc, pi) => {
      (proc.streams ?? []).forEach((_s: Stream, si: number) => {
        const key = `stream_${pi}_${si}`;
        if (selectedStreams[key] === undefined) keysToEnable.push(key);
      });
    });
    if (keysToEnable.length > 0) {
      const next = { ...selectedStreams };
      keysToEnable.forEach((k) => (next[k] = true));
      useAnalysisStore.setState({ selectedStreams: next });
    }
  }, [processes, selectedStreams]);

  // A click outside the open filter closes it.
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (!(e.target as HTMLElement).closest('.pa-filter-pop, .pa-filter-btn')) setOpen(null);
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open]);

  const handleToggle = useCallback(
    (key: string) => setDraft({ ...sel, [key]: !(sel[key] ?? true) }),
    [sel]
  );

  // One row per stream, in the order of the processes (the groups on the
  // map) and their subprocesses; subprocesses no group claims come last.
  const rows = useMemo(() => {
    const groups = groupsRaw ?? [];
    const groupNames = groupNamesRaw ?? [];
    const out: Row[] = [];
    const add = (procName: string, indices: number[]) =>
      indices.forEach((pi) => {
        const proc = processes[pi];
        if (!proc) return;
        const sub = proc.name || `${t('stream_selector.subprocess')} ${pi + 1}`;
        (proc.streams ?? []).forEach((stream: Stream, si: number) => {
          const info = getStreamInfo(stream);
          const hot = info.tin !== null && info.tout !== null && info.tin > info.tout;
          out.push({
            key: `stream_${pi}_${si}`,
            proc: procName,
            sub,
            pi,
            name: stream.name || `${t('stream_selector.stream')} ${si + 1}`,
            medium: t(`stream.types.${stream.type ?? 'water'}`),
            hot,
            dir: info.type?.includes('Hot') ? 'Hot' : info.type?.includes('Cold') ? 'Cold' : null,
            tin: info.tin,
            tout: info.tout,
            CP: info.CP,
            Q: info.Q,
          });
        });
      });
    groups.forEach((g, gi) =>
      add(groupNames[gi] || `${t('stream_selector.process')} ${gi + 1}`, g)
    );
    add(t('stream_selector.no_process'), orphanProcesses(processes, groups));
    return out;
  }, [processes, groupsRaw, groupNamesRaw, t]);

  // Every stream stays in the table; the header tools only tick and untick.
  const shown = rows;
  // The streams a column's criteria pick: a value of a list column, a name
  // containing the text, a number inside the range (a stream without one is
  // never picked by a range).
  const picked = (k: keyof Filters): Row[] => {
    if (k === 'name') {
      const q = filters.name.trim().toLowerCase();
      return q ? rows.filter((r) => r.name.toLowerCase().includes(q)) : [];
    }
    if (k === 'proc' || k === 'sub' || k === 'medium') return [];
    const [lo, hi] = filters[k];
    if (lo === null && hi === null) return [];
    return rows.filter(
      (r) => r[k] !== null && (lo === null || r[k]! >= lo) && (hi === null || r[k]! <= hi)
    );
  };
  const isOn = (r: Row) => sel[r.key] ?? true;
  // Tick (true), untick (false), or tick only these and untick the rest.
  const apply = (rs: Row[], mode: boolean | 'only') => {
    const next = { ...sel };
    if (mode === 'only') rows.forEach((r) => (next[r.key] = false));
    rs.forEach((r) => (next[r.key] = mode === 'only' ? true : mode));
    setDraft(next);
  };

  if (!processes.length) {
    return <div className="pa-info-box">{t('analysis.messages.no_processes')}</div>;
  }

  const values = (k: ListKey) => [...new Set(rows.map((r) => r[k]))];
  const nOn = rows.filter(isOn).length;
  const pending = draft
    ? rows.filter((r) => (draft[r.key] ?? true) !== (selectedStreams[r.key] ?? true)).length
    : 0;
  const applyDraft = () => {
    if (draft) setSelectedStreams(draft);
    setDraft(null);
  };

  // A header: the label and a small filter button; the filter opens below.
  const head = (k: keyof Filters, label: string, pop: ReactNode, cls = '') => (
    <th key={k} className={cls}>
      <span className="pa-th">
        {label}
        <button
          type="button"
          className={`pa-filter-btn${open === k ? ' on' : ''}`}
          title={t('stream_selector.filter')}
          onClick={() => setOpen(open === k ? null : k)}
        >
          <Filter size={10} />
        </button>
      </span>
      {open === k && <div className="pa-filter-pop">{pop}</div>}
    </th>
  );
  // A tick box per value: on when all its streams are ticked, half when
  // some are; a click ticks or unticks all of them.
  const tri = (rs: Row[]) => {
    const n = rs.filter(isOn).length;
    return { on: n === rs.length && n > 0, mixed: n > 0 && n < rs.length };
  };
  const box = (rs: Row[], label: string, key: string, cls?: string) => {
    const { on, mixed } = tri(rs);
    return (
      <label key={key} className={cls}>
        <input
          type="checkbox"
          checked={on}
          ref={(el) => {
            if (el) el.indeterminate = mixed;
          }}
          onChange={() => apply(rs, !on)}
        />
        {label}
        <span className="pa-filter-count">{rs.length}</span>
      </label>
    );
  };
  const listPop = (k: ListKey) => (
    <>
      {box(rows, t('stream_selector.filter_all'), '__all', 'pa-filter-all')}
      {values(k).map((v) =>
        box(
          rows.filter((r) => r[k] === v),
          v,
          v
        )
      )}
    </>
  );
  // Criteria, then: tick those, untick those, or tick only those.
  const actions = (k: keyof Filters) => {
    const rs = picked(k);
    return (
      <div className="pa-filter-actions">
        <span className="pa-filter-count">{t('stream_selector.matches', { n: rs.length })}</span>
        <button type="button" disabled={!rs.length} onClick={() => apply(rs, true)}>
          {t('stream_selector.tick')}
        </button>
        <button type="button" disabled={!rs.length} onClick={() => apply(rs, false)}>
          {t('stream_selector.untick')}
        </button>
        <button type="button" disabled={!rs.length} onClick={() => apply(rs, 'only')}>
          {t('stream_selector.only')}
        </button>
      </div>
    );
  };
  const numPop = (k: NumKey) => (
    <div className="pa-filter-range">
      {(['≥', '≤'] as const).map((sign, i) => (
        <label key={sign}>
          {sign}
          <input
            type="number"
            value={filters[k][i] ?? ''}
            onChange={(e) => {
              const r: Range = [...filters[k]];
              r[i] = e.target.value === '' ? null : Number(e.target.value);
              setFilters({ ...filters, [k]: r });
            }}
          />
        </label>
      ))}
      {actions(k)}
    </div>
  );

  // Rowspans over the rows shown: a process cell spans its streams, a
  // subprocess cell its own.
  const span = (i: number, same: (a: Row, b: Row) => boolean) => {
    if (i > 0 && same(shown[i - 1], shown[i])) return 0;
    let n = 1;
    while (i + n < shown.length && same(shown[i], shown[i + n])) n++;
    return n;
  };
  const sameProc = (a: Row, b: Row) => a.proc === b.proc;
  const sameSub = (a: Row, b: Row) => a.proc === b.proc && a.pi === b.pi;
  const all = tri(rows);

  return (
    <div className="pa-panel">
      <h4 className="pa-panel-title pa-stream-title">
        <span style={{ display: 'flex', alignItems: 'center' }}>
          {t('stream_selector.title')}
          <ChartHelpButton
            inline
            title={t('stream_selector.title')}
            description={t('stream_selector.help_desc')}
          />
        </span>
        <span className="pa-filter-clear">
          {t('stream_selector.n_selected', { n: nOn, total: rows.length })}
        </span>
      </h4>
      {pending > 0 && (
        <div className="pa-apply-bar">
          <span>{t('stream_selector.pending', { count: pending })}</span>
          <button type="button" className="pa-apply" onClick={applyDraft}>
            {t('stream_selector.apply')}
          </button>
          <button type="button" className="pa-discard" onClick={() => setDraft(null)}>
            {t('stream_selector.discard')}
          </button>
        </div>
      )}

      <table className="pa-stream-table">
        <thead>
          <tr>
            {head('proc', t('stream_selector.col_process'), listPop('proc'), 'pa-col-proc')}
            {head('sub', t('stream_selector.col_sub'), listPop('sub'), 'pa-col-sub')}
            {head(
              'name',
              t('stream_selector.col_stream'),
              <>
                <input
                  autoFocus
                  className="pa-filter-text"
                  value={filters.name}
                  placeholder={t('stream_selector.filter_name')}
                  onChange={(e) => setFilters({ ...filters, name: e.target.value })}
                />
                {actions('name')}
              </>
            )}
            {head('medium', t('stream_selector.col_medium'), listPop('medium'))}
            {NUM_COLS.map(({ key }) =>
              head(key, t(`stream_selector.col_${key}`), numPop(key), 'pa-col-num pa-keep-case')
            )}
          </tr>
        </thead>
        <tbody>
          {shown.length > 0 && (
            <tr className="pa-stream-all">
              <td colSpan={2} />
              <td colSpan={6}>
                <label>
                  <input
                    type="checkbox"
                    checked={all.on}
                    ref={(el) => {
                      if (el) el.indeterminate = all.mixed;
                    }}
                    onChange={() => apply(rows, !all.on)}
                  />{' '}
                  {t('stream_selector.all')}
                </label>
              </td>
            </tr>
          )}
          {shown.map((r, i) => {
            const checked = sel[r.key] ?? true;
            const complete = checked && r.tin !== null && r.tout !== null;
            const range = complete
              ? shiftedRange({ tin: r.tin!, tout: r.tout!, hot: r.hot }, half)
              : null;
            const active =
              hoverT !== null && range !== null && hoverT >= range[0] && hoverT <= range[1];
            const procSpan = span(i, sameProc);
            const subSpan = span(i, sameSub);
            return (
              <tr
                key={r.key}
                className={`pa-stream-item ${r.hot ? 'pa-stream-hot' : 'pa-stream-cold'}${active ? (r.hot ? ' pa-stream-hot-active' : ' pa-stream-cold-active') : ''}${procSpan ? ' pa-stream-first' : ''}`}
                onMouseEnter={() =>
                  complete &&
                  setStream({ name: r.name, tin: r.tin!, tout: r.tout!, Q: r.Q ?? 0, hot: r.hot })
                }
                onMouseLeave={() => setStream(null)}
                onClick={() => handleToggle(r.key)}
              >
                {procSpan > 0 && (
                  <td className="pa-stream-proc" rowSpan={procSpan} title={r.proc}>
                    {r.proc}
                  </td>
                )}
                {subSpan > 0 && (
                  <td className="pa-stream-sub" rowSpan={subSpan} title={r.sub}>
                    {r.sub}
                  </td>
                )}
                <td className="pa-stream-name" title={r.name}>
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => handleToggle(r.key)}
                    onClick={(e) => e.stopPropagation()}
                  />{' '}
                  {r.name}
                  {r.dir && (
                    <span className={`pa-dot ${r.dir === 'Hot' ? 'pa-dot-hot' : 'pa-dot-cold'}`} />
                  )}
                </td>
                <td>
                  {/* The medium decides the connection (direct or circuit). */}
                  <span className="pa-stream-medium">{r.medium}</span>
                </td>
                {NUM_COLS.map(({ key, digits }) => (
                  <td key={key} className="pa-col-num">
                    {fmt(r[key], digits)}
                  </td>
                ))}
              </tr>
            );
          })}
          {shown.length === 0 && (
            <tr>
              <td colSpan={8} className="pa-muted">
                {t('stream_selector.none_shown')}
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}
