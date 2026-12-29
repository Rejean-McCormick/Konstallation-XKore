# Architecture

## Read-only pipeline

```text
Bootstrap and current authorization
  -> Explorer shell + scope
  -> immutable navigation session
  -> XKoreView (graph or matrix)
  -> POST /api/xkore/constellation
  -> Engine.scope()
  -> multicore projector and bounded projection cache
  -> authorized normalized assertions

Entity selection
  -> POST /api/xkore/entity
  -> Engine.scope()
  -> bounded assertion and source page
```

The bootstrap advertises XKore capability only when a compatible, authorized graph is available in a local loopback deployment. The presentation eligibility check is not a substitute for server authorization.

## Frontend modules

| Repository path | Responsibility |
| --- | --- |
| `src/components/Explorer.svelte` | Application shell, authorization context, Kristal and policy transitions, classic-reader bridge |
| `src/components/XKoreView.svelte` | Main workspace, requests and independent pages, graph/matrix and interactive state |
| `src/lib/xkore/scope.mjs` | Eligible visible entity IDs, scope identity, initial and revalidated cores |
| `src/lib/xkore/session.mjs` | Immutable choices, stable slots, active core, selection, bounded undo/redo |
| `src/lib/xkore/search.mjs` | Unicode-normalized exact ID, label, and alias index |
| `src/lib/xkore/search-worker.mjs` | Local worker protocol for large visible inventories; stale responses ignored |
| `src/lib/xkore/layout.mjs` | Deterministic SVG placement and routing |
| `src/lib/xkore/camera.mjs` | Physical scale, viewport and focus transforms |
| `src/lib/xkore/ui.mjs` | Localized workspace text |

For a catalogue larger than 3,000 entries, a local worker builds the search index when available. Its results contain IDs, not new assertions. If the worker fails, search falls back to a synchronous index. The search index is isolated by visible inventory, scope and language; it is not a query mechanism for data outside the authorized catalogue.

The session holds navigation intent and IDs, not results, proof objects, tokens or authority. The shell checks scope before restoring it. Navigation and camera changes are distinct from projection operations.

## Backend

`server/index.mjs` exposes local JSON routes, applies authorization and HTTP controls, and records cardinality/latency metrics without raw Kristal, policy, entity, or predicate labels in the XKore metrics. `server/engine.mjs` validates the Reader Policy and exact context before projection. `server/navigation/xkore-projector.mjs` computes exact membership on the filtered visible inventory, then selects satellite and relation pages.

One bit per core records direct membership. Four cores permit 15 nonempty bitmasks. Each satellite appears once, identified by its ID. Repeated assertions for a directed triple are grouped with their assertion count and bounded reference sets. Core-to-core edges are distinct from satellite membership. No satellite-to-satellite link is fabricated.

A bounded per-Engine LRU cache reuses compatible projection inventory and ranking across page and membership-mode changes. Its identity includes the Engine, dataset, authorization context, core set, and structural filters. Context changes cannot reuse another scope's projection.

## Geometry and representation

Layout is separate from semantic projection. Routing tries to avoid third-party node footprints and show reciprocal edges distinctly; overlapping/fallback paths retain real edge direction. Physical-scale zoom, panning, fit and focus do not trigger new semantic queries. The matrix remains usable independently of SVG layout.

## Separation from classic navigation

The main XKore projection does not call the classic `/query`, `/facets`, or `/navigation/plan` routes. Advanced tools expose the inherited reader as a separate mode. Native non-graph views and paged historical MESH have separate readers and are not projected as multicore graphs.

See [API Reference](API-Reference) for request/response contracts and [Development and Validation](Development-and-Validation) before changing this pipeline.
