/** Zustand store for Potential Analysis page state. */

import { create } from 'zustand';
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

  // Economic analysis inputs. One set for the project, so scenarios are
  // compared under the same prices; kept here so the report can use them.
  // null until the backend's defaults arrived (loadEconDefaults).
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

  // Loading states
  pinchLoading: boolean;
  hpiLoading: boolean;
  hpiOptimizationLoading: boolean;

  // Scenarios: Array of saved states
  scenarios: Array<{
    id: string;
    name: string;
    selectedStreams: Record<string, boolean>;
    energyDemands: EnergyDemandLocal[];
    selectedHPPoints: OptimizedIntegrationPoint[];
    tMin: number;
    /** The heat recovery share its results were computed at (the report shows
     *  the pinch cards at it). Missing in scenarios saved before: 100. */
    recoveryPct?: number;
    // Results for comparison
    pinchResult?: PinchResult | null;
    hpiResult?: HPIResult | null;
    hpiOptimizationResult?: HPIOptimizationResult | null;
    statusQuoResult?: StatusQuoResult | null;
  }>;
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
}

// Helper to update the scenario list if an active scenario is set
const syncScenario = (state: AnalysisStore) => {
  if (!state.activeScenarioId) return {};
  return {
    scenarios: state.scenarios.map((sc) =>
      sc.id === state.activeScenarioId
        ? {
            ...sc,
            selectedStreams: { ...state.selectedStreams },
            energyDemands: JSON.parse(JSON.stringify(state.energyDemands)),
            selectedHPPoints: JSON.parse(JSON.stringify(state.selectedHPPoints)),
            tMin: state.tMin,
            recoveryPct: state.recoveryPct,
            pinchResult: state.pinchResult ? JSON.parse(JSON.stringify(state.pinchResult)) : null,
            hpiResult: state.hpiResult ? JSON.parse(JSON.stringify(state.hpiResult)) : null,
            hpiOptimizationResult: state.hpiOptimizationResult
              ? JSON.parse(JSON.stringify(state.hpiOptimizationResult))
              : null,
            statusQuoResult: state.statusQuoResult
              ? JSON.parse(JSON.stringify(state.statusQuoResult))
              : null,
          }
        : sc
    ),
  };
};

export const useAnalysisStore = create<AnalysisStore>((set) => ({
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

  setEcon: (form, refType) => set({ econForm: form, econRefType: refType }),
  setEconDefaults: (defaults) =>
    set((s) => ({ econDefaults: defaults, econForm: s.econForm ?? { ...defaults.form } })),

  setTMin: (val) => {
    set({ tMin: val });
    set((s) => syncScenario(s));
  },

  setShowShifted: (val) => set({ showShifted: val }),
  setProfileMode: (mode) => set({ profileMode: mode, recoveryPct: mode === 'net_load' ? 100 : 0 }),
  setRecoveryPct: (pct) =>
    set({ recoveryPct: pct, profileMode: pct === 0 ? 'composite' : 'net_load' }),
  setCopFormula: (formula) => set({ copFormula: formula }),
  setCustomCopModel: (model) => set({ customCopModel: model }),
  setCopModel: (copModel) => set({ copModel }),
  setSearchTemps: (temps) => set({ searchTemps: temps }),
  setIntegration: (integration) => set({ integration }),
  setCircuitDt: (circuitDt) => set({ circuitDt }),

  setPinchResult: (result) => {
    set((s) => {
      const newState: any = { pinchResult: result };

      // The first result starts "Szenario 1" (no scenarios yet)
      if (result && s.scenarios.length === 0 && !s.activeScenarioId) {
        const newScen = {
          id: newId(),
          name: i18n.t('ui.scenario_default', { n: 1 }),
          selectedStreams: { ...s.selectedStreams },
          energyDemands: JSON.parse(JSON.stringify(s.energyDemands)),
          tMin: s.tMin,
          pinchResult: JSON.parse(JSON.stringify(result)),
          hpiResult: null,
          hpiOptimizationResult: null,
          statusQuoResult: null,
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

  setSelectedHPTypes: (types) => set({ selectedHPTypes: types }),
  setPinchLoading: (val) => set({ pinchLoading: val }),
  setHPILoading: (val) => set({ hpiLoading: val }),
  setHPIOptimizationLoading: (val) => set({ hpiOptimizationLoading: val }),

  saveScenario: (name) =>
    set((s) => {
      const nextIndex = s.scenarios.length + 1;
      const finalName = name?.trim() || `Scenario ${nextIndex}`;
      const newScen = {
        id: newId(),
        name: finalName,
        selectedStreams: { ...s.selectedStreams },
        energyDemands: JSON.parse(JSON.stringify(s.energyDemands)),
        selectedHPPoints: JSON.parse(JSON.stringify(s.selectedHPPoints)),
        tMin: s.tMin,
        recoveryPct: s.recoveryPct,
        pinchResult: s.pinchResult ? JSON.parse(JSON.stringify(s.pinchResult)) : null,
        hpiResult: s.hpiResult ? JSON.parse(JSON.stringify(s.hpiResult)) : null,
        hpiOptimizationResult: s.hpiOptimizationResult
          ? JSON.parse(JSON.stringify(s.hpiOptimizationResult))
          : null,
        statusQuoResult: s.statusQuoResult ? JSON.parse(JSON.stringify(s.statusQuoResult)) : null,
      };
      return {
        scenarios: [...s.scenarios, newScen],
        activeScenarioId: newScen.id,
      };
    }),

  loadScenario: (index) =>
    set((s) => {
      const sc = s.scenarios[index];
      if (!sc) return {};
      return {
        activeScenarioId: sc.id,
        selectedStreams: { ...sc.selectedStreams },
        energyDemands: JSON.parse(JSON.stringify(sc.energyDemands)),
        selectedHPPoints: JSON.parse(JSON.stringify(sc.selectedHPPoints ?? [])),
        tMin: sc.tMin,
        pinchResult: sc.pinchResult ? JSON.parse(JSON.stringify(sc.pinchResult)) : null,
        hpiResult: sc.hpiResult ? JSON.parse(JSON.stringify(sc.hpiResult)) : null,
        hpiOptimizationResult: sc.hpiOptimizationResult
          ? JSON.parse(JSON.stringify(sc.hpiOptimizationResult))
          : null,
        statusQuoResult: sc.statusQuoResult ? JSON.parse(JSON.stringify(sc.statusQuoResult)) : null,
      };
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
}));
