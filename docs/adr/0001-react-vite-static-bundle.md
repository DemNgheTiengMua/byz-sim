# 0001. React + TypeScript + Vite + SmoothUI + MapLibre Static Bundle

Status: accepted

SRS v1 (§7.1) suggested three raw vanilla JS files (`datasource.js`, `rules.js`, `ui.js`) with no build step so the defense committee's machine needs no Node.js installation. We instead use **React + TypeScript + Vite + Tailwind CSS + shadcn/ui + SmoothUI (`@smoothui`) + MapLibre GL JS**, compiled into a self-contained offline static `dist/` folder launched via `run.bat` (`python -m http.server`).

## Considered Options

- **Three vanilla JS files (SRS v1 §7.1):** Zero build step, but lacks compile-time type safety (high risk of silent `"" -> 0` coercion bugs), makes synchronized state across a 2.5D map, animated attack replay, drill-down tables, and fault injection lab fragile, and weakens automated testing.
- **React + TypeScript + Vite + SmoothUI + MapLibre static bundle (Chosen):** Keeps the exact same 3-layer separation (`datasource`, `rules`, `ui`) with strict TypeScript contracts, clean local UI primitives (SmoothUI components installed into source via `shadcn` registry, requiring zero runtime network calls), and automated unit/E2E tests, while still producing a zero-Node, zero-internet static bundle (`dist/`) that runs in Chrome on any committee machine.
- **Python Streamlit/Dash:** Violates the Chrome-only deployment constraint (`N4`) and degrades interactive 2.5D map and vector SVG export quality.

## Consequences

- Contributors editing source code need Node.js locally, whereas reviewers and committee members running the packaged `dist/` release only need Chrome and Python (or any static file server).
- The `datasource` and `rules` modules remain framework-agnostic TypeScript modules so they stay independently testable and auditable.
- MapLibre defaults to Online tiles with a one-click Offline mode backed by an embedded local San Diego geographic basemap GeoJSON (zero network requests in Offline mode).

