# The documentation site, served by the app itself at /docs (see the root
# Caddyfile). Built from the repository root: the pages include source code
# from backend/, frontend/, mcp_server/ and the Caddyfile ("Source code").

FROM python:3.13-slim AS build
WORKDIR /repo
COPY docs/requirements.txt docs/requirements.txt
RUN pip install --no-cache-dir -r docs/requirements.txt
COPY docs/ docs/
COPY backend/app/ backend/app/
COPY frontend/src/ frontend/src/
COPY mcp_server/heattransplan_mcp/ mcp_server/heattransplan_mcp/
COPY Caddyfile Caddyfile
# MathJax and Mermaid served by the site itself, not from a CDN.
COPY scripts/fetch_docs_vendor.py scripts/fetch_docs_vendor.py
RUN python scripts/fetch_docs_vendor.py
RUN sphinx-build -q -b html docs /site

FROM caddy:2-alpine
COPY --from=build /site /srv
EXPOSE 80
CMD ["caddy", "file-server", "--root", "/srv", "--listen", ":80"]
