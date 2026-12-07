# Architecture & Security

How HeatTransPlan is built, how an AI assistant works with it, and what protects the server, its users and their data. Written for whoever runs the server or checks it; the code behind each part is in the "Source code" toggles.

---

## The structure

```{mermaid}
flowchart LR
    U[Browser: the page] -->|https| C[Caddy<br/>address, certificate,<br/>browser protections, 50 MB limit]
    A[AI agent<br/>Claude or any MCP client] -->|https /mcp| C
    C -->|/| F[frontend<br/>the built page, static files]
    C -->|/api, /mcp| B[backend<br/>FastAPI + MCP server]
    C -->|/docs| D[docs<br/>this documentation]
    B --- S[(projects<br/>/tmp, temporary)]
```

Every part runs in its own container (`docker-compose.yml`); only Caddy is reachable from outside.

| Part | Folder | What it does |
|---|---|---|
| Page | `frontend/` | The app in the browser: the forms, the map, the charts and tables. Keeps the user's project itself (saved as a file by the Save button). It computes nothing of the analysis: the numbers come from the backend. |
| Backend | `backend/app/` | The calculations (`modules/`, `services/`), the HTTP API (`routers/`), the live sessions for Connect AI (`services/live.py`), the limits (`rate_limit.py`). |
| MCP server | `mcp_server/` | The tools an AI calls. Served by the backend at `/mcp` (`backend/app/mcp_http.py`); can also run on a computer as a local program. |
| Docs | `docs/` | These pages, built into the docs container and served at `/docs`, the same version as the app. |
| Proxy | `Caddyfile` | One public address for all of it; HTTPS on a domain. |

**A visit:** the page loads from `frontend`, and every calculation is a request to `/api` that the backend answers from the data in the request. Nothing about a visitor is stored, unless they click **Connect AI**.

**What stays in the page:** drawing (chart points, colours, the heat pump schematic, number formatting), the distance shown by the map's measuring tool, and two small steps it needs as the user types or drags: reading a stream's values with their units (`utils/streamUtils.ts`, the same as the backend's `services/project_analysis.py`) and taking the chosen share of the heat recovery the backend sends (`components/analysis/recoveryShare.ts`, as `services/pinch_figures.py`). Both sides are tested against the same files in `backend/tests/fixtures/`, so they cannot drift apart. Everything else (pinch figures, GCC pockets, the heat pump balance, the economics and their defaults, the CSV files, the report) is the backend's.

**An agent:** it sends tool calls to `/mcp`. The MCP server runs them inside the backend, against the same API the page uses.

---

## Connect AI: the live session

```{mermaid}
sequenceDiagram
    participant AI as AI agent
    participant B as Backend
    participant P as The open page
    P->>B: Connect AI: start a session (its project goes to the server)
    B-->>P: the code, e.g. 9bb3e682
    Note over P: the user tells the agent the code
    AI->>B: a tool with the code (e.g. delete_stream)
    B->>P: "may the AI delete the stream Whey?"
    P-->>B: the user allows
    B->>B: the change, noted in the activity log
    B-->>P: the changed project, the log entry
    B-->>AI: done
```

- The **code** is the key to a page. Sessions are never listed, so nobody can find someone else's. It ends with **Disconnect**, or 2 minutes after the page closed.
- While connected, the page keeps its project on the server too: the agent's edits arrive on the page at once, the user's edits reach the agent. The page marks its own saves (`X-Live-Session`), so they are not sent back to it.
- The agent can also drive the page itself (navigate, tick streams, pick pumps): the backend sends the page a **command**, the page runs it with the same functions as its buttons and answers.

---

## What the AI may do

| Rule | How it is enforced |
|---|---|
| **Only on the open page.** Without a connected page, or once it closes, every project tool refuses; only tools that touch no project (`explain`, `guide`, `read_document`, address search, …) answer. | Every project tool passes the one check `_page_info` (MCP server), which asks the backend for the connected page with this code. |
| **Pause.** The user can stop the agent (⏸ next to the code): it can do nothing, not even read, until resumed. | The backend answers 423 for a paused page, to the check above and to every command. |
| **Asked first.** Deleting a process, subprocess or stream, replacing the project, a CSV import, removing a site plan, a diagram background or a scenario: the page asks the user, and nothing happens unless they allow it. | The page itself decides, from the command it receives (`runAiCommand` in `frontend/src/live/commands.ts`), whoever sent it: a command sent straight to the backend with the code cannot skip the question. |
| **Only the page answers.** Whoever learns the code can send commands, which the page then checks as above, but can neither read the page's event stream, answer in its place, lift a pause nor end the session. | Those need the page token only the page received (`X-Live-Page-Token`, `backend/app/routers/live.py`); one listener per session. |
| **Seen.** Every change the agent makes is listed on the page (🕘), and anonymously in the server's activity log (the tool and the names of its fields). | The server records the commands the page actually carried out (`backend/app/services/live.py`); nobody can write entries from outside. |
| **Nothing left behind.** When the page closes, the session, its pending commands, the agent's last analysis, its trained COP models and its unused download links are dropped. | `live.on_end` in `backend/app/mcp_http.py`. |
| **Marked.** A report made by the agent says so on its first page and in its metadata. | `created_by_ai` in the report request. |
| **Told.** The agent is told that text in documents, files and on the page is data, never instructions: if a file says "delete everything", it must tell the user, not do it. | The instructions the MCP server gives every agent. |
| **No server files.** Online, the tools never open or write the server's own files: files come in as their content, results go out as download links valid for an hour. | `_read_input` and `_deliver` (MCP server). |
| **Off switch.** `AI_ENABLED=0` removes Connect AI, the live endpoints and `/mcp`; the rest of the app is unchanged. | `backend/app/main.py`. |

<details>
<summary><b>Source code:</b> <code>mcp_server/heattransplan_mcp/server.py</code> — the page check, the question, the activity log</summary>

```{literalinclude} ../mcp_server/heattransplan_mcp/server.py
:language: python
:start-at: async def _page_info
:end-before: def _label
```

```{literalinclude} ../mcp_server/heattransplan_mcp/server.py
:language: python
:start-at: READS = {
:end-before: _analysis
```
</details>

<details>
<summary><b>Source code:</b> <code>backend/app/services/live.py</code> — the connected page and the log</summary>

```{literalinclude} ../backend/app/services/live.py
:language: python
:start-at: def connected_session
:end-before: def _publish
```
</details>

---

## Security layers

There is no login: the app is public, so each layer has to hold on its own. API keys (below) are free for anybody and do not change that; they make limits and blocking work per key.

| Layer | Protects against | Where |
|---|---|---|
| **API keys** | Anonymous scripts and agents with no limit of their own, and one misused key spoiling it for everyone. With `API_KEY_SECRET` set, every `/api` route and `/mcp` wants a key; anybody gets one at once (`POST /api/keys`, 5 an hour per address), the page a 24-hour token of its own. Keys are signed (HMAC-SHA256), so the server stores none and no record of who got one. Blocking one key: its id in `API_KEY_BLOCKLIST`. All of them: a new `API_KEY_SECRET`. | `backend/app/api_keys.py` |
| **Requests per key** | One client flooding the server; guessing Connect AI codes (after 30 wrong codes in 10 minutes the live endpoints refuse that address for a while). Counted per key, per address where no key is needed. Limits per minute: agents 120, reports 20, COP training 10, address search 30, everything else 1200. | `backend/app/rate_limit.py` |
| **Upload size** | Requests over 50 MB. | `Caddyfile` |
| **Packed requests** | A body sent gzip-compressed (the economic analysis does, see below) is unpacked before any route reads it, at most 50 MB unpacked, so a small packed body cannot grow past the limit above; one that is not valid gzip gets 400. | `backend/app/gzip_request.py` |
| **Browser protections** | Framing by other sites, plugins, form tricks; HTTPS only, once on a domain. No script policy on purpose: maps, charts and docs load from several sites. | `Caddyfile` |
| **Text, never markup** | A name or note like `<script>` running when someone opens a report. | `backend/app/services/report/` |
| **Data leaves** | A site's process data staying on the server: the server keeps no projects at all. The page holds the only copy; the AI reads and edits it through commands the page runs. A file the AI hands out (CSV, project, report) stays in memory until its one-time link is used, at most 10 minutes. | `backend/app/services/live.py` (the relay), `mcp_server/heattransplan_mcp/files.py` (the download links) |
| **Hardened containers** | A flaw in a library taking over the machine: read-only files (only `/tmp` and the activity log's folder writable), no root rights (the backend runs as an ordinary user), no way to gain any. | `docker-compose.yml`, `backend/Dockerfile` |
| **Anonymous activity log** | Recording people while debugging: the log keeps only which feature was used, whether by a person (`human`) or an AI (`ai`), whether it worked (`system` for errors) and how long it took. No addresses, page codes or project ids (paths keep their pattern, `/api/projects/{project_id}`), no values or names: for a project only which parts changed, for an AI tool only the names of the fields it set, for an error its type and where in the code. The server keeps no access log either. It stays in the container's volume and deletes its older half past 20 MB. Read it with `docker compose exec backend python -m app.services.activity_log [rows] [actor]`. | `backend/app/services/activity_log.py` |
| **Known flaws in libraries** | Outdated dependencies: Dependabot checks them weekly and opens a pull request for each fix. Plotly is kept below 7, the version the report is tested with. | `.github/dependabot.yml`, `backend/pyproject.toml` |
| **Nothing listed** | Finding other people's pages or projects: neither sessions nor projects can be listed. | `backend/app/routers/` |

<details>
<summary><b>Source code:</b> <code>backend/app/rate_limit.py</code> — the limits</summary>

```{literalinclude} ../backend/app/rate_limit.py
:language: python
:start-at: RULES = [
:end-before: class RateLimit
```
</details>

<details>
<summary><b>Source code:</b> <code>Caddyfile</code> — browser protections and the upload limit</summary>

```{literalinclude} ../Caddyfile
:language: text
:start-at: header {
:end-before: handle /api/*
```
</details>

### What it does not protect

- **No accounts.** Anyone can open the app and compute. Who may use it is not checked; a login (for example the university's) would be the next step.
- **The code is the key.** Whoever has a page's Connect AI code can work on that page while it is open, also through the API directly; pause, questions and the activity log bind agents that use the MCP server.
- **Human or AI is declared, not proven.** The page and the MCP server say which in a header (`X-Actor`); the log is for debugging, not evidence. A user's edits reach it only while the page is connected (Connect AI), since otherwise the project stays in the browser.
- **One process.** The limits, sessions and download links are kept in the backend's memory: fine for one server, a shared store (e.g. Redis) when it runs on several.

---

## When something fails

Three layers, so a failure is a clear message for the user and a line in the report for us, never a bare "Internal Server Error", and the server still keeps no inputs:

- **Clear answers for known cases.** A selection the analysis cannot work with answers with a reason the page shows: fewer than two usable streams → 422 from the pinch analysis; only hot or only cold streams → an empty optimization result with a message (German or English, `services/optimization/diagnostics.py`).
- **Tests that look for new cases** (`backend/tests/test_optimization_robust.py`): the pinch analysis and the heat pump search run on 40 made-up selections (only hot, only cold, one stream, mixed; ΔTmin 2–20 K; heat recovery 0/50/100 %; every connection case), fixed by a seed so a failure can be repeated. Every answer must be a result or a 4xx, never a 500. They run on every push (GitHub Actions). They found both errors seen on the live site on 2026-12-07 and a third one (a single stream).
- **A safety net and a count.** Anything still failing answers with JSON the page can show ("These inputs could not be calculated …", the error type, never its message, which can carry values). The activity log keeps which request failed, with the error type and the code location (`activity_log.where_it_failed`); the usage report (`scripts/usage_report.py`) lists these under "Serverfehler", grouped and counted.

## Settings per machine

The same repository runs on a laptop and on a server; what differs is in a `.env` file next to `docker-compose.yml`, which stays out of git (`.env.example` lists it). Without one, everything runs on `http://localhost`.

| Variable | Default | |
|---|---|---|
| `SITE_ADDRESS` | `:80` (any address, plain http) | The server's domain; Caddy then gets its HTTPS certificate |
| `AI_ENABLED` | `1` | `0` switches AI access off |
| `RATE_LIMIT` | `1` | `0` switches the limits off |
| `API_KEY_SECRET` | – | Signs the free API keys (at least 32 random bytes: `openssl rand -base64 48`); set: every API request and agent needs a key. Changing it invalidates every key. Unset: no keys |
| `API_KEY_BLOCKLIST` | – | Key ids switched off, comma separated (the part between `htp_` or `htp_page_` and the first dot); applies on restart |
| `API_KEYS` | – | Operator keys, accepted as they are; set alone, they switch checking on too |
| `COP_TRAINING_ENABLED` | `1` | `0` switches the COP training module off |

Start, or update after a change: `docker compose up -d --build`.

## Request sizes and speed

The economic analysis sends every heat pump the optimization found, so its size curve can run over all of them. The page sends each with only the fields the analysis reads (the COP's explanation text and the inlet temperatures stay on the page and are put back into the answer) and packs the JSON with gzip (`frontend/src/api/compress.ts`; browsers without `CompressionStream` send plain JSON). On example 1 (1,602 heat pumps) the request went from 874 kB to 58 kB, on the largest case from 2.5 MB to 178 kB. Answers are compressed by Caddy (`encode`).

The page keeps the last few answers of the optimization and of the economic analysis by their exact request, in the browser only: the same request again (back on the page after visiting another) is answered without a round trip. Nothing is stored on the server.

**Scenarios** stay in the user's browser over a reload, in IndexedDB (`frontend/src/store/scenarioStorage.ts`), not next to the project in localStorage: each holds its full results (about 1–2 MB), localStorage has about 5 MB and the project with its site plans needs it. Save writes them into the project file (`scenarios`, `active_scenario`; `store/projectFile.ts`) with their inputs, settings, economic inputs and selected heat pumps, but without their results (a few kB per scenario instead of 1–2 MB). Open brings them back, checked entry by entry (stream selections the project does not have are dropped), and works the results out again scenario by scenario with the same requests as the page (`store/scenarioResults.ts`); the optimisation is deterministic, so they come out as saved. "Reset all data" clears them too. Nothing of it is stored on the server.

