"""
Analysis router — pinch, HPI, status quo, report endpoints.
"""

import math

from fastapi import APIRouter, HTTPException
from fastapi.responses import HTMLResponse
from pydantic import ValidationError

from app.models.analysis import (
    PinchRequest, PinchResult,
    HPIRequest, HPIResult,
    StatusQuoRequest, StatusQuoResult,
    HPIOptimizationRequest, HPIOptimizationResult,
    CopFormulaValidateRequest, CopFormulaValidateResult,
    CopPointRequest, CopPointResult,
)
from app.services.optimization.alternatives import _load_model_and_data, cop_at
from app.services.optimization.balance import point_balance
from app.models.economics import EconomicsRequest, ProjectAnalysisRequest
from app.services.project_analysis import analyse_project
from app.models.report import ReportRequest
from app.services.economics import DEFAULTS as ECON_DEFAULTS, PRESETS as ECON_PRESETS, economics, economics_payload
from app.services.analysis_service import run_pinch, run_hpi, run_status_quo
from app.services.optimization import run_hpi_optimization
from app.services.optimization.search import SearchTooLarge
from app.utils.cop_formula import (
    ALLOWED_FUNCS,
    FORMULA_VARIABLES,
    FormulaError,
    cop_from_formula,
)
from app.services.report import generate_html_report
from app.services.map_service import MapImageTooLarge

router = APIRouter()

# The endpoints that compute are plain `def`: FastAPI runs them in its thread
# pool, so a one-second optimisation does not hold up every other request
# (live sessions, the MCP server, other users) the way `async def` would.


@router.post("/pinch", response_model=PinchResult)
def pinch_analysis(request: PinchRequest):
    """Run pinch analysis on provided streams."""
    from app.modules.pinch.streams import TooFewStreams
    try:
        return run_pinch(request)
    except TooFewStreams as exc:
        # The caller's selection, not a server fault.
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@router.post("/hpi", response_model=HPIResult)
def heat_pump_integration(request: HPIRequest):
    """Run heat pump integration analysis."""
    return run_hpi(request)


@router.post("/hpi-optimization", response_model=HPIOptimizationResult)
def heat_pump_integration_optimization(request: HPIOptimizationRequest):
    """Run data-driven heat pump integration optimization."""
    try:
        return run_hpi_optimization(request)
    except FormulaError as exc:
        # A bad formula is the caller's mistake, not a server fault.
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except SearchTooLarge as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@router.get("/cop-point/options")
def cop_point_options():
    """Every heat pump the trained models know, with its range: the choices of
    the COP model page."""
    _, alts = _load_model_and_data()
    keys = ("name", "medium_sink", "refrigerant_type", "hp_level", "T_src_min", "T_src_max",
            "T_sink_min", "T_sink_max")
    return [{k: a[k] for k in keys} for a in alts]


@router.post("/cop-point", response_model=CopPointResult)
def cop_point(request: CopPointRequest):
    """The COP of one heat pump at four chosen temperatures, every way the
    optimization rates it (4- and 2-temperature model, Carnot). For the heat
    pump view, where the temperatures are tried out by hand."""
    try:
        out = cop_at(request.refrigerant, request.medium_sink, request.T_source_in,
                     request.T_source_out, request.T_sink_in, request.T_sink_out,
                     request.delta_t_min, request.integration, request.circuit_dt)
    except KeyError as exc:
        raise HTTPException(404, str(exc.args[0]))
    if request.source_profile is not None or request.sink_profile is not None:
        out.update(point_balance(
            out["cop_4t"] if request.cop_model == "4t" else out["cop_2t"], request.source_profile, request.sink_profile,
            request.T_source_out if request.T_source_profile is None else request.T_source_profile,
            request.T_sink_out if request.T_sink_profile is None else request.T_sink_profile,
            request.q_sink_default,
        ))
    return out


@router.post("/cop-formula/validate", response_model=CopFormulaValidateResult)
def validate_cop_formula(request: CopFormulaValidateRequest):
    """Check a user COP formula and evaluate it at one sample point.

    Called as the user types, so it must stay cheap — it never touches the
    optimisation. Always returns 200: an invalid formula is a normal state of
    a field being edited, reported in `error` rather than as an HTTP failure.
    """
    common = {
        "variables": FORMULA_VARIABLES,
        "functions": sorted(ALLOWED_FUNCS),
    }
    try:
        cop = cop_from_formula(request.expression, request.T_source, request.T_sink)
        value = float(cop)
    except FormulaError as exc:
        return CopFormulaValidateResult(valid=False, error=str(exc), **common)

    if not math.isfinite(value):
        return CopFormulaValidateResult(
            valid=False,
            error="The formula is undefined at this operating point.",
            **common,
        )
    return CopFormulaValidateResult(valid=True, cop=value, **common)


@router.post("/project")
def project_analysis(request: ProjectAnalysisRequest):
    """The Potential Analysis page's whole chain on a project: selected
    streams, pinch, heat pump integration, optimization and (with
    economics_form) the economic analysis."""
    try:
        return analyse_project(
            request.state, request.selected_streams, request.t_min, request.profile_mode,
            request.recovery_pct, request.cop_model, request.cop_formula, request.custom_cop_model,
            request.economics_form, request.ref_type, request.selected_points, request.lang,
        )
    except FormulaError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except SearchTooLarge as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    except ValidationError as exc:
        # The project's streams, checked on their way into the pinch analysis
        # (app/models/analysis.py): outside the limits there, a clear 422.
        raise HTTPException(status_code=422, detail=_validation_message(exc)) from exc


def _validation_message(exc: ValidationError) -> str:
    first = exc.errors()[0]
    where = ".".join(str(p) for p in first.get("loc", ()))
    return f"{where}: {first.get('msg', 'invalid value')}" if where else first.get("msg", "invalid value")


@router.get("/economics/defaults")
async def economics_defaults():
    """Default inputs of the economic analysis and the reference-heater presets."""
    return {"form": ECON_DEFAULTS, "presets": ECON_PRESETS}


@router.post("/economics")
def economic_analysis(request: EconomicsRequest):
    """Economic analysis of the analysed heat pump against the reference
    heater: results, price sensitivity, economic size, NPV over time.
    null when there is no pump to analyse."""
    form = {**ECON_DEFAULTS, **request.form}
    return economics_payload(
        economics(form, request.ref_type, request.selected_points, request.optimization, request.sens_base,
                  request.sens_x, request.sens_y, request.impact_step, request.impact_steps)
    )


@router.post("/status-quo", response_model=StatusQuoResult)
def status_quo_comparison(request: StatusQuoRequest):
    """Compare current energy demands against pinch minimum."""
    return run_status_quo(request)


@router.post("/report")
def generate_report(request: ReportRequest):
    """Generate an HTML report and return it as a downloadable file."""
    try:
        html = generate_html_report(request)
    except MapImageTooLarge as exc:
        raise HTTPException(status_code=413, detail=str(exc)) from exc
    return HTMLResponse(
        content=html,
        headers={
            "Content-Disposition": "attachment; filename=heat_integration_report.html"
        },
    )


@router.post("/map-preview")
def get_map_preview(request: ReportRequest):
    """Generate process map with drawn streams."""
    from app.services.map_service import generate_process_map_b64
    try:
        b64 = generate_process_map_b64(request)
    except MapImageTooLarge as exc:
        raise HTTPException(status_code=413, detail=str(exc)) from exc
    return {"map_b64": b64}
