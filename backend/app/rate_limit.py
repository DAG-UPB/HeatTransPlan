"""Requests per visitor (IP address) and minute, so nobody can flood the
server or guess Connect AI codes. The app has no login, so this is what
keeps one visitor from spoiling it for the others.

With API keys on (app/api_keys.py) a request counts for its key, so each
key gets these limits; the endpoints that need no key count per address.

Behind Caddy the visitor's address comes from X-Forwarded-For (uvicorn
--proxy-headers; the backend port is not published). The MCP server's own
calls into the backend carry INTERNAL_TOKEN and do not count as requests:
the agent's request to /mcp is what counts. They do count as guesses: an
unknown code the agent tried counts against the agent's address, which
those calls name in CALLER_HEADER (trusted only with the token), and its
lock-out stops them too. RATE_LIMIT=0 switches it off (tests).

ponytail: counts in memory, one process (as live sessions); a shared store
such as Redis when the backend runs on several.
"""

from __future__ import annotations

import hmac
import ipaddress
import json
import os
import secrets
import time
from collections import defaultdict, deque

ENABLED = os.getenv("RATE_LIMIT", "1").lower() not in ("0", "false", "off", "no")
INTERNAL_TOKEN = secrets.token_urlsafe(32)
INTERNAL_HEADER = b"x-heattransplan-internal"
# The address of the agent an internal call is made for (app/mcp_http.py).
CALLER_HEADER = b"x-heattransplan-caller"

# (path prefix, requests, seconds): the first prefix that matches counts.
RULES = [
    ("/mcp", 120, 60),
    # Free keys: a few an hour per address; page tokens last a day each.
    ("/api/keys/page", 30, 3600),
    ("/api/keys", 5, 3600),
    ("/api/analysis/report", 20, 60),
    ("/api/analysis/cop-model/train", 10, 60),
    ("/api/geo/search", 30, 60),
    # Map tiles go through this server (app/routers/tiles.py): enough for a
    # lot of panning, not for downloading the map.
    ("/api/tiles/", 600, 60),  # OpenStreetMap's search allows about one a second
    ("/api/", 1200, 60),
]
# Unknown Connect AI codes (404 under /api/live/) before that visitor's live
# requests are refused for a while.
MISSES = (30, 600)


def visitor(address: str) -> str:
    """Who is counted. An IPv6 visitor usually holds a whole /64 and can pick
    any address in it, so the /64 is counted, not the single address."""
    try:
        ip = ipaddress.ip_address(address)
    except ValueError:
        return address
    if ip.version == 4:
        return str(ip)
    if ip.ipv4_mapped is not None:  # ::ffff:a.b.c.d is an IPv4 visitor
        return str(ip.ipv4_mapped)
    return str(ipaddress.ip_network(f"{ip}/64", strict=False))


class RateLimit:
    def __init__(self, app, rules=RULES, misses=MISSES, enabled=None):
        self.app = app
        self.rules = rules
        self.misses = misses
        self.enabled = ENABLED if enabled is None else enabled
        self.hits: dict = defaultdict(deque)
        self.requests = 0

    def _full(self, key, limit: int, window: float, now: float) -> float:
        """Seconds to wait when key has used its limit, else 0."""
        q = self.hits[key]
        while q and now - q[0] > window:
            q.popleft()
        return window - (now - q[0]) if len(q) >= limit else 0.0

    def _forget_idle(self, now: float) -> None:
        self.requests += 1
        if self.requests % 1000:
            return
        longest = max([w for _, _, w in self.rules] + [self.misses[1]])
        for key in [k for k, q in self.hits.items() if not q or now - q[-1] > longest]:
            del self.hits[key]

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http" or not self.enabled:
            return await self.app(scope, receive, send)
        headers = dict(scope["headers"])
        internal = hmac.compare_digest(headers.get(INTERNAL_HEADER, b""), INTERNAL_TOKEN.encode())
        if internal:
            caller = headers.get(CALLER_HEADER, b"").decode("latin-1")
            if not caller:
                return await self.app(scope, receive, send)
            ip = visitor(caller)
        else:
            ip = visitor((scope.get("client") or ("unknown",))[0])
        # The key's id when app/api_keys.py checked one, else the address.
        who = scope.get("heattransplan.client") or ip
        path = scope["path"]
        now = time.monotonic()
        self._forget_idle(now)

        wait = 0.0
        live = path.startswith("/api/live/")
        if live:
            wait = self._full(("miss", ip), *self.misses, now)
        # The agent's own request to /mcp counted already.
        rule = None if internal else next((r for r in self.rules if path.startswith(r[0])), None)
        if not wait and rule:
            wait = self._full((rule[0], who), rule[1], rule[2], now)
        if wait:
            return await _too_many(send, wait)
        if rule:
            self.hits[(rule[0], who)].append(now)

        async def watch(message):
            if live and message["type"] == "http.response.start" and message["status"] == 404:
                self.hits[("miss", ip)].append(time.monotonic())
            await send(message)

        await self.app(scope, receive, watch)


async def _too_many(send, wait: float) -> None:
    seconds = max(1, int(wait + 0.999))
    body = json.dumps({"detail": f"Too many requests; try again in {seconds} s."}).encode()
    await send({"type": "http.response.start", "status": 429, "headers": [
        (b"content-type", b"application/json"), (b"retry-after", str(seconds).encode()),
        (b"content-length", str(len(body)).encode())]})
    await send({"type": "http.response.body", "body": body})
