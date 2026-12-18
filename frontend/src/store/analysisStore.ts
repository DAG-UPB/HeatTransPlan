/** Zustand store for Potential Analysis page state. */

import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { scenarioStorage } from './scenarioStorage';
import type {
  CopFormulaSpec,
  CopModel,
  SearchTemp,
  Integration,
  EnergyDemandLocal,
  OptimizedIntegrationPoint,
  HPIOptimizationResult,
  HPIResult,
  PinchResult,
  ProfileMode,
  StatusQuoResult,
} from '../types/analysis';
import type { CustomCopModelSpec } from '../types/copTraining';
import { newId } from '../utils/id';
import i18n from '../i18n';
import type { EconDefaults, Form as EconForm, RefType } from '../components/analysis/econConfig';

interface AnalysisStore {
  // Stream selection: "stream_{procIdx}_{streamIdx}" → boolean
  selectedStreams: Record<string, boolean>;

  // Energy demands (user-entered)
  energyDemands: EnergyDemandLocal[];

  // Heat pumps picked by clicking the optimization chart or its table. Kept in
  // the store rather than in the panel so the report can show the pump the user
  // chose instead of the default one.
  selectedHPPoints: OptimizedIntegrationPoint[];

  // Economic analysis inputs of the scenario in use; each scenario keeps its
  // own (saved with it, restored when it is loaded). Kept here so the report
  // can use them. null until the backend's defaults arrived (loadEconDefaults).
  econForm: EconForm | null;
  econRefType: RefType;
  /** The backend's default inputs and reference heater presets. */
  econDefaults: EconDefaults | null;

  // Pinch controls
  tMin: number;
  showShifted: boolean;

  // How much heat recovery the heat pump integration credits
  profileMode: ProfileMode;
  /** Share of the maximum heat recovery credited, %. 100 = pinch targets,
   *  0 = no recovery (composite profiles); in between the GCC moves right by
   *  the heat not recovered, in part 1 and in the optimization alike. */
  recoveryPct: number;
  /** User-supplied COP correlation, evaluated alongside the trained model.
   *  null means "model only", which is the default. */
  copFormula: CopFormulaSpec | null;
  // A COP network trained on the user's data (COP training module).
  customCopModel: CustomCopModelSpec | null;
  /** Which trained COP model rates the real heat pumps: all four
   *  temperatures ('4t', the standard) or only the two outlets ('2t'). */
  copModel: CopModel;
  /** The heat pump temperatures the optimization searches (heat pump view). */
  searchTemps: SearchTemp[];
  /** How the heat pump is connected, as picked by the user; null follows the
   *  case the selected streams suggest (hooks/useIntegration). */
  integration: Integration | null;
  /** What a water circuit costs on its side, in K; null = ΔTmin/2. */
  circuitDt: number | null;

  // Results from backend
  pinchResult: PinchResult | null;
  hpiResult: HPIResult | null;
  hpiOptimizationResult: HPIOptimizationResult | null;
  statusQuoResult: StatusQuoResult | null;

  // Heat pump selection for chart
  selectedHPTypes: string[];

  /** Which detail of the chosen heat pump is open beside the chart (the
   *  drawing, the calculation or the COP model); kept here so it stays open
   *  while the analysis runs again (e.g. a stream switched off in the drawing). */
  hpDetail: 'pump' | 'calc' | 'model' | null;
  setHpDetail: (
    d:
      | 'pump'
      | 'calc'
      | 'model'
      | null
      | ((prev: 'pump' | 'calc' | 'model' | null) => 'pump' | 'calc' | 'model' | null)
  ) => void;

  // Loading states
  pinchLoading: boolean;
  hpiLoading: boolean;
  hpiOptimizationLoading: boolean;

  // Scenarios: the one in use follows every change (a live copy). Kept in
  // the user's browser over a reload (never on the server) and written into
  // the project file (Save / Open).
  scenarios: Scenario[];
  activeScenarioId: string | null;

  // Actions
  setSelectedStream: (key: string, val: boolean) => void;
  setSelectedStreams: (streams: Record<string, boolean>) => void;
  setStreamsForProcess: (pIdx: number, val: boolean, processes: any[]) => void;
  toggleStreamSelection: (pIdx: number, sIdx: number) => void;
  initSelectedStreams: (keys: string[]) => void;
  setEnergyDemands: (demands: EnergyDemandLocal[]) => void;
  setSelectedHPPoints: (points: OptimizedIntegrationPoint[]) => void;
  addEnergyDemand: (demand: EnergyDemandLocal) => void;
  removeEnergyDemand: (index: number) => void;
  updateEnergyDemand: (index: number, demand: Partial<EnergyDemandLocal>) => void;
  setEcon: (form: EconForm, refType: RefType) => void;
  /** The defaults arrived: kept, and the inputs start from them if unset. */
  setEconDefaults: (defaults: EconDefaults) => void;
  setTMin: (val: number) => void;
  setShowShifted: (val: boolean) => void;
  setProfileMode: (mode: ProfileMode) => void;
  setRecoveryPct: (pct: number) => void;
  setCopFormula: (formula: CopFormulaSpec | null) => void;
  setCustomCopModel: (model: CustomCopModelSpec | null) => void;
  setCopModel: (model: CopModel) => void;
  setSearchTemps: (temps: SearchTemp[]) => void;
  setIntegration: (integration: Integration | null) => void;
  setCircuitDt: (circuitDt: number | null) => void;
  setPinchResult: (result: PinchResult | null) => void;
  setHPIResult: (result: HPIResult | null) => void;
  setHPIOptimizationResult: (result: HPIOptimizationResult | null) => void;
  setStatusQuoResult: (result: StatusQuoResult | null) => void;
  setSelectedHPTypes: (types: string[]) => void;
  setPinchLoading: (val: boolean) => void;
  setHPILoading: (val: boolean) => void;
  setHPIOptimizationLoading: (val: boolean) => void;

  saveScenario: (name?: string) => void;
  loadScenario: (index: number) => void;
  deleteScenario: (index: number) => void;
  renameScenario: (index: number, newName: string) => void;
  clearActiveScenario: () => void;
  /** A new case is loaded: its scenarios describe streams that are gone. */
  resetScenarios: () => void;
  /** The scenarios of a project file (already checked), the given one in use. */
  importScenarios: (scenarios: Scenario[], active: number) => void;
}

/** A saved scenario: what it was analysed with and its results. Fields
 *  marked optional are missing in scenarios saved by older versions; loading
 *  one of those keeps the current value. */
export interface Scenario {
  id: string;
  name: string;
  selectedStreams: Record<string, boolean>;
  energyDemands: EnergyDemandLocal[];
  selectedHPPoints: OptimizedIntegrationPoint[];
  tMin: number;
  /** The heat recovery share its results were computed at (the report shows
   *  the pinch cards at it). Missing in scenarios saved before: 100. */
  recoveryPct?: number;
  profileMode?: ProfileMode;
  /** Its own economic inputs: scenarios can differ in prices, funding, … */
  econForm?: EconForm | null;
  econRefType?: RefType;
  // The settings its heat pumps were found with.
  integration?: Integration | null;
  circuitDt?: number | null;
  copModel?: CopModel;
  copFormula?: CopFormulaSpec | null;
  customCopModel?: CustomCopModelSpec | null;
  searchTemps?: SearchTemp[];
  selectedHPTypes?: string[];
  // Results for comparison
  pinchResult?: PinchResult | null;
  hpiResult?: HPIResult | null;
  hpiOptimizationResult?: HPIOptimizationResult | null;
  statusQuoResult?: StatusQuoResult | null;
}

const clone = <T>(v: T): T => (v == null ? v : JSON.parse(JSON.stringify(v)));

/** The page's current inputs, settings and results, as a scenario holds them. */
function snapshot(s: AnalysisStore): Omit<Scenario, 'id' | 'name'> {
  return {
    selectedStreams: { ...s.selectedStreams },
    energyDemands: clone(s.energyDemands),
    selectedHPPoints: clone(s.selectedHPPoints),
    tMin: s.tMin,
    recoveryPct: s.recoveryPct,
    profileMode: s.profileMode,
    econForm: s.econForm ? { ...s.econForm } : null,
    econRefType: s.econRefType,
    integration: s.integration,
    circuitDt: s.circuitDt,
    copModel: s.copModel,
    copFormula: clone(s.copFormula),
    customCopModel: clone(s.customCopModel),
    searchTemps: [...s.searchTemps],
    selectedHPTypes: [...s.selectedHPTypes],
    pinchResult: clone(s.pinchResult),
    hpiResult: clone(s.hpiResult),
    hpiOptimizationResult: clone(s.hpiOptimizationResult),
    statusQuoResult: clone(s.statusQuoResult),
  };
}

/** The scenario in use follows every change of the page. */
const syncScenario = (state: AnalysisStore) => {
  if (!state.activeScenarioId) return {};
  return {
    scenarios: state.scenarios.map((sc) =>
      sc.id === state.activeScenarioId ? { ...sc, ...snapshot(state) } : sc
    ),
  };
};

/** What loading a scenario puts back on the page; a setting an older
 *  scenario does not have stays as it is. */
function restore(sc: Scenario, s: AnalysisStore): Partial<AnalysisStore> {
  const has = <K extends keyof Scenario>(k: K) => sc[k] !== undefined;
  return {
    activeScenarioId: sc.id,
    selectedStreams: { ...sc.selectedStreams },
    energyDemands: clone(sc.energyDemands),
    selectedHPPoints: clone(sc.selectedHPPoints ?? []),
    tMin: sc.tMin,
    // All or nothing: a share saved before 2026-12-18 goes to the nearer end.
    recoveryPct: (sc.recoveryPct ?? 100) < 50 ? 0 : 100,
    profileMode: (sc.recoveryPct ?? 100) < 50 ? 'composite' : 'net_load',
    econForm: sc.econForm ? { ...sc.econForm } : s.econForm,
    econRefType: sc.econRefType ?? s.econRefType,
    integration: has('integration') ? (sc.integration ?? null) : s.integration,
    circuitDt: has('circuitDt') ? (sc.circuitDt ?? null) : s.circuitDt,
    copModel: sc.copModel ?? s.copModel,
    copFormula: has('copFormula') ? clone(sc.copFormula ?? null) : s.copFormula,
    customCopModel: has('customCopModel') ? clone(sc.customCopModel ?? null) : s.customCopModel,
    searchTemps: sc.searchTemps ? [...sc.searchTemps] : s.searchTemps,
    selectedHPTypes: sc.selectedHPTypes ? [...sc.selectedHPTypes] : s.selectedHPTypes,
    pinchResult: clone(sc.pinchResult ?? null),
    hpiResult: clone(sc.hpiResult ?? null),
    hpiOptimizationResult: clone(sc.hpiOptimizationResult ?? null),
    statusQuoResult: clone(sc.statusQuoResult ?? null),
  };
}

export const useAnalysisStore = create<AnalysisStore>()(
  persist(
    (set) => ({
      selectedStreams: {},
      selectedHPPoints: [],
      energyDemands: [
        {
          heat_demand: 0,
          cooling_demand: 0,
          selected_heat_streams: [],
          selected_cooling_streams: [],
        },
      ],
      econForm: null,
      econRefType: 'gas',
      econDefaults: null,
      tMin: 10,
      // The GCC is on shifted temperatures, so the composite curves start there
      // too and the two share one scale.
      showShifted: true,
      profileMode: 'net_load',
      recoveryPct: 100,
      copFormula: null,
      customCopModel: null,
      // The 4-temperature model is the standard (more accurate: MAE 0.06 against
      // 0.22); the 2-temperature one can be picked for comparison. Source out and
      // sink out follow the search; the inlets go toward the pinch, capped at the
      // training data's spread.
      copModel: '4t',
      searchTemps: ['source_out', 'sink_out'],
      integration: null,
      circuitDt: null,
      // Shifted once, the literature's convention for utilities on the GCC.
      pinchResult: null,
      hpiResult: null,
      hpiOptimizationResult: null,
      statusQuoResult: null,
      selectedHPTypes: [],
      hpDetail: null,
      setHpDetail: (d) => set((s) => ({ hpDetail: typeof d === 'function' ? d(s.hpDetail) : d })),
      pinchLoading: false,
      hpiLoading: false,
      hpiOptimizationLoading: false,
      scenarios: [],
      activeScenarioId: null,

      setSelectedStream: (key, val) => {
        set((s) => ({ selectedStreams: { ...s.selectedStreams, [key]: val } }));
        set((s) => syncScenario(s));
      },

      setSelectedStreams: (streams) => {
        set({ selectedStreams: streams });
        set((s) => syncScenario(s));
      },

      setStreamsForProcess: (pIdx, val, processes) => {
        set((s) => {
          const next = { ...s.selectedStreams };
          const proc = processes[pIdx];
          if (proc) {
            (proc.streams || []).forEach((_: any, si: number) => {
              next[`stream_${pIdx}_${si}`] = val;
            });
          }
          return { selectedStreams: next };
        });
        set((s) => syncScenario(s));
      },

      toggleStreamSelection: (pIdx, sIdx) => {
        set((s) => {
          const key = `stream_${pIdx}_${sIdx}`;
          const current = s.selectedStreams[key] !== false;
          return { selectedStreams: { ...s.selectedStreams, [key]: !current } };
        });
        set((s) => syncScenario(s));
      },

      initSelectedStreams: (keys) =>
        set(() => {
          const streams: Record<string, boolean> = {};
          keys.forEach((k) => (streams[k] = true));
          return { selectedStreams: streams };
        }),

      setEnergyDemands: (demands) => {
        set({ energyDemands: demands });
        set((s) => syncScenario(s));
      },

      setSelectedHPPoints: (points) => {
        set({ selectedHPPoints: points });
        set((s) => syncScenario(s));
      },

      addEnergyDemand: (demand) => {
        set((s) => ({ energyDemands: [...s.energyDemands, demand] }));
        set((s) => syncScenario(s));
      },

      removeEnergyDemand: (index) => {
        set((s) => ({
          energyDemands: s.energyDemands.filter((_, i) => i !== index),
        }));
        set((s) => syncScenario(s));
      },

      updateEnergyDemand: (index, demand) => {
        set((s) => ({
          energyDemands: s.energyDemands.map((d, i) => (i === index ? { ...d, ...demand } : d)),
        }));
        set((s) => syncScenario(s));
      },

      setEcon: (form, refType) => {
        set({ econForm: form, econRefType: refType });
        set((s) => syncScenario(s));
      },
      setEconDefaults: (defaults) =>
        set((s) => ({ econDefaults: defaults, econForm: s.econForm ?? { ...defaults.form } })),

      setTMin: (val) => {
        set({ tMin: val });
        set((s) => syncScenario(s));
      },

      setShowShifted: (val) => set({ showShifted: val }),
      setProfileMode: (mode) => {
        set({ profileMode: mode, recoveryPct: mode === 'net_load' ? 100 : 0 });
        set((s) => syncScenario(s));
      },
      setRecoveryPct: (pct) => {
        // All or nothing (2026-12-18): no share in between.
        const all = pct >= 50;
        set({ recoveryPct: all ? 100 : 0, profileMode: all ? 'net_load' : 'composite' });
        set((s) => syncScenario(s));
      },
      setCopFormula: (formula) => {
        set({ copFormula: formula });
        set((s) => syncScenario(s));
      },
      setCustomCopModel: (model) => {
        set({ customCopModel: model });
        set((s) => syncScenario(s));
      },
      setCopModel: (copModel) => {
        set({ copModel });
        set((s) => syncScenario(s));
      },
      setSearchTemps: (temps) => {
        set({ searchTemps: temps });
        set((s) => syncScenario(s));
      },
      setIntegration: (integration) => {
        set({ integration });
        set((s) => syncScenario(s));
      },
      setCircuitDt: (circuitDt) => {
        set({ circuitDt });
        set((s) => syncScenario(s));
      },

      setPinchResult: (result) => {
        set((s) => {
          const newState: any = { pinchResult: result };

          // The first result starts "Szenario 1" (no scenarios yet)
          if (result && s.scenarios.length === 0 && !s.activeScenarioId) {
            const newScen: Scenario = {
              ...snapshot({ ...s, pinchResult: result }),
              id: newId(),
              name: i18n.t('ui.scenario_default', { n: 1 }),
            };
            newState.scenarios = [newScen];
            newState.activeScenarioId = newScen.id;
          }

          return newState;
        });
        set((s) => syncScenario(s));
      },

      setHPIResult: (result) => {
        set({ hpiResult: result });
        set((s) => syncScenario(s));
      },

      setHPIOptimizationResult: (result) => {
        set({ hpiOptimizationResult: result });
        set((s) => syncScenario(s));
      },

      setStatusQuoResult: (result) => {
        set({ statusQuoResult: result });
        set((s) => syncScenario(s));
      },

      setSelectedHPTypes: (types) => {
        set({ selectedHPTypes: types });
        set((s) => syncScenario(s));
      },
      setPinchLoading: (val) => set({ pinchLoading: val }),
      setHPILoading: (val) => set({ hpiLoading: val }),
      setHPIOptimizationLoading: (val) => set({ hpiOptimizationLoading: val }),

      saveScenario: (name) =>
        set((s) => {
          const nextIndex = s.scenarios.length + 1;
          const finalName = name?.trim() || `Scenario ${nextIndex}`;
          const newScen: Scenario = { ...snapshot(s), id: newId(), name: finalName };
          return {
            scenarios: [...s.scenarios, newScen],
            activeScenarioId: newScen.id,
          };
        }),

      loadScenario: (index) =>
        set((s) => {
          const sc = s.scenarios[index];
          return sc ? restore(sc, s) : {};
        }),

      deleteScenario: (index) =>
        set((s) => {
          const sc = s.scenarios[index];
          const isActive = sc && sc.id === s.activeScenarioId;
          return {
            scenarios: s.scenarios.filter((_, i) => i !== index),
            activeScenarioId: isActive ? null : s.activeScenarioId,
          };
        }),

      renameScenario: (index, newName) =>
        set((s) => ({
          scenarios: s.scenarios.map((sc, i) => (i === index ? { ...sc, name: newName } : sc)),
        })),

      clearActiveScenario: () => set({ activeScenarioId: null }),
      resetScenarios: () => set({ scenarios: [], activeScenarioId: null, selectedHPPoints: [] }),
      importScenarios: (scenarios, active) =>
        set((s) => {
          if (!scenarios.length) return {};
          const sc = scenarios[active] ?? scenarios[0];
          return { scenarios, ...restore(sc, { ...s, scenarios }) };
        }),
    }),
    {
      // In the browser's IndexedDB, not next to the project in localStorage:
      // a scenario holds its full optimisation results (about 1 MB),
      // localStorage has about 5 MB and the project with its site plans
      // needs it. Nothing of it goes to the server.
      name: 'heattransplan-scenarios',
      version: 1,
      storage: scenarioStorage,
      partialize: (s) => ({ scenarios: s.scenarios, activeScenarioId: s.activeScenarioId }),
      // Stored scenarios replace the "Szenario 1" a first result may already
      // have started; none stored keeps it.
      merge: (stored, current) => {
        const st = stored as Partial<AnalysisStore> | undefined;
        return st?.scenarios?.length
          ? { ...current, scenarios: st.scenarios, activeScenarioId: st.activeScenarioId ?? null }
          : current;
      },
      // Back on the page: the scenario that was in use, with its settings
      // and economic inputs.
      onRehydrateStorage: () => (state) => {
        if (!state) return;
        const idx = state.scenarios.findIndex((sc) => sc.id === state.activeScenarioId);
        if (idx >= 0) state.loadScenario(idx);
      },
    }
  )
);
