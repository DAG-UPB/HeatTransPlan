import { beforeEach, describe, expect, it } from 'vitest';
import { useAnalysisStore, type Scenario } from './analysisStore';
import { useProjectStore } from './projectStore';
import { loadProject } from './loadProject';
import { projectFileText, scenariosFromFile } from './projectFile';
import type { Form } from '../components/analysis/econConfig';
import type { ProjectState } from '../types/project';

// Two processes: one stream, then two streams.
const project = {
  processes: [
    { name: 'A', streams: [{}] },
    { name: 'B', streams: [{}, {}] },
  ],
  proc_groups: [[0, 1]],
  proc_group_names: ['P'],
  proc_group_coordinates: {},
} as unknown as ProjectState;

const form = (pEl: number) => ({ pEl, pFuel: 6, T: 20, funding: 40 }) as unknown as Form;
const store = () => useAnalysisStore.getState();

beforeEach(() => {
  loadProject(project);
  useAnalysisStore.setState({ econForm: form(13), econRefType: 'gas', recoveryPct: 100 });
});

describe('scenarios', () => {
  it('keep their own economic inputs and settings, and get them back when loaded', () => {
    store().setSelectedStreams({ stream_0_0: true, stream_1_0: true, stream_1_1: true });
    store().saveScenario('13 ct');
    store().saveScenario('18 ct');
    // The new scenario is the one in use: it follows the changes.
    store().setEcon(form(18), 'gas');
    store().setRecoveryPct(70);
    store().setIntegration('indirect_sink');
    store().setCircuitDt(3);
    const [a, b] = store().scenarios;
    expect(a.econForm?.pEl).toBe(13);
    expect(b.econForm?.pEl).toBe(18);
    expect(b.recoveryPct).toBe(70);
    expect(b.integration).toBe('indirect_sink');

    store().loadScenario(0);
    expect(store().econForm?.pEl).toBe(13);
    expect(store().recoveryPct).toBe(100);
    expect(store().integration).toBe(null);
    expect(store().circuitDt).toBe(null);
    // The other scenario is unchanged by loading this one.
    expect(store().scenarios[1].econForm?.pEl).toBe(18);

    store().loadScenario(1);
    expect(store().econForm?.pEl).toBe(18);
    expect(store().recoveryPct).toBe(70);
    expect(store().circuitDt).toBe(3);
  });

  it('saved before they had economic inputs: loading keeps the current ones', () => {
    const old = {
      id: 'old',
      name: 'old',
      selectedStreams: { stream_0_0: true },
      energyDemands: [],
      selectedHPPoints: [],
      tMin: 5,
    } as Scenario;
    useAnalysisStore.setState({ scenarios: [old], econForm: form(15) });
    store().loadScenario(0);
    expect(store().tMin).toBe(5);
    expect(store().econForm?.pEl).toBe(15);
    expect(store().recoveryPct).toBe(100);
  });
});

describe('the project file', () => {
  it('carries the scenarios and the one in use, and brings them back', () => {
    store().setSelectedStreams({ stream_0_0: true, stream_1_1: false });
    store().saveScenario('S1');
    // + makes S2 from S1 and puts it in use; the change goes into S2.
    store().saveScenario('S2');
    store().setEcon(form(18), 'oil');
    store().loadScenario(0);
    const text = projectFileText();
    const data = JSON.parse(text);
    expect(data.scenarios.map((s: Scenario) => s.name)).toEqual(['S1', 'S2']);
    expect(data.active_scenario).toBe(0);
    expect(data.processes).toHaveLength(2);

    // Another case, then the file again.
    loadProject(null);
    expect(store().scenarios).toEqual([]);
    loadProject(data);
    expect(store().scenarios.map((s) => s.name)).toEqual(['S1', 'S2']);
    expect(store().scenarios[1].econForm?.pEl).toBe(18);
    expect(store().scenarios[1].econRefType).toBe('oil');
    expect(store().activeScenarioId).toBe(store().scenarios[0].id);
    expect(store().econForm?.pEl).toBe(13);
    // The scenarios are not part of the project (nor of its storage).
    const kept = useProjectStore.getState().state as unknown as Record<string, unknown>;
    expect(kept.scenarios).toBeUndefined();
    expect(kept.active_scenario).toBeUndefined();
  });

  it('without scenarios (older files) loads as before', () => {
    store().saveScenario('S1');
    loadProject({ ...project });
    expect(store().scenarios).toEqual([]);
    expect(JSON.parse(projectFileText()).scenarios).toBeUndefined();
  });

  it('drops broken entries and streams the project does not have', () => {
    const got = scenariosFromFile(
      [
        {
          id: 'x',
          name: 'ok',
          tMin: 10,
          selectedStreams: { stream_0_0: true, stream_1_1: false, stream_7_0: true, bad: 1 },
        },
        { id: 'x', name: 'same id', tMin: 10, selectedStreams: {} },
        { name: 'no tMin', selectedStreams: {} },
        'junk',
        null,
      ],
      project
    );
    expect(got.map((s) => s.name)).toEqual(['ok', 'same id']);
    expect(got[0].selectedStreams).toEqual({ stream_0_0: true, stream_1_1: false });
    expect(got[0].id).not.toBe(got[1].id);
    expect(got[0].energyDemands).toEqual([]);
    expect(scenariosFromFile('nope', project)).toEqual([]);
  });
});
