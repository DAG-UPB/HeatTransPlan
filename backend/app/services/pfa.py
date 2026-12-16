"""Waste heat sources from the Plattform für Abwärme (PfA, § 17 EnEfG), run by
the Bundesstelle für Energieeffizienz (BfEE) in the BAFA: what companies
reported as unused waste heat, with temperature, power, heat per year and
availability. Public data.

Searched live in the BAFA's online search (the JSON behind
elan1.bafa.bund.de/zvi-ui/pfa/abwaermepotentiale). That is the page's own
interface, not a published API, so when it does not answer the search falls
back to the BfEE's published Excel table (kept in memory for a day). Nothing
of a project is stored or sent; only the search terms go to the BAFA.

A record keeps the PfA's own numbers and says what the PfA does not give
(outlet temperature, medium), so whoever uses it marks those as assumptions.
"""

from __future__ import annotations

import io
import re
import threading
import time
from typing import Any, Dict, List, Optional

import requests

LIVE = "https://elan1.bafa.bund.de/zvi-api/pfa/abwaermepotenziale"
SEARCH_PAGE = "https://elan1.bafa.bund.de/zvi-ui/pfa/abwaermepotentiale"
EXCEL = ("https://www.bfee-online.de/SharedDocs/Downloads/BfEE/DE/Effizienzpolitik/"
         "pfa_datentabelle_excel.xlsx?__blob=publicationFile")
TIMEOUT = 20
MAX_RESULTS = 50

# What the PfA never holds: the user (or the AI, said as an assumption) adds it.
MISSING = ["T out (the PfA gives one average temperature)",
           "medium (water, air, flue gas, steam …): only the source's name hints at it",
           "cp / CP (follows from medium, power and T in − T out)"]


class PfaError(Exception):
    """Neither the live search nor the Excel table answered."""


def _num(v: Any) -> Optional[float]:
    try:
        f = float(v)
    except (TypeError, ValueError):
        return None
    return f if f == f else None  # NaN -> None


def _clean(s: Any) -> str:
    # Names in the PfA sometimes start with zero-width characters.
    return re.sub(r"[​-‏﻿]", "", str(s or "")).strip()


def _checks(r: Dict[str, Any]) -> List[str]:
    """Values that cannot be right as reported: say so, do not fix them."""
    out = []
    t = r["temperature_avg_C"]
    if t is None:
        out.append("no temperature reported")
    elif t > 1500 or t < 0:
        out.append(f"temperature {t:g} °C is not plausible (placeholder?)")
    p, q = r["max_power_kW"], r["heat_per_year_kWh"]
    if p and q and q > p * 8760 * 1.01:
        out.append(f"heat per year {q:,.0f} kWh exceeds max power × 8760 h ({p * 8760:,.0f} kWh)")
    prof = [v for v in (r.get("monthly_profile") or {}).values() if v is not None]
    if prof and p and max(prof) > p * 1.5:
        out.append("the monthly profile is far above the max power: it is probably kWh per month, "
                   "not kW as labelled")
    if r.get("estimated"):
        out.append("power / heat per year are estimates of the reporting company")
    return out


KINDS = {"GEFUEHRT": "ducted (in a pipe or duct)", "DIFFUS": "diffuse (to the room or outside)"}

MONTHS = ["Jan", "Feb", "Mar", "Apr", "Mai", "Jun", "Jul", "Aug", "Sep", "Okt", "Nov", "Dez"]


def _from_live(x: Dict[str, Any]) -> Dict[str, Any]:
    r = {
        "id": x.get("uuid"),
        "company": _clean(x.get("nameUnternehmen") or x.get("nameFirma")),
        "site": _clean(x.get("nameStandort")),
        "street": _clean(x.get("strasseStandort")),
        "postcode": _clean(x.get("plzStandort")),
        "town": _clean(x.get("ortStandort")),
        "source": _clean(x.get("nameAbwaermepotenzial")),
        # GEFUEHRT: in a duct or pipe (flue gas, cooling water …); DIFFUS: to the room.
        "kind": KINDS.get(_clean(x.get("abwaermepotenzial_art")), _clean(x.get("abwaermepotenzial_art")) or None),
        "temperature_avg_C": _num(x.get("tempNiveauAvg")),
        "max_power_kW": _num(x.get("maxThermLeistung")),
        "heat_per_year_kWh": _num(x.get("waermemengeProJahr")),
        "hours_per_day": _num(x.get("stundenVerfuegbarProTag")),
        "weekends": x.get("verfuegbarWe"),
        "predictable": x.get("verfuegbarVorhersagbar"),
        "control": ", ".join(re.findall(r"[A-ZÄÖÜa-zäöü_]+", str(x.get("regelungVon") or ""))) or None,
        "monthly_profile": {m: _num(x.get(f"profil{m}")) for m in MONTHS},
        "estimated": bool(x.get("waermemengeProJahrGeschaetzt") or x.get("maxThermLeistungGeschaetzt")),
        "info": _clean(x.get("infoAbwaermepotenzial")) or None,
        "contact": {k: v for k, v in {"mail": x.get("kontaktMail"), "phone": x.get("kontaktTel")}.items()
                    if v and v != "Redacted"} or None,
        "from": "PfA online search (BAFA)",
    }
    r["checks"] = _checks(r)
    return r


# ---- live search ------------------------------------------------------------------------------

def _term(v: str) -> str:
    """A search word safe inside the filter: letters, digits, spaces and a
    few name characters only (the filter syntax uses ; , = < > ( ) * ! and
    quotes)."""
    v = re.sub(r"[^\w\s.&/+-]", " ", v, flags=re.UNICODE)
    return re.sub(r"\s+", " ", v).strip()[:80]


def _filter(company: str, town: str, postcode: str, source: str,
            min_temp: Optional[float], max_temp: Optional[float]) -> str:
    parts = []
    for field, v in (("nameUnternehmen", company), ("ortStandort", town), ("nameAbwaermepotenzial", source)):
        v = _term(v or "")
        if v:
            parts.append(f'{field}=="*{v}*"' if " " in v else f"{field}==*{v}*")
    pc = re.sub(r"\D", "", postcode or "")[:5]
    if pc:
        parts.append(f"plzStandort=={pc}*" if len(pc) < 5 else f"plzStandort=={pc}")
    if min_temp is not None:
        parts.append(f"tempNiveauAvg>={float(min_temp):g}")
    if max_temp is not None:
        parts.append(f"tempNiveauAvg<={float(max_temp):g}")
    return ";".join(parts)


def _live_search(flt: str, limit: int) -> Dict[str, Any]:
    r = requests.get(LIVE, params={"filter": flt, "anzahl": limit, "seite": 0}, timeout=TIMEOUT)
    r.raise_for_status()
    d = r.json()
    if "inhalt" not in d:
        raise ValueError(d.get("message") or "unexpected answer")
    return {"total": d.get("total", 0), "results": [_from_live(x) for x in d["inhalt"] or []]}


# ---- Excel fallback -----------------------------------------------------------------------------

_excel: Dict[str, Any] = {"rows": None, "at": 0.0}
_excel_lock = threading.Lock()


def _excel_rows() -> List[Dict[str, Any]]:
    with _excel_lock:
        if _excel["rows"] is not None and time.time() - _excel["at"] < 86400:
            return _excel["rows"]
        import pandas as pd

        raw = requests.get(EXCEL, timeout=60)
        raw.raise_for_status()
        df = pd.read_excel(io.BytesIO(raw.content), sheet_name="Abwärmepotentiale", header=1)
        df.columns = [re.sub(r"\s+", " ", str(c)).strip() for c in df.columns]

        def col(row, start):
            for c in df.columns:
                if c.startswith(start):
                    return row.get(c)
            return None

        rows, seen = [], {}
        for row in df.to_dict("records"):
            # One report (Melde-ID) holds several sources: number them in it.
            melde = str(col(row, "Melde- ID")).split(".")[0]
            seen[melde] = seen.get(melde, 0) + 1
            r = {
                "id": f"melde-{melde}-{seen[melde]}",
                "company": _clean(col(row, "Firmenname")),
                "site": _clean(col(row, "Standortname")),
                "street": _clean(col(row, "Straße und Hausnummer")),
                "postcode": _clean(str(col(row, "PLZ") or "").split(".")[0]),
                "town": _clean(col(row, "Ort")),
                "source": _clean(col(row, "Name des Abwärmepotentials")),
                "kind": None,
                "temperature_avg_C": _num(col(row, "Durchschnittliches Temperaturniveau")),
                "max_power_kW": _num(col(row, "Maximale thermische Leistung")),
                "heat_per_year_kWh": _num(col(row, "Wärmemenge pro Jahr")),
                "hours_per_day": _num(col(row, "Durchschnittliche tägl. Verfügbarkeit")),
                "weekends": str(col(row, "Verfügbarkeit am Wochenende") or "").strip().lower() == "ja",
                "predictable": str(col(row, "Vorhersehbarkeit") or "").strip().lower() == "ja",
                "control": _clean(col(row, "Vorhandene Regelungsmöglichkeiten")) or None,
                "monthly_profile": {m: _num(col(row, f"Leistungsprofil {n}"))
                                    for m, n in zip(MONTHS, ["Januar", "Februar", "März", "April", "Mai",
                                                             "Juni", "Juli", "August", "September",
                                                             "Oktober", "November", "Dezember"])},
                "estimated": False,
                "info": None,
                "contact": None,
                "from": "PfA Excel table (BfEE)",
            }
            r["checks"] = _checks(r)
            rows.append(r)
        _excel.update(rows=rows, at=time.time())
        return rows


def _excel_search(company, town, postcode, source, min_temp, max_temp, limit) -> Dict[str, Any]:
    def has(v, q):
        return not q or _term(q).lower() in (v or "").lower()

    pc = re.sub(r"\D", "", postcode or "")
    hits = [r for r in _excel_rows()
            if has(r["company"], company) and has(r["town"], town) and has(r["source"], source)
            and (not pc or r["postcode"].startswith(pc))
            and (min_temp is None or (r["temperature_avg_C"] or -1e9) >= min_temp)
            and (max_temp is None or (r["temperature_avg_C"] or 1e9) <= max_temp)]
    hits.sort(key=lambda r: (r["company"].lower(), r["site"].lower(), r["source"].lower()))
    return {"total": len(hits), "results": hits[:limit]}


# ---- the two calls ------------------------------------------------------------------------------

def search(company: str = "", town: str = "", postcode: str = "", source: str = "",
           min_temp: Optional[float] = None, max_temp: Optional[float] = None,
           limit: int = 20) -> Dict[str, Any]:
    """PfA waste heat sources matching every term given (parts of names,
    case ignored; postcode from its start)."""
    limit = max(1, min(int(limit), MAX_RESULTS))
    flt = _filter(company, town, postcode, source, min_temp, max_temp)
    if not flt:
        raise ValueError("Give at least one of company, town, postcode, source or a temperature")
    try:
        out = _live_search(flt, limit)
    except Exception as live_exc:  # the page's interface changed or is down: the Excel table
        try:
            out = _excel_search(company, town, postcode, source, min_temp, max_temp, limit)
        except Exception as exc:
            raise PfaError(f"PfA not reachable (online search: {live_exc}; Excel table: {exc})") from exc
        out["note"] = "The online search did not answer; these come from the published Excel table."
    out.update(shown=len(out["results"]), missing_in_pfa=MISSING,
               see=SEARCH_PAGE)
    return out


def get(pfa_id: str) -> Dict[str, Any]:
    """One PfA source by the id a search gave."""
    pfa_id = (pfa_id or "").strip()
    if pfa_id.startswith("melde-"):
        for r in _excel_rows():
            if r["id"] == pfa_id:
                return r
        raise KeyError(pfa_id)
    if not re.fullmatch(r"[0-9a-fA-F-]{36}", pfa_id):
        raise KeyError(pfa_id)
    try:
        r = requests.get(f"{LIVE}/{pfa_id}", timeout=TIMEOUT)
    except requests.RequestException as exc:
        raise PfaError(f"PfA online search not reachable: {exc}") from exc
    if r.status_code == 404:
        raise KeyError(pfa_id)
    if r.status_code >= 400:
        raise PfaError(f"PfA online search answered {r.status_code}")
    return _from_live(r.json())
