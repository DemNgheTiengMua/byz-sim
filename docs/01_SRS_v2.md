# SRS v2: ByzBench Visual Simulator (BVS)

**Version:** 2.0 (Phase 1 Deliverable, Gate 1 Review)
**Repository:** `DemNgheTiengMua/byz-sim` (`byzbench_simulator/`)
**Language Policy:** English for all UI, code, docs, and domain terminology (canonical terms defined in [GLOSSARY.md](../GLOSSARY.md)).
**Derived From:** `C_giao_viec/SRS_ByzBench_Simulator.md` (v1.0) + real-data audit on `B_ket_qua_do/so/` and `H_du_lieu/` + Decisions [ADR-0001](./adr/0001-react-vite-static-bundle.md) and [ADR-0002](./adr/0002-explicit-user-data-ingestion.md).

---

## 1. Purpose and Product Positioning

ByzBench Visual Simulator (BVS) is a local, data-visualization-first web workbench that turns LargeST-ByzBench experiment artifacts (CSVs, GeoJSON, and analysis JSON logs) into an interactive verification environment.

It serves three users:
1. **Thesis Advisor:** Click any aggregated MAE value to inspect the exact CSV Runs (`run_id`), verify whether an attack reached the Aggregator (`attack_reached`), and inspect the Two-Axis Trade-off and Gate G2 results.
2. **Defense Committee:** Trigger deliberate data faults in memory (`Fault Lab`) and watch automated gates (`R1` to `R8`) catch them live, including pasting real report prose into `R7` to detect ungrounded numbers.
3. **Research Team:** Explore the 716 San Diego Sensors and 22 Corridor Clients in 2.5D, compare V3 vs. V4 results without mixing definitions, and export publication-ready `PNG`/`SVG` figures paired with `.data.json` provenance files.

### Strict Non-Goals
- No model training, benchmark execution, or generation of new experimental measurements.
- No replacement for Python verification scripts (`CHECK.py`).
- No authentication, backend database, or multi-user state.
- No mutation of source files on disk (all Fault Lab mutations stay strictly in RAM).
- No bundled benchmark CSV/JSON snapshots inside the application package ([ADR-0002](./adr/0002-explicit-user-data-ingestion.md)).

---

## 2. Technology & UI Architecture Summary

- **Frontend Stack ([ADR-0001](./adr/0001-react-vite-static-bundle.md)):** React + TypeScript + Vite + Tailwind CSS + `shadcn/ui` + SmoothUI (`@smoothui` local registry components) + MapLibre GL JS + PapaParse + Web Crypto API (`SHA-256`).
- **Deployment Target:** Compiled static `dist/` folder launched via `run.bat` (`python -m http.server`). Requires only Chrome/Edge + Python on the defense machine (zero Node.js, zero external CDN/font requests in Offline mode).
- **Layout & Copy Discipline:**
  - **Canvas-First Viewport:** Data visualizations occupy the primary viewport. No walls of text, no buzzwords, no em-dashes, essential controls only.
  - **Top Floating Navigation (`floating-navbar`):** Switches across 5 views: `Map & Replay`, `Matrix`, `Trade-offs`, `Fault Lab`, and `Audit Log`.
  - **Right-Side Drawer (`Sheet`):** Houses drag-and-drop file/folder upload (`animated-file-upload`), per-module Readiness Checklist, SHA-256 & load-time Manifest, Settings (Online/Offline Map toggle, Dark/Light theme toggle), and Export (`PNG`/`SVG` + `.data.json`). Auto-opens on initial visit when no files are loaded.
  - **Contextual Bottom Scrubber:** Rendered **only** inside `Map & Replay` for step-by-step replay (`Play`, `Pause`, `Step`, `Speed`, `Ratio` slider). Hidden on all other views. No fake time-of-day traffic slider (no time-series traffic file exists in the workspace).
  - **Theme:** Dark Mode default for 2.5D demo clarity, with Light Mode toggle. All `PNG`/`SVG` thesis exports default to a clean white background (optional dark export toggle).

---

## 3. Data Ingestion & Readiness Contract (`F1`)

All benchmark inputs are loaded explicitly by the user via multi-file picker, drag-and-drop, or recursive folder drop (`webkitGetAsEntry()`).

### 3.1 Recognized Datasets & Module Unlock Map

| Dataset Key | Expected Filename Pattern | Required Columns / Structure | Unlocks Modules |
|---|---|---|---|
| `tier1` (V3) | `tier1.csv` | `run_id, aggregator, attack, ratio, intensity, seed, r_conv, mae, rmse, mean_magnitude, worst_client_mae, p90_client_mae, wall_s, invalid` | `Matrix` (V3 Tab), `Map & Replay` (V3), `Trade-offs` (Attack axis), `Fault Lab` |
| `clean_grid` (V3) | `clean_grid.csv` | Same 14 columns as `tier1.csv`; noise level (`0` to `50%`) parsed from `run_id` regex `/_n(\d{2})_/` | `Trade-offs` (Noise axis) |
| `ablation` (V3) | `ablation.csv` | Same 14 columns as `tier1.csv` | `Matrix` (V3 Ablation view) |
| `breaking_point` (V3) | `breaking_point.csv` | `run_id, aggregator, attack, ratio, intensity, seed, mae, rmse, wall_s, clean_baseline, pct_of_clean, above_110pct, invalid` | `Matrix` (Breaking Point), `Fault Lab` (`R4`) |
| `exact_twin` (V4) | `exact_twin.csv` | `aggregator, attack, ratio, seed, arm, mae, mae_train, f_used, attack_reached, wall_s, n_clients` | `Matrix` (V4 Exact-Twin Tab), `Map & Replay` (V4), `Fault Lab` (`R3`, `R5`, `R6`) |
| `f_manifest` (V4) | `f_manifest.csv` | `ratio, aggregator, n_clients, f_used, invalid, invalid_reason` | `Matrix` (V4 Ceiling check), `Fault Lab` (`R3`, `R4`) |
| `g2_gate` | `g2_gate.csv` | `run_id, aggregator, condition, seed, rounds, mae, rmse, ...` | `Trade-offs` (Gate G2 panel) |
| `sensors_geojson` | `sensors_PA.geojson` | GeoJSON `FeatureCollection` of Point features with `id, fwy, client, lanes, mean_daytime_2019` | `Map & Replay` (716 Sensors, 22 Clients) |
| `corridor_stats` | `corridor_stats.json` | Array of `{Fwy, n, mean_daytime_2019, lat, lng}` | `Map & Replay` (26 Corridor overlays) |
| `partitions_compare` | `partitions_compare.json` | Map of partition schemes with `gini`, `size_ratio_max_over_min` | `Map & Replay` (Partition comparator) |
| `partition_pa` | `partition_PA.json` | Partition metadata (`n_sensors`, `n_clients`, merge logs) | `Map & Replay` (Partition details) |
| `analysis_logs` | `exact_twin_price.json`, `gate_E_proof.json`, `local_gain.json`, `three_options.json` | Valid JSON objects | `Trade-offs` (Gate G2 & 3 Options), `Fault Lab` (`R7` number pool) |

### 3.2 Ingestion Edge-Case Rules
1. **Strict `null` parsing (`N6`):** Empty strings (`""`), `"null"`, `"NaN"` in numeric columns (notably the 150 out-of-bound `bulyan` rows in `exact_twin.csv`) MUST parse as `null`, never `0`.
2. **Row/column error reporting (`F1.3`, `T2`):** Missing required columns or unparseable numeric cells reject that file without crashing, reporting the exact filename, row number (1-indexed including header), and column name. Previously loaded valid files remain intact.
3. **Recursive folder drop:** Dropping a folder recursively traverses nested directories, skips non-data files (`.md`, `.pdf`, `.png`, `.py`) silently with a counter (`Skipped N non-data files`), and ingests all recognized files in one pass.
4. **Windows file hygiene:** Strip UTF-8 BOM (`\uFEFF`), handle CRLF/LF line endings, ignore trailing blank lines, reject 0-byte files cleanly, and guard oversized unrelated files (`> 25 MB`).
5. **Re-upload replacement:** Dropping an updated copy of an already-loaded dataset replaces it cleanly in memory, recalculates its `SHA-256` hash and load duration (`N1`), and re-evaluates all rules (`R1` to `R8`).
6. **Partial load support:** Every view whose required files are loaded becomes immediately interactive; unloaded views show a minimal empty state naming the exact missing file(s) with a button to open the Right Drawer.

---

## 4. Functional Requirements (`F2` to `F7` + Upgrades)

### `F2`: 2.5D San Diego Corridor Map (MapLibre GL JS)
- Render all 716 Sensors from `sensors_PA.geojson` colored by `properties.client` (22 discrete categorical colors; **red is strictly reserved for compromised Clients** and never assigned to honest Clients).
- Size or elevate Sensor/Corridor markers subtly by `mean_daytime_2019` and connect same-corridor Sensors along corridor polylines.
- Click a Sensor: compact popover showing `id, fwy, client, lanes, mean_daytime_2019`.
- Click a Client: highlight all Sensors belonging to that Client (dynamically counted from GeoJSON, e.g. 95 Sensors for `I5-N`), dim other Clients, display Client size and local gain if `local_gain.json` is loaded.
- Overlay 26 Corridor labels (`corridor_stats.json`) and optional Partition comparison popover (`partitions_compare.json`).
- **Online Default + Offline Fallback (`N2`, `T11`):** Defaults to Online Carto basemap tiles (`Dark Matter` / `Positron`) when online. Auto-falls back to the embedded local San Diego geographic basemap GeoJSON if `navigator.onLine === false` or tile loading fails, and provides an explicit **Online / Offline Map** toggle in the Right Drawer. In Offline mode, zero external tiles, fonts, or glyph PBF requests may fire (verified 0 requests in DevTools).

### `F3`: Synchronized Attack Replay
- Controls: select `(dataset: V3/V4, aggregator, attack, ratio, seed)` plus contextual bottom scrubber (`Step 1: Local Updates`, `Step 2: Adversarial Injection`, `Step 3: Aggregator Filter`, `Step 4: Global Result`), `Play`, `Pause`, `Step`, `Speed`, and `Ratio` slider.
- **Map Synchronization:** Compromised Clients pulse red directly on the 2.5D San Diego map; animated update flows converge toward a Server node; filtered-out Clients visibly dim/cross out in Step 3.
- **22-Client Bar View:** Displays 22 bars (malicious Clients in red), explicitly marking which Clients are excluded by `krum`, `multi_krum`, `bulyan`, or `trimmed_mean`.
- **Scientific Honesty Badge:** Explicitly labels the replay as *"Schematic filter replay anchored to measured Run (`run_id`)"* since raw per-client gradient tensors are not stored in CSVs.
- **Mandatory Display Rules:**
  - Show `f_used` and the exact integer Byzantine Ceiling (`floor((n - 3) / 4)` for `bulyan`, `floor((n - 3) / 2)` for `krum`/`multi_krum`). Never use the asymptotic formula `1/4 - 3/(4n)`.
  - When `attack_reached = 0` (explicit in V4, or inferred cross-attack collapse in V3), **never** display "robust" or "resilient". Display: **"Attack Blocked: filter excluded malicious Clients before aggregation; output matches honest baseline."**

### `F4`: Live Benchmark Matrix & Drill-Down
- **Strict V3 / V4 Separation:** Two distinct tabs:
  - **V3 Tab (`3,010 Runs`):** `aggregator x attack` cross-table from `tier1.csv`, Breaking Point table from `breaking_point.csv` (showing integer ceiling + `invalid` badges + warning when `bulyan` exceeds `ratio <= 0.1818`), and Ablation view from `ablation.csv`.
  - **V4 Tab:** Exact-Twin side-by-side `clean` vs. `attack` Defense Price table from `exact_twin.csv` (matching `f_used` across arms; empty `bulyan` cells displayed strictly as `null`), plus explicit `null` placeholder for pending main grid `V4-06` (`t_32edb5c2`).
- **Universal Provenance (`N5`):** Every displayed number carries a `title` attribute with its source `run_id` (or composite key) and is clickable to open a slide-in **Run Drill-Down** panel listing all raw CSV rows (`run_id, seed, mae, attack_reached, invalid, f_used`).
- **Mixed-Cell Warning (`F4.4`):** Any Cell aggregating Runs with a mix of `attack_reached = 0` and `attack_reached = 1` (or all `= 0`) must show the exact blocked count/ratio badge (e.g., `10/10 blocked` or `6/10 blocked`).

### `F4+`: Trade-offs & Gate G2 Workspace (SRS v2 Upgrade)
- **Two-Axis Trade-off (`tier1.csv` + `clean_grid.csv`):** Interactive 2D scatter/quadrant chart plotting Attack-axis MAE (`ratio = 0.20`) vs. Noise-axis % MAE degradation (`0% -> 50%` noise parsed from `clean_grid.csv` `run_id`), visually proving no Aggregator occupies the winning corner. Includes the 1-seed caveat for `clean_grid.csv`.
- **Gate G2 & Three Options (`g2_gate.csv`, `gate_E_proof.json`, `local_gain.json`, `three_options.json`):** Visualizes `local_only` vs. `centralized` vs. `fedavg_weighted` across 10 seeds (`p = 0.000977`), highlights the 16/22 Corridors where `local_only` beats global model (clickable to focus on the map), and summarizes Options A / B / C.

### `F5`: Fault Injection Lab & Rules Engine (`R1` to `R8`)
All 8 scenarios mutate only an **in-memory clone** of loaded data and run through the shared `rules.ts` engine. When any fault is active, a persistent red top bar (`FAULT SIMULATION ACTIVE: <id>`) stays visible across all views with a one-click **Reset to Clean State** button (verifying unchanged SHA-256) and disables/warns on thesis Export (`F7`).

| Scenario | Mutation (In-Memory) | Must Trigger Gate | Verified Rule Logic (`rules.ts`) |
|---|---|---|---|
| `F5.1` | Set a Cell's `mae` to a constant across all 10 seeds | `R1` | `n_distinct(col) == 1` on a column expected to vary (`mae`, `r_conv`, `intensity`) |
| `F5.2` | Duplicate 1 CSV row into 10 rows with identical `seed` | `R2` | Duplicate `(aggregator, attack, ratio, seed[, arm])` key or exact 6-decimal duplicate rows |
| `F5.3` | Hardcode `f_used = 4` across all `ratio` values | `R3` | `f_used !== Math.ceil(ratio * n_clients)` (for rows with `f_used` column) |
| `F5.4` | Drop `attack_reached` column from `exact_twin` | Schema Gate | Required column missing -> reports exact column name |
| `F5.5` | Set every `r_conv = 110` | `R1` | Constant column `r_conv: 110` (and V4 invariant check) |
| `F5.6` | Set `mae_train = mae` across `exact_twin` | `R5` | Flag RED if `mae_train >= mae` on any `clean` row OR `mae_train === mae` across non-null rows (avoids false positives on the 12 real `attack` rows where poisoned train error exceeds test error) |
| `F5.7` | Mark a `bulyan` row at `ratio = 0.30` with `invalid = 0` | `R4` | `aggregator === 'bulyan'` and `ratio > Math.floor((n - 3) / 4) / n` (i.e. `4/22 = 0.1818`) while `invalid === 0` (also naturally detects the 210 unflagged V3 rows in `breaking_point.csv`) |
| `F5.8` | Inject fabricated number `14.607` into report prose | `R7` | Regex-extract all numbers from pasted prose (normalizing `,`/`.` decimals) and check against the valid number index computed from all loaded CSVs/JSONs; flag every untraceable number in red. Includes both a 1-click `14.607` preset and a live custom text input box. |
| *(shared)* | Logic & blocked-attack integrity | `R6`, `R8` | `R6`: `attack_reached === 1` when `attack === 'none'` or `arm === 'clean'`. `R8`: Intra-cell `< 8` distinct `mae` across 10 seeds OR cross-attack collapse (fixed `(aggregator, seed)` repeating identical `mae` across `>= 8` attacks in V3 `tier1.csv`). |

### `F6`: Project Audit Trail
- Filterable timeline (`All` / `Fixed` / `Open` / `Retracted`) seeded exclusively with the **10 verified real defects** from SRS v1 §4 F6 (dated 26/11 to 30/11, each with defect description, detection method, fix/evidence reference, and status). No invented entries allowed.

### `F7`: Publication Export
- Export `PNG` (high-DPI) and `SVG` (crisp vector via dedicated SVG renderer) of the Map, Attack Replay, Matrix, or Trade-off chart.
- Default export theme: clean white background suitable for printed theses (optional dark background toggle).
- **Mandatory Provenance (`F7.3`):** Every exported image is accompanied by a matching `.data.json` containing the source filenames, SHA-256 hashes, filter parameters, and exact source `run_id`s/values plotted.

---

## 5. Non-Functional Requirements & Hard Invariants

| ID | Requirement | Measurable Acceptance Check |
|---|---|---|
| `N1` | Ingest `tier1.csv` (1,400 rows) in `< 2 s` | Live millisecond timer displayed in Manifest and logged in README |
| `N2` | Offline mode makes `0` external network requests | Chrome DevTools Network tab shows `0` outbound requests in Offline mode (no external tiles, fonts, glyphs, or CDNs) |
| `N3` | Source files never modified | `SHA-256` of all original CSVs unchanged before and after session |
| `N4` | Runs on committee machine with Chrome only | Packaged `dist/` + `run.bat` (`python -m http.server`) runs with zero Node.js installation |
| `N5` | Full click-to-source provenance | Every numeric cell carries source `run_id` in `title` and drills down to raw rows |
| `N6` | Zero fabrication of missing values | Every missing value renders strictly as `null`, never `0` |

### Seven Hard Prohibitions (Inherited & Enforced in Code + Tests)
1. Never display `0` for missing data (always `null`).
2. Never display a cell average without showing how many Runs were blocked (`attack_reached = 0`).
3. Never label `attack_reached = 0` as "robust" or "resilient" (always "Attack Blocked").
4. Never display `bulyan` breaking points without its valid ceiling `ratio <= 0.1818` (`4/22`).
5. Never use the asymptotic formula `1/4 - 3/(4n)` for `bulyan` (always integer `floor((n - 3) / 4)`).
6. Never mix V3 and V4 measurements in the same table or average.
7. Never add fabricated entries to `Audit Log` (`F6`).

---

## 6. Acceptance Test Matrix (`T1` to `T12` + Automated Verification)

| ID | Test Scenario | Pass Criterion |
|---|---|---|
| `T1` | Load `tier1.csv` | 1,400 rows, 10 Aggregators, 14 Attacks, 10 seeds, SHA-256 shown |
| `T2` | Load CSV missing `mae` column | Red error naming missing `mae` column, zero crash, existing data intact |
| `T3` | Click `krum x alie_z1` (V3) & `krum @ 0.20` (V4) | Opens raw rows; flags Blocked Attack (`R8` cross-attack collapse in V3 / `attack_reached = 0` in V4) |
| `T4` | Click `bucketing x gaussian` (V3) & `fedavg @ 0.20` (V4) | Opens 10/5 raw rows; confirms attack reached |
| `T5` | Trigger `F5.1` (constant `mae` across 10 seeds) | Gate `R1` turns red with exact column/value message |
| `T6` | Trigger `F5.3` (fixed `f_used = 4`) | Gate `R3` turns red reporting exact mismatched row count |
| `T7` | Trigger `F5.8` (inject `14.607` into text) | Gate `R7` turns red highlighting `14.607` as untraceable |
| `T8` | Click Reset after each fault scenario | Data restored cleanly; SHA-256 matches original manifest |
| `T9` | Click Client `I5-N` on San Diego map | Highlights all 95 Sensors of `I5-N` (counted dynamically from GeoJSON) and displays Client size |
| `T10` | Load `exact_twin.csv` | Every cell pairs `clean` and `attack` with matching `f_used`; 150 out-of-bound `bulyan` rows render as `null` |
| `T11` | Switch Map to Offline mode | Map still renders 716 Sensors + San Diego 2.5D basemap with `0` network requests in DevTools |
| `T12` | Measure ingestion time | `< 2,000 ms` printed live on screen and recorded in README |
