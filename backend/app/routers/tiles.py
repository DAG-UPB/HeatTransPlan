"""
Map tiles and the home page picture, fetched by this server for the page.

The visitor's browser talks only to HeatTransPlan: OpenStreetMap and
www.heattransplan.de see this server's address, never the visitor's
(2026-12-18, "niegendwohin dürfen die IP-Adressen").

Tiles are kept in memory only (no disk: which tiles were asked for shows
where companies are), a bounded number, for as long as OpenStreetMap says.
OpenStreetMap's tile policy: name the application, keep its cache times,
no bulk downloads (zoom and range are checked; the rate limit in
app/rate_limit.py caps each visitor).
"""

from __future__ import annotations

import threading
import time
from collections import OrderedDict

import requests
from fastapi import APIRouter, HTTPException
from fastapi.responses import Response

router = APIRouter()

USER_AGENT = "HeatTransPlan/4.1 (+https://heattransplan.uni-paderborn.de)"
TILE_URL = "https://tile.openstreetmap.org/{z}/{x}/{y}.png"
HOME_IMAGE_URL = ("https://www.heattransplan.de/fileadmin/_processed_/4/c/"
                  "csm_AdobeStock_880898724_d3e9ed3e63.jpeg")
MAX_ZOOM = 19
MAX_TILES = 4000  # about 60 MB at most
MIN_AGE = 3600  # seconds kept even if OpenStreetMap says less
_session = requests.Session()
_session.headers["User-Agent"] = USER_AGENT

_lock = threading.Lock()
_tiles: "OrderedDict[tuple[int, int, int], tuple[float, bytes]]" = OrderedDict()
_image: tuple[float, bytes, str] | None = None


def _max_age(resp: requests.Response, default: int) -> int:
    for part in resp.headers.get("Cache-Control", "").split(","):
        name, _, value = part.strip().partition("=")
        if name == "max-age" and value.isdigit():
            return max(int(value), MIN_AGE)
    return default


@router.get("/{z}/{x}/{y}.png")
def tile(z: int, x: int, y: int):
    """One OpenStreetMap tile. Plain `def`: the fetch blocks, the thread pool
    keeps the other requests going."""
    if not (0 <= z <= MAX_ZOOM and 0 <= x < 2**z and 0 <= y < 2**z):
        raise HTTPException(404, "No such tile")
    key = (z, x, y)
    now = time.time()
    with _lock:
        hit = _tiles.get(key)
        if hit and hit[0] > now:
            _tiles.move_to_end(key)
            return _png(hit[1], int(hit[0] - now))
    try:
        resp = _session.get(TILE_URL.format(z=z, x=x, y=y), timeout=10)
        resp.raise_for_status()
    except requests.RequestException as e:
        if hit:  # stale is better than a hole in the map
            return _png(hit[1], 60)
        raise HTTPException(502, f"Map tile not available: {e}")
    age = _max_age(resp, 7 * 24 * 3600)
    with _lock:
        _tiles[key] = (now + age, resp.content)
        _tiles.move_to_end(key)
        while len(_tiles) > MAX_TILES:
            _tiles.popitem(last=False)
    return _png(resp.content, age)


def _png(body: bytes, age: int) -> Response:
    return Response(body, media_type="image/png", headers={"Cache-Control": f"public, max-age={age}"})


@router.get("/home-image")
def home_image():
    """The project picture on the home page, from www.heattransplan.de."""
    global _image
    now = time.time()
    if _image and _image[0] > now:
        return Response(_image[1], media_type=_image[2], headers={"Cache-Control": "public, max-age=86400"})
    try:
        resp = _session.get(HOME_IMAGE_URL, timeout=10)
        resp.raise_for_status()
    except requests.RequestException as e:
        if _image:
            return Response(_image[1], media_type=_image[2])
        raise HTTPException(502, f"Picture not available: {e}")
    _image = (now + 86400, resp.content, resp.headers.get("Content-Type", "image/jpeg"))
    return Response(resp.content, media_type=_image[2], headers={"Cache-Control": "public, max-age=86400"})
