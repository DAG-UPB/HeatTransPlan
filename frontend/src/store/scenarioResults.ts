/** A scenario's results from its own inputs, as the page computes them
 *  (hooks/useAnalysisPipeline): pinch, heat pump integration, optimisation
 *  and status quo. The project file keeps only a scenario's inputs and its
 *  selected heat pumps; after opening a file the results are worked out here
 *  again, one scenario after the other (the optimisation is deterministic,
 *  so they come out as they were saved). */

import i18n from '../i18n';
import { runHPI, runHPIOptimization, runPinch, runStatusQuo } from '../api/analysis';
import { selectedStreams as streamsOfSelection, suggestIntegration } from '../utils/streamUtils';
import type { ProcessNode } from '../types/process';
import { useAnalysisStore, type Scenario } from './analysisStore';
import { useProjectStore } from './projectStore';

/** The heat pump families the integration rates (also the page's). */
export const DEFAULT_HP_TYPES = [
  'Prototypical Stirling',
  'VHTHP (HFC/HFO)',
  'SHP and HTHPs (HFC/HFO)',
  'SHP and HTHPs (R717)',
  'Carnot',
];

/** The result fields of a scenario: what the file leaves out. */
export const RESULT_KEYS = [
  'pinchResult',
  'hpiResult',
  'hpiOptimizationResult',
  'statusQuoResult',
] as const;

type Results = Pick<Scenario, (typeof RESULT_KEYS)[number]>;

export async function scenarioResults(sc: Scenario, processes: ProcessNode[]): Promise<Results> {
  const none: Results = {
    pinchResult: null,
    hpiResult: null,
    hpiOptimizationResult: null,
    statusQuoResult: null,
  };
  const streams = streamsOfSelection(processes, sc.selectedStreams);
  if (streams.length < 2) return none;
  const pinch = await runPinch({
    streams: streams.map((s) => ({ name: s.name, CP: s.CP, T_supply: s.Tin, T_target: s.Tout })),
    T_min: sc.tMin,
  });
  const profileMode = sc.profileMode ?? ((sc.recoveryPct ?? 100) === 0 ? 'composite' : 'net_load');
  const integration =
    sc.integration ?? suggestIntegration(processes, sc.selectedStreams).integration;
  const demands = sc.energyDemands ?? [];
  const hasDemands = demands.some((d) => d.heat_demand > 0 || d.cooling_demand > 0);
  const [hpi, opt, sq] = await Promise.all([
    runHPI({ pinch_result: pinch, hp_types: DEFAULT_HP_TYPES, profile_mode: profileMode }).catch(
      () => null
    ),
    runHPIOptimization({
      pinch_result: pinch,
      profile_mode: profileMode,
      cop_formula: sc.copFormula ?? null,
      custom_cop_model: sc.customCopModel ?? null,
      cop_model: sc.copModel ?? '4t',
      recovery_pct: sc.recoveryPct ?? 100,
      search_temps: sc.searchTemps ?? ['source_out', 'sink_out'],
      integration,
      circuit_dt: sc.circuitDt ?? undefined,
      lang: i18n.language,
    }).catch(() => null),
    hasDemands
      ? runStatusQuo({
          current_demands: demands.map((d) => ({
            stream_name: '',
            heating_kW: d.heat_demand,
            cooling_kW: d.cooling_demand,
          })),
          pinch_hot_utility: pinch.hot_utility,
          pinch_cold_utility: pinch.cold_utility,
        }).catch(() => null)
      : Promise.resolve(null),
  ]);
  return { pinchResult: pinch, hpiResult: hpi, hpiOptimizationResult: opt, statusQuoResult: sq };
}

/** Works out the results of every scenario that has none (just opened from
 *  a file). A scenario that got them meanwhile (the one in use, from the
 *  page) or was deleted is left as it is. */
export async function fillScenarioResults() {
  const processes = useProjectStore.getState().state.processes;
  for (const sc of useAnalysisStore.getState().scenarios) {
    if (sc.pinchResult) continue;
    let results: Results;
    try {
      results = await scenarioResults(sc, processes);
    } catch {
      continue;
    }
    useAnalysisStore.setState((s) => ({
      scenarios: s.scenarios.map((x) =>
        x.id === sc.id && !x.pinchResult ? { ...x, ...results } : x
      ),
    }));
  }
}
