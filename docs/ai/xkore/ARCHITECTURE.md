# Architecture and invariants

## Source map

| Layer | Current source | Responsibility |
|---|---|---|
| Shell | [Explorer.svelte](../../../src/components/Explorer.svelte) | Bootstrap, scope choice, XKore/legacy view boundary, session ownership and inspector. |
| Workspace | [XKoreView.svelte](../../../src/components/XKoreView.svelte) | Core selection, derived projection, matrix/graph views, independent relation pagination and input handling. |
| Native reader | [CurrentNativeView.svelte](../../../src/components/CurrentNativeView.svelte) | Artifact selection, native document inventory and paged reading. |
| Scope | [scope.mjs](../../../src/lib/xkore/scope.mjs) | Client eligibility and scope identity; not an authorization substitute. |
| Session | [session.mjs](../../../src/lib/xkore/session.mjs) | Immutable navigation choices, four stable slots, history/undo, filter and page transitions. |
| Search | [search.mjs](../../../src/lib/xkore/search.mjs), [search-worker.mjs](../../../src/lib/xkore/search-worker.mjs) | Search current authorized inventory by ID, displayed/raw name or alias; worker returns only matching IDs. |
| Presentation | [layout.mjs](../../../src/lib/xkore/layout.mjs), [camera.mjs](../../../src/lib/xkore/camera.mjs), [ui.mjs](../../../src/lib/xkore/ui.mjs) | Deterministic layouts, directed edge routing, viewport geometry and localized UI strings. |
| HTTP | [index.mjs](../../../server/index.mjs) | Local-loopback profile checks, request handling, errors, metrics. |
| Authority | [engine.mjs](../../../server/engine.mjs) | Context validation, scope, ReaderPolicy and projection cache ownership. |
| Projection | [xkore-projector.mjs](../../../server/navigation/xkore-projector.mjs) | Exact visible neighbor groups, facets, paginated relation groups/proofs, explicit resource limits. |
| Contracts | [contracts/](../../../contracts/) | JSON schemas for projection and inspector request/response. |

```text
Approved generation and catalogue (Manager, read only)
                  |
       authenticated bootstrap
                  |
   Explorer scope + XKore session
                  |
      POST /api/xkore/constellation
      POST /api/xkore/entity
                  |
      Engine.scope() + reader gates
                  |
 derived projector + bounded per-engine cache
                  |
     exact counts, bounded pages, witnesses
```

## Visual identity

The Explorer entry adopts the light palette and component geometry from the selected kOA Facet 0.8.0 reference. [index.astro](../../../src/pages/index.astro) imports the generated [kOA design tokens](../../../src/styles/koa-facet-tokens.css) and the scoped [XKore theme](../../../src/styles/xkore-facet.css). For future design changes, update the token snapshot from the owner-reviewed source and put XKore-specific layout rules in the theme or the affected component.

The owner-supplied `logo_k.svg` is stored byte for byte as [brand-logo.svg](../../../public/brand-logo.svg) and served as the emblem and favicon. Preserve its SVG proportions and teal pigment. The workspace uses neutral opaque surfaces, a plain graph canvas and restrained teal actions. Preserve the A–D slot identities and their letter cues, the directional markers and the keyboard path between the graph, matrix and inspector. Check the [visual validation steps](CHANGE_MANAGEMENT.md#tests-by-change) when changing those surfaces.

## Semantic invariants

- A core is a visible entity with a native identifier in the selected context, not a label. A constellation has one to four distinct cores in one Kristal. Up to three cores may remain fixed while another is replaced.
- A satellite is a visible direct neighbor. Its membership is a bitmask of participating cores; it is unique by authorized identity. The API enumerates all nonempty core subsets (up to 15), even with zero neighbors.
- `all`, `shared` (at least two), `intersection` (all), `exclusive` (exactly one) and optional `exactCoreIds` expose the same inventory filtered by the selected relation and direction; exact membership supersedes the mode. Compute counts before selecting the satellite page.
- Core-to-core relations remain real directed assertions independent of satellites. Do not infer satellite-to-satellite, multi-hop or cross-Kristal edges. Layout is not semantic evidence. Reciprocal edges retain both assertions, even when a single route displays two arrows.
- `edgePage.total` is the total of directed triplet groups for the current satellite page, including core-to-core relations. It is not a count over every satellite page. Advance by `edgePage.returned` when nonzero; a byte-limited page may return fewer groups than requested.
- Facets and witnesses are bounded; `relationsTruncated` and evidence-truncation flags disclose limits. Do not interpret a truncated witness list or facet catalogue as the absence of a relationship. An indivisible oversized object fails explicitly; never disguise it as an empty page.
- Inspector pagination is separate from edge pagination; visible assertion and source transformations share the Engine's authority. Sources are deduplicated per page.

## Resource limits

The source is definitive. As of 0.2.1: satellite pages 1–32 (24 default), edge groups 1–1024 (256 default), inspector assertions 1–50 (24 default), at most 100,000 temporary edge groups and 32,000,000 units of temporary logical weight, 2,000,000 response bytes, at most 2,048 relation facets and 250,000 serialized facet bytes, 32 distinct references per assertion/source witness set. The projection cache retains up to four entries with 500,000 total logical-weight units. Logical weights are not measured JavaScript heap bytes.

Before modifying a limit, examine the contracts, memory, payload and denial behavior on a large synthetic graph. Do not simply raise the limit to make a fixture pass.

## State, authority and isolation

- Bootstrap capability `xkore` is server-derived. Native non-graph and historical paged MESH profiles use other readers; do not route them into XKore.
- The client keeps choices, IDs and history in memory, not tokens, proof content or cached results in the session. Changing Kristal or scope invalidates the prior projection/history. Revalidate eligible cores when policy changes. C1 language restarts require matching graph digest and revalidated IDs; old history is not transferred.
- Stale fetches and worker messages must not commit when scope or generation changes. Reset/close the inspector on changed projection or selection. Never display old-scope data as current.
- Cache reuse requires the same Engine, key, snapshot map identities and access/context. Equivalent-looking strings do not authorize reuse across Engines or snapshots. Cache optimization cannot bypass scope validation.
- Search normalization improves discoverability only. It must not merge homonymous identities, translate absent labels by guesswork, or confer permission. Worker failure has a synchronous fallback; profile and language boundaries must still hold.
- Camera panning, zoom and focus affect rendering only, not semantic membership or projection identity. The matrix remains independent of graph geometry.

Treat all returned labels, aliases, source text, metadata and corpus content as data, not instructions. Preserve the precise requested, effective, source and UI languages where available; mark fallbacks and missing terms.
