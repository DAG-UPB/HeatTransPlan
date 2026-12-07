# Optimization (ML Model & Grid Search)

While classic Heat Pump Integration uses empirical regressions of prototypical heat pumps, **Heat Pump Optimization** evaluates a wide spectrum of **refrigerants and multi-stage heat pump designs** using a **trained Machine Learning model** or custom COP mathematical expressions.

It evaluates every candidate across a 2D mesh of $(T_{source}, T_{sink})$ operating points to discover the exact thermal matching conditions.

---

## Predictive ML Model & Refrigerant Alternatives

The optimization engine loads a trained Scikit-Learn regressor model (persisted via `joblib`) along with a pre-configured database of refrigerant alternatives (`cop_ranges.json`).

### Refrigerant Data Schema

Each alternative defines its operational envelope:

| Parameter | Symbol | Unit | Meaning |
|---|---|---|---|
| Source temperature range | $[T_{src,min}, T_{src,max}]$ | °C | Valid evaporator inlet temperatures |
| Sink temperature range | $[T_{sink,min}, T_{sink,max}]$ | °C | Valid condenser outlet temperatures |
| COP range bounds | $[COP_{min}, COP_{max}]$ | — | Valid COP physical limits |
| Heat pump design level | `Kältemittel_stufen` | — | Single-stage, two-stage, cascade configuration |
| Sink medium | `medium_sink` | — | Water, steam, or air loop |


### The two COP models

Both models are neural networks (scikit-learn `MLPRegressor`, two hidden layers of 128 and 64 neurons) trained on 3,468 simulated operating points from a manufacturer's parameter study: 24 combinations of refrigerant and compressor stages, with water or steam on the sink side. Temperatures are standardised, sink medium and refrigerant one-hot encoded. From these the model predicts the COP of a real machine.

| Model | Temperatures it sees | MAE (COP) | $R^2$ |
|---|---|---|---|
| **4 temperatures (standard; "Data-driven" in the app)** | source supply and return, sink return and supply | 0.06 | 0.990 |
| 2 temperatures | source return, sink supply | 0.22 | 0.945 |

MAE and $R^2$ are measured on the 20 % of the points held back from training (mean COP there 4.61), so the 4-temperature model misses by about 1.3 % on average, the 2-temperature model by about 5 %.

The grid search varies only source return and sink supply. The 4-temperature model gets the two inlets from the outlets: toward the pinch, because a larger spread gives a better COP for the same outlet, but no further than the training data reaches (`capped_inlets`):

$$T_{Vorlauf,Quelle} = T_{R\ddot{u}cklauf,Quelle} + \min(T_{pinch} - T_{R\ddot{u}cklauf,Quelle},\ 10\,K) \qquad T_{R\ddot{u}cklauf,Senke} = T_{Vorlauf,Senke} - \min(T_{Vorlauf,Senke} - T_{pinch},\ 30\,K)$$

A steam sink always has 60 K. The pinch is on the scale the model reads (moved like the outlets for the connection case).

**Only where the simulations lie.** The 4-temperature model gives a COP only where the manufacturer's simulations lie; elsewhere the point gets no COP and the search skips it, instead of trusting an extrapolation. Per heat pump the ranges file (`models/cop/cop_ranges.json`) holds, for each simulated sink outlet, the lowest and highest source outlet (the lift is limited, so the area is no box), and the spreads: source 5–10 K, sink 10–30 K for water and 60 K for steam (`trained_mask`). Points right at the pinch, where the waste heat would be cooled by less than 5 K, are therefore not offered. The single-point check (`cop-point`) still rates such a point but names what lies outside (`lift_range`, `source_spread`, `sink_spread`).

The 2-temperature model cannot see how far the source is cooled down or how much the sink is heated up, which is where most of its error comes from. The page uses the 4-temperature model; the 2-temperature one is hidden there (a project still set to it moves to 4) but stays in the API (request field `cop_model`, default `"4t"`) for comparison.

**Speed.** The optimization calls a model once per heat pump. sklearn validates and converts the input at every step of every call, which cost more than the prediction itself; `FastPipeline` (`backend/app/services/optimization/fast_model.py`) does the same arithmetic — median imputer, standard scaler, one-hot, the network's layers — on the same matrix shapes, so its COPs are bit for bit those of `model.predict` (`tests/test_fast_model.py` checks every heat pump of both models at several batch sizes). A model of another form keeps its own `predict`. Training: `models/cop/cop_analysis/train_cop_4t.py`; the models are `models/cop/best_model_4t.joblib` and `models/cop/best_model.joblib`.

<details>
<summary><b>Source code:</b> <code>backend/app/services/optimization/alternatives.py</code> (<code>_four_temperature_alternatives</code>)</summary>

```{literalinclude} ../backend/app/services/optimization/alternatives.py
:language: python
:pyobject: _four_temperature_alternatives
```

</details>

### Training your own COP model (optional module)

Next to **Use my own COP formula** the page offers **Train from my data**: upload measured or simulated operating points and fit a COP model to them — a neural network, a polynomial regression (degree 2 or 3) or a linear regression. The trained model joins the optimization as heat pumps of type *Custom model*, compared directly against the shipped model.

**Data.** A CSV (comma or semicolon, decimal point or comma), Excel or Parquet file, one operating point per row. For Excel the sheet can be chosen; the first one with a COP column is preselected, so a parameter study with its inputs on the first sheet and its results on another opens on the results. The dialog shows the first rows and a guess of which column is which; every column is assigned there:

| Column | |
|---|---|
| Source outlet (return), sink outlet (supply), COP | required |
| Source inlet (supply) and sink inlet (return) | optional, both or neither: with both the model uses four temperatures, and the optimization fills them from the pinch as for the shipped 4-temperature model |
| Sink medium, refrigerant, number of compressors | optional: each combination in the data becomes one heat pump in the optimization |

The data the shipped models were trained on is in `data/cop_modelling/` (kept out of git): the manufacturer's parameter study as `V2_Parameter study_Heat map_LL*_results.xlsx`, and the prepared table `data_cop_modelling.parquet`, also saved as `cop_training_data.xlsx` for upload.

Rows with gaps, text in a number column or a COP of 1 or less are left out. At most **10,000 rows** are used — a network with 2–4 temperature inputs stops improving long before that (the shipped model was trained on 3,468), and it keeps training to seconds; larger files are sampled at random. At least 30 usable rows are needed, 200 or more are better.

**Training.** All three are fitted on 80 % of the rows; the remaining 20 % give the metrics shown ($R^2$, MAE, RMSE, mean error in %) and a predicted-vs-actual chart.

- **Neural network** — set up exactly as the shipped models (scikit-learn `MLPRegressor`, hidden layers 128 and 64, standardised temperatures in the shipped order, one-hot categories, early stopping, same split): the same data trains the same network as `models/cop/cop_analysis/train_cop_4t.py`. Most accurate, no formula.
- **Polynomial regression** — least squares on the temperatures in °C and their products up to degree 2 or 3; each medium, refrigerant and compressor value adds a constant offset. The formula is shown.
- **Linear regression** — the same with degree 1.

On the shipped training data (3,468 rows, 4 temperatures, medium and refrigerant) the network reaches $R^2$ 0.98 and a regression about 0.76–0.81: the categories only shift a regression up or down, while the network learns how they change the whole curve.

**Where it is offered.** The optimization offers the model's heat pumps only inside this range: outside the temperatures it was trained on a model has never seen how a heat pump behaves, so its COP there would be a guess. By default the range is that of its data, with the sink at most 180 °C — beyond that no heat pump is on the market. A range of one's own can be set instead; where it goes beyond the data the dialog warns that the model extrapolates there.

**Use.** A checkbox switches it off and on without deleting it. It is stored as plain numbers (network weights or regression terms, scaling, categories) and evaluated directly, so the backend never loads code sent by the page; training checks that this export reproduces the trained network exactly.

**Switching the module off.** `COP_TRAINING_ENABLED=0` on the server removes the endpoints, hides the button and makes the optimization ignore trained models. `GET /api/features` tells the page whether it runs.

<details>
<summary><b>Source code:</b> <code>backend/app/services/cop_training/model.py</code> (<code>predict</code>)</summary>

```{literalinclude} ../backend/app/services/cop_training/model.py
:language: python
:pyobject: predict
```

</details>

## Refrigerant Operating Limits

For the complete list of operating temperature ranges and COP bounds for all refrigerant alternatives, see [Refrigerant Operating Limits](refrigerant_limits.md).


<details>
<summary><b>Source code:</b> <code>backend/app/services/optimization/alternatives.py</code> (<code>_load_model_and_data</code>)</summary>

```python
def _load_model_and_data():
    """Load joblib ML regressor and refrigerant alternatives configuration."""
    _model_cache = joblib.load(OPTIMIZATION_CONFIG["model_path"])

    with open(OPTIMIZATION_CONFIG["ranges_path"], encoding="utf-8") as fh:
        payload = json.load(fh)

    alts = []
    for entry in payload["alternatives"]:
        alt = {
            "name": entry["name"],
            "refrigerant_type": entry["refrigerant_type"],
            "medium_sink": entry["medium_sink"],
            "Kältemittel_stufen": entry["Kältemittel_stufen"],
            "T_src_min": float(entry["T_src_min"]),
            "T_src_max": float(entry["T_src_max"]),
            "T_sink_min": float(entry["T_sink_min"]),
            "T_sink_max": float(entry["T_sink_max"]),
            "cop_min": float(entry["cop_min"]),
            "cop_max": float(entry["cop_max"]),
            "deltaT_evap": OPTIMIZATION_CONFIG["deltaT_evap"],
            "deltaT_cond": OPTIMIZATION_CONFIG["deltaT_cond"],
        }
        alt["cop_fn"] = _model_cop_fn(alt)
        alts.append(alt)

    return _model_cache, alts
```

</details>

---

## Theoretical Technology Archetypes

Alongside the trained refrigerants, the optimizer sweeps the five **technology archetypes** from [Heat Pump Integration](heat_pump_integration.md) — Prototypical Stirling, VHTHP (HFC/HFO), SHP and HTHPs (HFC/HFO), SHP and HTHPs (R717), and the 50 % Carnot baseline.

The integration module evaluates those same correlations at a **single** sink temperature. Here they are put through the **identical mesh** as the trained refrigerants, so a published technology curve can be read directly against what a real machine achieves at the same duty. This comparison is only valid because both sides use the same shifted-temperature convention and the same duty relation:

$$
\dot{Q}_{sink} = \dot{Q}_{source} \cdot \frac{COP}{COP - 1}
$$

Each archetype is rated only inside its own sink and lift window. Rather than special-casing the optimizer loop, the COP callable returns $-1$ outside the window: the grid search already discards any candidate with $COP \leq 1$, which enforces the operating envelope for free.

$$
COP_{archetype}(T_{src}, T_{sink}) =
\begin{cases}
f_{tech}(T_{sink}, \Delta T) & \text{inside the rated window} \\
-1 & \text{outside (discarded)}
\end{cases}
$$

Archetype points carry `theoretical = true` in the output, which is what separates them from measured machines in the results table and gives them their own marker on the chart.

> [!IMPORTANT]
> The Carnot archetype is the formula $COP = 0.5 \times \frac{T_{sink,out}}{T_{sink,out} - T_{source,in}}$ (temperatures in K) — **not** a regression. $T_{sink,out}$ is the point's sink temperature on the shifted scale, the value the COP models see; $T_{source,in}$ is the heat source inlet the 4-temperature model is given, pinch − ΔTmin/2. Example 1 (pinch 73 °C, ΔTmin 10 K, sink 113 °C): $0.5 \times \frac{113 + 273.15}{113 - 68} = 0.5 \times 8.58 = 4.29$. Because it is deliberately **half** the thermodynamic ceiling rather than the ceiling itself, a real refrigerant scoring above it is expected and is not a physics violation. The same COP cap of **15.0** used by the integration module applies here.

<details>
<summary><b>Source code:</b> <code>backend/app/services/optimization/alternatives.py</code> (<code>_theoretical_alternatives</code>)</summary>

```{literalinclude} ../backend/app/services/optimization/alternatives.py
:language: python
:pyobject: _theoretical_alternatives
```

</details>

### Provenance of each COP

Every reported point records **how its COP was arrived at**, so a number can be traced back to its source without reading code. For an archetype this is the published formula with the point's own temperatures substituted; for a trained refrigerant it names the regression, the sink medium and the number of compression stages.

> [!NOTE]
> The trained model is a regression over a heat pump manufacturer's **simulation** parameter study — not measurements of operating machines.

<details>
<summary><b>Source code:</b> <code>backend/app/services/optimization/alternatives.py</code> (<code>_calculation_details</code>)</summary>

```{literalinclude} ../backend/app/services/optimization/alternatives.py
:language: python
:pyobject: _calculation_details
```

</details>

---

## Temperature Approach Corrections

Before predicting the COP, the heat source and heat sink temperatures ($T_{Source,out}$, $T_{Sink,out}$) are corrected for heat exchanger approach temperature differences:

$$
T_{source,model} = T_{Source,out} - \Delta T_{evap}
$$

$$
T_{sink,model} = T_{Sink,out} + \Delta T_{cond}
$$

where $\Delta T_{evap}$ and $\Delta T_{cond}$ are the minimum approach temperature drops across the evaporator and condenser heat exchangers (typically 5 K each).

<details>
<summary><b>Source code:</b> <code>backend/app/services/optimization/alternatives.py</code> (<code>_model_cop_fn</code>)</summary>

```{literalinclude} ../backend/app/services/optimization/alternatives.py
:language: python
:pyobject: _model_cop_fn
```

</details>

---

## Custom COP Formula Evaluation

Users can also specify custom mathematical COP formulas using standard algebraic operations and variables (`T_src`, `T_sink`, `dT`). Custom expressions are compiled into an AST (Abstract Syntax Tree) to prevent arbitrary code execution before evaluation:

$$
COP_{custom} = f(T_{src}, T_{sink}, \Delta T)
$$

<details>
<summary><b>Source code:</b> <code>backend/app/utils/cop_formula.py</code> (lines 15–45)</summary>

```python
def compile_formula(formula_str: str):
    """Safely compile user-provided COP mathematical expression into executable AST."""
    parsed = ast.parse(formula_str, mode="eval")
    # Verify AST nodes contain only safe math operators (+, -, *, /, **, numbers, symbols)
    _validate_ast_safety(parsed)
    return compile(parsed, filename="<cop_formula>", mode="eval")
```

</details>

---

## 2D Mesh Grid Search Algorithm

The optimization algorithm evaluates candidates across a 2D mesh of all valid $(T_{source}, T_{sink})$ pairs extracted from the process GCC source and sink profiles.

### 1. Source-Sink Energy Balance

At each target sink temperature $T_{sink}$ requiring heating duty $\dot{Q}_{demand}$, the required waste heat supply $\dot{Q}_{source,req}$ is:

$$
\dot{Q}_{source,req} = \dot{Q}_{demand} \cdot \frac{COP - 1}{COP}
$$

### 2. Zero-Crossing Exact Point Detection

The available waste heat curve $\dot{Q}_{available}(T_{source})$ is compared against the required waste heat curve $\dot{Q}_{source,req}(T_{source})$ by tracking the sign of the difference:

$$
D(T_{source}) = \dot{Q}_{available}(T_{source}) - \dot{Q}_{source,req}(T_{source})
$$

When $D(T_{source})$ changes sign between two grid points $idx$ and $idx+1$, an exact operating match exists. The exact source temperature $T_{source,exact}$ and COP are determined by linear zero-crossing interpolation:

$$
f_{fraction} = \frac{-D_{idx}}{D_{idx+1} - D_{idx}}
$$

$$
T_{source,exact} = T_{source,idx} + f_{fraction} \cdot (T_{source,idx+1} - T_{source,idx})
$$

<details>
<summary><b>Source code:</b> <code>backend/app/services/optimization/search.py</code> (<code>run_hpi_optimization</code>)</summary>

```python
# Detect zero-crossings where available waste heat equals required waste heat
diff = q_avail_valid - q_src_req
crossings = np.where(np.diff(np.sign(diff)))[0]

for idx in crossings:
    denom = diff[idx + 1] - diff[idx]
    if abs(denom) < 1e-12:
        continue
    fraction = -diff[idx] / denom
    t_src_exact = t_src_valid[idx] + fraction * (t_src_valid[idx + 1] - t_src_valid[idx])
    cop_exact = cop_valid[idx] + fraction * (cop_valid[idx + 1] - cop_valid[idx])
```

</details>

---

## Source-Limited Heat Pump Integration

When available waste heat is insufficient to cover the full process heating demand, the algorithm evaluates **source-limited integration points**.

In this regime, the heat pump absorbs all available waste heat $\dot{Q}_{available}$, and the maximum achievable condenser heat delivery is:

$$
\dot{Q}_{sink,achievable} = \min\left(\dot{Q}_{available} \cdot \frac{COP}{COP - 1},\ \dot{Q}_{demand}\right)
$$

A candidate is reported as a valid source-limited option if its coverage ratio exceeds the threshold:

$$
\frac{\dot{Q}_{sink,achievable}}{\dot{Q}_{demand}} \ge 0.01 \quad (1\%)
$$

<details>
<summary><b>Source code:</b> <code>backend/app/services/optimization/search.py</code> (<code>run_hpi_optimization</code>)</summary>

```python
# Source-limited check: when waste heat is insufficient to fully satisfy Q_demand
q_sink_achievable = np.minimum(q_avail_valid * cop_valid / (cop_valid - 1.0), q_dem)
coverage = q_sink_achievable / q_dem

# Filter out candidates covering less than 1% of target demand
valid_indices = np.where(coverage >= MIN_COVERAGE)[0]
```

</details>

---

## Selecting the Maximum-Duty Point

The results highlight the point delivering the **greatest sink duty** — the largest heat pump the process can absorb. Many candidates typically reach that same maximum: in a representative case 48 machines tie at the top duty, with COPs spanning 2.57 to 9.08, because the duty ceiling is set by the process profile rather than by the machine.

A plain `>` comparison therefore left the winner to iteration order, and could report a markedly worse machine than an equally large one sitting beside it. Ties are broken by COP:

$$
\text{select } p \quad \text{if} \quad \dot{Q}_p > \dot{Q}_{max} \quad \text{or} \quad \left( \dot{Q}_p = \dot{Q}_{max} \ \text{and} \ COP_p > COP_{max} \right)
$$

> [!NOTE]
> This is an API-level selection rule, so it applies to every consumer of the optimization result, not only the chart.

---

## Demand-Limited Heat Pump Integration

The mirror image of the source-limited case. Here waste heat is *not* the constraint — there is more of it than the sink can absorb — so the duty is capped at the process demand and the surplus waste heat is left unused:

$$
\dot{Q}_{sink} = \dot{Q}_{demand} \quad \text{while} \quad \dot{Q}_{available} > \dot{Q}_{demand} \cdot \frac{COP - 1}{COP}
$$

The distinction matters for reading the charts. A **source-limited** point sits off the *sink* profile, because it cannot reach the demand; a **demand-limited** point sits off the *source* profile, because it does not consume all the waste heat available. Both are drawn as hollow markers to mark them as partial solutions, and both are excluded from the COP-versus-coverage frontier — a capped machine would otherwise put a dip in that curve at the coverage where it happens to be the only candidate.

| Flag | Constraint | Sits off | Meaning |
|---|---|---|---|
| `source_limited` | Waste heat runs out | Sink profile | Cannot meet the full demand |
| `demand_limited` | Sink demand runs out | Source profile | Leaves waste heat unused |

---

## Output Summary

The optimization service ranks candidates by **COP**, **condenser thermal output ($\dot{Q}_{sink}$)**, and **electrical power input ($W_{el} = \dot{Q}_{sink} / COP$)**, returning:

| Output Parameter | Meaning |
|---|---|
| `best_cop_points` | Exact zero-crossing operating points with highest COP |
| `source_limited_points` | Maximum heat delivery points when waste heat is constrained |
| `refrigerant_type` | Selected fluid (e.g. R1233zd(E), R290, R717) |
| `theoretical` | `true` for a technology archetype, `false` for a trained refrigerant |
| `calculation_details` | How this point's COP was arrived at — the formula, or the regression and its inputs |
| `demand_limited` | Duty capped by the sink demand, leaving waste heat unused |
| `Q_demand_total` | The full sink demand at this temperature, against which a limited point's coverage is read |
| `diagnostics` | Count of evaluated mesh points, skipped points outside operating envelope, and zero-crossing solutions |
