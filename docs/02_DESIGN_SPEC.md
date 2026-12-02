# System & UI/UX Design Specification: ByzBench Visual Simulator (BVS)

**Version:** 1.0 (Phase 2 Deliverable, Gate 2 Review)
**Implements:** [01_SRS_v2.md](./01_SRS_v2.md)
**Decisions:** [ADR-0001](./adr/0001-react-vite-static-bundle.md), [ADR-0002](./adr/0002-explicit-user-data-ingestion.md), [ADR-0003](./adr/0003-react-svg-d3-scale-charts.md)
**Vocabulary:** [GLOSSARY.md](../GLOSSARY.md)

---

## 1. High-Level System Architecture

BVS keeps strict separation between framework-free domain logic (`src/core/`), immutable client state (`src/store/`), and the interactive canvas UI (`src/components/`, `src/views/`).

```mermaid
flowchart LR
  UserFiles["User File / Folder Drop"] --> DS["src/core/datasource.ts<br/>Parse, Validate, SHA-256"]
  DS --> Clean["Zustand: cleanStore<br/>(Immutable Source)"]
  FaultUI["Fault Lab Scenarios F5.1-F5.8"] --> FaultSlice["Zustand: faultSlice"]
  Clean --> Working["Derived workingStore<br/>(clean or RAM-mutated)"]
  FaultSlice --> Working
  Working --> Rules["src/core/rules.ts<br/>Gates R1-R8 + Invariants"]
  Working --> Replay["src/core/replay.ts<br/>Deterministic Filter Engine"]
  Working --> Views["5 Interactive Views<br/>(MapLibre 2.5D + React SVG)"]
  Rules --> Views
  Replay --> Views
  Views --> Export["src/core/exporter.ts<br/>SVG / PNG + .data.json"]
```

### Architectural Rules
1. **Zero framework imports in `src/core/`:** `datasource.ts`, `rules.ts`, `replay.ts`, `faults.ts`, `metrics.ts`, and `exporter.ts` are pure TypeScript modules testable directly under Vitest.
2. **Strict immutability of uploaded files:** `cleanStore` is never mutated by Fault Lab. Toggling off any fault sets `activeFault = null`, restoring `workingStore === cleanStore` instantly with identical SHA-256 hashes (`T8`, `N3`).
3. **Zero full-page reloads:** All navigation, theme switching, map mode switching, and data re-uploads run in memory. The MapLibre WebGL canvas stays mounted across view switches (hidden via CSS when viewing non-map tabs) to avoid re-initializing WebGL or flickering.

---

## 2. Repository Directory Structure

```text
byzbench_simulator/
├── AGENTS.md
├── GLOSSARY.md
├── run.bat                          # One-click python -m http.server launcher for dist/
├── components.json                  # shadcn/ui + @smoothui registry config
├── package.json
├── vite.config.ts
├── vitest.config.ts
├── playwright.config.ts
├── docs/
│   ├── 01_SRS_v2.md
│   ├── 02_DESIGN_SPEC.md
│   ├── 03_TEST_REPORT.md            # Phase 4 deliverable
│   ├── agents/                      # Matt Pocock skill configs
│   └── adr/                         # ADR-0001, ADR-0002, ADR-0003
├── src/
│   ├── main.tsx
│   ├── App.tsx                      # Canvas shell, floating nav, right drawer, fault banner
│   ├── index.css                    # Tailwind v4 + Dark/Light CSS tokens + tabular-nums
│   ├── assets/
│   │   └── san_diego_basemap.geojson # Lightweight static coastline/land geometry (~80 KB, offline only)
│   ├── core/                        # Framework-free logic (Vitest-tested)
│   │   ├── types.ts                 # All CSV, GeoJSON, JSON, Manifest, Rule interfaces
│   │   ├── constants.ts             # 22-Client non-red palette, integer ceilings, 10 F6 audit items, Glossary map
│   │   ├── datasource.ts            # Recursive folder/file ingestion, BOM/CRLF, null parser, schema validator, SHA-256
│   │   ├── rules.ts                 # Gates R1-R8 + 6 dataset invariants + R7 prose number auditor
│   │   ├── faults.ts                # Pure in-memory mutators for F5.1-F5.8
│   │   ├── replay.ts                # Deterministic 4-step Aggregator filter simulator anchored to CSV runs
│   │   ├── metrics.ts               # V3/V4 aggregation, Breaking Point, Exact-Twin, Two-Axis computations
│   │   └── exporter.ts              # Thesis white/dark SVG & PNG serialization + paired .data.json
│   ├── store/
│   │   └── useBenchStore.ts         # Zustand store (data, fault, replay, ui slices)
│   ├── components/
│   │   ├── ui/                      # shadcn/ui primitives (Sheet, Tabs, Slider, Badge, Button, Dialog)
│   │   ├── smoothui/                # @smoothui components (animated-file-upload, floating-navbar, number-flow, count-badge, theme-toggle, morph-toggle, rich-popover)
│   │   ├── layout/
│   │   │   ├── TopNav.tsx           # Floating pill nav + live status badges + drawer trigger
│   │   │   ├── FaultBanner.tsx      # Persistent crimson top bar when Fault Lab is active
│   │   │   ├── RightDrawer.tsx      # 3-tab drawer (Data, Export, Settings)
│   │   │   ├── MapLegend.tsx        # Collapsible corner Legend for current view
│   │   │   ├── GlossaryHint.tsx     # On-demand '?' rich-popover pulling concise defs from constants/GLOSSARY
│   │   │   └── EmptyViewState.tsx   # Minimal empty card naming missing files + open-drawer button
│   │   ├── map/
│   │   │   ├── SanDiegoMap.tsx      # MapLibre 2.5D canvas (Online Carto + Offline Vector auto-fallback)
│   │   │   ├── ReplayArcsOverlay.tsx# Synchronized animated SVG arcs from 22 Corridors to FL Server hub
│   │   │   └── SensorPopover.tsx    # Compact click inspector for Sensor / Corridor / Client
│   │   ├── charts/
│   │   │   ├── ClientBarsSvg.tsx    # 22-Client horizontal/vertical filter bar chart (d3-scale)
│   │   │   ├── TwoAxisScatterSvg.tsx# Attack MAE vs. Noise % degradation quadrant plot (d3-scale)
│   │   │   ├── GateG2ChartSvg.tsx   # Local-only vs. Centralized vs. FedAvg + 16/22 Corridor gain bars
│   │   │   └── MapSvgRenderer.ts    # Dedicated vector SVG renderer for F7.2 map export
│   │   └── matrix/
│   │       └── RunDrilldownSheet.tsx# Slide-in raw CSV row inspector with run_id provenance
│   └── views/
│       ├── MapReplayView.tsx        # Full-bleed 2.5D Map + contextual bottom Attack Replay scrubber
│       ├── MatrixView.tsx           # Strictly separated V3 Tab / V4 Tab + Breaking Point + Exact-Twin
│       ├── TradeoffsView.tsx        # Two-Axis Trade-off + Gate G2 & Three Options A/B/C
│       ├── FaultLabView.tsx         # F5.1-F5.8 scenario triggers + live R1-R8 gates + R7 live prose box
│       └── AuditLogView.tsx         # F6 10 verified defects timeline with status filter
└── tests/
    ├── unit/
    │   ├── datasource.test.ts       # Real CSV/JSON parsing, null coercion, BOM, schema errors
    │   ├── rules.test.ts            # R1-R8 against real V3/V4 files + F5.1-F5.8 fault injections
    │   └── replay.test.ts           # Integer ceilings (no asymptotic bug), deterministic filter math
    └── e2e/
        └── acceptance.spec.ts       # Playwright T1-T12 + N1 timer + N2 offline 0-request verification
```

---

## 3. Core Data Contracts (`src/core/types.ts`)

Every numeric field that can legitimately be absent (e.g., the 150 out-of-bound `bulyan` rows in `exact_twin.csv`) is typed as `number | null`, enforcing `N6` at compile time.

```ts
export type DatasetKey =
  | 'tier1'
  | 'clean_grid'
  | 'ablation'
  | 'breaking_point'
  | 'exact_twin'
  | 'f_manifest'
  | 'g2_gate'
  | 'sensors_geojson'
  | 'corridor_stats'
  | 'partitions_compare'
  | 'partition_pa'
  | 'exact_twin_price'
  | 'gate_E_proof'
  | 'local_gain'
  | 'three_options';

export interface Tier1Row {
  run_id: string;
  aggregator: string;
  attack: string;
  ratio: number;
  intensity: number;
  seed: number;
  r_conv: number;
  mae: number | null;
  rmse: number | null;
  mean_magnitude: number | null;
  worst_client_mae: number | null;
  p90_client_mae: number | null;
  wall_s: number | null;
  invalid: 0 | 1;
  /** Extracted from clean_grid run_id regex /_n(\d{2})_/; null for other files */
  noise_pct?: number | null;
}

export interface BreakingPointRow {
  run_id: string;
  aggregator: string;
  attack: string;
  ratio: number;
  intensity: number;
  seed: number;
  mae: number | null;
  rmse: number | null;
  wall_s: number | null;
  clean_baseline: number | null;
  pct_of_clean: number | null;
  above_110pct: 0 | 1 | null;
  invalid: 0 | 1;
}

export interface ExactTwinRow {
  aggregator: string;
  attack: string;
  ratio: number;
  seed: number;
  arm: 'clean' | 'attack';
  mae: number | null;       // Strictly null for 150 out-of-bound bulyan rows
  mae_train: number | null; // Strictly null for 150 out-of-bound bulyan rows
  f_used: number;
  attack_reached: 0 | 1;
  wall_s: number | null;
  n_clients: number;
  /** Synthetic composite traceability key for N5 tooltips */
  row_key: string;
}

export interface FileManifestEntry {
  key: DatasetKey;
  fileName: string;
  rowCount: number;
  sha256: string;
  loadMs: number;
  loadedAt: string;
}

export interface SchemaValidationError {
  fileName: string;
  rowNumber: number | null; // 1-indexed including header; null if file-level
  columnName: string | null;
  message: string;
}

export type GateId = 'R1' | 'R2' | 'R3' | 'R4' | 'R5' | 'R6' | 'R7' | 'R8' | 'SCHEMA';

export interface GateFinding {
  id: GateId;
  status: 'pass' | 'fail' | 'idle';
  summary: string;
  affectedCount: number;
  sampleRefs: string[]; // run_ids or untraceable numbers
}
```

### Strict Integer Byzantine Ceiling Helpers
```ts
export function getByzantineCeiling(aggregator: string, nClients: number): number | null {
  if (aggregator === 'bulyan') return Math.floor((nClients - 3) / 4); // n=22 -> 4 (0.1818)
  if (aggregator === 'krum' || aggregator === 'multi_krum') return Math.floor((nClients - 3) / 2); // n=22 -> 9 (0.4091)
  return null; // Unbounded in precondition check
}

export function getExpectedF(ratio: number, nClients: number): number {
  return Math.ceil(ratio * nClients);
}
```

---

## 4. Complete System State Machine (8 Explicit UI States)

Every runtime state has a clear, unobtrusive visual indicator and guided recovery path:

| State | Trigger | Visual Indicator | User Guidance |
|---|---|---|---|
| **1. Empty (No Data)** | Initial app boot or after `Clear All` | Clean San Diego offline map backdrop + Right Drawer auto-opened on `Data` tab | Readiness Checklist highlights required files (`sensors_PA.geojson`, `tier1.csv`, `exact_twin.csv`...) |
| **2. Loading / Hashing** | User drops file(s) or folder | Smooth inline progress bar inside `animated-file-upload` | Displays current filename + transitions immediately to ms badge (`N1`) |
| **3. Schema Error** | Missing column (`T2`), bad number, 0-byte file, >25 MB file | Non-destructive red inline card inside `Data` tab citing `fileName`, `rowNumber`, `columnName` | Already-loaded valid datasets stay untouched; user can fix or drop another file |
| **4. Partial Data Loaded** | Some datasets loaded (e.g., only `tier1.csv`) | Top bar count badge (`e.g. 2/11 files`); ready views work immediately | Unready views render a minimal `EmptyViewState` naming the exact missing file(s) with a button to open the `Data` drawer |
| **5. Ready / Clean** | Core datasets loaded, no active Fault Lab mutation | Subtle emerald status dot in top bar + verified SHA-256 in Manifest | Full interactivity across views; natural V3 defects (like 210 `bulyan` rows in `breaking_point.csv`) surface cleanly inside `R4` without crashing |
| **6. Online / Offline Map** | Default `Online` when reachable; auto-fallback on `navigator.onLine === false` or tile error; manual toggle in `Settings` | Explicit compact pill on map corner: `Online` (teal dot) vs. `Offline Vector` (slate dot) vs. `Offline Fallback` (amber toast once on drop) | Switching to `Offline Vector` cuts all tile requests to strictly `0` (`N2`, `T11`) while keeping 2.5D San Diego coastline + corridors usable |
| **7. Fault Simulation Active (`F5`)** | Any scenario `F5.1` to `F5.8` activated in Fault Lab | Persistent crimson top banner across **all 5 views**: `FAULT ACTIVE: F5.x` + failing gate badges + prominent `Reset to Clean State` button | Thesis Export (`F7`) displays a safety lock/warning preventing accidental export of mutated numbers |
| **8. Blocked Attack & `null` / `invalid`** | `attack_reached === 0`, cross-attack collapse (`R8`), out-of-bound `bulyan`, or pending `V4-06` | Distinct `Blocked` amber pill (never "Robust"), literal monospace `null` text (never `0`), hatched `Invalid (>18.18%)` badge | Legend + `?` micro-guide explain each badge in one sentence |

---

## 5. Visual Design System, Legend & Micro-Guides

### 5.1 Aesthetic Direction
- **Canvas-First, Quiet Chrome:** Visualizations take ~92-95% of viewport area. Surfaces use subtle frosted elevation (`backdrop-blur-md`, 1px hairline borders), crisp monospace numerals (`font-variant-numeric: tabular-nums`), and short functional labels. Zero marketing copy, zero em-dashes.
- **Theme Tokens (`src/index.css`):**
  - **Dark Mode (Default for 2.5D Demo):** Deep charcoal-slate canvas (`#090D16`), elevated panel (`#111827/90`), hairline border (`#1F2937`), high-contrast text (`#F3F4F6`), muted metadata (`#94A3B8`).
  - **Light Mode (Toggleable + Default for Thesis Export):** Crisp white canvas (`#FFFFFF`), soft paper panel (`#F8FAFC`), subtle border (`#E2E8F0`), ink text (`#0F172A`), muted label (`#475569`).
- **Semantic Colors (Invariant Across Themes):**
  - **Compromised / Malicious Client & Failed Gate:** Crimson Red (`#EF4444` / `#DC2626`) — **strictly reserved**, never used in the 22 honest Client colors.
  - **Blocked Attack (`attack_reached = 0`):** Amber (`#F59E0B`) — distinct from green so viewers never misread "blocked" as "robust".
  - **Passed Gate / Honest Baseline:** Emerald (`#10B981`).
  - **Missing (`null`) / Out-of-Bound (`invalid`):** Neutral Slate (`#64748B`) with literal `null` label and diagonal hatch pattern.
- **22-Client Categorical Palette (`src/core/constants.ts`):** 22 perceptually distinct non-red colors spanning blues, teals, cyans, greens, limes, ambers-ochres, indigos, purples, violets, and cool greys (hue ranges avoiding `[340°, 20°]` red zone).

### 5.2 Contextual Legend & On-Demand Micro-Guides
- **Collapsible Legend (`MapLegend.tsx`):** Anchored cleanly at the bottom-left of every visual view (expanded by default on first visit, collapsible to a compact `Legend` pill). Explains only what is currently visible on screen:
  - In `Map & Replay`: Honest Client colors, Malicious Client (Red), Blocked Flow (dashed muted arc), Pillar height (`mean_daytime_2019`), Replay schematic notice.
  - In `Matrix`: Color scale (Low -> High MAE), `Blocked` badge, `Invalid` hatch, literal `null`.
  - In `Trade-offs`: Quadrant corners ("Better on both" empty corner vs. "Attack-only" vs. "Noise-only"), 1-seed `clean_grid` caveat.
- **Glossary Micro-Guides (`GlossaryHint.tsx`):** Tiny `?` icon next to domain terms (`Byzantine Ceiling`, `attack_reached`, `f_used`, `Exact-Twin`, `Defense Price`, `Gate G2`, `Two-Axis Trade-off`). Uses `SmoothUI rich-popover` to show a crisp 1-2 sentence definition sourced directly from [GLOSSARY.md](../GLOSSARY.md), zero screen clutter when closed.
- **Smooth Transitions:** Powered by `motion` (`AnimatePresence`, shared `layoutId` active tab indicator, `number-flow` for MAE/`f_used` deltas, respecting `prefers-reduced-motion`).

---

## 6. View-by-View Functional & UX Specifications

### View 1: `Map & Replay` (`F2` + `F3`)
- **Primary Canvas:** Full-bleed MapLibre GL JS 2.5D map centered on San Diego (`[-117.16, 32.85]`, `zoom: 10.2`, `pitch: 45°`, `bearing: -10°`).
  - Layer 1: Corridor ribbons connecting ordered Sensors along each `fwy` (26 Corridors).
  - Layer 2: 716 Sensor circles subtly scaled by `mean_daytime_2019` + toggleable translucent 2.5D flow pillars at the 26 Corridor centroids.
  - Layer 3: When Attack Replay is active, compromised Clients pulse crimson on their real corridors and `ReplayArcsOverlay.tsx` renders animated paths converging to a floating `FL Server` hub.
- **Top-Left Floating Compact Control Strip (only when CSV loaded):** Select `Dataset (V3 / V4)`, `Aggregator`, `Attack`, `Seed`, plus a toggle to expand the floating **22-Client Filter Bars** (`ClientBarsSvg.tsx`) docked cleanly on the side.
- **Contextual Bottom Scrubber (only visible in `Map & Replay` when a benchmark CSV is loaded):**
  - 4 discrete step buttons: `1. Local Updates` -> `2. Poisoning` -> `3. Aggregator Filter` -> `4. Global Result`.
  - `Play / Pause`, `Step Back / Forward`, `Speed (0.5x / 1x / 2x)`, and continuous `Ratio` slider (`0.00` to `0.40`/`0.50`) synced live with `f_used`, `Byzantine Ceiling`, `attack_reached`, and `MAE` (`number-flow`).
  - Explicit badge: `Schematic filter replay anchored to measured Run (<run_id>)`.
  - Mandatory alert banner when `attack_reached = 0`: `Attack Blocked: filter excluded malicious Clients before aggregation; output matches honest baseline.`
- **Click Interaction:** Clicking a Sensor opens `SensorPopover.tsx` (`id, fwy, client, lanes, mean_daytime_2019`). Clicking a Client name highlights all Sensors of that Client (e.g., 95 Sensors for `I5-N`), dims the other 21 Clients, and shows dynamic Sensor count + `local_gain` if loaded. Optional compact `Partitions` popover compares all 7 schemes from `partitions_compare.json`.

### View 2: `Matrix` (`F4`)
- **Top Segmented Switch:** Strictly separates **`V3 Dataset (3,010 Runs)`** and **`V4 Dataset (Temporal Holdout)`**. No view ever mixes V3 and V4 numbers.
- **Inside V3 Tab (sub-tabs):**
  1. `Tier 1 Matrix` (`aggregator x attack`, 10 x 14 cells): Color-coded MAE heatmap table. Each cell shows mean MAE, blocked badge if `R8` flags cross-attack collapse, and `title` with source `run_id` list.
  2. `Breaking Point` (`breaking_point.csv`): Rows by `(aggregator, attack)`, columns by `ratio (0.00 -> 0.50)`. Displays integer Byzantine Ceiling (`bulyan <= 0.1818`), flags cells exceeding 110% baseline, and surfaces the 210 unflagged `bulyan` rows caught by `R4`.
  3. `Ablation` (`ablation.csv`): `ratio x intensity` heatmap for `fedavg_weighted x alie_z1`.
- **Inside V4 Tab (sub-tabs):**
  1. `Exact-Twin Defense Price` (`exact_twin.csv`): Side-by-side `clean` MAE, `attack` MAE, `Delta (Price)`, `f_used`, and `attack_reached` count across `(aggregator, attack, ratio)`. Out-of-bound `bulyan` cells render strictly as `null`.
  2. `V4 Main Grid (V4-06)`: Renders explicit `null` status card referencing blocked task `t_32edb5c2` (automatically populates if a future V4 grid file is dropped).
- **Run Drill-Down (`RunDrilldownSheet.tsx`):** Clicking **any** numeric cell slides open a clean bottom/right table listing every individual CSV row (`run_id`, `seed`, `mae`, `mae_train`, `f_used`, `attack_reached`, `invalid`).

### View 3: `Trade-offs` (Two-Axis + Gate G2)
- **Panel A: Two-Axis Trade-off (`TwoAxisScatterSvg.tsx`):**
  - X-axis: Mean MAE under 20% attack (`tier1.csv`).
  - Y-axis: % MAE increase from `0% -> 50%` update noise (`clean_grid.csv`, parsed via `/_n(\d{2})_/`).
  - Quadrant guide highlights the empty ideal corner (bottom-left), proving visually that `krum`/`bulyan`/`multi_krum` win Attack but collapse on Noise (`+145%` to `+180%`), while `bucketing`/`fedavg_weighted` reverse positions. Includes explicit 1-seed caveat for `clean_grid.csv`.
- **Panel B: Gate G2 Failure & Three Options (`GateG2ChartSvg.tsx`):**
  - Paired comparison chart of `local_only` (`16.6656`), `centralized` (`16.7228`), and `fedavg_weighted` (`16.7415`) across 10 seeds (`Wilcoxon p = 0.000977`, Holm-adjusted).
  - 22-Corridor horizontal divergence chart (`local_gain.json`) highlighting the `16/22` Corridors where `local_only` beats global FL (`Spearman rho = 0.0164, p = 0.9423`). Clicking any Corridor jumps to and highlights it on the San Diego Map.
  - Compact comparison strip for Options A / B / C (`three_options.json`) including the integer vs. wrong asymptotic Bulyan bound contrast.

### View 4: `Fault Lab` (`F5` + `R1`-`R8`)
- **Top Strip:** Live status grid of all **8 Audit Gates (`R1` to `R8`)** + `Schema Gate`, each showing `PASS` (emerald), `FAIL` (crimson with exact message + affected row count), or `IDLE` (slate if its dataset is not loaded).
- **Left Column (`F5.1` to `F5.7`):** 7 clean scenario cards with 1-line description, `Inject Fault` toggle button, and `Reset to Clean State` button. Clicking `Inject Fault` mutates `workingStore` in RAM and immediately highlights which gate(s) turned crimson.
- **Right Column (`F5.8` / `R7` Live Report Number Auditor):**
  - Button: `Load F5.8 Preset (14.607)` to inject a real-style thesis snippet containing fabricated `14.607` alongside valid benchmark numbers (`T7`).
  - Live textarea: Paste any prose from a report/abstract -> clicks `Audit Numbers` -> highlights every extracted number inline: **Emerald** (matched in loaded CSV/JSON provenance index, hover shows source file & `run_id`) vs. **Crimson** (`Untraceable number: <val>`).

### View 5: `Audit Log` (`F6`)
- Filter chips (`All (10)`, `Fixed`, `Open`, `Retracted`) over the exact **10 verified project defects** from SRS v1 §4 F6, rendered as a clean chronological table/timeline with Date, Defect, Detection Method, Evidence/Fix, and Status badge. Zero invented entries.

### Right-Side Drawer (`RightDrawer.tsx`)
- Always reachable via top-right icon button (with `count-badge` showing loaded datasets or red dot if a schema error/fault exists).
- **Tab 1 (`Data`):**
  - `SmoothUI animated-file-upload` supporting multi-file click, drag-and-drop, and recursive folder drop (`webkitdirectory` + `webkitGetAsEntry()`).
  - Compact **Readiness Matrix** (5 views with Green Ready / Amber Missing status + exact missing filename tags).
  - **Loaded Manifest:** Filename, rows, load duration (`ms`, `N1`), truncated `SHA-256` (hover/click full hash), skipped non-data file count, and any row/column Schema Errors.
- **Tab 2 (`Export`):**
  - Target selector (`Active View SVG`, `Active View PNG 2x`, `San Diego Map Vector SVG`).
  - Background switch: `Thesis White (Default)` vs. `Match Current Theme`.
  - One-click download emits the image **plus** its mandatory `<name>.data.json` provenance file (`F7.3`). Locked with warning banner if Fault Lab is active.
- **Tab 3 (`Settings`):**
  - `Map Mode`: `Online` (default) / `Offline Vector` (`morph-toggle`).
  - `Theme`: `Dark` (default) / `Light` (`theme-toggle`).
  - `Map View`: `2.5D Pitch (45°)` / `2D Flat (0°)`.
  - `Clear All Loaded Data` action.

---

## 7. SmoothUI & Offline Asset Strategy

### Local Component Installation (`components.json`)
- Initialize `shadcn/ui` for Vite + React + Tailwind v4 (`npx shadcn@latest init`), register `"@smoothui": "https://smoothui.dev/r/{name}.json"`, and install only the minimal set needed:
  - **SmoothUI (`@smoothui`):** `animated-file-upload`, `floating-navbar`, `number-flow`, `count-badge`, `theme-toggle`, `morph-toggle`, `rich-popover`.
  - **shadcn/ui core:** `sheet`, `tabs`, `slider`, `button`, `badge`, `dialog`, `tooltip`, `scroll-area`.
- Because both `shadcn/ui` and `SmoothUI` copy source files directly into `src/components/`, **zero external UI registry requests occur at runtime**.

### Offline 2.5D MapLibre Strategy (`N2`, `T11`)
- **Online Style (Default):** MapLibre raster tile layer using Carto `dark_all` (Dark mode) or `light_all` (Light mode), switched cleanly without page reload when theme changes.
- **Offline Style (Auto-Fallback & Manual Toggle):** MapLibre local GeoJSON style sourcing `src/assets/san_diego_basemap.geojson` (San Diego coastline/bay water + land polygons) + user-loaded `sensors_PA.geojson` (716 Sensors + computed Corridor polylines) + `corridor_stats.json` (26 Corridor pillars).
- **Zero Font/Glyph Requests Offline:** Offline MapLibre style omits any remote `glyphs` or `sprite` URL. Corridor highway labels (`I-5`, `I-15`, `SR-94`...) render via lightweight MapLibre HTML `Marker` elements styled with local/system fonts, guaranteeing **0 outbound network requests** in Chrome DevTools during Offline mode (`N2`, `T11`).
- **Fonts:** Use crisp locally-bundled `@fontsource/inter` and `@fontsource/jetbrains-mono` (or clean system UI + monospace stack) with **zero Google Fonts CDN links**.

---

## 8. Phase 3 Implementation Roadmap (Incremental, Reviewable Milestones)

Each milestone is built, verified by tests, and reviewed before moving to the next:

| Milestone | Scope | Verification Gate |
|---|---|---|
| **M3.1** | Project scaffold (`Vite + React + TS + Tailwind + shadcn + SmoothUI + Vitest`) + `src/core/types.ts`, `constants.ts`, `datasource.ts` | Vitest suite passes on all real CSVs/GeoJSON/JSONs (`"" -> null`, BOM, `clean_grid` regex, `T1`, `T2`, `N1 < 2s`) |
| **M3.2** | `src/core/rules.ts`, `faults.ts`, `metrics.ts`, `replay.ts` + Zustand `useBenchStore.ts` | Vitest proves `R1`-`R8` pass/fail accurately on real V3/V4 data + all 8 fault scenarios `F5.1`-`F5.8` + integer ceilings |
| **M3.3** | App Shell (`TopNav`, `RightDrawer` 3 tabs, `FaultBanner`, `GlossaryHint`, `MapLegend`, Dark/Light theme, recursive Drag-and-Drop) | Manual check: drop real folders, inspect Readiness Matrix, SHA-256, schema errors, zero-reload theme toggle |
| **M3.4** | `MapReplayView`: MapLibre 2.5D (Online + Offline local basemap fallback), 716 Sensors, 26 Corridors, Sensor/Client click inspector (`T9`, `T11`) | Map renders smoothly in Online & Offline (0 network requests in DevTools), `I5-N` highlights 95 Sensors |
| **M3.5** | `MatrixView` (V3 / V4 tabs, Breaking Point, Exact-Twin, `RunDrilldownSheet`) + `TradeoffsView` (Two-Axis Scatter + Gate G2) | `T3`, `T4`, `T10` pass; every cell opens raw `run_id` rows; V3/V4 strictly separated; `null` never `0` |
| **M3.6** | Synchronized Attack Replay (`ClientBarsSvg`, `ReplayArcsOverlay`, bottom scrubber) + `FaultLabView` (`F5.1`-`F5.8`, `R7` live prose auditor) + `AuditLogView` (`F6`) | `T5`, `T6`, `T7`, `T8` pass; Reset restores clean SHA-256; Fault banner locks Export |
| **M3.7** | Thesis Export (`exporter.ts` + `MapSvgRenderer.ts` for white/dark `SVG`/`PNG` + `.data.json`) + `run.bat` + Production `dist/` build | Verify exported SVG opens cleanly in Chrome/Word, `.data.json` matches source `run_id`s |
