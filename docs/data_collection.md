# Step 1 — Data Collection

Step 1 records the plant: where its areas are, what happens in them, and which streams are cooled (waste heat) and heated (demand). Nothing is calculated here; Steps 2–4 use these data.

| What | How it is entered |
|---|---|
| **Process** | A plant area, placed on the map ("+ Add process", then "Place"). |
| **Subprocess** | A machine or step inside a process ("+ Add" in the open process). |
| **Connection** | "Next processes" draws an arrow between processes: the flow of product from one to the next. |
| **Stream** | Per subprocess, in the stream table: inlet and outlet temperature $T_{in}$, $T_{out}$ [°C], mass flow $\dot{m}$ and specific heat capacity $c_p$, or the duty directly, plus the operating hours. |

From mass flow and heat capacity the app forms the **heat capacity flow rate** $\dot{C}_P = \dot{m} \cdot c_p$ [kW/K], the one number per stream the pinch analysis needs (see *Step 2*, *Input: Process Streams*). A stream with $T_{in} > T_{out}$ is cooled (hot stream), one with $T_{in} < T_{out}$ is heated (cold stream).

The map is a real map, not a flowsheet: a match that is thermodynamically ideal may sit half a kilometre away. The stream table exports the distances between streams (Manhattan and Euclidean), so a promising match can be checked against what it would cost to connect.

The data stay in the browser and are saved only when a project file is saved.

## Steam streams

A steam stream is entered by its **pressure** (bar ü by default, i.e. gauge; also bar a, Pa or atm), its **mass flow** and **one water-side temperature**. No $c_p$ is needed for the steam itself:

| Entered | Meaning | Parts the analysis gets |
|---|---|---|
| pressure, $\dot m$, $T_{out}$ (condensate) | waste steam: it condenses, then the condensate cools to $T_{out}$ | condensation at $T_s$, condensate $T_s \to T_{out}$ |
| pressure, $\dot m$, $T_{in}$ (feed water) | steam demand: feed water is heated and evaporated | feed water $T_{in} \to T_s$, evaporation at $T_s$ |

- The saturation temperature $T_s$ comes from the IAPWS-IF97 saturation equation (region 4) at the absolute pressure ($p_{abs} = p_{ü} + 1.01325$ bar).
- The heat of vaporisation $r$ comes from the saturated steam table (every 10 °C from 0 to 300 °C, linear in between).
- Condensation or evaporation: $\dot Q = \dot m \cdot r$. Spread over 1 K, because the pinch analysis needs a temperature span: $\dot C_P = \dot m \cdot r / 1\,\text{K}$.
- Water or condensate: $\dot Q = \dot m \cdot c_p \cdot \Delta T$, with $c_p = 4.19$ kJ/(kg·K) unless one is entered.

The stream editor shows the result, a **Berechnung anzeigen** table with every step, and the **Dampftafel** the app reads. A steam stream without a pressure is read as before (from $T_{in}$, $T_{out}$ and $\dot C_P$).

## Streams from a process model

Instead of entering a subprocess's streams by hand, they can come from a **standard process model**: in the subprocess, **Prozessmodell** opens the models, grouped as in the manuscript's classification of industrial thermal processes:

| Process type | Model | Manuscript | Typical processes |
|---|---|---|---|
| Drying | Convective drying | Eq. (3)–(9) | spray, granulate, ring, flash drying |
| Drying | Conductive drying | Eq. (5), (9)–(11) | belt, textile, contact drum drying |
| Thermal activation of solid products | Autoclaving | Eq. (12)–(14) | sterilization, hardening, small-scale boiling |
| Thermal activation of solid products | Continuous bath heating | Eq. (15)–(17) | galvanization, washing, large-scale boiling |
| Thermal activation of fluid products | Continuous heating of fluid | Eq. (18), (19) | pasteurization, continuous sterilization |
| Thermal separation | Thermal phase change | Eq. (20), (21) | distillation, evaporation, stripping |

For the chosen model the dialog shows its **P&ID** (click to enlarge), drawn with the values in the form: first the example values, after each **Berechnen** the values just calculated, so every number in it (flows, temperatures, duties) belongs to the inputs shown, and its **inputs**: the required ones start at the model's example values, the optional ones are empty and then take the model's default or are worked out by the model (e.g. cp and heat of vaporisation from the chosen product or component); hovering an input shows where the manuscript introduces it. **Berechnen** gives the **energy demand** (heating and cooling, with the manuscript's equation for each term) and the **process streams** the model hands to the pinch analysis: hot or cold, T in, T out, CP and Q. The ticked streams are added to the subprocess with T in, T out and CP; each keeps which model, version and inputs it came from (shown in the stream). They come as medium "Produkt" and can be changed (water, air, steam …) for the heat pump connection.

The models are plain Python in the repository folder `process_models/` (one folder per model with its equations, P&ID drawing (`pid.py`), README, notebook and tests; the manuscript in `process_models/process_models/literature/`). The backend lists and runs them (`/api/process-models`, `backend/app/services/process_models.py`); a model's refusal (a missing input, an inlet above the process temperature …) is shown with its reason.
