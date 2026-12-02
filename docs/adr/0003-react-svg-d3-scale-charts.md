# 0003. Custom React SVG + d3-scale Instead of Heavy Chart Libraries

Status: accepted

All analytical charts (`Two-Axis Scatter`, `Gate G2 Comparison`, `22-Client Replay Bars`) and the thesis vector map exporter (`F7.2`) are built as React `<svg>` components using `d3-scale` for coordinate math rather than bundling a full charting framework (such as ECharts, Chart.js, or Recharts).

## Considered Options

- **ECharts / Recharts / Chart.js:** Faster initial boilerplate, but heavier bundle size, canvas-first rendering in Chart.js (breaks vector SVG export), and brittle overrides when enforcing forced white-background thesis SVG serialization, strict `null` gaps, `attack_reached = 0` badges, and per-datum `title="run_id"` provenance attributes.
- **React SVG + `d3-scale` (Chosen):** Tiny footprint (~15 KB), 100% deterministic styling across Dark/Light themes, trivial serialization of exact DOM `<svg>` nodes into white-background publication `SVG`/`PNG` exports (`F7`), and direct control over interactive hover tooltips, click-to-drill-down, and `motion` transitions.

## Consequences

- Chart components live in `src/components/charts/` with shared axis/legend/export utilities and explicit TypeScript contracts.
- Exporting any chart or the map as `SVG` or high-DPI `PNG` works cleanly offline with zero external dependencies and always emits a paired `.data.json` provenance file.
