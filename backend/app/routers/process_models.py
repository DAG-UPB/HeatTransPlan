"""The standard process models in the data collection: list them, show a
model's P&ID, run one on the user's inputs (app/services/process_models.py)."""

from typing import Any, Dict

from fastapi import APIRouter, HTTPException
from fastapi.responses import Response
from pydantic import BaseModel, Field

from app.services import process_models as pm

router = APIRouter()


class RunRequest(BaseModel):
    # Input key -> value (a number, or one of a choice's options); an empty
    # value means "use the default".
    inputs: Dict[str, Any] = Field(default_factory=dict, max_length=100)


@router.get("")
def list_models():
    """Every standard process model with the inputs its form asks for."""
    return pm.catalogue()


@router.get("/{key}/pid.svg")
def model_pid(key: str):
    """The model's P&ID drawing. Served as an image: a script in it would not
    run in an <img>, and the policy below stops it if the file is opened."""
    path = pm.pid_path(key)
    if path is None:
        raise HTTPException(404, "No P&ID for this model")
    return Response(
        path.read_bytes(),
        media_type="image/svg+xml",
        headers={
            "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; img-src data:",
            "Cache-Control": "public, max-age=3600",
        },
    )


@router.post("/{key}/run")
def run_model(key: str, request: RunRequest):
    """Energy demand and process streams of the model for these inputs."""
    try:
        return pm.run(key, request.inputs)
    except KeyError:
        raise HTTPException(404, f"Unknown process model '{key}'")
    except pm.ModelError as exc:
        raise HTTPException(422, str(exc))


@router.post("/{key}/pid.svg")
def model_pid_for(key: str, request: RunRequest):
    """The model's P&ID drawn with these inputs: the numbers in it are the
    user's, not the example's. Same image policy as the stored drawing."""
    try:
        svg = pm.draw_pid(key, request.inputs)
    except KeyError:
        raise HTTPException(404, f"Unknown process model '{key}'")
    except pm.ModelError as exc:
        raise HTTPException(422, str(exc))
    if svg is None:
        raise HTTPException(404, "No P&ID for this model")
    return Response(
        svg,
        media_type="image/svg+xml",
        headers={
            "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; img-src data:",
            "Cache-Control": "no-store",
        },
    )


@router.post("/{key}/pid")
def model_pid_parts(key: str, request: RunRequest):
    """The P&ID with these inputs as parts (lines, shapes, texts at their
    positions) that the app draws itself: sharp, real text, and each input's
    number knows its field."""
    try:
        parts = pm.pid_parts(key, request.inputs)
    except KeyError:
        raise HTTPException(404, f"Unknown process model '{key}'")
    except pm.ModelError as exc:
        raise HTTPException(422, str(exc))
    if parts is None:
        raise HTTPException(404, "No P&ID for this model")
    return parts
