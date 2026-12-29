# Security and Data Boundaries

## Scope is an invariant

XKore is an authorized projection over one Kristal at a time. Each request uses the selected Reader Policy and existing read authorization. The backend checks dataset identity, context, entity visibility and allowed assertions/sources. A visible core ID does not grant access to all neighboring assertions. Hiding an item through presentation logic is not a security mechanism.

Keep the default local loopback service bound to `127.0.0.1`; the XKore routes explicitly refuse nonlocal profiles or a remote client. Do not deploy a reverse proxy or tunnel as a way around this restriction.

Never resolve an unavailable context by choosing a broader Reader Policy without the owner's explicit authorization. Search, session restore, caches, and stale response handling must all preserve the same scoped data boundary.

## What the numbers mean

- Exact counts are exact for the currently visible filtered inventory, not the full hidden or unfiltered Kristal.
- Node pages and relation-group pages restrict what is rendered.
- Relations list choices may be truncated; the response signals this explicitly.
- Witness references on each edge group are bounded; `evidenceTruncated` indicates omitted references.
- The inspector gives only the visible assertions and sources in the current page.
- An absent link establishes absence only from the authorized direct-neighbor projection, not from reality or from the entire underlying dataset.

## Resource limits

| Limit | Value |
| --- | ---: |
| Cores | 4 |
| Satellite page | 32 maximum |
| Relation-group page | 256 default; 1,024 maximum |
| Inspector page | 24 default; 50 maximum |
| Per-edge assertion references / source references | 32 maximum each |
| Temporary edge index | 100,000 groups; 32 MB logical weight |
| XKore projected response budget | 2 MB |
| Projection cache | At most 4 entries per Engine; bounded logical weight |

Logical weight is an internal accounting measure, not measured heap usage. Unknown or excessive workloads can fail explicitly. A response page may be shorter than requested; use its returned count. An indivisible oversize item is refused. The design does not guarantee every dataset, browser, or hardware combination will operate within a performance target.

## Data handling and publication

The project's Git repository and Wiki are for source code, development documentation and separately reviewed synthetic fixtures. A repository visibility setting is not authorization to publish private source material or Kristals. Before uploading, review the exact files for private snapshots, absolute owner paths, private IDs, tokens, access policies, generation manifests, pins, audit seals, or logs. Do not commit or attach owner-only data to issues, screenshots, examples, AI prompts, build artifacts, or release notes.

The private Kristal Manager generation, canonical assertions, grants, pins, and audit evidence remain owner-managed. The reader does not alter them. Run owner-only launchers and tests only when their prerequisites and permissions are satisfied. Do not regenerate or re-pin a local generation to make a failed check pass.

XKore has no multicore export or persistent multicore set in this alpha. The graph, proof panels, caches, and search worker are not approved publishing channels.

For contribution and verification procedures, see [Development and Validation](Development-and-Validation).
