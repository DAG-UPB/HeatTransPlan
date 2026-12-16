"""Waste heat sources from the Plattform für Abwärme (app/services/pfa.py):
search them and read one, to describe a heat source with reported data."""

from typing import Optional

from fastapi import APIRouter, HTTPException, Query

from app.services import pfa

router = APIRouter()


@router.get("/search")
def search_pfa(company: str = Query("", max_length=100), town: str = Query("", max_length=100),
               postcode: str = Query("", max_length=10), source: str = Query("", max_length=100),
               min_temp: Optional[float] = None, max_temp: Optional[float] = None,
               limit: int = Query(20, ge=1, le=pfa.MAX_RESULTS)):
    """Reported waste heat sources matching every term given."""
    try:
        return pfa.search(company, town, postcode, source, min_temp, max_temp, limit)
    except ValueError as exc:
        raise HTTPException(422, str(exc))
    except pfa.PfaError as exc:
        raise HTTPException(502, str(exc))


@router.get("/{pfa_id}")
def get_pfa(pfa_id: str):
    """One reported source by the id a search gave."""
    try:
        return pfa.get(pfa_id)
    except KeyError:
        raise HTTPException(404, "No PfA source with this id")
    except pfa.PfaError as exc:
        raise HTTPException(502, str(exc))
