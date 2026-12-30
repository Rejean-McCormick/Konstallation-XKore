# Konstallation XKore

**0.2.1-alpha.1 · Development preview · Local reader**

Konstallation XKore is a polycentric knowledge graph explorer derived from Konstellation Full. Explore a single policy-authorized Kristal graph around **one to four cores**, compare direct neighbors, and follow documented relations back to their assertions and sources. XKore is the primary workspace; the classic reader remains available as an advanced tool.

## Features

- Up to four distinct cores in stable A–D slots, with one active navigation anchor.
- Union, shared neighbors, intersection and exclusive neighbors; all 15 exact nonempty membership combinations when four cores are selected.
- Search by exact entity ID, Unicode label or alias, with a local background index for large catalogs.
- Directed, documented relations, independent satellite and edge pages, responsive graph and membership matrix.
- Camera pan, zoom and focus; explicit reciprocal links and visible routing fallbacks.
- Paged inspection of assertions and their associated sources.
- English, French, Spanish, Italian, Finnish and German UI languages.
- Facet light styling across the Explorer, graph, matrix and native reader, with the owner-supplied logo in the header and favicon. [Visual implementation](docs/ai/xkore/ARCHITECTURE.md#visual-identity)

## Status

XKore is an independent development fork, not a rewrite or a migration of Kristal data. The 0.2.1 update adds indexed search, independent edge pagination, physical-scale camera controls and a paged evidence inspector.

Owner workstation checks covered the source tests, Engine/HTTP integration, the Astro/Svelte build, synthetic Playwright and the private ML6 audit. See the [dated validation results](docs/XKORE-VALIDATION.md).

## Quick start: synthetic demo

Requirements: Node.js >= 24.15.0, npm, and a clean local environment without private reader configuration.

Restore the dependencies declared in `package.json` from a verified checkout. Use `npm ci` only if a matching reviewed lockfile is available; this source snapshot does not include one. For a new development checkout, review the manifest, then use `npm install` if the owner approves a fresh installation. Review the generated lockfile; it is not evidence of a qualified deployment.

```bash
npm run check:xkore:source
npm run build
npm start
```

Open **http://127.0.0.1:4331/**. The default demo reads `data/demo.pack.json`, not the private Kristal Manager generation.

## Owner workstation: existing private reader (Windows)

This mode requires the owner's verified current Kristal Manager generation, compatible dependencies, Node.js, PowerShell and Python.

1. Extract or clone XKore into a separate directory from Konstellation.
2. Restore verified dependencies, then run:
   ```powershell
   npm run test:xkore:unit
   npm run test:xkore:integration
   npm run build
   .\Konstallation-XKore.cmd
   ```
3. The launcher verifies the selected generation and reader routes, then performs an XKore four-core and evidence-page smoke check in the selected language. It does not rebuild the Manager generation, publish it, change the canon or start Light.

XKore runs on port 4331, separate from Full (4321) and Light (65356). An occupied port is refused.

Use XKore-Diag N15 to check live committed federation integrity. If the selected registry is stale, follow the [private federation resynchronization guide](docs/XKORE-RESYNC.md).

## Exploration workflow

1. Open an authorized Kristal with a supported graph.
2. Start from its declared entry entity or an eligible visible fallback.
3. Add, replace, activate or remove cores. Compare membership and filter by direction or predicate.
4. Navigate satellites, edge groups and proofs independently. The edge total covers the current satellite page and core-to-core relations, not every relation in the Kristal.
5. Pan or zoom, or use the matrix when geometry is not useful.
6. Select an entity and open its documented assertions and sources (24 per page by default).
7. Use advanced classic tools when needed; return to the same XKore session only under the exact same authorized scope. Add `?xkore=0` to the URL to start in classic mode.

## Architecture

```text
Authorized bootstrap / ReaderPolicy
  └─ Explorer scope and session
     └─ XKore workspace (search, graph, matrix, evidence)
        ├─ POST /api/xkore/constellation
        └─ POST /api/xkore/entity
           └─ Engine.scope → bounded projector → authorized assertions
```

Astro and Svelte render the workspace, with pure graph layout, camera, search and session modules. Node.js serves the policy-scoped projections using bounded caches and JSON Schema contracts. The Manager remains the read-only data authority. See [architecture](docs/XKORE.md).

## Development and AI management

| Goal | Command or guide |
|---|---|
| Focused unit/static checks | `npm run check:xkore:source` |
| Engine/HTTP integration | `npm run test:xkore:integration` |
| Build | `npm run build` |
| Isolated synthetic browser suite | `npm run test:e2e:xkore` |
| Full XKore verification | `npm run check:xkore` |
| Included inherited regressions | `npm run test:regression` |
| All scoped repository checks | `npm run check` |
| Documentation links | `npm run docs:check` |
| Agent entry point | [AGENTS.md](AGENTS.md) |
| AI management handbook | [AI management index](docs/ai/xkore/README.md) |
| GitHub Wiki source | [wiki/Home.md](wiki/Home.md) |
| XKore changes | [docs/XKORE-CHANGELOG.md](docs/XKORE-CHANGELOG.md) |
| Repository management | [docs/REPOSITORY.md](docs/REPOSITORY.md) |

Use the active English XKore documentation for new work. Earlier Konstellation reports are provenance, not XKore release evidence.

## Boundaries and licensing

- No cross-Kristal joins, inferred links, multi-hop search, persistent core sets or multi-core support for the historical paged MESH/native non-graph readers.
- Exact counts do not imply that every edge or proof is loaded. Execution and response budgets remain explicit.
- No private Manager generation, credential, local configuration, unpublished data or qualification evidence should be committed without specific approval.
- No public release or open-source license is asserted. The owner must review source, dependency and data rights and grant publication approval before public redistribution.
