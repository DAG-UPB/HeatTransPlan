"""
Analysis request/response models for pinch analysis, HPI, and status quo comparison.
"""

from __future__ import annotations
from typing import Annotated, Any, Dict, List, Literal, Optional, Union
from pydantic import BaseModel, Field, computed_field

from app.models.cop_training import (
    ENVELOPE_COP_MAX, ENVELOPE_T_MAX, ENVELOPE_T_MIN, CustomCopModelSpec,
)
from app.services import pinch_figures


# How much internal heat recovery is credited before the heat pump is placed.
#   net_load    pocket-free GCC split into source/sink (full recovery, default)
#   composite   hot/cold composite curves, no recovery at all
ProfileMode = Literal["net_load", "composite"]

# Limits on what a request may ask the server to compute. Far above any real
# site, so they only stop requests built to tie the server up.
#   streams: a large site has a few dozen; the pinch cost grows with the square
#   temperatures: absolute zero up to furnace flue gas, °C
#   curve points: an H-T curve has about two points per stream
MAX_PINCH_STREAMS = 500
T_LOWEST = -273.15
T_HIGHEST = 2000.0
MAX_CURVE_POINTS = 20_000

Temperature = Annotated[float, Field(ge=T_LOWEST, le=T_HIGHEST)]
CurvePoints = Annotated[List[float], Field(max_length=MAX_CURVE_POINTS)]
Curve = Annotated[Dict[str, CurvePoints], Field(max_length=8)]
CurveRows = Annotated[List[Dict[str, float]], Field(max_length=MAX_CURVE_POINTS)]


# ---------------------------------------------------------------------------
# Pinch Analysis
# ---------------------------------------------------------------------------

class PinchStream(BaseModel):
    """A single stream for pinch analysis input."""
    name: str = Field("", max_length=1000)
    CP: float = Field(allow_inf_nan=False)  # Heat capacity rate (kW/°C)
    T_supply: Temperature      # Supply temperature (°C)
    T_target: Temperature      # Target temperature (°C)


class PinchRequest(BaseModel):
    """Input to the pinch analysis endpoint."""
    streams: List[PinchStream] = Field(max_length=MAX_PINCH_STREAMS)
    T_min: float = Field(ge=0, le=200)  # Minimum temperature difference (°C)


class CompositeDiagramData(BaseModel):
    """H-T data for hot and cold composite curves."""
    hot: Curve = Field(default_factory=lambda: {"H": [], "T": []})
    cold: Curve = Field(default_factory=lambda: {"H": [], "T": []})


class PinchResult(BaseModel):
    """Full output of pinch analysis."""
    pinch_temperature: float
    hot_utility: float          # Minimum hot utility (kW)
    cold_utility: float         # Minimum cold utility (kW)
    T_min: float = Field(allow_inf_nan=False)
    temperatures: CurvePoints   # Sorted shifted temperature intervals
    # Problem table
    problem_table: CurveRows
    # Heat cascade
    heat_cascade: CurveRows
    unfeasible_heat_cascade: CurveRows
    # Diagrams (lists of H, T values for plotting)
    shifted_composite_diagram: CompositeDiagramData = Field(default_factory=CompositeDiagramData)
    composite_diagram: CompositeDiagramData = Field(default_factory=CompositeDiagramData)
    grand_composite_curve: Curve = Field(default_factory=lambda: {"H": [], "T": []})
    # Stream info for labelling charts. The heat pump endpoints rerun the
    # pinch from these, so there may be no more than in a PinchRequest; the
    # search checks the temperature span it gets (optimization/search.py).
    streams_data: List[Dict[str, Any]] = Field(default_factory=list, max_length=MAX_PINCH_STREAMS)

    # Derived from the fields above (app/services/pinch_figures.py), sent with
    # every answer so the page only shows them. Recomputed, never read from a
    # request: a pinch result sent back cannot bring other values.
    @computed_field
    @property
    def total_hot_duty(self) -> float:
        """Heat the hot streams give off, kW."""
        return pinch_figures.total_hot_duty(self.streams_data)

    @computed_field
    @property
    def max_heat_recovery(self) -> float:
        """Heat recovered between streams at full recovery, kW."""
        return pinch_figures.max_heat_recovery(self.streams_data, self.cold_utility)

    @computed_field
    @property
    def gcc_pockets(self) -> Dict[str, Any]:
        """Pockets of the grand composite curve: polygons x, y (None between
        pockets) and the heat exchanged inside them, kW."""
        gcc = self.grand_composite_curve
        return pinch_figures.gcc_pockets(gcc.get("H", []), gcc.get("T", []), self.pinch_temperature)


# ---------------------------------------------------------------------------
# Heat Pump Integration
# ---------------------------------------------------------------------------

class HeatPumpEntry(BaseModel):
    """Detailed summary of an available heat pump."""
    name: str
    cop: Optional[float] = None
    t_source: Optional[float] = None
    t_sink: Optional[float] = None
    q_source: Optional[float] = None
    q_sink: Optional[float] = None
    coverage: Optional[float] = None
    available: bool = True
    reason: str = ""
    calculation_details: Optional[str] = None

class HPIRequest(BaseModel):
    """Input to the HPI endpoint."""
    pinch_result: PinchResult
    hp_types: List[str] = Field(
        default_factory=lambda: [
            "Prototypical Stirling",
            "VHTHP (HFC/HFO)",
            "SHP and HTHPs (HFC/HFO)",
            "SHP and HTHPs (R717)",
            "Carnot",
        ]
    )
    profile_mode: ProfileMode = "net_load"


class HPIntegrationResult(BaseModel):
    """Result for a single heat pump type."""
    hp_type: str
    COP: Optional[float] = None
    Q_ko: Optional[float] = None      # Condenser heat (kW)
    Q_ev: Optional[float] = None      # Evaporator heat (kW)
    T_source: Optional[float] = None
    T_sink: Optional[float] = None
    delta_T: Optional[float] = None
    feasible: bool = False
    # GCC integration points for charting
    source_points: Dict[str, List[float]] = Field(default_factory=lambda: {"H": [], "T": []})
    sink_points: Dict[str, List[float]] = Field(default_factory=lambda: {"H": [], "T": []})


class HPIResult(BaseModel):
    """Output of HPI analysis — one entry per HP type evaluated."""
    integrations: List[HPIntegrationResult] = Field(default_factory=list)
    heat_pumps: List[HeatPumpEntry] = Field(default_factory=list)
    excluded_heat_pumps: List[HeatPumpEntry] = Field(default_factory=list)
    gcc_data: Dict[str, List[float]] = Field(default_factory=lambda: {"H": [], "T": []})
    profile_mode: ProfileMode = "net_load"
    # Source/sink profiles the integration actually ran on
    source_profile: Dict[str, List[float]] = Field(default_factory=lambda: {"H": [], "T": []})
    sink_profile: Dict[str, List[float]] = Field(default_factory=lambda: {"H": [], "T": []})


# ---------------------------------------------------------------------------
# Status Quo Comparison
# ---------------------------------------------------------------------------

class EnergyDemand(BaseModel):
    """Current energy demand for one stream (user-entered)."""
    stream_name: str = ""
    heating_kW: float = 0.0
    cooling_kW: float = 0.0


class StatusQuoRequest(BaseModel):
    """Input to the status quo comparison endpoint."""
    current_demands: List[EnergyDemand]
    pinch_hot_utility: float
    pinch_cold_utility: float


class StatusQuoResult(BaseModel):
    """Comparison of current vs pinch-optimal demands."""
    total_current_heating: float
    total_current_cooling: float
    pinch_hot_utility: float
    pinch_cold_utility: float
    heating_savings_kW: float
    cooling_savings_kW: float
    heating_savings_pct: float
    cooling_savings_pct: float


# ---------------------------------------------------------------------------
# HPI Optimization
# ---------------------------------------------------------------------------

class OptimizedIntegrationPoint(BaseModel):
    T_source: float
    T_sink: float
    Q_source: float
    # Duty the heat pump actually delivers to the sink. Equal to Q_demand_total
    # when the source can cover it, otherwise limited by the available source
    # heat (source_limited = True).
    Q_demand: float
    COP: float
    refrigerant: str
    medium_sink: str
    refrigerant_type: str
    hp_level: str
    # Full sink requirement above T_sink, i.e. what a source-unlimited heat pump
    # would deliver. Kept next to Q_demand so partial coverage stays visible.
    Q_demand_total: Optional[float] = None
    source_limited: bool = False
    # True when the sink demand runs out before the source heat does: the pump
    # draws less than the waste heat available at T_source, so the point sits
    # off the source profile with the remainder left to cold utility.
    demand_limited: bool = False
    # How this point's COP was arrived at: the published formula with the
    # point's own temperatures substituted, shown behind a help bulb.
    calculation_details: Optional[str] = None
    # True for the literature technology archetypes (Carnot, VHTHP, ...) swept
    # through the same grid as the trained refrigerants. Their COP comes from a
    # published regression rather than the model, so the UI keeps them visually
    # apart instead of ranking them against real machines.
    theoretical: bool = False
    # The two temperatures the 4-temperature model took from the pinch rather
    # than from the grid. None when the 2-temperature model scored the point.
    T_vorlauf_quelle: Optional[float] = None
    T_ruecklauf_senke: Optional[float] = None


class HPIOptimizationDiagnostics(BaseModel):
    """
    Why the optimization found little or nothing.

    Filled on every run, so an empty result set can explain itself instead of
    just being empty.
    """
    source_T_min: Optional[float] = None
    source_T_max: Optional[float] = None
    source_Q_max: Optional[float] = None
    sink_T_min: Optional[float] = None
    sink_T_max: Optional[float] = None
    sink_Q_max: Optional[float] = None
    # Lowest source / sink temperature any refrigerant in the COP model supports
    model_T_source_min: Optional[float] = None
    model_T_sink_min: Optional[float] = None
    # The size of the search, for the page to show: heat pumps (real machines,
    # archetypes, a user formula or trained model) x the source x sink
    # temperature grid = combinations looked at. Of those, the COP is computed
    # only where the machine can run: cop_evaluations in all,
    # cop_predictions of them by a model (the built-in network or a trained
    # one; archetypes and user formulas are not predictions). duration_ms is
    # the optimization's own time on the server.
    heat_pumps: int = 0
    grid_points: int = 0
    combinations: int = 0
    cop_evaluations: int = 0
    cop_predictions: int = 0
    duration_ms: Optional[float] = None
    # Candidate (refrigerant x sink temperature) combinations by outcome
    candidates_total: int = 0
    rejected_sink_range: int = 0
    rejected_source_range: int = 0
    rejected_no_demand: int = 0
    rejected_no_source_heat: int = 0
    accepted_full: int = 0
    accepted_source_limited: int = 0
    # Full-coverage points that still leave waste heat unused at T_source.
    accepted_demand_limited: int = 0
    # Source-limited points that would have covered a negligible share of the
    # demand and were left out of feasible_points.
    dropped_negligible: int = 0
    messages: List[str] = Field(default_factory=list)

class CopFormulaSpec(BaseModel):
    """A COP correlation typed in by the user instead of read from the model.

    The expression is never executed as written — app.utils.cop_formula parses
    it and whitelists every AST node first. The envelope mirrors the fields each
    entry in cop_ranges.json carries, so a custom pump flows through the
    optimisation loop exactly like a model-backed one.
    """
    name: str = Field(default="Custom formula", max_length=60)
    expression: str = Field(max_length=500)
    enabled: bool = True

    # Validity envelope. Outside it the pump is simply not offered, the same way
    # a model-backed alternative is rejected outside its trained range.
    T_source_min: float = Field(0.0, ge=ENVELOPE_T_MIN, le=ENVELOPE_T_MAX)
    T_source_max: float = Field(200.0, ge=ENVELOPE_T_MIN, le=ENVELOPE_T_MAX)
    T_sink_min: float = Field(0.0, ge=ENVELOPE_T_MIN, le=ENVELOPE_T_MAX)
    T_sink_max: float = Field(250.0, ge=ENVELOPE_T_MIN, le=ENVELOPE_T_MAX)
    cop_min: float = Field(1.0, ge=0, le=ENVELOPE_COP_MAX)
    cop_max: float = Field(20.0, ge=0, le=ENVELOPE_COP_MAX)

    # Shown in the results table so a custom entry is distinguishable at a glance.
    medium_sink: str = Field(default="Custom", max_length=40)
    hp_level: str = Field(default="1", max_length=10)



class CopFormulaValidateRequest(BaseModel):
    """Check a formula (and preview one value) without running the optimisation."""
    expression: str = Field(max_length=500)
    T_source: float = Field(60.0, allow_inf_nan=False)
    T_sink: float = Field(110.0, allow_inf_nan=False)


class CopPointProfile(BaseModel):
    """A source or sink profile: duty H (kW) over temperature T (°C, ascending)."""
    H: List[float] = Field(default_factory=list, max_length=100_000)
    T: List[float] = Field(default_factory=list, max_length=100_000)


class CopPointBalance(BaseModel):
    #: Waste heat the pump draws for the whole sink duty: Q_sink·(COP−1)/COP.
    needed: float
    #: Electricity: Q_sink / COP.
    p_el: float
    #: Waste heat available − needed.
    gap: float
    #: balanced (within 1 %, at least 1 kW), source_limited or demand_limited.
    state: str
    #: Sink duty the available waste heat can carry.
    q_sink_possible: float


class CopPointRequest(BaseModel):
    """One operating point to rate: a trained heat pump and its four
    temperatures (°C, on the shifted scale the optimization uses)."""
    refrigerant: str = Field(max_length=64)
    medium_sink: str = Field(max_length=32)
    T_source_in: float
    T_source_out: float
    T_sink_in: float
    T_sink_out: float
    # ΔTmin of the pinch: Carnot reads the real temperatures, ΔTmin/2 off these.
    delta_t_min: float = Field(0.0, ge=0)
    # As in HPIOptimizationRequest: the temperatures above are moved to what the
    # heat pump sees in this integration case before any model reads them.
    # Which model's COP the heat balance below is worked out with.
    cop_model: Literal["2t", "4t"] = "4t"
    integration: Optional[Literal["direct", "indirect_sink", "indirect_source", "indirect_both"]] = None
    # The extra temperature a water circuit costs on its side, in K: ΔTmin/2
    # when not given (the pump then sits at T* there); any value can be set.
    circuit_dt: Optional[float] = Field(None, ge=0, le=100)
    # The optimization's profiles (pocketless_source / pocketless_sink of its
    # result) and where on them the point stands: with these the answer also
    # carries the balance of waste heat and demand (app/services/optimization/balance.py).
    source_profile: Optional[CopPointProfile] = None
    sink_profile: Optional[CopPointProfile] = None
    T_source_profile: Optional[float] = None
    T_sink_profile: Optional[float] = None
    # Sink duty where the sink profile has no points.
    q_sink_default: Optional[float] = None


class CopPointCheck(BaseModel):
    #: source_spread / sink_spread (outside the training data), source_reversed /
    #: sink_reversed (flows the wrong way), source_range / sink_range (outside
    #: the heat pump's envelope).
    code: str
    value: Optional[float] = None
    min: Optional[float] = None
    max: Optional[float] = None


class CopPointResult(BaseModel):
    cop_4t: float
    cop_2t: float
    carnot_50: Optional[float] = None
    carnot_ideal: Optional[float] = None
    checks: List[CopPointCheck] = Field(default_factory=list)
    # With the profiles in the request: the demand off the sink profile, the
    # waste heat off the source profile, and their balance at cop_2t.
    q_sink: Optional[float] = None
    q_available: Optional[float] = None
    balance: Optional[CopPointBalance] = None


class CopFormulaValidateResult(BaseModel):
    valid: bool
    cop: Optional[float] = None
    error: Optional[str] = None
    #: Variable name -> human description, so the UI lists what may be used.
    variables: Dict[str, str] = Field(default_factory=dict)
    functions: List[str] = Field(default_factory=list)


class HPIOptimizationRequest(BaseModel):
    """Input to the HPI optimization endpoint."""
    pinch_result: PinchResult
    profile_mode: ProfileMode = "net_load"
    # Optional user-supplied correlation, evaluated alongside the trained model
    # so the two can be compared in the same chart and table.
    cop_formula: Optional[CopFormulaSpec] = None
    # "4t" (standard, more accurate: MAE 0.06 against 0.22): all four
    # temperatures, the inlets toward the pinch, capped at the training data's
    # spread (capped_inlets). "2t": source return + sink supply only.
    cop_model: Literal["2t", "4t"] = "4t"
    # Share of the maximum heat recovery credited, %. Below 100 (net_load only)
    # the heat not recovered flows through the pinch: GCC and profiles shift.
    recovery_pct: float = Field(100.0, ge=0, le=100)
    # Language of the diagnostic messages ("en" or "de").
    lang: str = "en"
    # A network the user trained on their own data (COP training module);
    # offered next to the shipped model like cop_formula.
    custom_cop_model: Optional[CustomCopModelSpec] = None
    # Which of the heat pump's four temperatures follow the search along the
    # profiles; the others stay at the pinch (source side pinch − ΔTmin/2, sink
    # side pinch + ΔTmin/2). Each model reads the ones it uses.
    search_temps: List[Literal["source_in", "source_out", "sink_in", "sink_out"]] = Field(
        default_factory=lambda: ["source_out", "sink_out"], max_length=4)
    # Temperature scale the heat pump models see (TEMP_SCALES in
    # optimization/alternatives.py): "double" fixed at pinch ∓ ΔTmin/2 on the
    # shifted grid (ΔTmin/2 counted twice), "shifted" fixed at the pinch (the
    # literature's convention), "real" the process streams' own temperatures.
    temp_scale: Literal["double", "shifted", "real"] = "shifted"
    # How the heat pump is connected (INTEGRATIONS in optimization/alternatives.py);
    # when given it replaces temp_scale. direct: the process streams run through
    # evaporator and condenser: source T* + ΔTmin/2, sink T* − ΔTmin/2.
    # indirect_*: a water circuit with one more heat exchanger on that side
    # costs another ΔTmin/2 there, the pump sees T* itself (108 needed → 113).
    integration: Optional[Literal["direct", "indirect_sink", "indirect_source", "indirect_both"]] = None
    # The extra temperature a water circuit costs on its side, in K: ΔTmin/2
    # when not given (the pump then sits at T* there); any value can be set.
    circuit_dt: Optional[float] = Field(None, ge=0, le=100)


class HPIOptimizationResult(BaseModel):
    feasible_points: List[OptimizedIntegrationPoint]
    max_q_point: Optional[OptimizedIntegrationPoint] = None
    original_gcc: Dict[str, List[float]] = Field(default_factory=lambda: {"H": [], "T": []})
    # Source/sink profiles the optimization ran on. Named "pocketless_*" for the
    # net_load mode they were introduced for; they hold whichever profiles the
    # selected profile_mode produced.
    pocketless_source: Dict[str, List[float]] = Field(default_factory=lambda: {"H": [], "T": []})
    pocketless_sink: Dict[str, List[float]] = Field(default_factory=lambda: {"H": [], "T": []})
    profile_mode: ProfileMode = "net_load"
    diagnostics: HPIOptimizationDiagnostics = Field(default_factory=HPIOptimizationDiagnostics)
