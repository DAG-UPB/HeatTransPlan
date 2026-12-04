/** Analysis types — mirrors backend analysis models. */

import type { CustomCopModelSpec } from './copTraining';

// ---------------------------------------------------------------------------
// Pinch Analysis
// ---------------------------------------------------------------------------

export interface PinchStream {
  name: string;
  CP: number;
  T_supply: number;
  T_target: number;
}

export interface PinchRequest {
  streams: PinchStream[];
  T_min: number;
}

export interface CompositeDiagramData {
  hot: { H: number[]; T: number[] };
  cold: { H: number[]; T: number[] };
}

export interface PinchResult {
  pinch_temperature: number;
  hot_utility: number;
  cold_utility: number;
  T_min: number;
  temperatures: number[];
  problem_table: Record<string, number>[];
  heat_cascade: Record<string, number>[];
  unfeasible_heat_cascade: Record<string, number>[];
  shifted_composite_diagram: CompositeDiagramData;
  composite_diagram: CompositeDiagramData;
  grand_composite_curve: { H: number[]; T: number[] };
  streams_data: Array<{
    type: string;
    cp: number;
    ts: number;
    tt: number;
    ss?: number;
    st?: number;
  }>;
  // Computed by the backend from the fields above.
  /** Heat the hot streams give off, kW. */
  total_hot_duty: number;
  /** Heat recovered between streams at full recovery, kW. */
  max_heat_recovery: number;
  /** Pockets of the grand composite curve: Plotly 'toself' polygons (null
   *  between pockets) and the heat exchanged inside them, kW. */
  gcc_pockets: { x: Array<number | null>; y: Array<number | null>; heat: number };
}

// ---------------------------------------------------------------------------
// Heat Pump Integration
// ---------------------------------------------------------------------------

export interface HeatPumpEntry {
  name: string;
  cop?: number | null;
  t_source?: number | null;
  t_sink?: number | null;
  q_source?: number | null;
  q_sink?: number | null;
  coverage?: number | null;
  available: boolean;
  reason?: string;
  calculation_details?: string;
}

export interface HPIntegrationResult {
  hp_type: string;
  COP?: number | null;
  Q_ko?: number | null;
  Q_ev?: number | null;
  T_source?: number | null;
  T_sink?: number | null;
  delta_T?: number | null;
  feasible: boolean;
  source_points: { H: number[]; T: number[] };
  sink_points: { H: number[]; T: number[] };
}

/**
 * How much internal heat recovery is credited before the heat pump is placed.
 *   net_load    pocket-free GCC split into source/sink (full recovery, default)
 *   composite   hot/cold composite curves, no recovery at all
 */
export type ProfileMode = 'net_load' | 'composite';

export interface HPIRequest {
  pinch_result: PinchResult;
  hp_types: string[];
  profile_mode?: ProfileMode;
}

export interface HPIResult {
  integrations: HPIntegrationResult[];
  heat_pumps: HeatPumpEntry[];
  excluded_heat_pumps: HeatPumpEntry[];
  gcc_data: { H: number[]; T: number[] };
  profile_mode: ProfileMode;
  source_profile: { H: number[]; T: number[] };
  sink_profile: { H: number[]; T: number[] };
}

// ---------------------------------------------------------------------------
// Status Quo Comparison
// ---------------------------------------------------------------------------

export interface EnergyDemandInput {
  stream_name: string;
  heating_kW: number;
  cooling_kW: number;
}

export interface StatusQuoRequest {
  current_demands: EnergyDemandInput[];
  pinch_hot_utility: number;
  pinch_cold_utility: number;
}

export interface StatusQuoResult {
  total_current_heating: number;
  total_current_cooling: number;
  pinch_hot_utility: number;
  pinch_cold_utility: number;
  heating_savings_kW: number;
  cooling_savings_kW: number;
  heating_savings_pct: number;
  cooling_savings_pct: number;
}

// ---------------------------------------------------------------------------
// HPI Optimization
// ---------------------------------------------------------------------------

export interface OptimizedIntegrationPoint {
  T_source: number;
  T_sink: number;
  Q_source: number;
  /** Duty actually delivered — capped by the available source heat when source_limited. */
  Q_demand: number;
  COP: number;
  refrigerant: string;
  medium_sink: string;
  refrigerant_type: string;
  hp_level: string;
  /** Set only by the 4-temperature COP model: the two temperatures it took from
   *  the pinch (pinch − ΔTmin/2 and pinch + ΔTmin/2) instead of from the grid. */
  T_vorlauf_quelle?: number | null;
  T_ruecklauf_senke?: number | null;
  /** Full sink requirement above T_sink, i.e. what an unlimited source would allow. */
  Q_demand_total?: number | null;
  /** True when the available waste heat covers only part of Q_demand_total. */
  source_limited?: boolean;
  /** True when the sink demand caps the duty while source heat is still available,
   *  putting the point off the source profile. */
  demand_limited?: boolean;
  /** The formula or model statement behind this point's COP, with its own
   *  temperatures substituted — shown behind the help bulb in the table. */
  calculation_details?: string | null;
  /** True for the literature technology archetypes (Carnot, VHTHP, ...) rather
   *  than a trained refrigerant. Their COP comes from a published regression,
   *  so they are kept visually apart from real machines. */
  theoretical?: boolean;
}

/** Why the optimization found little or nothing. */
export interface HPIOptimizationDiagnostics {
  // The size of the search (backend models/analysis.py).
  heat_pumps?: number;
  grid_points?: number;
  combinations?: number;
  cop_evaluations?: number;
  cop_predictions?: number;
  duration_ms?: number | null;
  source_T_min?: number | null;
  source_T_max?: number | null;
  source_Q_max?: number | null;
  sink_T_min?: number | null;
  sink_T_max?: number | null;
  sink_Q_max?: number | null;
  model_T_source_min?: number | null;
  model_T_sink_min?: number | null;
  candidates_total: number;
  rejected_sink_range: number;
  rejected_source_range: number;
  rejected_no_demand: number;
  rejected_no_source_heat: number;
  accepted_full: number;
  accepted_source_limited: number;
  accepted_demand_limited?: number;
  messages: string[];
}

/** A COP correlation typed in by the user, evaluated safely on the backend. */
export interface CopFormulaSpec {
  name: string;
  expression: string;
  enabled: boolean;
  /** Validity envelope — outside it the pump is simply not offered. */
  T_source_min: number;
  T_source_max: number;
  T_sink_min: number;
  T_sink_max: number;
  cop_min: number;
  cop_max: number;
  medium_sink: string;
  hp_level: string;
}

export interface CopFormulaValidateResult {
  valid: boolean;
  cop?: number | null;
  error?: string | null;
  variables: Record<string, string>;
  functions: string[];
}

/** One trained heat pump at four chosen temperatures (°C, shifted scale). */
export interface CopPointRequest {
  refrigerant: string;
  medium_sink: string;
  T_source_in: number;
  T_source_out: number;
  T_sink_in: number;
  T_sink_out: number;
  /** Which model's COP the heat balance is worked out with ('4t' standard). */
  cop_model?: CopModel;
  /** ΔTmin: Carnot reads the real temperatures, ΔTmin/2 off these. */
  delta_t_min?: number;
  /** The temperatures are moved to what the pump sees in this case first. */
  integration?: Integration;
  /** What a water circuit costs on its side, in K (ΔTmin/2 when not given). */
  circuit_dt?: number;
  /** The optimization's profiles and where the point stands on them: the
   *  answer then carries the balance of waste heat and demand. */
  source_profile?: Profile;
  sink_profile?: Profile;
  T_source_profile?: number;
  T_sink_profile?: number;
  /** Sink duty where the sink profile has no points. */
  q_sink_default?: number;
}

/** A source or sink profile: duty H (kW) over temperature T (°C, ascending). */
export interface Profile {
  H: number[];
  T: number[];
}

export interface CopPointBalance {
  /** Waste heat the pump draws for the whole sink duty: Q_sink·(COP−1)/COP. */
  needed: number;
  /** Electricity: Q_sink / COP. */
  p_el: number;
  /** available − needed. */
  gap: number;
  state: 'balanced' | 'source_limited' | 'demand_limited';
  /** Sink duty the available waste heat can carry. */
  q_sink_possible: number;
}

export interface CopPointResult {
  cop_4t: number;
  cop_2t: number;
  carnot_50: number | null;
  carnot_ideal: number | null;
  /** What falls outside the training data or flows the wrong way. */
  checks: Array<{ code: string; value?: number | null; min?: number | null; max?: number | null }>;
  /** With profiles in the request: demand off the sink profile, waste heat
   *  off the source profile, and their balance at cop_2t. */
  q_sink?: number | null;
  q_available?: number | null;
  balance?: CopPointBalance | null;
}

/** Which trained COP model scores the refrigerants: source return + sink supply
 *  only ('2t'), or all four temperatures with the other two taken from the pinch. */
export type CopModel = '2t' | '4t';

/** A heat pump temperature the optimization can search along its profile. */
export type SearchTemp = 'source_in' | 'source_out' | 'sink_in' | 'sink_out';

/** How the heat pump is connected to the process (EUSI sketch). direct: the
 *  streams run through evaporator and condenser; indirect_*: a water circuit
 *  with one more heat exchanger on that side, which costs one more ΔTmin. */
export type Integration = 'direct' | 'indirect_sink' | 'indirect_source' | 'indirect_both';
export const INTEGRATIONS: Integration[] = [
  'direct',
  'indirect_sink',
  'indirect_source',
  'indirect_both',
];

export interface HPIOptimizationRequest {
  pinch_result: PinchResult;
  profile_mode?: ProfileMode;
  cop_formula?: CopFormulaSpec | null;
  custom_cop_model?: CustomCopModelSpec | null;
  cop_model?: CopModel;
  /** Share of the maximum heat recovery credited, % (net_load only). */
  recovery_pct?: number;
  /** Language of the diagnostic messages. */
  lang?: string;
  /** The temperatures searched along the profiles; the rest sit at the pinch. */
  search_temps?: SearchTemp[];
  integration?: Integration;
  circuit_dt?: number;
}

export interface HPIOptimizationResult {
  feasible_points: OptimizedIntegrationPoint[];
  max_q_point: OptimizedIntegrationPoint | null;
  original_gcc: { H: number[]; T: number[] };
  /** Source/sink profiles the optimization ran on, for the selected profile_mode. */
  pocketless_source: { H: number[]; T: number[] };
  pocketless_sink: { H: number[]; T: number[] };
  profile_mode: ProfileMode;
  diagnostics?: HPIOptimizationDiagnostics;
}

// ---------------------------------------------------------------------------
// Local UI types (frontend-only)
// ---------------------------------------------------------------------------

export interface EnergyDemandLocal {
  heat_demand: number;
  cooling_demand: number;
  selected_heat_streams: string[];
  selected_cooling_streams: string[];
}

export interface StreamInfo {
  tin: number | null;
  tout: number | null;
  mdot: number | null;
  cp: number | null;
  CP: number | null;
  Q: number | null;
  type: 'Hot stream (Heat Source)' | 'Cold stream (Heat sink)' | null;
  /** Steam entered by its pressure: saturation temperature, heat of
   *  vaporisation, and the parts the analysis gets as streams of their own. */
  steam?: {
    pAbs: number;
    tSat: number;
    hFg: number;
    segments: { tin: number; tout: number; CP: number; part: string }[];
  };
}
