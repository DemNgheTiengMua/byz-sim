# ByzBench Visual Simulator (BVS)

Interactive visual verification and attack-replay workbench for the LargeST-ByzBench federated learning benchmark on San Diego PeMS traffic sensor data.

## Language

### Spatial & Partitioning

**Sensor**:
A single physical PeMS freeway loop detector with fixed latitude, longitude, lane count, and 2019 mean daytime flow.
_Avoid_: Node, dot, point

**Corridor**:
One of the 26 named freeway directional segments (e.g., `I5-N`, `I15-S`, `SR94-W`) that geographically groups Sensors.
_Avoid_: Road, highway, route

**Client**:
A federated learning participant formed by grouping Sensors under a Partition scheme (22 Clients under `P-A`).
_Avoid_: Worker, agent, device, sensor

**Partition**:
A deterministic assignment of the 716 Sensors into Clients (e.g., `P-A` corridor-based, `P-B-k*`, `P-C-k*`).
_Avoid_: Split, cluster, group

### Federated Learning & Adversarial Concepts

**Aggregator**:
The server-side rule that combines Client model updates into a single global update (e.g., `fedavg_weighted`, `krum`, `multi_krum`, `bulyan`, `median`, `trimmed_mean`, `bucketing`).
_Avoid_: Defense, model, algorithm

**Byzantine Attack**:
A malicious update strategy executed by compromised Clients (e.g., `sign_flip`, `min_max`, `alie_z1`, `gaussian`) at a given adversarial ratio.
_Avoid_: Poisoning bug, fault, noise

**Byzantine Ceiling**:
The strict integer theoretical maximum number of compromised Clients an Aggregator can tolerate for a given `n_clients` (e.g., `floor((n - 3) / 4)` for `bulyan`, `floor((n - 3) / 2)` for `krum`).
_Avoid_: Asymptotic bound, breaking point

**`f_used`**:
The integer count of assumed malicious Clients actually passed to an Aggregator (`ceil(ratio * n_clients)`).
_Avoid_: `f`, ratio, fault count

**Blocked Attack**:
An execution where `attack_reached = 0`, meaning the Aggregator's filter excluded all malicious Clients prior to aggregation and produced the honest-only baseline output.
_Avoid_: Robust, resilient, defended

### Benchmark Measurements & Integrity

**Run**:
A single row in a benchmark CSV representing one `(aggregator, attack, ratio, seed)` execution, uniquely traceable by `run_id` (or composite key in V4).
_Avoid_: Sample, test case, entry

**Cell**:
The aggregate view of all Runs sharing the same `(aggregator, attack, ratio)` coordinates across seeds.
_Avoid_: Bucket, group

**Invalid Run**:
A Run that violates its Aggregator's mathematical preconditions (e.g., `bulyan` at `ratio > 0.1818` for `n = 22`) and must be flagged `invalid = 1` rather than scored as a valid measurement.
_Avoid_: Failed run, error row

**Exact-Twin Pair**:
Two Runs sharing identical `(aggregator, attack, ratio, seed)` and `f_used`, differing only by `arm` (`clean` vs. `attack`), used to isolate the Defense Price from seed variance.
_Avoid_: A/B test, baseline pair

**Defense Price**:
The MAE penalty paid by honest Clients for enabling a Byzantine-robust Aggregator, measured between paired `clean` and `attack` arms or against `local_only`.
_Avoid_: Overhead, latency, cost

**Breaking Point**:
The lowest adversarial ratio at which an Aggregator's MAE exceeds 110% of the clean baseline while remaining within its Byzantine Ceiling.
_Avoid_: Byzantine Ceiling, crash point

**Two-Axis Trade-off**:
The empirical finding that Aggregators strong on the attack axis (`tier1.csv`) degrade worst on the natural update-noise axis (`clean_grid.csv`), and vice versa.
_Avoid_: Accuracy vs speed trade-off

**Gate G2**:
The pre-registered validity gate requiring `fedavg_weighted` to outperform `local_only` (paired Wilcoxon, Holm-adjusted `p < 0.05`), which failed across 10/10 seeds.
_Avoid_: Smoke test, unit test

**V3 Dataset**:
The initial 3,010-run benchmark suite (`tier1.csv`, `clean_grid.csv`, `ablation.csv`, `breaking_point.csv`) evaluated in-sample (clean MAE ~16.7) with known structural flaws (`r_conv = 110`, fixed `f = 4`, no `attack_reached` column).
_Avoid_: Legacy data, raw data

**V4 Dataset**:
The structurally corrected benchmark suite evaluated on a temporal train/test holdout (clean MAE ~14.6) with adaptive `f_used` and explicit `attack_reached` (currently `exact_twin.csv` and `f_manifest.csv`; main grid `V4-06` is pending).
_Avoid_: Final data, production data

**Missing Measurement (`null`)**:
An absent numeric value (such as empty `mae` cells for out-of-bound `bulyan` Runs or pending `V4-06` grids), which must always be represented and displayed as `null`.
_Avoid_: `0`, `N/A`, empty string
