/** What an AI connected through a live session can do on the page. Each
 *  command does what a button, slider or field on the page does, through the
 *  same store actions. Components register the commands only they can run
 *  (the report, the site plan on the map) while they are on screen. */

import { useEffect, useRef } from 'react';
import { create } from 'zustand';
import i18n from '../i18n';
import { useAnalysisStore } from '../store/analysisStore';
import { useProjectStore } from '../store/projectStore';
import { loadProject } from '../store/loadProject';
import { useUIStore } from '../store/uiStore';
import { FORM_KEYS, REF_TYPES, type RefType } from '../components/analysis/econConfig';
import { loadEconDefaults } from '../api/analysis';
import { distanceCsv, projectCsv } from '../utils/csvExport';
import type { CopFormulaSpec, OptimizedIntegrationPoint, ProfileMode } from '../types/analysis';
import type { ProjectState } from '../types/project';
import type { CustomCopModelSpec } from '../types/copTraining';
import { buildView } from './view';

export type Args = Record<string, unknown>;
export type Handler = (args: Args) => unknown | Promise<unknown>;

const registered = new Map<string, Handler>();

/** Thrown for a command the page cannot run as asked; the AI gets the message. */
export class CommandError extends Error {}

const num = (args: Args, key: string): number => {
  const v = Number(args[key]);
  if (!Number.isFinite(v)) throw new CommandError(`"${key}" must be a number`);
  return v;
};

const analysis = () => useAnalysisStore.getState();
const project = () => useProjectStore.getState();

const idle = () => {
  const s = analysis();
  return !s.pinchLoading && !s.hpiLoading && !s.hpiOptimizationLoading;
};

/** Every stream key of the project, as the selection stores them. */
const allStreamKeys = (state: ProjectState) =>
  state.processes.flatMap((p, pi) => (p.streams ?? []).map((_, si) => `stream_${pi}_${si}`));

// ── Single steps on the project ─────────────────────────────────────────────
// The MCP server works out each step (project_edit.py, the same rules as the
// page's buttons) and sends only the fields it changed. Applying them here
// leaves scenarios, economics and the analysis settings as they are.

/** The project fields a step may change. */
const EDITABLE = new Set([
  'processes',
  'proc_groups',
  'proc_group_names',
  'proc_group_coordinates',
  'selected_streams',
  'canvas_plans',
  'site_plan',
  't_min',
  'energy_demands',
]);

interface Step {
  label: string;
  state: ProjectState;
  selection: Record<string, boolean>;
}

/** The AI's steps that can be taken back, newest last. */
export const useAiHistory = create<{ steps: Step[] }>(() => ({ steps: [] }));
const HISTORY = 20;

/** Open what an AI just changed and mark it: g<process>, s<subprocess> or a stream key. */
function showFocus(key: string) {
  const state = project().state;
  const ui = useUIStore.getState();
  const sub = /^(?:s|stream_)(\d+)/.exec(key);
  const group = /^g(\d+)$/.exec(key)
    ? Number(key.slice(1))
    : sub
      ? state.proc_groups.findIndex((g) => g.includes(Number(sub[1])))
      : -1;
  if (group >= 0) ui.setGroupsExpanded(new Set([...ui.expandedGroups, group]));
  if (sub) ui.setSubprocessExpanded(Number(sub[1]), true);
  // The cards' own ids (ProcessGroupList, SubprocessCard); on another page there is none.
  const m = /^stream_(\d+)_(\d+)$/.exec(key);
  const id = m
    ? `stream-editor-${m[1]}-${m[2]}`
    : key.startsWith('g')
      ? `group-list-item-${key.slice(1)}`
      : `sub-card-${key.slice(1)}`;
  setTimeout(() => {
    const el = document.getElementById(id);
    if (!el) return;
    el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    el.classList.remove('ai-flash');
    void el.offsetWidth; // restart the animation on a second step to the same card
    el.classList.add('ai-flash');
  }, 50);
}

function applyStep(args: Args) {
  const changes = (args.changes ?? {}) as Partial<ProjectState>;
  const unknown = Object.keys(changes).filter((k) => !EDITABLE.has(k));
  if (unknown.length) throw new CommandError(`A step cannot change ${unknown.join(', ')}.`);
  const p = project();
  const a = analysis();
  const steps = useAiHistory.getState().steps;
  useAiHistory.setState({
    steps: [
      ...steps,
      { label: String(args.label ?? ''), state: p.state, selection: a.selectedStreams },
    ].slice(-HISTORY),
  });
  p.setState({ ...p.state, ...changes });
  if (changes.selected_streams) a.setSelectedStreams(changes.selected_streams);
  if (changes.t_min !== undefined) a.setTMin(changes.t_min);
  if (changes.energy_demands) a.setEnergyDemands(changes.energy_demands as never);
  if (args.focus) showFocus(String(args.focus));
  return { ok: true };
}

/** Take back the AI's last step (also the Undo button in the AI panel). */
export function undoStep() {
  const steps = useAiHistory.getState().steps;
  const last = steps[steps.length - 1];
  if (!last) throw new CommandError('There is no step to undo.');
  useAiHistory.setState({ steps: steps.slice(0, -1) });
  project().setState(last.state);
  analysis().setSelectedStreams(last.selection);
  return { undone: last.label, steps_left: steps.length - 1 };
}

/** Find optimization points by refrigerant and sink temperature. */
/** A refrigerant alone: all its points. A T_sink alone: everything at that
 *  sink temperature, as a click on the chart. Both: that one point. */
function findPoints(specs: Array<{ refrigerant?: string; T_sink?: number }>) {
  const opt = analysis().hpiOptimizationResult;
  if (!opt) throw new CommandError('There are no optimization results yet.');
  return specs.flatMap((spec) => {
    if (spec.refrigerant === undefined && spec.T_sink === undefined)
      throw new CommandError('Give a refrigerant, a T_sink or both.');
    const hits = opt.feasible_points.filter(
      (p) =>
        (spec.refrigerant === undefined || p.refrigerant === spec.refrigerant) &&
        (spec.T_sink === undefined || Math.abs(p.T_sink - spec.T_sink) < 0.05)
    );
    if (!hits.length)
      throw new CommandError(
        `No heat pump ${spec.refrigerant ?? ''} at T_sink ${spec.T_sink ?? 'any'}.`
      );
    return spec.refrigerant !== undefined && spec.T_sink !== undefined ? hits.slice(0, 1) : hits;
  });
}

const BUILT_IN: Record<string, Handler> = {
  /** What the page shows right now. */
  get_view: () => buildView(),

  /** Full results, which the view only summarises. */
  get_results: () => {
    const s = analysis();
    return {
      pinch: s.pinchResult,
      hpi: s.hpiResult,
      optimization: s.hpiOptimizationResult,
      status_quo: s.statusQuoResult,
    };
  },

  /** Resolves once no analysis is running (they rerun after most changes). */
  wait_idle: async (args) => {
    const timeout = args.timeout === undefined ? 60_000 : num(args, 'timeout') * 1000;
    const start = Date.now();
    let quietSince = idle() ? Date.now() : 0;
    while (Date.now() - start < timeout) {
      await new Promise((r) => setTimeout(r, 100));
      if (!idle()) quietSince = 0;
      else if (!quietSince) quietSince = Date.now();
      // Results trigger follow-up runs, so wait for a moment of quiet.
      else if (Date.now() - quietSince >= 400) return buildView();
    }
    throw new CommandError('The analysis is still running.');
  },

  set_language: async (args) => {
    const lang = String(args.lang);
    if (!['en', 'de'].includes(lang)) throw new CommandError('lang must be "en" or "de"');
    await i18n.changeLanguage(lang);
    localStorage.setItem('i18nextLng', lang);
    return { lang };
  },

  set_theme: (args) => {
    const theme = args.theme === 'dark' ? 'dark' : 'light';
    useUIStore.setState({ theme });
    return { theme };
  },

  // ── Project (data collection) ───────────────────────────────────────────
  // The selection as the analysis uses it, which the page may hold ahead of the project.
  get_project: () => ({ ...project().state, selected_streams: analysis().selectedStreams }),
  /** Load a whole case ({state}, or none for an empty one): scenarios and
   *  the undo steps of the old case go; a project file's own scenarios come
   *  with it. Single changes use edit_project. */
  set_project: (args) => {
    loadProject((args.state as ProjectState | null | undefined) ?? null);
    useAiHistory.setState({ steps: [] });
    const s = project().state;
    return {
      processes: s.proc_group_names.length,
      streams: allStreamKeys(s).length,
    };
  },
  edit_project: applyStep,
  undo: () => undoStep(),
  set_project_notes: (args) => {
    project().setProjectNotes(String(args.notes ?? ''));
    return { ok: true };
  },
  set_pinch_notes: (args) => {
    project().setPinchNotes(String(args.notes ?? ''));
    return { ok: true };
  },
  set_map_view: (args) => {
    if (args.center) project().setMapCenter(args.center as number[]);
    if (args.zoom !== undefined) project().setMapZoom(num(args, 'zoom'));
    if (args.bearing !== undefined) project().setMapBearing(num(args, 'bearing'));
    if (args.base) project().setCurrentBase(String(args.base));
    if (args.locked !== undefined) project().setMapLocked(Boolean(args.locked));
    const s = project().state;
    return {
      center: s.map_center,
      zoom: s.map_zoom,
      bearing: s.map_bearing ?? 0,
      base: s.current_base,
      locked: s.map_locked,
    };
  },
  set_site_plan_bounds: (args) => {
    const plan = project().state.site_plan;
    if (!plan) throw new CommandError('There is no site plan.');
    project().setSitePlan({ ...plan, bounds: args.bounds as typeof plan.bounds });
    return { bounds: args.bounds };
  },
  remove_site_plan: () => {
    project().setSitePlan(null);
    return { ok: true };
  },
  remove_subprocess_plan: (args) => {
    const plans = { ...(project().state.canvas_plans ?? {}) };
    delete plans[String(args.key)];
    project().setCanvasPlans(plans);
    return { ok: true };
  },
  export_csv: () => projectCsv(project().state),
  export_distances_csv: (args) =>
    distanceCsv(project().state, args.metric === 'euclidean' ? 'euclidean' : 'manhattan'),

  // ── Potential analysis: inputs ──────────────────────────────────────────
  /** Tick streams for the analysis. all / none first, then every stream of
   *  a process or of a subprocess, then listed keys, each set to `value`. */
  select_streams: (args) => {
    const state = project().state;
    const keys = allStreamKeys(state);
    const value = args.value !== false;
    const given = ['all', 'none', 'process', 'subprocess', 'keys'].filter(
      (k) => args[k] !== undefined && args[k] !== false && args[k] !== null
    );
    if (!given.length)
      throw new CommandError('Say which streams: all, none, process, subprocess or keys.');
    const index = (key: 'process' | 'subprocess', count: number) => {
      const i = Number(args[key]);
      if (!Number.isInteger(i) || i < 0 || i >= count)
        throw new CommandError(`There is no ${key} ${String(args[key])}; there are ${count}.`);
      return i;
    };
    const current = analysis().selectedStreams;
    const next: Record<string, boolean> = {};
    for (const k of keys)
      next[k] = args.all === true ? true : args.none === true ? false : current[k] === true;
    const subs: number[] = [];
    if (args.process !== undefined && args.process !== null)
      subs.push(...(state.proc_groups[index('process', state.proc_group_names.length)] ?? []));
    if (args.subprocess !== undefined && args.subprocess !== null)
      subs.push(index('subprocess', state.processes.length));
    for (const pi of subs) for (const k of keys) if (k.startsWith(`stream_${pi}_`)) next[k] = value;
    if (args.keys !== undefined && args.keys !== null) {
      if (!Array.isArray(args.keys) || args.keys.some((k) => typeof k !== 'string'))
        throw new CommandError('keys must be a list of stream keys, e.g. ["stream_0_1"].');
      const bad = (args.keys as string[]).filter((k) => !keys.includes(k));
      if (bad.length)
        throw new CommandError(`Unknown stream ${bad.join(', ')}; keys are ${keys.join(', ')}.`);
      for (const k of args.keys as string[]) next[k] = value;
    }
    analysis().setSelectedStreams(next);
    project().setAnalysisSelection(next);
    return { selected: keys.filter((k) => next[k]) };
  },
  set_t_min: (args) => {
    const v = num(args, 'value');
    if (v <= 0) throw new CommandError('ΔTmin must be above 0');
    analysis().setTMin(v);
    project().setAnalysisTMin(v);
    return { t_min: v };
  },
  set_show_shifted: (args) => {
    analysis().setShowShifted(Boolean(args.value));
    return { show_shifted: Boolean(args.value) };
  },
  set_recovery_pct: (args) => {
    // All or nothing: 0 or 100, anything else to the nearer end.
    const v = num(args, 'value') >= 50 ? 100 : 0;
    analysis().setRecoveryPct(v);
    return { recovery_pct: v };
  },
  set_profile_mode: (args) => {
    if (args.mode !== 'net_load' && args.mode !== 'composite')
      throw new CommandError('mode must be "net_load" or "composite"');
    analysis().setProfileMode(args.mode as ProfileMode);
    return { mode: args.mode };
  },
  set_energy_demands: (args) => {
    analysis().setEnergyDemands(args.demands as never);
    project().setAnalysisDemands(args.demands as never[]);
    return { demands: analysis().energyDemands };
  },
  reset_pinch: () => {
    // As the reset button of part 1.
    const s = analysis();
    s.setTMin(10);
    project().setAnalysisTMin(10);
    s.setProfileMode('net_load');
    s.setShowShifted(true);
    return { ok: true };
  },

  // ── Heat pumps ──────────────────────────────────────────────────────────
  /** Which trained COP model rates the real heat pumps: '4t' (standard) or '2t'. */
  set_cop_model: (args) => {
    const m = args.model;
    if (m !== '2t' && m !== '4t') throw new CommandError("model must be '2t' or '4t'");
    analysis().setCopModel(m);
    return { model: analysis().copModel };
  },
  set_cop_formula: (args) => {
    analysis().setCopFormula((args.formula as CopFormulaSpec | null) ?? null);
    return { formula: analysis().copFormula };
  },
  /** A COP model trained on the user's data (COP training module): the
   *  model, or null to remove it; `enabled` switches it off and on. */
  set_custom_cop_model: (args) => {
    const s = analysis();
    if (args.model !== undefined)
      s.setCustomCopModel((args.model as CustomCopModelSpec | null) ?? null);
    if (args.enabled !== undefined && s.customCopModel)
      s.setCustomCopModel({ ...s.customCopModel, enabled: Boolean(args.enabled) });
    const m = analysis().customCopModel;
    return m ? { name: m.name, enabled: m.enabled, metrics: m.metrics } : null;
  },
  set_hp_types: (args) => {
    analysis().setSelectedHPTypes(args.types as string[]);
    return { types: analysis().selectedHPTypes };
  },
  select_heat_pumps: (args) => {
    const specs = (args.points as Array<{ refrigerant?: string; T_sink?: number }>) ?? [];
    const picked: OptimizedIntegrationPoint[] = args.clear
      ? []
      : [...(args.add ? analysis().selectedHPPoints : []), ...findPoints(specs)];
    analysis().setSelectedHPPoints(picked);
    return { selected: picked.map((p) => `${p.refrigerant} @ ${p.T_sink.toFixed(1)} °C`) };
  },

  // ── Economics ───────────────────────────────────────────────────────────
  set_economics: async (args) => {
    const s = analysis();
    const refType = (args.ref_type as RefType | undefined) ?? s.econRefType;
    if (!REF_TYPES.includes(refType))
      throw new CommandError('ref_type must be "gas", "oil" or "eboiler"');
    const patch = (args.form as Record<string, number> | undefined) ?? {};
    for (const k of Object.keys(patch))
      if (!(FORM_KEYS as readonly string[]).includes(k))
        throw new CommandError(`Unknown economics input "${k}"`);
    // The backend's defaults and presets (asked once).
    const defaults = await loadEconDefaults();
    // Picking a heater on the page brings its efficiency, price and CO2 factor.
    const preset = refType !== analysis().econRefType ? defaults.presets[refType] : {};
    const form = analysis().econForm ?? defaults.form;
    analysis().setEcon({ ...form, ...preset, ...patch }, refType);
    return { form: analysis().econForm, ref_type: analysis().econRefType };
  },
  reset_economics: async () => {
    analysis().setEcon({ ...(await loadEconDefaults()).form }, 'gas');
    return { ok: true };
  },

  // ── Scenarios ───────────────────────────────────────────────────────────
  save_scenario: (args) => {
    analysis().saveScenario(args.name === undefined ? undefined : String(args.name));
    return { scenarios: analysis().scenarios.map((s) => s.name) };
  },
  load_scenario: (args) => {
    analysis().loadScenario(num(args, 'index'));
    return { active: analysis().activeScenarioId };
  },
  rename_scenario: (args) => {
    analysis().renameScenario(num(args, 'index'), String(args.name));
    return { scenarios: analysis().scenarios.map((s) => s.name) };
  },
  delete_scenario: (args) => {
    analysis().deleteScenario(num(args, 'index'));
    return { scenarios: analysis().scenarios.map((s) => s.name) };
  },
};

// ── Asking the user ─────────────────────────────────────────────────────────
// Anyone with the code can send the page commands, not only the user's AI.
// So the page itself asks its user before a command that deletes or
// replaces data, whoever sent it, and works out what it would delete from
// the command itself, not from what the sender says.

/** One line of a question: the text live.confirm_<kind> with {{name}}. */
export interface AskLine {
  kind: string;
  name: string;
}
type Confirmer = (lines: AskLine[]) => Promise<boolean>;

let confirmer: Confirmer | null = null;
let asking: Promise<unknown> = Promise.resolve();

export const DECLINED =
  'The user declined this on the page. Nothing was changed; ask them what they want instead.';

/** The dialog that asks (AiControls); without one nothing is allowed. */
export function setConfirmer(fn: Confirmer | null) {
  confirmer = fn;
}

/** Ask the user, one question at a time. */
export function askUser(lines: AskLine[]): Promise<boolean> {
  const next = asking.then(() => (confirmer ? confirmer(lines) : false));
  asking = next.catch(() => false);
  return next;
}

/** What is in `before` and not in `after`, counting repeats. */
function missing(before: string[], after: string[]): string[] {
  const left = new Map<string, number>();
  for (const n of after) left.set(n, (left.get(n) ?? 0) + 1);
  return before.filter((n) => {
    const c = left.get(n) ?? 0;
    if (c > 0) left.set(n, c - 1);
    return c === 0;
  });
}

const list = <T>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : []);

/** The name of a diagram (g<process> / s<subprocess>), for the question. */
function planName(state: ProjectState, key: string): string {
  const m = /^([gs])(\d+)$/.exec(key);
  const names = m?.[1] === 'g' ? state.proc_group_names : state.processes.map((p) => p?.name);
  return (m && names[Number(m[2])]) || key;
}

type Named = { name?: string } | null | undefined;

/** What an edit_project step deletes or replaces, from the fields it sends. */
function editAsks(before: ProjectState, changes: Record<string, unknown>): AskLine[] {
  // A step with fields it may not change fails anyway, without asking.
  if (Object.keys(changes).some((k) => !EDITABLE.has(k))) return [];
  const after = { ...before, ...changes } as ProjectState;
  const lines: AskLine[] = [];
  const groups = [list<string>(before.proc_group_names), list<string>(after.proc_group_names)];
  const subs = [
    list<Named & { streams?: unknown }>(before.processes),
    list<Named & { streams?: unknown }>(after.processes),
  ];
  const streams = subs.map((ps) => ps.flatMap((p) => list<Named>(p?.streams)));
  const names = (xs: Named[]) => xs.map((x) => x?.name ?? '');
  const removed = (kind: string, b: string[], a: string[]) => {
    const gone = missing(b, a);
    // Renamed at the same time: no name to show, still a deletion.
    if (!gone.length) lines.push({ kind: 'edit_removes', name: '' });
    for (const n of gone.slice(0, 5)) lines.push({ kind, name: n });
    if (gone.length > 5) lines.push({ kind: 'edit_removes_more', name: String(gone.length - 5) });
  };
  // Deleting a process takes its subprocesses and their streams along: name the top.
  if (groups[1].length < groups[0].length) removed('delete_process', groups[0], groups[1]);
  else if (subs[1].length < subs[0].length)
    removed('delete_subprocess', names(subs[0]), names(subs[1]));
  else if (streams[1].length < streams[0].length)
    removed('delete_stream', names(streams[0]), names(streams[1]));

  const url = (p: unknown) => (p as { url?: string } | null | undefined)?.url;
  if (
    'site_plan' in changes &&
    url(before.site_plan) &&
    url(after.site_plan) !== url(before.site_plan)
  )
    lines.push({ kind: after.site_plan ? 'replace_site_plan' : 'remove_site_plan', name: '' });
  if ('canvas_plans' in changes) {
    const kept = new Set(Object.values(after.canvas_plans ?? {}));
    for (const [key, plan] of Object.entries(before.canvas_plans ?? {}))
      if (!kept.has(plan))
        lines.push({
          kind: after.canvas_plans?.[key]
            ? 'replace_subprocess_plan_named'
            : 'remove_subprocess_plan_named',
          name: planName(before, key),
        });
  }
  return lines;
}

/** The questions a command needs before it runs; none for most. */
export function asksFor(name: string, args: Args): AskLine[] {
  const state = project().state;
  switch (name) {
    case 'set_project': {
      if (!args.state) return [{ kind: 'set_project_empty', name: '' }];
      // The sender may name the file or example; it replaces everything all the same.
      const ask = (args.ask ?? {}) as { kind?: unknown; name?: unknown };
      const named =
        (ask.kind === 'replace_project' || ask.kind === 'import_csv') &&
        typeof ask.name === 'string' &&
        ask.name !== '';
      return [
        named
          ? { kind: String(ask.kind), name: String(ask.name).slice(0, 80) }
          : { kind: 'set_project', name: '' },
      ];
    }
    case 'delete_scenario': {
      const scenario = analysis().scenarios[Number(args.index)];
      return scenario ? [{ kind: 'delete_scenario_named', name: scenario.name }] : [];
    }
    case 'remove_site_plan':
      return state.site_plan ? [{ kind: 'remove_site_plan', name: '' }] : [];
    case 'remove_subprocess_plan': {
      const key = String(args.key);
      return state.canvas_plans?.[key]
        ? [{ kind: 'remove_subprocess_plan_named', name: planName(state, key) }]
        : [];
    }
    case 'edit_project':
      return editAsks(state, (args.changes ?? {}) as Record<string, unknown>);
  }
  return [];
}

/** A command from the AI (or whoever holds the code): asks first where it must. */
export async function runAiCommand(name: string, args: Args): Promise<unknown> {
  const lines = asksFor(name, args ?? {});
  if (lines.length && !(await askUser(lines))) throw new CommandError(DECLINED);
  return runCommand(name, args);
}

/** The commands available right now, with those registered by components. */
export function commandNames(): string[] {
  return [...Object.keys(BUILT_IN), ...registered.keys(), 'list_commands'].sort();
}

export async function runCommand(name: string, args: Args): Promise<unknown> {
  if (name === 'list_commands') return commandNames();
  const handler = registered.get(name) ?? BUILT_IN[name];
  if (!handler) {
    throw new CommandError(
      `"${name}" is not available here. Available now: ${commandNames().join(', ')}. ` +
        'Some commands only exist while their page is open (navigate first).'
    );
  }
  return handler(args ?? {});
}

/** Lets a component offer a command while it is mounted. */
export function useLiveCommand(name: string, handler: Handler) {
  const ref = useRef(handler);
  useEffect(() => {
    ref.current = handler;
  });
  useEffect(() => {
    const run: Handler = (args) => ref.current(args);
    registered.set(name, run);
    return () => {
      if (registered.get(name) === run) registered.delete(name);
    };
  }, [name]);
}
