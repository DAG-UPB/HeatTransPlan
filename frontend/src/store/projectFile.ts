/** The project file (Save / Open): the project, its scenarios and which one
 *  is in use. A scenario is saved with its inputs, settings, economic inputs
 *  and selected heat pumps, without its results (about 1–2 MB each): those
 *  are worked out again when the file is opened (store/scenarioResults.ts).
 *  Files from before scenarios were saved have none and still load. */

import type { ProjectState } from '../types/project';
import { useAnalysisStore, type Scenario } from './analysisStore';
import { useProjectStore } from './projectStore';
import { RESULT_KEYS } from './scenarioResults';

/** What a project file holds besides the project itself. */
export interface ProjectFileExtras {
  scenarios?: unknown;
  /** Index of the scenario in use. */
  active_scenario?: unknown;
}

/** The file's text. The project stays readable (indented); the scenarios
 *  go on one line each (their selected heat pumps are long). */
export function projectFileText(): string {
  const state = useProjectStore.getState().state;
  const { scenarios, activeScenarioId } = useAnalysisStore.getState();
  const head = JSON.stringify(state, null, 2);
  if (!scenarios.length) return head;
  const active = Math.max(
    0,
    scenarios.findIndex((sc) => sc.id === activeScenarioId)
  );
  const inputs = (sc: Scenario) =>
    Object.fromEntries(
      Object.entries(sc).filter(([k]) => !(RESULT_KEYS as readonly string[]).includes(k))
    );
  const lines = scenarios.map((sc) => `    ${JSON.stringify(inputs(sc))}`).join(',\n');
  return `${head.slice(0, -2)},\n  "scenarios": [\n${lines}\n  ],\n  "active_scenario": ${active}\n}`;
}

export function downloadProjectFile() {
  const blob = new Blob([projectFileText()], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `heattransplan_state_${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

/** Every stream key the project has: "stream_{p}_{s}" and, for streams of a
 *  subprocess's children, "stream_{p}_{c}_{s}". */
export function streamKeys(state: ProjectState): Set<string> {
  const keys = new Set<string>();
  (state.processes ?? []).forEach((p, pi) => {
    (p.streams ?? []).forEach((_, si) => keys.add(`stream_${pi}_${si}`));
    (p.children ?? []).forEach((c, ci) =>
      (c.streams ?? []).forEach((_, si) => keys.add(`stream_${pi}_${ci}_${si}`))
    );
  });
  return keys;
}

const isObj = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/** The scenarios of a file, checked: each needs a name, a stream selection
 *  and ΔTmin; selections of streams the project does not have are dropped.
 *  Anything else is left out, so a broken entry cannot break the page. */
export function scenariosFromFile(raw: unknown, state: ProjectState): Scenario[] {
  if (!Array.isArray(raw)) return [];
  const known = streamKeys(state);
  const seen = new Set<string>();
  const out: Scenario[] = [];
  for (const r of raw) {
    if (!isObj(r) || typeof r.name !== 'string' || !isObj(r.selectedStreams)) continue;
    if (typeof r.tMin !== 'number' || !Number.isFinite(r.tMin)) continue;
    const selectedStreams: Record<string, boolean> = {};
    for (const [k, v] of Object.entries(r.selectedStreams))
      if (known.has(k) && typeof v === 'boolean') selectedStreams[k] = v;
    // Each scenario needs its own id (two equal ones would load as one).
    let id = typeof r.id === 'string' && r.id ? r.id : '';
    if (!id || seen.has(id)) id = `${Date.now().toString(36)}-${out.length}`;
    seen.add(id);
    // Results are worked out again (a file from before may carry them).
    const rest = Object.fromEntries(
      Object.entries(r).filter(([k]) => !(RESULT_KEYS as readonly string[]).includes(k))
    );
    out.push({
      ...(rest as unknown as Scenario),
      id,
      name: r.name.slice(0, 200),
      selectedStreams,
      energyDemands: Array.isArray(r.energyDemands)
        ? (r.energyDemands as Scenario['energyDemands'])
        : [],
      selectedHPPoints: Array.isArray(r.selectedHPPoints)
        ? (r.selectedHPPoints as Scenario['selectedHPPoints'])
        : [],
    });
  }
  return out;
}
