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
