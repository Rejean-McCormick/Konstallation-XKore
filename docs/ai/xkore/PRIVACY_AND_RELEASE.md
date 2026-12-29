# Privacy, repository and release management

## Separate the permissions

Source repository access, GitHub publication, runtime deployment, reader access and Kristal corpus publication are separate permissions. A source-code push does not grant permission to share authorized graph data. A local ReaderPolicy does not authorize a public deployment. A private GitHub repository is still an external service.

Obtain the owner's explicit decision before any Git push, external visibility change, deployment, import, migration, ACL/ReaderPolicy change, pin change, generation rebuild, or release promotion. The owner must decide destination, repository visibility, content scope and license. Do not assign an open-source license without authority.

## Classification before external transfer

| Category | Treatment |
|---|---|
| Application source, schemas, public-facing guides and verified synthetic fixtures | Candidate for repository; review current files and provenance before transfer. |
| Owner-created/inherited documents and source | Preserve accurately; confirm redistribution rights and redact/remove restricted details before external exposure. |
| Private generation, manifest, pin records, selected runtime configuration, ACLs, credentials and secrets | Never send to an external repository or wiki without specific lawful/owner authorization; keep runtime inputs external to source. |
| Data exports, local catalogues, screenshots, logs, diagnostics, test reports, backups and integration artifacts | Sensitive until inspected and approved; omit by default. Source code is not evidence that a tool was run on private data. |
| Dated maturity/qualification records | Preserve unchanged in an appropriate owner-authorized location; not current XKore evidence, not a public claim. Do not republish private reports automatically. |
| Generated `dist/`, dependencies, caches, test output | Exclude. Restore dependencies from verified origin; do not include a fabricated lockfile. |

## GitHub preparation checklist

1. Confirm the repository's identity, owner, visibility and authorized scope. Do not assume a similarly named existing repository is the target.
2. Prepare and review a source-only candidate; never stage the full workspace or an old snapshot/ZIP blindly. Check both tracked and untracked files, hidden folders, historical workflow files, tests, examples, fixtures, backup trees, data, artifacts and documentation. Inspect contents, not only extensions or file names.
3. Apply ignore rules for runtime/configuration secrets and generated artifacts. Remember `.gitignore` does not remove files already tracked or erase earlier commits.
4. Scan the candidate and intended diff for private identifiers, personal paths, secrets, external endpoints, live pins/manifest material and protected corpus content. Use sanitized examples and documentation. Resolve uncertain ownership or redaction with the owner; do not invent replacement private facts.
5. Ensure the repository description, README, wiki and package metadata agree on version, purpose, restrictions and development status. Keep source/API contracts separate from operational/private proofs.
6. Review planned branch, commit and wiki content. GitHub Wiki is a distinct publication surface; apply the same checks and explicit visibility decision.
7. Run applicable source validation; record real results, missing gates and limitations. Seek approval before the externally effective step. Verify the destination and outcome of any authorized push.

Do not enable inherited publication workflows, deploy public services or add automation credentials on the basis of a documentation request. Keep secrets out of build examples, CI output and issue reports.

## Qualification and performance

Use the correct status: **development alpha**. The original Konstellation qualification, C1/v11 historical private qualification and selected Manager generation are different from XKore software validation. Neither the 127-Kristal runtime nor a private six-language profile has been qualified for this fork simply because it is supported by inherited readers.

Source tests, integration tests, browser tests and real owner-runtime validation are separate levels. Cite the current [validation record](../../XKORE-VALIDATION.md), do not rewrite it to imply fresh acceptance, and never transform synthetic benchmarks into a production SLA. Do not claim a completed or publicly published release until the authorized action was actually verified.

## Suspected exposure or security defect

Stop further publication. Preserve the evidence locally without repeating private content into chat, logs, issues or wiki; tell the owner which reviewed surface is affected and request an authorized remediation plan. Do not independently rewrite remote history, rotate credentials, remove private records or change permissions.
