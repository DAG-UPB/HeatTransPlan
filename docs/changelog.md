# Feature log

What changed in the app, when, and where the idea came from. Newest first. Branch `heatpump_dev` unless noted; the live site runs `main`.

**Sources:**
- **User**: the project lead, while working in the app.
- **Site visit**: notes from the on-site meeting with the industry partners (incl. the EUS wish list and Reinhard's points).
- **SPH**: comparison with the heat pump producer's data and project decks.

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
