"""The standard process models (repository folder process_models/): what the
data collection offers, and running one.

The package is plain Python; each model declares its inputs (label, unit,
required, default, example, choices, manuscript reference) and returns the
energy demand and the process streams (T in / out, CP, Q) a subprocess gets.
Its P&IDs are SVG files next to the models; they are not part of the
installed package, so PROCESS_MODELS_DIR points at the folder (in the image
/opt/process_models/process_models, in a checkout the repository folder).
"""

from __future__ import annotations

import importlib
import math
import os
from pathlib import Path
from typing import Any, Dict, List, Optional

_REPO_DIR = Path(__file__).resolve().parents[3] / "process_models" / "process_models"
MODELS_DIR = Path(os.environ.get("PROCESS_MODELS_DIR", str(_REPO_DIR)))

try:  # the package is optional: without it the data collection offers no models
    from process_models import PROCESSES, resolve_inputs
except ModuleNotFoundError:  # pragma: no cover - only without the package
    PROCESSES, resolve_inputs = {}, None


class ModelError(ValueError):
    """Inputs a model refuses (missing, out of range, physically impossible)."""


def _plain(v: Any) -> Any:
    """JSON-safe: tuples as lists, non-finite numbers as None."""
    if isinstance(v, float) and not math.isfinite(v):
        return None
    if isinstance(v, (list, tuple)):
        return [_plain(x) for x in v]
    return v


def _derived_keys(m) -> set:
    """The optional inputs the model works out itself when left empty (e.g.
    cp and enthalpy from the chosen substance)."""
    if m.derive_defaults is None:
        return set()
    values = {s.key: (s.example if s.required else s.default) for s in m.inputs}
    try:
        return set(m.derive_defaults(values))
    except Exception:  # a model that cannot derive from these values derives nothing
        return set()


def catalogue() -> List[Dict[str, Any]]:
    """Every model with its inputs, for the selection and the form."""
    out = []
    for key, m in PROCESSES.items():
        derived = _derived_keys(m)
        out.append({
            "key": key,
            "name": m.name,
            "version": m.version,
            "process_type": m.process_type,
            "category": m.category,
            "manuscript_refs": m.manuscript_refs,
            "examples": list(getattr(m, "examples", ())),
            "has_pid": pid_path(key) is not None,
            "inputs": [{
                "key": s.key, "label": s.label, "unit": s.unit, "required": s.required,
                "symbol": s.symbol, "default": _plain(s.default), "example": _plain(s.example),
                "kind": s.kind, "choices": _plain(list(s.choices)), "ref": s.ref, "note": s.note,
                "derived": s.key in derived,
            } for s in m.inputs],
        })
    return out


def pid_path(key: str) -> Optional[Path]:
    """The model's P&ID, if the folder has one (keys are the registry's own)."""
    if key not in PROCESSES:
        return None
    p = MODELS_DIR / key / "pid.svg"
    return p if p.is_file() else None


def _compute(key: str, inputs: Dict[str, Any]):
    """The model, its result and the inputs as used, for these inputs."""
    model = PROCESSES.get(key)
    if model is None:
        raise KeyError(key)
    # An empty field counts as not given (a default or a derived value is used).
    given = {k: v for k, v in inputs.items() if v is not None and v != ""}
    try:
        values, audit = resolve_inputs(model, given)
        return model, model.run(values), audit
    except (KeyError, ValueError, TypeError, ZeroDivisionError) as exc:
        raise ModelError(str(exc).strip("'\"")) from exc


def draw_pid(key: str, inputs: Dict[str, Any]) -> Optional[str]:
    """The model's P&ID drawn with these inputs and their result (SVG text),
    or None for a model without a drawing. Made per request, kept nowhere."""
    _, result, _ = _compute(key, inputs)
    try:
        mod = importlib.import_module(f"process_models.{key}.pid")
        from process_models.pid_kit import to_svg
    except ModuleNotFoundError:
        return None
    try:
        return to_svg(mod.draw_pid(result))
    except (KeyError, ValueError, TypeError, ZeroDivisionError) as exc:
        raise ModelError(str(exc).strip("'\"")) from exc


def pid_parts(key: str, inputs: Dict[str, Any]) -> Optional[Dict[str, Any]]:
    """The same P&ID as parts the app draws itself (lines, shapes, texts with
    their positions; pid_kit.to_shapes), or None for a model without one."""
    _, result, _ = _compute(key, inputs)
    try:
        mod = importlib.import_module(f"process_models.{key}.pid")
        from process_models.pid_kit import to_shapes
    except ModuleNotFoundError:
        return None
    try:
        return to_shapes(mod.draw_pid(result))
    except (KeyError, ValueError, TypeError, ZeroDivisionError) as exc:
        raise ModelError(str(exc).strip("'\"")) from exc


def run(key: str, inputs: Dict[str, Any]) -> Dict[str, Any]:
    """Run one model: its energy summary, the streams it hands to the pinch
    analysis, the inputs as used (with their source) and its warnings."""
    model, result, audit = _compute(key, inputs)
    try:
        summary = result.summary()
        streams = result.stream_table()
    except (KeyError, ValueError, TypeError, ZeroDivisionError) as exc:
        raise ModelError(str(exc).strip("'\"")) from exc
    return {
        "key": key,
        "name": model.name,
        "version": model.version,
        "summary": [{k: _plain(v) for k, v in row.items()} for row in summary],
        "streams": [{k: _plain(v) for k, v in row.items()} for row in streams],
        "audit": [{k: _plain(v) for k, v in row.items()} for row in audit],
        "warnings": list(getattr(result, "warnings", []) or []),
    }
