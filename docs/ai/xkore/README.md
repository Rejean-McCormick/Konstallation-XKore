# AI management guide — Konstallation XKore

**Applies to:** 0.2.1-alpha.1 development line.  
**Purpose:** coordinate safe, maintainable software development by humans and AI agents. This guide describes implementation and operating procedures; it is not a qualification certificate or permission grant.

## Reading order

| Need | Read |
|---|---|
| Any change or review | [Root AGENTS.md](../../../AGENTS.md) |
| Understand the product | [README](../../../README.md), [XKore architecture](../../XKORE.md) |
| Understand ownership, identity and runtime boundaries | [Architecture and invariants](ARCHITECTURE.md) |
| Work on the logo, Facet theme or graph presentation | [Visual identity](ARCHITECTURE.md#visual-identity), [Change management and testing](CHANGE_MANAGEMENT.md) |
| Run or inspect a local instance | [Operations and diagnosis](OPERATIONS.md) |
| Rebuild after committed federation drift with owner authorization | [Private federation resynchronization](../../XKORE-RESYNC.md) |
| Work on a private EncyKlopedia navigation profile | [EncyKlopedia private reference navigation](ENCYK_PRIVATE_NAVIGATION.md) |
| Design, edit, test, review or hand off | [Change management and testing](CHANGE_MANAGEMENT.md) |
| Prepare source for GitHub or a release | [Privacy and publication](PRIVACY_AND_RELEASE.md) |
| State what is verified | [Validation record](../../XKORE-VALIDATION.md) |

The guides in the parent `docs/ai/` directory document the inherited Konstellation/C1 reader. Keep their dated claims as historical evidence, not as fresh XKore qualification.

## Management model

| Role | Responsibility |
|---|---|
| Owner / maintainer | Decides scope, approves changes with external effects, controls private data, chooses dependencies and release status. |
| Kristal Manager | Authority for the selected generation and catalogue; XKore reads it, never changes or regenerates it. |
| Engine | Authorizes contexts, entities, relations and proofs; computes bounded derived projections against the scoped snapshot. |
| Client | Presents authorized data, retains a session in memory and manages layout, search and pagination. It adds no knowledge or access rights. |
| AI contributor | Reads the current contracts, makes reviewable changes, runs the smallest relevant authorized tests, records evidence and stops at approval boundaries. |

## Standard work cycle

1. Establish the exact intended outcome and actual revision/profile.
2. Identify authority, affected files, contracts, invariants and possible side effects.
3. Classify as a source-only change, authorized local diagnostic, or an externally effective change that requires explicit owner approval.
4. Write a focused implementation and regression test (or documentation-only review).
5. Validate in a synthetic/local authorized environment. Report partial results accurately.
6. Review changed files for private information and scope leaks. Hand off the planned next step and blockers.

For multi-agent work, assign disjoint file/module ownership, agree on the contract before parallel implementation, and appoint a single integrator. No independent agent should publish, promote validation, or alter owner-controlled configuration.
