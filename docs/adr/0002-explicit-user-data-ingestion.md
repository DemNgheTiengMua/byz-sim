# 0002. Explicit User-Loaded Benchmark Data Only (No Bundled CSV Snapshot)

Status: accepted

Benchmark CSVs, GeoJSON sensor files, and analysis JSON logs are never bundled inside `public/data/` or loaded via a hardcoded one-click button. All benchmark inputs enter the app exclusively through explicit user selection (drag-and-drop files or folder selection) with a live per-module readiness checklist.

## Considered Options

- **Bundled snapshot + 1-click demo load:** Convenient for a fixed demo, but creates staleness risk as soon as new V4 runs (such as `V4-06`) arrive, obscures which files drive which view, and blurs the boundary between app code and research artifacts.
- **Explicit user-loaded files/folders only (Chosen):** Guarantees 100% provenance transparency, automatically supports future V4 datasets without rebuilding the app, and enforces strict schema validation with row/column error reporting on every load.

## Consequences

- Only static geographic basemap geometry (San Diego coastline/land backdrop for Offline map mode) is embedded in the app bundle; zero benchmark measurements are bundled.
- Unloaded views stay accessible but show a minimal empty state pointing to the exact file(s) needed in the right-side drawer.
