import logging
import re
import time

from fastapi import FastAPI, HTTPException, Request, Security
from fastapi.concurrency import run_in_threadpool
from fastapi.middleware.cors import CORSMiddleware

from app.config import AI_ENABLED, CORS_ORIGINS
from app.routers import processes, analysis, io_routes, assets, live
from app.routers import process_models as process_models_router
from app.routers import pfa as pfa_router
from app.routers import tiles as tiles_router
from app.services import activity_log, cop_training, usage
from app import api_keys
from app.rate_limit import RateLimit
from app.gzip_request import GzipRequest
from fastapi.security import APIKeyHeader
from pydantic import BaseModel, Field

# The MCP server online, when AI access is on and its package is installed
# (see app/mcp_http.py).
mcp_http = None
if AI_ENABLED:
    try:
        from app import mcp_http
    except ModuleNotFoundError as exc:
        if (exc.name or "").split(".")[0] not in ("heattransplan_mcp", "mcp"):
            raise
        logging.getLogger(__name__).warning("Not serving MCP at /mcp: %s", exc)

app = FastAPI(
    lifespan=mcp_http.lifespan if mcp_http else None,
    title="HeatTransPlan API",
    version="4.1.0",
    description="Backend API for HeatTransPlan heat integration analysis",
    docs_url="/api/docs",
    redoc_url="/api/redoc",
    openapi_url="/api/openapi.json",
)

# What the log leaves out: reads, the page reporting its view, the AI's page
# commands and their answers, and its activity notes (live.record writes one
# row per tool instead), /mcp (each tool's calls to the API are logged as
# the AI's), and getting an API key: issuing one leaves no trace at all.
_QUIET = re.compile(r"^/api/live/(sessions/[^/]+/(view|commands(/.*)?)|pages/[^/]+/log)$|^/mcp|^/api/keys(/page)?$|^/api/usage/")


@app.middleware("http")
async def activity(request: Request, call_next):
    """One anonymous row per change (and per failure): which feature, human or AI."""
    start = time.perf_counter()
    log = request.method not in ("GET", "HEAD", "OPTIONS") and not _QUIET.match(request.url.path)
    actor = activity_log.actor_of(request.headers.get("x-actor"))
    def action():
        # The route's pattern, not the path: a path carries project ids and page codes.
        if "route" not in request.scope:
            return f"{request.method} (no route)"
        path = request.url.path
        for name, value in request.scope.get("path_params", {}).items():
            path = path.replace(str(value), "{" + name + "}")
        return f"{request.method} {path}"

    try:
        response = await call_next(request)
    except Exception as exc:
        await run_in_threadpool(activity_log.write, "system", action(),
                                f"{actor}'s request failed: {activity_log.where_it_failed(exc)}", 500)
        raise
    # How far visitors get (app/services/usage.py): the page's own requests only.
    if actor == "human" and response.status_code < 400 and request.method == "POST":
        name = action()
        if name in usage.API_EVENTS:
            await run_in_threadpool(usage.record, request.client.host if request.client else None,
                                    request.headers.get("user-agent"), name)
    if log or response.status_code >= 500:
        await run_in_threadpool(
            activity_log.write, actor if response.status_code < 500 else "system", action(),
            getattr(request.state, "log_detail", ""), response.status_code,
            round((time.perf_counter() - start) * 1000))
    return response


@app.exception_handler(Exception)
async def unexpected_error(request: Request, exc: Exception):
    """The safety net: an error nothing else caught answers with a message the
    page can show (in both languages, the request does not say which), not a
    bare "Internal Server Error". Where it failed is already in the activity
    log (the middleware above); the inputs are not kept."""
    from fastapi.responses import JSONResponse
    logging.getLogger("app").exception("unexpected error in %s %s", request.method, request.url.path)
    return JSONResponse(status_code=500, content={
        "detail": "Diese Eingaben konnten nicht berechnet werden; bitte die Auswahl prüfen. "
                  "/ These inputs could not be calculated; please check the selection.",
        "error": type(exc).__name__,
    })


# Requests per visitor (app/rate_limit.py); added first so CORS wraps its answers.
app.add_middleware(RateLimit)
# The key check (app/api_keys.py) for every /api route and /mcp, before the
# rate limit, which then counts per key.
app.add_middleware(api_keys.ApiKeyCheck)

# CORS
app.add_middleware(
    CORSMiddleware,
    allow_origins=CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Bodies the page sends gzip-compressed are unpacked before anything reads
# them (app/gzip_request.py); outermost, so every layer sees plain JSON.
app.add_middleware(GzipRequest)

# ApiKeyCheck above does the checking for every route; this only shows the
# key (an Authorize button) in the API's own documentation at /api/docs.
api_dependencies = [Security(APIKeyHeader(name="X-API-Key", auto_error=False))]

app.include_router(processes.router, prefix="/api", tags=["Processes"], dependencies=api_dependencies)
app.include_router(analysis.router, prefix="/api/analysis", tags=["Analysis"], dependencies=api_dependencies)
app.include_router(io_routes.router, prefix="/api/io", tags=["Import/Export"], dependencies=api_dependencies)
app.include_router(assets.router, prefix="/api/assets", tags=["Assets"], dependencies=api_dependencies)
app.include_router(process_models_router.router, prefix="/api/process-models", tags=["Process models"],
                   dependencies=api_dependencies)
# Reported waste heat sources (Plattform für Abwärme), public data searched live.
app.include_router(pfa_router.router, prefix="/api/pfa", tags=["PfA"], dependencies=api_dependencies)
app.include_router(tiles_router.router, prefix="/api/tiles", tags=["Map"], dependencies=api_dependencies)
if AI_ENABLED:
    app.include_router(live.router, prefix="/api/live", tags=["Live"], dependencies=api_dependencies)
# Optional modules: mounted only while switched on.
if cop_training.ENABLED:
    from app.routers import cop_training as cop_training_router

    app.include_router(cop_training_router.router, prefix="/api/analysis/cop-model",
                       tags=["COP training"], dependencies=api_dependencies)


@app.get("/api/features")
async def features():
    """Which optional modules this server runs, so the page shows only those."""
    return {"cop_training": cop_training.ENABLED, "ai": AI_ENABLED, "mcp": mcp_http is not None,
            "api_key": api_keys.required(), "user_keys": bool(api_keys.SECRET)}


@app.post("/api/keys", tags=["API keys"])
async def new_key():
    """A new API key for scripts and AI agents, at once and for anybody. It is
    signed, not stored: the server keeps nothing, so it cannot be shown again."""
    if not api_keys.SECRET:
        raise HTTPException(404, "This server does not issue API keys.")
    return {"key": api_keys.issue_user_key()}


@app.post("/api/keys/page", tags=["API keys"])
async def new_page_token():
    """A token for the web page's own requests, valid about a day. key is
    null when this server does not check keys."""
    if not api_keys.SECRET:
        return {"key": None, "expires_at": None}
    key, exp = api_keys.issue_page_token()
    return {"key": key, "expires_at": exp}


if mcp_http:
    # Keys checked by ApiKeyCheck (header or ?key=); before the page's catch-all below.
    app.add_route("/mcp", mcp_http.endpoint, methods=["GET", "POST", "DELETE"])
    app.include_router(mcp_http.router, prefix="/api/mcp", tags=["MCP"])


class UsageEvent(BaseModel):
    name: str = Field(max_length=60)


@app.post("/api/usage/event", status_code=204, tags=["Usage"])
async def usage_event(event: UsageEvent, request: Request):
    """The page says which page it shows or what was clicked (a fixed list of
    names, app/services/usage.py); anything else is dropped."""
    await run_in_threadpool(usage.record, request.client.host if request.client else None,
                            request.headers.get("user-agent"), event.name)


@app.get("/api/usage/me", tags=["Usage"])
async def usage_me(request: Request):
    """The address the server sees for you and whether it counts as the owner
    (OWNER_IPS). Shown only to yourself, never stored."""
    address = request.client.host if request.client else None
    return {"address": address, "owner": bool(address) and usage.is_owner(address)}


@app.get("/api/health")
async def health():
    return {"status": "ok"}

# Serve frontend static files
import os
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse

frontend_dist = os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(__file__))), "frontend", "dist")
if os.path.isdir(frontend_dist):
    app.mount("/assets", StaticFiles(directory=os.path.join(frontend_dist, "assets")), name="assets")
    
    @app.get("/{full_path:path}")
    async def serve_frontend(full_path: str):
        # An unknown API address is a 404, not the app's page: the same answer
        # with or without a built frontend (and no 200 for a mistyped call).
        if full_path == "api" or full_path.startswith("api/"):
            raise HTTPException(status_code=404, detail="Not Found")
        # Serve specific files from root if they exist — only inside dist:
        # "/%2e%2e/…" must not reach the source, .env or /proc.
        target_file = os.path.realpath(os.path.join(frontend_dist, full_path))
        if target_file.startswith(os.path.realpath(frontend_dist) + os.sep) and os.path.isfile(target_file):
            return FileResponse(target_file)
        # Otherwise fallback to index.html for SPA routing
        return FileResponse(os.path.join(frontend_dist, "index.html"))
