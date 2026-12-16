"""Heat sources from the Plattform für Abwärme: the search goes to the BAFA's
online search with a safe filter, falls back to the BfEE's Excel table when
that does not answer, says what cannot be right as reported, and the AI's
stream keeps the source with the PfA's own numbers. BAFA and BfEE are stood
in for here: no test depends on the network."""

import io

import pandas as pd
import pytest

from app.services import pfa

UUID = "031dd7b4-47a3-4489-bbbb-f86a55eacd4e"
LIVE_ROW = {
    "uuid": UUID, "nameUnternehmen": "\u200bBENTELER Automobiltechnik GmbH", "nameStandort": "Werk",
    "strasseStandort": "An der Talle 27-31", "plzStandort": "33102", "ortStandort": "Paderborn",
    "nameAbwaermepotenzial": "Warmformanlage EA02", "abwaermepotenzial_art": "GEFUEHRT",
    "tempNiveauAvg": 120.0, "maxThermLeistung": 150.0, "waermemengeProJahr": 288192.0,
    "stundenVerfuegbarProTag": 24, "verfuegbarWe": False, "verfuegbarVorhersagbar": False,
    "regelungVon": "['NACHRUESTBAR']", "waermemengeProJahrGeschaetzt": True,
    "kontaktMail": "Redacted", "kontaktTel": None,
    **{f"profil{m}": 36.0 for m in pfa.MONTHS},
}


class Answer:
    def __init__(self, data=None, status=200, content=b""):
        self.data, self.status_code, self.content = data, status, content

    def json(self):
        return self.data

    def raise_for_status(self):
        if self.status_code >= 400:
            raise pfa.requests.HTTPError(str(self.status_code))


@pytest.fixture
def bafa(monkeypatch):
    """The BAFA's search as a stand-in: records what was asked."""
    asked = []

    def get(url, params=None, timeout=None):
        asked.append((url, params))
        if url == pfa.LIVE:
            return Answer({"total": 1, "inhalt": [LIVE_ROW]})
        if url == f"{pfa.LIVE}/{UUID}":
            return Answer(LIVE_ROW)
        if url.startswith(pfa.LIVE + "/"):
            return Answer({}, 404)
        raise AssertionError(url)

    monkeypatch.setattr(pfa.requests, "get", get)
    return asked


def test_search_asks_the_bafa_and_reads_the_answer(client, bafa):
    r = client.get("/api/pfa/search", params={"company": "Benteler", "town": "Paderborn",
                                              "postcode": "33", "min_temp": 90})
    assert r.status_code == 200, r.text
    flt = bafa[0][1]["filter"]
    assert flt == "nameUnternehmen==*Benteler*;ortStandort==*Paderborn*;plzStandort==33*;tempNiveauAvg>=90"
    d = r.json()
    assert d["total"] == 1 and d["missing_in_pfa"]
    x = d["results"][0]
    assert x["company"] == "BENTELER Automobiltechnik GmbH"  # zero-width character gone
    assert (x["temperature_avg_C"], x["max_power_kW"], x["heat_per_year_kWh"]) == (120, 150, 288192)
    assert x["control"] == "NACHRUESTBAR" and x["contact"] is None and x["kind"].startswith("ducted")
    assert any("estimates" in c for c in x["checks"])
    assert client.get(f"/api/pfa/{UUID}").json()["source"] == "Warmformanlage EA02"
    assert client.get("/api/pfa/not-an-id").status_code == 404


def test_search_terms_cannot_change_the_filter(client, bafa):
    client.get("/api/pfa/search", params={"company": 'x";tempNiveauAvg>=0,(a==b)*'})
    flt = bafa[0][1]["filter"]
    assert ";" not in flt and "," not in flt and "(" not in flt and flt.count("==") == 1
    assert client.get("/api/pfa/search").status_code == 422  # nothing to search for


def test_checks_say_what_cannot_be_right():
    r = pfa._from_live({**LIVE_ROW, "tempNiveauAvg": 999999, "waermemengeProJahrGeschaetzt": False,
                        **{f"profil{m}": 309600.0 for m in pfa.MONTHS}})
    text = " ".join(r["checks"])
    assert "not plausible" in text and "kWh per month" in text


def test_the_excel_table_when_the_online_search_fails(client, monkeypatch):
    head = ["Unternehmens- ID", "Melde- ID", "Firmenname", "Standortname", "Straße und Hausnummer", "PLZ",
            "Ort", "Name des Abwärmepotentials", "Wärmemenge pro Jahr (in kWh/a)",
            "Maximale thermische Leistung (in kW)", "Durchschnittliches Temperaturniveau (in °C)"]
    rows = [[1, 7, "Benteler", "Werk", "Str. 1", 33102, "Paderborn", "Ofen", 1000, 10, 120],
            [1, 7, "Benteler", "Werk", "Str. 1", 33102, "Paderborn", "Kompressor", 500, 5, 80]]
    buf = io.BytesIO()
    pd.DataFrame([["title"] + [""] * 10, head] + rows).to_excel(
        buf, sheet_name="Abwärmepotentiale", header=False, index=False)

    def get(url, params=None, timeout=None):
        if url == pfa.EXCEL:
            return Answer(content=buf.getvalue())
        raise pfa.requests.ConnectionError("down")

    monkeypatch.setattr(pfa.requests, "get", get)
    monkeypatch.setattr(pfa, "_excel", {"rows": None, "at": 0.0})
    d = client.get("/api/pfa/search", params={"town": "paderborn", "min_temp": 100}).json()
    assert "Excel" in d["note"] and [x["source"] for x in d["results"]] == ["Ofen"]
    ids = [x["id"] for x in pfa._excel_rows()]
    assert ids == ["melde-7-1", "melde-7-2"]  # one report, two sources: each its own id
    assert client.get("/api/pfa/melde-7-2").json()["source"] == "Kompressor"
