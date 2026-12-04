"""Requests sent gzip-compressed (Content-Encoding: gzip).

The page compresses its large request bodies (the economic analysis sends
every heat pump the optimization found, about 1 MB of JSON; packed it is a
tenth). Browsers do not compress what they send, so the page does it itself
and this middleware unpacks the body before any route reads it. A request
without the header passes untouched.

The unpacked size is capped like Caddy caps the packed one (MAX_BYTES), so a
small packed body cannot unpack into something the server would not accept
otherwise; a body that is not valid gzip gets 400.
"""

from __future__ import annotations

import json
import zlib

MAX_BYTES = 50 * 1024 * 1024


class GzipRequest:
    def __init__(self, app, max_bytes: int = MAX_BYTES):
        self.app = app
        self.max_bytes = max_bytes

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            return await self.app(scope, receive, send)
        headers = scope.get("headers", [])
        encoding = next((v for k, v in headers if k == b"content-encoding"), None)
        if encoding is None or encoding.strip().lower() != b"gzip":
            return await self.app(scope, receive, send)

        packed = bytearray()
        while True:
            message = await receive()
            if message["type"] == "http.disconnect":
                return
            packed += message.get("body", b"")
            if len(packed) > self.max_bytes:
                return await _reject(send, 413, b"Request body too large")
            if not message.get("more_body"):
                break
        try:
            unpacker = zlib.decompressobj(16 + zlib.MAX_WBITS)
            body = unpacker.decompress(bytes(packed), self.max_bytes + 1)
            if len(body) > self.max_bytes or unpacker.unconsumed_tail:
                return await _reject(send, 413, b"Request body too large")
            if not unpacker.eof:
                raise zlib.error("truncated")
        except zlib.error:
            return await _reject(send, 400, b"Request body is not valid gzip")

        scope = dict(scope)
        scope["headers"] = [(k, v) for k, v in headers if k not in (b"content-encoding", b"content-length")]
        scope["headers"].append((b"content-length", str(len(body)).encode()))
        sent = False

        async def unpacked():
            nonlocal sent
            if not sent:
                sent = True
                return {"type": "http.request", "body": body, "more_body": False}
            return await receive()

        return await self.app(scope, unpacked, send)


async def _reject(send, status: int, text: bytes):
    # As the API's other errors: {"detail": ...}.
    body = json.dumps({"detail": text.decode()}).encode()
    await send({"type": "http.response.start", "status": status,
                "headers": [(b"content-type", b"application/json"),
                            (b"content-length", str(len(body)).encode())]})
    await send({"type": "http.response.body", "body": body})
