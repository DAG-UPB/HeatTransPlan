# Feature log

What changed in the app, when, and where the idea came from. Newest first. Branch `heatpump_dev` unless noted; the live site runs `main`. From 2026-12-07 on, each entry also says what was asked and why (column "Request / why").

**Sources:**
- **User**: the project lead, while working in the app.
- **Review**: a colleague's written review of the texts (Word documents with screenshots).
- **Prod log / Tests**: errors seen in the live backend's log, or found by the automated tests.
- **Site visit**: notes from the on-site meeting with the industry partners (incl. the EUS wish list and Reinhard's points).
- **SPH**: comparison with the heat pump producer's data and project decks.

## 2026-12-18 — version 4.1 (branch general_dev)

| Change | Request / why | Source |
|---|---|---|
| Accessibility statement shortened to two paragraphs: status with what is not accessible, then feedback and the Ombudsstelle through a link to the university's own accessibility statement (contact form, Ombudsstelle). | "cut that down"; BITV NRW still asks for a feedback route and the enforcement procedure, the university's statement provides both. | User |
| Version 4.1: header label (v4.1), `frontend/package.json` and lock, `backend` and `mcp_server` `pyproject.toml`, the API's version and the User-Agent sent to OpenStreetMap. | "version 4.1": the data protection changes, the legal page, the AI confirmation and the all-or-nothing heat recovery since 4.0. | User |

## 2026-12-18 — autoclaving: the streams are averages of a batch profile (branch general_dev)

| Change | Request / why | Source |
|---|---|---|
| **Note in the process model dialog for autoclaving** (under the title and above the stream table): batch process, heating, holding and cooling one after another, temperatures and duties change in time (Fig. 5); the streams are averages ("phase": mean power of each phase, "cycle": energy per batch / cycle time); heat between heating and cooling only with a storage. Text per model in `process_model.batch_note.<key>`, so other batch models can get one. | "say for autoclaving that these are average values but the process is actually batch and the profiles come in time, explain that somewhere". | User |
| The AI point on the home page in one line (German with „Ihre“, like the rest of the home page): own AI, approved by the company, operates the app, what it reads goes to its provider, the server stores nothing. | "verbindet das alles kurz in einen Satz … ist ihre eigene KI, was von ihrem Unternehmen freigegeben werden soll". | User |
| **Confirmation before connecting an AI**: in "KI verbinden" a checkbox ("Ich bestätige, dass mein Unternehmen die Nutzung dieses KI-Assistenten für diese Daten erlaubt …"); the key, the steps and the connection code only after it. Kept in this browser with the date (`live/consent.ts`); unticking takes it back. The connect button opens the window first until then. | "am I not guilty if something goes into their AI models? … yes do it": the user's own approval is documented before data can go to their AI provider. | User |
| AI card on the home page: the AI can use every function of the app (data collection, pinch and heat pump analysis, report) instead of naming file types; the home page line says the server keeps nothing once the page is closed (it holds the last analysis while the AI is connected). | "say here not Excel or stuff but that it can use all the functionality of the app"; "is it right?". | User |
| **Heat recovery: all or nothing**, the slider removed (only "Keine" and "Vollständig (Pinch-Ziel)"). A share saved in a project or sent by the AI goes to the nearer end (below 50 % → none); the AI tool texts say 0 or 100. | "remove from the potential analysis the Schieberegler, it is all or nothing, not in the middle". | User |
| "Der KI-Assistent ist Ihre eigene KI." on the home page no longer bold. | "nicht in groß". | User |

## 2026-12-18 — data protection and licences: no Google, no CDNs, map credit, legal page (branch general_dev)

| Change | Request / why | Source |
|---|---|---|
| **Font served by the app** (`@fontsource-variable/inter`) instead of Google Fonts. | Loading Google Fonts sends every visitor's IP address to Google; LG München I (3 O 17493/20) held this unlawful without consent. "check if the webpage is violating any data usage rule … do it all in dev". | User; review 2026-12-18 |
| **Satellite map removed** (page, report, AI tool `set_map`, example projects): the Google tiles (`mt1.google.com`) were used without Google's API or terms, and the examples stored a Google satellite picture. Carto (Positron) snapshots dropped from the examples as well. A project saved with "Satellite" opens on OpenStreetMap. | same; user chose "drop satellite for now" over Google's paid API, Esri or NRW-only aerial photos | User |
| **Map credit** "© OpenStreetMap contributors" on the map and under the report's map; the tiles come from `tile.openstreetmap.org` as OSM's tile policy asks. On the data collection page the map now fits the panel, so the credit at its bottom edge is in view. | OSM's licence (ODbL) requires the credit; it was missing. | Review |
| **Address search through the app's server** (`/api/geo/search`, already rate-limited to OSM's one search a second) instead of from the browser; the server names the app to Nominatim. | Nominatim saw the visitor's IP with the company's address; its policy also asks for one search a second for the whole app and a named application. | Review |
| **QR codes drawn in the page** (`qrcode`, SVG) instead of `api.qrserver.com`. | The QR service got every visitor's IP address. | Review |
| **Docs: MathJax and Mermaid served by the docs site** (fetched at build time by `scripts/fetch_docs_vendor.py` into `docs/_static/vendor/`, not in git) instead of `cdn.jsdelivr.net`. A plain local build without them still uses the CDN. | jsdelivr got every reader's IP address. | Review |
| **Legal page** `/legal` (Impressum, Datenschutzerklärung, Erklärung zur Barrierefreiheit), one click from every page (⚖ in the header), German and English. **Draft**: marked as such on the page; gaps marked [ … ] (contact person, dates, accessibility contact, ombudsperson) and the legal basis are for the project and the university's data protection officer. | No Impressum (§ 5 DDG), privacy policy (Art. 13 GDPR) or accessibility statement (BITV NRW, required of NRW universities) existed. | Review |
| "Der Server rechnet nur, er speichert nichts" → "… speichert keine Projektdaten" (home page and AI panel), with a pointer to the privacy policy. | The server does keep anonymous usage statistics, a function log and web server error logs with IP addresses; only project data is never stored. | Review |
| **Map tiles and the home page picture through the app's server** (`/api/tiles/{z}/{x}/{y}.png`, `/api/tiles/home-image`, `backend/app/routers/tiles.py`). Tiles kept in memory only (at most 4000, for OSM's cache time), never on disk or in a log; zoom and range checked; open without a key (an `<img>` sends none) but limited to 600 a minute per visitor. | "niegendwohin dürfen die IP-Adressen": OSM and www.heattransplan.de got every visitor's IP address. Memory only, because the tiles asked for show where companies are. | User |
| **Report: Plotly built into the file** (about 4.6 MB more) instead of loaded from `cdn.plot.ly` when opened; the note under the report now says the charts work offline. | "wir dürfen nirgendwohin die Daten schicken": opening a report sent the reader's IP address to Plotly's CDN. | User |
| **Legal page filled in from the university's pages** (Impressum, Datenschutzerklärung, Personen im Datenschutz, its accessibility statement, read 2026-12-18): President Prof. Dr. Matthias Bauer, phone, webmaster e-mail, "§ 27 a Umsatzsteuergesetz", data protection officer (datenschutz@uni-paderborn.de, +49 5251 60-4444), LDI NRW address; contact for HeatTransPlan David Zapata Gonzalez, Lehrstuhl für Wirtschaftsinformatik, insb. Data Analytics (david.zapata@uni-paderborn.de), BMWK funding; accessibility law cited as the university does (Directive (EU) 2016/2102, BGG NRW, BITV NRW; the earlier "§ 10c" was not checked); self-assessment 18 Dec 2026. Feedback contact, Durchsetzungsverfahren (Ombudsstelle) and the statement date removed. "Dienste anderer Anbieter" now "Keine Daten an andere Anbieter". | "bitte die Uni-Seite checken, ob das alles stimmt, was da noch übrig ist"; "das alles weg machen"; "schreib David Zapata … und meine E-Mail". | User |
| Impressum trimmed: the BMWK funding line removed and "Inhaltlich verantwortlich" (§ 18 MStV, only for journalistic content) is now "Ansprechperson"; the phone line no longer shows as a heading (a short line without a full stop was taken for one). | "das alles weiß ich nicht, ob wir das brauchen". | User |
| Legal basis no longer assessed by the project: the privacy policy points to the "Rechtsgrundlagen" section of the university's own privacy policy (uni-paderborn.de/datenschutzerklaerung). | "do I have to say Rechtsgrundlage … I am not sure if that is right and I don't wanna check it"; Art. 13 GDPR requires it to be named, the university has already named it. | User |
| Impressum reduced to a link to the university's Impressum plus the HeatTransPlan contact, as www.heattransplan.de does. | "can't I just link to the university?": the details were the university's anyway; a link one click from every page is enough (§ 5 DDG: easy to find, directly reachable). | User |
| Privacy policy: the data protection officer line shortened to the e-mail address and a link to the university's general privacy policy. What the app itself does (map relay, statistics, browser storage, AI) stays on the page. | "Datenschutz auch verlinkt?": a link alone is not enough, Art. 13 GDPR wants this app's processing described where it happens. | User |
| No person named: Impressum and privacy policy link to the project's contact page (www.heattransplan.de/kontakt) instead of naming a contact person. | "auch mich nicht angeben, sondern ein Link zu der Projektseite bitte". | User |
| **Legal links at the bottom of the home page** (Impressum, Datenschutz, Barrierefreiheit, each to its section of `/legal`) instead of the ⚖ icon in the header. | "put the link at the bottom of the first page, not on the top right". | User |
| **Home page explains the AI assistant**: under "Gut zu wissen" (only where the AI is on): it is your own AI, it can operate the app (add processes and streams, enter values, run analyses) and everything it reads or is told goes to your AI provider, not to us. The AI card says it enters the data for you. | "say in the main page about the AI thing, explain more". | User |
| Draft notice removed from the legal page. | "remove this" (the banner "Entwurf: … mit der Universität abgestimmt"); no [ … ] gaps are left. | User |
| **AI assistant section** in the privacy policy, on its own: it is the user's own AI, it can operate the app, and everything it reads and everything typed to it (company and private details too) goes to that AI's provider. | "bei der AI-Assistent-Nutzung erklären: das ist ihre eigene KI und sie kann die App bedienen; Daten und private Informationen, die sie da eingeben, sind für ihre KI". | User |
| `liveClient.ts`: the event stream's `fetch` result typed (`Response`). | `tsc -b` failed on it (TS7022) once the new imports changed the order it checks files in. | Checks |

## 2026-12-17 — stream card: fits narrow panels, a field switched off is not used, steam minimum (branch general_dev)

| Change | Request / why | Source |
|---|---|---|
| Steam **Berechnung anzeigen** fits the card: the formula with its numbers sits under each step in small grey text, the result stays on the right; text wraps instead of running out of the card. The steam table scrolls sideways when the card is narrower than the table. | "the calculation is not quite fitting the page … can you in general dev change that" | User |
| Stream value fields: label and unit dropdown (e.g. *Pressure bar ü*, *ṁ kg/s*) no longer overlap the next field; columns are at least 104 px, the dropdown shrinks or moves below a long label. | "those two are overlapping" (screenshot: Pressure unit over ṁ) | User |
| **A field switched off is not used.** A stream value whose pill is off (e.g. a cp or T in entered earlier, then hidden) is kept, so switching the pill on brings it back, but it no longer counts in any calculation: page (`getStreamInfo`) and backend (`stream_info`) alike, held to the same reference cases. Streams that never chose their fields (old projects, examples) count every value, as before. The AI's stream edits show every value they set, also when the type changes. | Hidden values changed results three times in one session (cp 2, T in 103, T in 88): "I don't get that, I turn it off but it keeps using it?" — chosen: "off = not used, value kept". | User |
| **Steam starts with its minimum**: Pressure, ṁ and T in (feed water → steam demand); the hint says to switch T in off and T out on for waste heat. Was Pressure, ṁ, T out. | "when I click steam I want that it gives me what I need as minimum, like the pressure and Tin and mass flow" | User |
| Streams header: *Prozessmodell* and *Prozessstrom hinzufügen* wrap below the title and onto a second line when the subprocess card is narrow, instead of overflowing. | "sometimes the buttons overflow" | User |

## 2026-12-17 — the AI can use the standard process models (branch general_dev)

| Change | Request / why | Source |
|---|---|---|
| New MCP tools: `process_models` (the six models with their inputs, units, defaults, examples, references), `run_process_model` (runs one; nothing on the page changes) and `add_model_streams` (adds the streams the user confirms to a subprocess, as the page's "from process model" dialog does: the model is run again on the server, so the numbers are the model's; one step, undo takes them all back). | A connected AI said it could not access the standard process models: "die Standardprozessmodelle sind nicht in den MCP tools?" … "he could use it like me, it has to be as option … do all that in dev". | User |
| The AI's instructions (`texts.py`, new way of working "process_models", a rules block and a hint in the guided study's data step): offer a model only as an option when a machine matches and has no measurements; show the streams and the inputs split into from the user / assumed (with reason) / model default, and add only what the user confirms. | same; as for the PfA: what is in the data and what is assumed must be visible | User |
| A stream from a process model can carry what the AI assumed (`source_model.assumed`); the stream card shows it under "From process model …" in orange, as for PfA sources. Kept in the project file. | same | User |

## 2026-12-16 — deploys no longer fill the server's disk (branch general_dev)

| Change | Request / why | Source |
|---|---|---|
| `deploy.sh` keeps exactly one rollback per service (tag `:rollback`, the version running before the deploy) and removes the rest after the build: the previous rollback, untagged images, old `rollback-X` tags, week-old build cache. It stops before building when /var has less than 4 GB free (cleans up first, then gives up with `docker system df`), warns above 75 %, and has `--rollback` (back to the version before) and `--check` (disk and images kept). Every deploy goes through it; no rollback tags by hand. | University monitoring mail "DISK WARNING /var 13 % free" (2026-12-16): manual deploys had tagged rollback-4.0, 4.1, 4.2 next to 3.4 without removing old ones, plus a 3.6 GB Playwright test image left on the server; cleaned up by hand to 42 %. "How can we avoid that this same problem happens again?" … "Let's do 1". | User |

## 2026-12-16 — heat sources from the Plattform für Abwärme (PfA) through the AI (branch general_dev)

| Change | Request / why | Source |
|---|---|---|
| New: the AI can search the Plattform für Abwärme (§ 17 EnEfG; waste heat ~3,500 companies reported to the BfEE, public, ~24,400 sources) with `pfa_search` (company, town, postcode, name of the source, temperature). Backend `GET /api/pfa/search` and `/api/pfa/{id}` (`app/services/pfa.py`): live from the BAFA's online search (the JSON behind elan1.bafa.bund.de/zvi-ui/pfa/abwaermepotentiale, not a published API), the BfEE's Excel table as fallback (in memory for a day). Each result says what cannot be right as reported (placeholder temperatures, monthly profile in kWh labelled kW, estimated values). Nothing of a project is stored or sent; only the search terms go to the BAFA. | "PfA-Daten aus Digitaler Zwilling als mögliche Datenquelle zur Beschreibung der Wärmequellen im Tool integrieren" … "can a model search for it" … "they tell me the recommendation and what is assumption and what is in the page and then we confirm and are added" … "do it". | User |
| The AI's instructions (`texts.py`, new way of working "pfa_sources"): search, then show a proposal table — PfA numbers copied as reported, T out / medium / CP named as assumptions with reasons, the checks — and add only what the user confirms. The PfA has no T out, medium or cp, so those are always assumptions. | same | User |
| A stream made from a PfA source keeps it (`source_pfa`: the entry, its numbers as reported — read again from the PfA when added, not taken from the AI — and what was assumed). The stream card shows "From the Plattform für Abwärme: company, town – source", the reported values, and the assumptions in orange. Kept in the project file. | same | User |
| Dev stack: the MCP server is mounted into the dev backend (like the process models), so changes to the AI's tools reload. | so it can be tried in dev | User |

## 2026-12-16 — process model P&ID with the user's values (branch general_dev)

| Change | Request / why | Source |
|---|---|---|
| The P&ID in the process model dialog is drawn with the values in the form: first the example values, after each "Berechnen" the values just calculated (flows, temperatures, duties, condensate …), with a note under it saying which. Before, it was a stored picture of the notebook's example, whose numbers did not even match the form's start values (e.g. 11,520 kg/h feed in the drawing, 12,000 in the form). The drawing code moved from the six notebooks into the model packages (`<model>/pid.py`, shared kit `pid_kit.py`); the notebooks import it, so app and notebook draw the same. The backend draws per request (about 0.1–0.2 s) and keeps nothing; the stored drawing is only a fallback. | "when I change a value the image does not change, right?" … "maybe in the image we can put that data and change it" → "do it". | User |
| The P&ID redraws itself while typing (half a second after the last change), no "Berechnen" needed; values the model refuses keep the last drawing. | "I don't see anything different" (changed the mass, drawing stayed). | User |
| The P&ID is drawn by the app itself (lines, shapes and real text in SVG) instead of a picture: the backend lays the drawing out with matplotlib as before and sends every part with the position matplotlib gave it (`pid_kit.to_shapes`, `POST /api/process-models/{key}/pid`), so nothing is drawn twice. Checked against matplotlib's own picture for all six models: same lines, shapes, hatching, arrows, texts and positions; only the font is the browser's. A click opens it large. | "can you put the drawing into lines and rectangles that you create and not in this photo format?" … "but be sure it is right". | User |
| Inputs can be changed right in the P&ID: each number that is an input (feed, temperatures, moisture, times …, 25 in the six drawings) is underlined dotted and names its field on hover; a click opens a small field on it, Enter keeps the value (form and drawing follow), Esc drops it. Lines that show two or more inputs at once (e.g. "product 500 kg + packaging 100 kg") are changed in the form. The drawings mark which line shows which input (`gid` in each `pid.py`). | "can I also edit on the drawing?" … "not done yet?" | User |
| Continuous heating of fluid P&ID tidied: the footer no longer runs over "return / Hot utility in" (room below), the valve tags TV-101 / TV-102 sit beside the valve instead of on the pipe, and "E-103 Cooler" no longer touches its circle. The flaws were in the original drawing (also in the notebook's picture). | "this one looks a bit off". | User |
| Autoclaving P&ID: the batch duties (heating / holding / cooling kW and minutes, MJ per batch, temperature path) stay, without the frame around them; the minutes can still be changed there. | "what is this box?" … "just remove the box lines but the values should be simply there". | User |
| P&IDs colour the process lines like the app's other visuals: heat sink (cold stream, takes up heat) blue `#2563EB`, heat source (hot stream, gives off heat) red `#DC2626`; the colours sit in `pid_kit.py` (HOT, COLD). Each colour is checked against the streams the model hands over: convective drying air in = sink, exhaust air = source; conductive drying product = sink, exhaust air = source; bath heating product through the bath = sink; continuous heating up to the holding tube = sink, after it = source; thermal phase change feed and reboiler loop = sink, vapour to condenser, distillate and residue = source; autoclaving heating line blue, cooling line red. Utility lines (steam, cooling water), the spray dryer's feed and product (no stream of their own in that model) stay black. | "can you put the colours of Wärmesenke and Wärmequelle like in the other visuals … check again when it is a Wärmesenke and when a Wärmequelle". | User |
| Build fix: the drawing's line style object is typed for SVG paths, so the production build's strict type check (`tsc -b`) passes; it had stopped the frontend image build at the deploy. | "commit and push in prod". | User |
| CI fix: the process-model browser test (frontend/e2e) looked for the old P&ID picture (`.pm-pid img`); it now checks the drawing the app makes (`.pm-pid-svg`) and that its inputs are clickable (`.pm-pid-value`). The app itself was fine; only the GitHub "Tests / browser" job failed. All five browser tests pass. | "tests failed a lot" (GitHub mail: Run failed: Tests - main (ebdebd2)). | User |

## 2026-12-14 — heat pump drawing: which streams it serves (branch general_dev)

| Change | Request / why | Source |
|---|---|---|
| Heat pump drawing: "Versorgte Wärmesenken (n)" top right in Kreis 3 and "Genutzte Wärmequellen (n)" bottom left in Kreis 1, up to three streams each (largest first, then "+ n weitere") with T in → out and kW; a word all names share is left out ("Wärmesenke 1, 2" → #1, #2). Hovering a row shows process, medium, temperatures, CP and duty at once. | "is there a way to show the streams that are being supplied … which ones are selected, visually", "the drawing is very small already", "don't repeat Wärmesenke", "when I hover I want more information", "the question mark is doing nothing". | User |
| The stream lists are in name order (#1, #2, #3) and list every stream of the side; each row has a checkbox that selects or deselects the stream for the analysis right there (all selected at first; a deselected one is greyed and crossed out, the heading shows 2/3). The open detail view ("Wärmepumpe im Detail") stays open while the analysis runs again. | "the top should be 1 then 2 then 3", "make a button there to deselect and select, first all are selected". | User |
| The heat pump section's "Zurücksetzen" also undoes what the drawing changes: every stream selected again, the connection the streams suggest, the water circuit's ΔT (besides COP model, filters and the selected heat pump, as before). | "the reset button should reset the stuff here, so if I click something I can set it back". | User |
| Water circuit pump drawn as the P&ID symbol of a centrifugal pump, moved up a little on the sink side. | "make the symbol more water pump like", "put that symbol a bit more up". | User |
| The medium quick pick has the heading "Medium". | "write there Medium". | User |
| Ticking streams in the drawing's lists only marks them; an "Übernehmen" button appears at both lists as soon as something is changed in either, and applies all marked changes at once (hidden when nothing is pending). The source list moved down a little so the button does not cover the "Zwischenkreis" label. | "put a small apply button next to the supplied heat sinks so that … it is not applied directly", "moving something both up and down should be activated to apply … remove the button if something is not selected". Avoids a recalculation per click. | User |
| "How the heat pump is connected" made lower: the title sits in the row of the four cases, the preselected case ("Vorgewählt aus den Strömen: …", its reasons on hover) and the water circuit ΔT moved into the result box. The heat pump drawing beside the optimization chart now starts level with the chart. | "I want that to be smaller, can you combine both … I want the HP to be at the same starting level as the integration". | User |
| Legend of the optimization chart drawn under it as a grid: entries side by side (4 rows instead of 7), the long grey-curve entry last on a row of its own; a click still hides or shows a curve. Plotly's own legend either stacked one entry per row or let the long German entries overlap. | "put that legend values next to each other, that way it is not that tall". | User |
| Composite curves: hovering anywhere along a hot or cold curve (not only on its corner points) marks the whole piece of the stream(s) running through that temperature, with name, temperatures and duty, and shades their range on the GCC, as hovering a row of the stream table already did. The left plot's enthalpy axis is now fixed from the curves, so it no longer jumps when the highlight appears ("the axis moves … that it does not move at all"); a zoom is kept while hovering. | "that comes only on the vertices … when I hover [the table] it marks the complete part … I want also when hovering that the complete part is marked". | User |

## 2026-12-07 (night) — failures: fixed, tested, counted (branch general_dev)

| Change | Request / why | Source |
|---|---|---|
| Fixed: the heat pump search failed (500) when only hot or only cold streams were selected with heat recovery off; now an empty result with the message "Eine Wärmepumpe braucht mindestens einen heißen und einen kalten Prozessstrom". | Seen in the live log on 2026-12-07 (14:15); "how could we deal with this in the future?". | Prod log |
| Fixed: removing temperature pockets failed (`'float' object has no attribute 'pop'`) when a pocket closed exactly: a typo set the whole list to 0.0 instead of one entry. | Seen in the live log on 2026-12-07 (14:39). | Prod log |
| Fixed: a pinch analysis with fewer than two usable streams answered 500; now 422 with the reason. | Found by the new tests. | Tests |
| Tests: the pinch analysis and the heat pump search on 40 made-up selections and settings, plus the two live cases; every answer must be a result or a clear 4xx. They fail on the old code exactly at the two live errors. | "how could we deal with this in the future": find such cases before users do. | User |
| Safety net: anything else failing answers with a message the page can show (no values in it); the usage report lists server errors by request, error type and code location ("Serverfehler"). | Notice it when it still happens, without storing any inputs. | User |
| Dev only: the test app's backend waits at most 3 s for open connections when it restarts after a code change (an open AI session made it hang). | The test app stopped answering twice today. | User |

## 2026-12-07 (evening) — texts from the review documents (branch general_dev)

From the two review documents "Verbesserungsideen_HTP" and "Verbesserungsideen_HTP_KI-Agent" (a colleague tried the app and commented on each text with a screenshot).

| Change | Request / why | Source |
|---|---|---|
| Home page: the card "Wirtschaftlichkeitsbetrachtung" breaks its title inside the card (soft hyphens), shorter text. | "Startseite Text zu lang, in zwei Zeilen schreiben": the long German word ran out of the card. | Review |
| Tour "Die Werkzeugleiste": one sentence per button (unlock map, add process, save/load, measure). | "sollte ein eigener Satz sein … den Rest verstehe ich nicht richtig". | Review |
| Tour "Prozesse, Teilprozesse, Prozessströme": says that "Nachfolgende Prozesse" sets which subprocess follows (the arrows on the map). | "was ist damit gemeint: und was im Prozess danach kommt". | Review |
| The size sliders of processes and subprocesses are labelled "Kastengröße" (and say so on hover). | "die Schieberegler haben keine Beschriftung, was sie tun". | Review |
| Tour "Die Karte": explains the circles (streams; red hot, blue cold; size = duty). | "Hier ist noch nicht beschrieben, was die Kreise darstellen". | Review |
| Tour texts reworded: stream table, part 2 (the potential analysis has three parts 2–4 that build on each other; part 2 finds how much heat the site can recover itself), ΔTmin (10 K as a common start value), composite curves (first what the chart shows, then the curves), grand composite curve (what part 3 is), heat pumps (which points can be clicked: blue and red, hover for COP), economic inputs, report. | "grammatikalisch überarbeiten", "umformulieren", "Ich verstehe das Diagramm nicht", "Was ist Teil 3?", "welchen Punkt kann ich anklicken?". | Review |
| Tour: composite curves, grand composite curve and heat pumps link to the full explanation in the documentation (marked "auf Englisch"). | "Ich würde mir wünschen, dass es bereits im Beispiel einen Link gibt zu einer ausführlicheren Erklärung" (three times). | Review |
| Tour: the scenarios step comes at the start of the potential analysis and says how scenarios work now (+ in the header, click to switch, compared at the end and in the report). | "die Szenarien sollten schon am Anfang der Potentialanalyse beschrieben werden". | Review |
| AI setup dialog: intro reworded (works with any MCP agent, e.g. Claude or ChatGPT, nothing to install); "Ihr API-Schlüssel" (Sie, not du) and who needs it and how to get it; one text colour; the links under "Weiterführende Links", marked "(auf Englisch)". | "Satz umformulieren", "Wer ist der Agent? besser beschreiben", "Schriftfarbe vereinheitlichen, Links beschreiben oder mit Überschrift versehen … irreführend, dass die Links einen deutschen Titel haben, dann aber nur auf Englisch verfügbar sind". | Review |
| Assumptions table: "Quelle" names only the source (standard with table and page, UBA/GEG/BEHG, or "HeatTransPlan" with the standard in brackets for comparison), "Bedeutung" the explanation; every input has a source. | "Bedeutung und woher sie kommen gemischt … Quelle einfach die Quelle, Bedeutung das andere; alle sollten eine Quelle haben, sonst HeatTransPlan". | User |

## 2026-12-07 (afternoon) — economics inputs and assumptions (branch general_dev, after v4.0 went live)

| Change | Request / why | Source |
|---|---|---|
| Heat cost card: "Wärmegestehungskosten Wärmepumpe" (and of the reference) by default; "… (LCOH)" only when the box "Kühlung, die die Wärmepumpe übernimmt" is ticked. | "only if I click this one it should be the LCOH, if not a normal calculation": without cooling α = 1 and the value is the plain heat cost; "LCOH" only where the Finnish split of the electricity applies. | User |
| Main inputs: full-load hours added; the investment card is the whole formula, every term editable: price × planning & installation factor × integration factor × kW thermal = investment. | "put as important parameters Faktor Planung & Installation, Faktor Einbindung, Volllaststunden" and "can you combine all these": they move the result as much as a price and were hidden under "more inputs". | User |
| "kW thermisch" in the investment card and in the price label. | "say thermisch": the price is per kW of heat output, not electrical. | User |
| Maintenance default 5 %/year (was 2,5 % from VDI 2067). | "put as standard 5 % for the maintenance costs": industrial high-temperature pumps need more upkeep than VDI 2067's electric heat pump. | User |
| Impact bars: the sum of all bars under the chart, with a note that the inputs are raised one at a time and added. | "put on the bottom the sum of all". | User |
| "Alle Annahmen & Quellen": a table of every economic input with value, unit, meaning and source; download as Excel (.xlsx, own small writer, no new library) or CSV. Defaults chosen in the project, not taken from a standard, say "Im Projekt HeatTransPlan festgelegter Wert" (interest rate, price changes, CO₂e on, integration factor, maintenance, wage, machine price, gas and electricity price, EER). | "a table with all the assumptions and where they come from and a button to download it", "is it possible in Excel", "values not coming from the norm: values determined in the project HeatTransPlan". | User |

## 2026-12-07 — scenarios kept, each with its own economics (branch general_dev)

| Change | Source |
|---|---|
| **Scenarios are kept**: over a page reload (in the user's browser, IndexedDB; never on the server) and in the project file (Save writes them with the one in use, Open brings them back; older files without scenarios load as before). The file holds each scenario's inputs and selected heat pumps, not its results (3 scenarios: 4 kB instead of 2.6 MB); Open works the results out again. "Reset all data" clears them. | User |
| **Each scenario has its own economic inputs** (prices, funding, period, reference heater) and its own analysis settings (connection case, water circuit ΔT, COP model or formula, filters, heat recovery); loading a scenario restores them. Comparison table (new columns: electricity price, fuel price, period) and report use each scenario's own inputs. Fixed: loading a scenario did not restore its heat recovery share. | User |

## 2026-12-07 — analysis map, heat pump drawing (branch process_models_app)

| Change | Source |
|---|---|
| **Analysis map**: a drag pans it (Shift + drag selects an area); processes as small squares with their name in small type underneath (the whole name on hover when shortened), so names no longer cover the stream circles; it opens on the area last seen on the data collection map, fitted to its size. | User |
| **Heat pump drawing**: only temperatures at the pipe ends, no names. Connected directly: T<sub>Sink,in</sub>, T<sub>Sink,out</sub>, T<sub>Source,in</sub>, T<sub>Source,out</sub> at the process pipe (the process's own temperature, the same value); with a water circuit the same T symbols on top at the process pipe (what the system delivers or takes) and the inner water circuit's temperature as a number. The ⓘ explanations and the calculation tab use the same names (T at the process, "Pump outlet / inlet" and "Water circuit · from / into the pump" for the pump's side). | User |
| **Heat pump table**: the temperature columns are T<sub>Sink,out</sub> (°C) / T<sub>Source,out</sub> (°C) and T* (Verschobene Temp., ±ΔTmin/2), with matching tooltips. | User |
| **Optimization chart hover**: T* (shifted temp.), T<sub>Sink,out</sub> (required by the heat sink) / T<sub>Source,out</sub> (supplied by the heat source), and "Heat pump integration: T<sub>Sink,out</sub> + water circuit (5 K) = …" (or "T<sub>Sink,out</sub> (direct) = …"). The chart's help explains the three temperatures. | User |
| Heat pump texts name **Wärmesenke / Wärmequelle** (heat sink / heat source) instead of "Prozess" everywhere a temperature is meant: drawing (Kreis 3 · Wärmesenke, Kreis 1 · Wärmequelle), ⓘ explanations, calculation tab ("Wärmesenke braucht", "Wärmequelle liefert"), case descriptions, help, chart tooltips. | User |
| **Scenario comparison**: only the table (the cards with a map per scenario and the three charts are gone); sortable by every column, ΔTmin as a column, a click on a row loads that scenario (marked ●). | User |
| The COP choice is called **COP model**, the trained model **Data-driven** (also in the explanations and warnings). | User |

## 2026-12-04 — process models in the data collection (branch process_models_app)

| Change | Source |
|---|---|
| **Streams from a standard process model**: per subprocess, "Prozessmodell" opens six models (convective and conductive drying, autoclaving, continuous bath heating, continuous heating of fluid, thermal phase change) with their P&ID and inputs; "Berechnen" gives the energy demand and the process streams, which are added with T in / T out / CP and the model they came from. See *Step 1 — Streams from a process model*. | User; the models from the `process_models` branch (manuscript on the energy demand of industrial thermal processes) |
| Version 4.0; map process boxes smaller (12 px text), long names shortened with the whole name on hover. | User |

## 2026-12-04 — app_optimization (speed, no change in results)

| Change | Before → after (example 1, 1,602 heat pumps) |
|---|---|
| COP model evaluated without sklearn's per-call checks (`FastPipeline`, bit-identical to `model.predict`); inlet temperatures computed per heat pump in one batch | heat pump optimization 366 → 150 ms |
| NPV-only path for size curve, heatmap and impact bars (`NpvOnly`, bit-identical to `evaluate`) | economic analysis 230 → 72 ms |
| Economics request: only the fields the analysis reads, gzip-packed (backend unpacks, capped at 50 MB) | request 874 kB → 58 kB (largest case 2.5 MB → 178 kB) |
| The same optimization / economics request again is answered from the browser (no server storage) | 0 ms on return to the page |
| Pinch chart: the curves are redrawn only when their inputs change (`datarevision`), not on every mouse move | smoother hover |

Checked before the merge: 558 responses (pinch, 288 optimizations over 9 projects incl. every mode and connection case, 252 economic analyses) captured on the old code and on the new — **0 differences in any number**; all 252 economic analyses replayed in the new request format — 0 differences. Source: User ("die Berechnungen brauchen sehr lange", site visit).

## 2026-12-04

| Change | Source |
|---|---|
| **Steam by pressure**: pressure (bar ü / bar a) + mass flow + condensate or feed water temperature; saturation temperature (IAPWS-IF97) and heat of vaporisation from the steam table; condensation / evaporation and the water part go to the pinch analysis as separate parts. Calculation table and steam table in the stream editor. See *Step 1 — Steam streams*. | Site visit ("Dampfdruck eingeben und umrechnen", "Verdampfungsenthalpie bei Dampf", "0,2 bar", "bar ü / bar a", "atmosphärischer Dampf auf Kondensat 90 °C") |
| **Thermal oil** as a stream medium; one water or thermal oil stream per side is connected directly, air, product or several streams through a circuit; one steam stream on the sink side is direct. | User (rule slide "3 je Seite") |
| Heat pump drawing: the right box is called **evaporator** when the sink side is one steam stream. | User |
| **Stream table** in part 2: process and subprocess as the first columns, medium, T in / T out / CP / Q as columns; header tools tick or untick by process, subprocess, medium, name or a ≥/≤ range ("an", "aus", "nur diese"); changes wait for **Übernehmen**. | User; site visit ("Prozess und Subprozess nicht richtig in der Übersicht", "Medien separat verwerten") |
| **Streams side panel** from the banners of parts 3 and 4 ("Ströme 12/18"): the same table, without scrolling back. | User |
| **Quick pick by medium** next to the heat recovery slider: one medium for the source side, one for the sink side, one click each. | User |
| Current energy supply switched off (hidden, code kept). | User |
| **Pinch charts**: hovering a point lists the streams there (name, medium, temperatures, CP; ◆ begins/ends here); points that only came from the other curve's temperatures are no longer drawn; the bands are colour only (no hover label, nothing grows); fuller help on overlap, points, shifted curves, grand composite curve and pockets. | Site visit (EUS: "Punkte beim Drüberhovern bezeichnen", "Zwischenpunkte durch Verschiebung", "Stromnamen auf der Visualisierung", "warum unterschiedliche Punkte in Verbund- und Großverbundkurve", "Verständlichkeit der Pinchanalyse") |
| **Heat pump chart**: legend says what blue and red are; each point's hover shows the connection case and a partial solution; legend entry and help for the grey grand composite curve and its pockets. | Site visit ("warum blau und rot", "Punkte müssen die Fälle zeigen"); user |
| **CP vs cp**: not shown in capitals any more, "CP = ṁ·cₚ" spelled out in the tables, plain "cp" / "CP" in the stream editor. | Site visit ("Unterschied zwischen CP und cp nicht gut sichtbar") |
| Energy balance of the heat pump box uses the waste heat actually used ($Q_{sink} − P_{el}$). | Review of the site visit's "P_el nicht richtig" |
| **Economics**: per-input step boxes on the impact bars (the common step sets all % steps at once); heatmap and bars in Tsd. € or Mio. € automatically; CO₂ price and its change among the main inputs; all key cards the same width; the three charts over time equally wide. | User |
| COP source shows only the 4-temperature model (2-temperature hidden; projects set to it move to 4). | User |
| Heat pump box: three thin bars replaced by vertical energy-balance columns (waste heat → pump → demand). | User |
| Start page text left-aligned; heat recovery slider narrower. | User |

## 2026-12-02

| Change | Source |
|---|---|
| **4-temperature COP only where the producer's simulations lie** (lift per sink temperature, source spread 5–10 K, sink spread 10–30 K water / 60 K steam); elsewhere no COP, the optimization skips the point. | User; SPH comparison (extrapolation beyond the data) |
| Status-quo comparison table removed from part 2. | User |

## 2026-12-01

| Change | Source |
|---|---|
| CO₂ price rises 3 %/a by default. | User |
| Impact bars beside the sensitivity heatmap, as tall as it, with an adjustable step. | User |
| Sensitivity heatmap always red/green (Plotly fallback fixed). | User |

## 2026-11-18 – 2026-11-27

| Change | Source |
|---|---|
| Heat pump integration cases (direct, circuit on source/sink/both), upright drawing, connection rule from the streams. | User (EUS sketch) |
| Heat pump panel: tabs beside the chart, 4-temperature COP model as standard, coverage bars, rule tables in the help. | User |
| $P_{el}$ from $Q_{sink} / COP$ everywhere. | User |
| Economics follows the pump clicked last; one size line over every kind of pump; any two inputs on the sensitivity heatmap; one-way impact bars; CO₂ in the price labels. | User |
| COP range exporter moved to `models/cop/cop_analysis`. | Housekeeping |

## Open (from the site visit, not done yet)

Flash steam; material data (glycol, thermal oil, humid air → cp and density); ΔT contribution per medium; showing why heat pump points are missing; winter/summer cases; smaller text and map labels on small screens; heat source location on the map.
