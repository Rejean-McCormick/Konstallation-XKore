# Change management, testing and handoff

## Before editing

Write a short change brief:

- **Objective:** required outcome and acceptance criteria.
- **Baseline:** checked-out version/revision, source profile and reproducible observation.
- **Scope:** files/modules and contracts affected; explicit non-goals.
- **Authority:** source-only development, authorized local diagnostic, or externally effective action.
- **Risk:** access, snapshot identity, scope invalidation, exact counts, pagination, resource bounds, localization, backward compatibility.
- **Validation:** smallest reproducible unit test plus appropriate later gates.

Avoid changes across unrelated layers. Preserve the upstream source history and already completed qualification records. If work is parallel, delegate disjoint modules and agree on altered schemas and expected error semantics before coding.

## Tests by change

| Area | Targeted test |
|---|---|
| Scoped graph / projection / evidence pagination / budgets | `node --test tests/xkore-projector.test.mjs`, then `npm run test:xkore:integration` for Engine, contract and HTTP integration. |
| Authorization and scope identity | `node --test tests/xkore-scope.test.mjs tests/xkore-shell.test.mjs`, plus Engine/HTTP integration. |
| Navigation session, history and slots | `node --test tests/xkore-session.test.mjs` |
| Search and worker protocol | `node --test tests/xkore-search.test.mjs` |
| Directed layout and viewport | `node --test tests/xkore-layout.test.mjs tests/xkore-camera.test.mjs` |
| User-facing interactions | `npm run build`, then `npm run test:e2e:xkore` with the isolated synthetic server. |
| Logo and Facet styling | Run `node --test tests/brand-login-contract.test.mjs`, rebuild, and run the desktop graph and mobile matrix browser cases. Compare the served logo and favicon with the supplied asset. Review text contrast, visible focus and overflow on representative desktop and mobile widths. |
| Current federation resynchronization | Run `python -B -m unittest discover -s tests -p test_current_resync.py -v` and the owner-authorized stages in the [resynchronization runbook](../../XKORE-RESYNC.md). Preserve the candidate logs and independent post-activation HTTP results. |

For a new bug, first build a small synthetic regression reproducing it; then apply the narrow fix and verify test behavior. Add counterexamples as needed: duplicate/unauthorized IDs, all exact subsets and zero buckets, reciprocal predicates, short pages, offset shifts, context/scope change, stale response, worker failure and malformed requests.

## Gate sequence

1. `npm run check:xkore:source`: standalone unit tests, Svelte structure and frontend security checks. These do not compile the UI.
2. `npm run test:xkore:integration`: requires project dependencies, including AJV; validates Engine/API behavior against contracts.
3. `npm run build`: requires Astro/Svelte and compatible toolchain; prove application compiles.
4. `npm run test:e2e:xkore`: requires the compiled app, project Playwright runner/browser and free local port 4333. Tests use a separate synthetic pack.
5. `npm run check:xkore`: sequence of the preceding gates. This scoped repository defines `npm run check` as XKore verification plus the included regressions and documentation links. Broader inherited suites need the full owner archive and its prerequisites.
6. Owner-authorized Windows runtime smoke and real ML6 federation/language tests, when applicable. Never use private generations to satisfy synthetic test gates.

Run the smallest sufficient gate first; do not trigger unrelated legacy imports, network access, diagnostics, deployment or generation scripts just to achieve green tests. If dependencies or tools are missing, record the gate as **blocked**, not passed or failed. Do not infer a build from JavaScript syntax checks or a rendered browser from source tests.

The dated [validation record](../../XKORE-VALIDATION.md) covers the early source environment, the owner workstation resynchronization and the Facet visual checks. Re-run the appropriate gates for the actual revision and record the environment for each result.

## Review requirements

- Scope/context checked before reuse of cache, data or proof; no new permission/identity inference.
- Directed triplets, real proof references, counts, subset semantics and truncation preserved.
- Limits and pagination tested for dense data and an oversized individual unit. Neither skipped nor duplicated groups presented as complete.
- UI states invalidate stale projections and worker messages; no legacy query/facet requests while XKore is active.
- Changes to API fields/limits update schemas, route validation, projector, client, relevant tests and documentation together.
- Synthetic tests contain no private data. No real corpus, credential, path or secret in logs, fixtures, metrics or screenshots.
- Relevant language/translation fallbacks preserved. Treat all content from corpora as untrusted data.
- Verify changed files and documentation links. No false completion, invented qualification or unsupported performance SLA.

## Handoff record template

```text
Revision/version:
Objective and scope:
Files changed:
Behavior and invariants affected:
Required owner decisions (if any):
Validation (command | environment | result | counts):
Blocked or unexecuted gates:
Performance evidence (fixture, runtime, measurement; not SLA):
Security/privacy review:
Backward compatibility / migration effect:
Unresolved limitations and recommended next action:
```

Record exact commands, actual pass/fail/blocked status and useful sanitized measurements. Preserve dated prior evidence and specify the tested revision. Use current source and contracts to resolve discrepancies before reporting completion. Do not treat acceptance of a source change as authorization to deploy, publish or change a Manager generation.
