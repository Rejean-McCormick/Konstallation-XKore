# Development and Validation

## Development workflow

1. Read the repository's `AGENTS.md`, README, and active documentation under `docs/`. For agent-managed work, follow the current AI management guidance referenced there.
2. Establish the current branch, version, scope, and the exact task. Identify which contracts or invariants may be affected.
3. Reproduce with a synthetic fixture, never an unapproved private snapshot. Prefer a minimal, reversible change.
4. Maintain separation between the UI, projection, authorization, and canonical data. Preserve the classic-reader compatibility boundary.
5. Run the relevant checks with their prerequisites. Record exact results and explicitly list blocked or unrun checks.
6. Update the implementation documentation, Wiki page, and release notes together. Do not promote an alpha to a qualified version on the strength of historical validation.

Important tests are under `tests/`, including XKore projection and inspector, scope isolation, layout, camera, search, session, shell, Engine/HTTP integration, and browser tests. The browser fixture uses a local synthetic service on port 4333 with a clean inherited environment.

## Check commands

The commands below require Node compatible with the declared engine; integration, build, and browser checks also require verified matching dependencies and tooling. Browser checks need the relevant installed Playwright browsers.

| Command | Purpose |
| --- | --- |
| `npm run test:xkore:unit` | Autonomous XKore module tests |
| `npm run check:xkore:source` | Unit checks plus Svelte-structure and frontend-security static checks |
| `npm run test:xkore:integration` | Engine, HTTP, ACL and contract regressions |
| `npm run build` | Astro/Svelte compilation |
| `npm run test:e2e:xkore` | Synthetic isolated browser tests after build |
| `npm run check:xkore` | Combined source, integration, build and browser gates |
| `npm run check` | Inherited checks and XKore browser tests; verify their own prerequisites |

Use synthetic fixtures for normal development. Owner-only verification of the active generation, private routing, and languages is separate.

## 0.2.1-alpha.1 validation records

The initial development environment reported the following results on 29 December 2026:

| Check | Record |
| --- | --- |
| XKore module tests | 56 passed |
| Selected inherited UI/presentation/branding tests | 18 passed |
| Svelte structure check | 32 components checked; no issue reported |
| Frontend security static check | 69 files checked; no issue reported |
| Engine/HTTP integration | Blocked by absent AJV |
| Production build | Blocked by absent Astro |
| Playwright browser suite | Not run; toolchain and build unavailable |
| Real private Kristals, six languages and Windows launcher | Not qualified in the development environment |

On the owner workstation, Engine/HTTP integration, the Astro/Svelte build and the synthetic browser tests subsequently passed. For the Facet update, the dedicated branding checks and both desktop and mobile browser cases passed. See the repository's `docs/XKORE-VALIDATION.md` for the dated results and environment details.

Synthetic Node measurements on a 25,000-entity catalogue reduced exact-ID search from approximately 177 ms to 0.04 ms; index construction was observed at around 455 ms. This measures a particular fixture, not a production benchmark. The worker protocol was tested independently, not in a compiled browser. A dense 1,026-group fixture exercised relation paging without duplicate or omitted groups. Private data performance and end-to-end browser measurements remain to be established.

## Regression checklist for any XKore change

- Test one core and all the way to four, stable slot IDs, and exact subset counts.
- Check incoming, outgoing, predicate filters and relation pages independent of satellite pages.
- Check selected core-to-core relations, edge orientation and no fabricated satellite links.
- Verify policy transitions, denied entities, scope/cache isolation, stale worker responses and stale proof closure.
- Verify empty results and failures; do not conflate a refusal, truncated list or short page with an exact empty inventory.
- Verify desktop graph and mobile matrix behavior, 100% camera scale, evidence paging, and the classic-reader return.
- When altering contracts, compare request/response JSON Schemas, server validation, test fixtures and client implementation.

The current next priority is startup and initial catalogue/Kristal loading, measured under realistic authorized conditions. Do not undertake a broad architecture replacement without a reproducible need and owner agreement.

See [Architecture](Architecture) for component responsibilities and [Security and Data Boundaries](Security-and-Data-Boundaries) for safety constraints.
