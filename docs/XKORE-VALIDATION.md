# Development validation — XKore 0.2.1-alpha.1

Recorded 29 December 2026 with Node.js 24.24.0. The update was developed from XKore 0.2.0-alpha.1 without changing private data or establishing production qualification.

## Verification record

| Check | Recorded result |
|---|---|
| `npm run test:xkore:unit` | 56 passed: projector/inspector, layout, camera, search/worker, session, scope and shell |
| Relevant inherited tests (brand/login, i18n-v4, reader-presentation, c1-current-ui) | 18 passed |
| `npm run check:svelte-structure` | 32 components, no reported problem |
| `npm run check:frontend-security` | 69 files, no reported problem |
| JavaScript syntax | Modified server modules and extracted Svelte scripts checked with Node; not successful Svelte compilation |
| `npm run test:xkore:integration` | Blocked at module loading: AJV not installed |
| `npm run build` | Blocked: Astro not installed |
| `npm run test:e2e:xkore` | Blocked: project Playwright CLI and build unavailable |
| Windows startup, 127 private Kristals, six UI languages, browser performance | Not executed in this environment; authorized generation and required tools unavailable |

The 74 passing tests are local source test results, not evidence that the blocked gates succeeded. Re-run the applicable tests after restoring dependencies or preparing a repository export.

## Synthetic findings (not an SLA)

- **Search:** on a synthetic inventory of 25,000 entries, the tested indexed queries took approximately 0.25–7.49 ms, compared with approximately 77–164 ms previously. Exact ID lookup went from approximately 177.38 ms to 0.04 ms; a query with no result from approximately 159 ms to 3.24 ms. Cold index construction was observed at approximately 455 ms (indicative Node.js measurement). For large catalogs above 3,000 entries, the browser worker is intended to offload construction; initial transfer and memory overhead remain. The worker protocol was unit-tested, not measured in a compiled browser.
- **Dense graphs:** a synthetic fixture with 1,026 genuine distinct triplet groups had previously been refused as a whole even with one satellite per page. Independent edge pages now traverse that fixture without duplicates or omissions. Counts and facets are independent of the requested edge page. Resource ceilings remain explicit.
- **Routing:** of 128 synthetic reciprocal pairs, 31 use separate routes and 97 explicitly shared bidirectional routes, with no crossings of third-party node footprints in that fixture. General planarity is not guaranteed. Camera zoom, focus and pan were tested at the pure-math level.
- **Inspector:** 24 assertions per page by default, sources restricted to returned assertions, exact authorized total and the same visibility rules. An indivisible oversized proof is refused explicitly rather than silently truncated.

These observations support development decisions, not throughput, latency or scale commitments on private Kristals.

## Required next validation

1. Restore the declared dependencies from a verified checkout; do not fabricate a previously validated lockfile.
2. Run `npm run check:xkore` from the local workspace. Confirm Engine/HTTP integration, the Astro/Svelte build and synthetic Playwright results. The browser suite includes exact-ID selection, camera zoom and paged evidence inspection.
3. On the owner's authorized Windows workstation, run the existing XKore launcher with the selected private generation. Its new HTTP smoke check covers four cores, 15 membership groups and an evidence page for the governance Kristal in the chosen language. This PowerShell change was not executed in the recorded environment.
4. Validate representative authorized graph sizes, reader behavior, all six languages, browser rendering and performance. Record newly measured results independently.

Inherited startup timing, initial catalog transfer, federation warm-up and global search optimization remain outside 0.2.1. No lockfile was fabricated, no canonical data, Manager generation, pins or rights were changed, and prior development archives were preserved.

This is a development record, not permission to release private assets, claim a public deployment or inherit previous qualification. For the current scope and release process, see the [architecture](XKORE.md), [README](../README.md) and [AI management handbook](ai/xkore/README.md).

## GitHub source export check

The scoped GitHub source export independently reran the focused checks: 56/56 XKore unit tests and 18/18 included inherited regression tests, no Svelte-structure or frontend-security findings, and 39 local documentation links across nine active documentation files checked without a broken link. The GitHub Wiki page links were also checked against its Markdown filenames. Engine integration, build, browser and private owner-runtime gates remain unverified. The GitHub export excludes the private legacy material; see [repository management](REPOSITORY.md).
