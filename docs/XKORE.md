# Konstallation XKore — architecture 0.2.1-alpha.1

XKore is a local development reader derived from Konstellation Full. It is not a production qualification, publication authorization or mutation of the authoritative Kristal data.

## Primary exploration workflow

The authorized bootstrap verifies the current scope and advertises the XKore capability when a supported, readable graph is available. The Explorer opens a polycentric workspace around one to four distinct cores.

The search index uses exact entity IDs, raw and displayed labels, aliases and Unicode normalization without merging identities. The index is isolated by inventory, scope and language. Above 3,000 entries, where browser workers are supported, a worker builds the index and returns only matching IDs; synchronous search remains the fallback. Obsolete responses are discarded. Core slots A–D retain their identity and color when another core is removed; the membership matrix is independent of the SVG layout.

```text
Authorized bootstrap
  └─ Explorer / scope.mjs (scope)
     └─ session.mjs (navigation and history)
        └─ XKoreView (projection, graph and matrix)
           ├─ POST /api/xkore/constellation
           └─ POST /api/xkore/entity
              └─ Engine.scope → bounded projector
                 └─ authorized assertions and sources
```

The primary workspace does not issue the legacy reader's `/api/query`, `/api/facets` or `/api/navigation/plan` requests. Advanced classic tools remain available on demand. Returning from them restores an XKore session only in the same authenticated scope. The parent evidence inspector closes when the selected entity or projection changes. XKore uses the dedicated paged inspector; the classic unpaged record and KnowledgeCard remain separate advanced tools.

The navigation session is in memory and contains choices and identities, not authentication tokens, evidence payloads or query results. Switching Kristal or ReaderPolicy invalidates history and projection; cores are revalidated against the relevant bootstrap. Resuming C1 after a language change verifies the digest and revalidates identities, rather than carrying over old filters and history. There is no persistent multicore export or storage.

The Explorer uses a local Facet light theme for the shell, graph, matrix, inspector and native reader. Its visual conventions and source files are documented in the [AI architecture guide](ai/xkore/ARCHITECTURE.md#visual-identity).

## API contracts and exactness

Both XKore routes require the local deployment profile and a loopback client, with ReaderPolicy and normalized graph identities enforced by the server. Native non-graph readers and historical paged MESH readers remain separate. The request and response contracts are in `contracts/xkore-constellation-*.schema.json` and `contracts/xkore-entity-*.schema.json`.

### Constellation

- Request: exact authorized `context`, 1–4 distinct `cores`, membership `mode` (`all`, `shared`, `intersection`, `exclusive`), `direction`, optional `relationId`, satellite `limit` (1–32, default 24) and `offset`, plus `edgeOffset` and `edgeLimit` (1–1024, default 256). Optional nonempty `exactCoreIds` overrides the membership mode when supplied.
- `membership` contains all 2^N − 1 nonempty core combinations, including zero-count groups. `counts` and those groups describe the complete authorized direct-neighbor inventory after applying the selected predicate and direction, before satellite pagination. `page.total` is the number of satellites matching the selected membership mode or exact group.
- Core-to-core relations are not satellites. The response preserves genuine directed triplets and bounded assertion/source witnesses. The `relations` facet list describes predicates across the authorized incident graph, independently of membership mode, predicate selection, direction and pagination; `relationTotal` and `relationsTruncated` signal a partial facet list, not a partial neighbor count.
- `edgePage = {offset, limit, total, returned}` counts exact distinct directed triplet groups on the **current satellite page**, including core-to-core relations. It is not a graph-wide total. Edge pages are independent of satellite pages; advance using the number actually returned. Witnesses are assembled only for the requested edge groups. The number of witnesses does not imply that the full evidence record has been loaded.

### Entity evidence inspector

The read-only entity inspector applies the same ACL/ReaderPolicy and assertion visibility transformation as the legacy API. It returns an authorized entity, its paged assertions, visible sources associated with those assertions, and `page = {offset, limit, total, returned}`. The default page contains up to 24 assertions; the maximum requested limit is 50. Sources are deduplicated within the page. Its count is exact for the entity's authorized incident assertions, not merely the subset visible in the current constellation.

A response may contain fewer records than requested because of the response-size budget. A single assertion and its sources that cannot fit produces a clear HTTP 422 `BUDGET_EXCEEDED`, rather than an incomplete proof masquerading as complete.

## Performance and limits

### Server

The Engine owns an in-process LRU cache bounded to four projections and 500,000 units of aggregate logical weight. A cache hit requires the same Engine, authorized snapshot-map identities, dataset/registry/execution/ReaderPolicy context, access scope, ordered core IDs, direction and selected predicate. Page offsets and membership modes can reuse the same underlying authorized inventory and rankings.

Resource limits remain explicit:

- Temporary distinct-triplet index: 100,000 groups and 32,000,000 logical weight units.
- Response size: 2,000,000 serialized UTF-8 bytes.
- Relation facets: at most 2,048 entries and 250,000 serialized bytes. Assertion and source witnesses: up to 32 unique references of each kind per group. Their truncation signals are independent of the exact counts.

Logical weights are conservative implementation budgets, not measurements of heap consumption. Pages may be shortened to fit the byte budget; a single indivisible record exceeding the budget fails explicitly. Other execution budgets still apply. Exactness is not achieved by silently truncating the counted population.

### Graph and camera

The deterministic SVG router avoids node footprints where a route is available; it does not guarantee a planar graph or eliminate edge crossings. Explicit fallback indicators preserve the underlying relation. A reciprocal pair uses separate routes when possible, and otherwise a shared bidirectional route with its actual predicates; no underlying direction is inverted.

The camera separates graph dimensions from physical display scale: at 100% a label measuring 12 graph units measures 12 CSS pixels. Fit is an explicit view operation. Zoom, pointer/touch or directional-button panning, and focus on the active core do not request a new projection.

### Boundaries

No cross-Kristal joins, inferred relations, multi-hop search, lexical enrichment, distributed projection or persistent multicore storage are provided. The existing Kristal Manager remains the read-only authority; no generated private data or owner policy is replaced by XKore.

## Verification

Run `npm run check:xkore:source` for unit and static source checks. Once the declared dependencies have been restored and verified, `npm run check:xkore` adds Engine/HTTP integration, an Astro/Svelte build and the isolated Playwright synthetic demo on port 4333.

The [current validation record](XKORE-VALIDATION.md) states what was and was not tested. Historical Konstellation and XKore reports remain local provenance, not qualification for this version. The owner must validate the private federation, six UI languages and ML6 readers on the authorized workstation.

For changes and operations, see the [README](../README.md), [agent instructions](../AGENTS.md), and [AI management handbook](ai/xkore/README.md).
