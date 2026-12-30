# Agent instructions — Konstallation XKore

**Current development line:** 0.2.1-alpha.1. XKore is an independent, read-only application derived from Konstellation, not a migration of the Kristals. The multicore workspace is the primary graphical experience. Visual parity with the original application is not a development goal.

## Start here

1. Read the [README](README.md), [XKore architecture](docs/XKORE.md), and [current validation record](docs/XKORE-VALIDATION.md).
2. Read the [AI management index](docs/ai/xkore/README.md) and the applicable focused guide before making changes.
3. Verify the actual checkout, version, configuration and owner authorization. The checked-out code, active contracts, approved pins and newer explicit owner instructions govern; historical reports are not current acceptance evidence.
4. Use the smallest justified modification and test. Report what was actually executed, what was blocked and what still needs owner validation.

## Non-negotiable boundaries

- **Read only:** XKore derives views from authorized data. Do not modify the Kristal canon, rebuild a Manager generation, change repository pins, widen a Reader Policy, or alter the owner's access rights.
- **Authorization remains server-side:** use the authenticated bootstrap and `Engine.scope()`; do not implement trust via client filtering, guessed IDs or labels. Do not bypass an access denial or enable XKore for unsupported profiles.
- **Evidence and identity:** preserve directional assertions, namespaces, IDs, provenance, visibility, truncation and counts. Native KQ/KP/KA/KS identifiers are not external Q/P identifiers. Never infer a connection from a label, score or visual proximity.
- **Primary path:** while XKore is active, do not trigger legacy query, facets or navigation-plan requests. Legacy readers remain available via advanced tools; they do not broaden XKore's scope.
- **Owner control:** do not execute imports, migrations, deployments, Git pushes, publication, changes to private data/permissions or qualification-evidence promotion without explicit authorization and applicable gates. Permission to publish source code does not authorize publication of any Kristal data. Do not include private manifests, credentials, diagnostics, backups or data in repository/wiki changes. Do not impose Kristal Framework v11 on historical readers.
- Use only authorized/synthetic test resources and verified local tooling. Never invent a dependency lockfile or qualification report. Preserve actual results, failures and blocked checks.

## Current management guides

- [Architecture and invariants](docs/ai/xkore/ARCHITECTURE.md) — source/component map, visual identity, API boundaries, state and cache.
- [Operations and diagnosis](docs/ai/xkore/OPERATIONS.md) — startup, read-only API examples, profile and error handling.
- [Private federation resynchronization](docs/XKORE-RESYNC.md) — separate owner-authorized workflow for committed drift and audited activation.
- [Change management and testing](docs/ai/xkore/CHANGE_MANAGEMENT.md) — plan, review, validation gates, evidence and handoff.
- [Privacy and publication](docs/ai/xkore/PRIVACY_AND_RELEASE.md) — source-review boundaries, status/approval rules.

## Inherited reader references

The following remain useful for compatibility work; they describe distinct historical profiles or earlier observed states. They do not supersede current XKore instructions, authorize publication, or attest XKore qualification.

- Current native ML6 federation (22 December 2026) (`docs/CURRENT_NATIVE_ML6.md`, owner archive) — selected Manager generation and the 127-Kristal profile; reuse authorized generations without regenerating them.
- C1 historical usage (7 December 2026) (`docs/ai/USAGE_C1.md`, owner archive) — native v11 and paginated MESH in a separate profile; preview `/v11` is neither public publication nor automatic v9→v11 conversion.
- Multilingual architecture (`docs/MULTILINGUE_ARCHITECTURE.md`, owner archive) and adaptation/verification (`docs/CODE_A_METTRE_A_JOUR_MULTILINGUE.md`, owner archive) — underlying language contracts remain applicable.
- Historical AI index (`docs/ai/INDEX.md`, owner archive), historical AI context (`docs/ai/AI_CONTEXT.md`, owner archive), historical operations (`docs/ai/OPERATIONS.md`, owner archive) — inherited compatibility and authority references.
- KU9 private qualification (11 December 2026) (`docs/KU9_PRIVATE_KNOWLEDGE_2026-12-11.md`, owner archive) — dated private KU1–KU9 qualification and historical evidence; do not promote to XKore acceptance.

If a relevant historical document is absent from an intentionally scoped distribution, request it from the owner instead of reconstructing its contents.
