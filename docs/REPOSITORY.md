# Repository management and publication

**Suggested repository:** `Konstallation-XKore`  
**Recommended visibility:** private, pending the owner's source/data rights review.  
**Description:** see [GITHUB-DESCRIPTION.txt](../GITHUB-DESCRIPTION.txt) (under 350 characters).  
**Suggested topics:** knowledge-graph, semantic-web, graph-explorer, astro, svelte, nodejs, provenance.

This repository represents the application source, not a published Kristal corpus, Manager selection, or qualification of the original reader.

## Prepare a private repository

The GitHub export is a deliberately scoped distribution of the existing fork. It retains the app source, contracts, neutral configuration, synthetic demo, focused XKore checks, Windows reader launcher, current English documentation and the wiki source. The full original development archive remains separate.

The owner must approve the destination and visibility. Inspect the entire staged file list, diff and publication manifest before committing. Never initialize Git at a workspace parent that contains snapshots, uploads or other projects.

With the reviewed export extracted into its own directory, an authenticated owner can use these commands **only after reviewing the content**:

```bash
git init -b main
git add -- .
git diff --cached --stat
git diff --cached --check
git status --short
git commit -m "Initialize Konstallation XKore source repository"
gh repo create Konstallation-XKore --private --source=. --remote=origin --push
```

If a repository already exists, use its exact authorized remote instead of creating a second one. Do not overwrite its history. Set the GitHub description from the text file. These commands illustrate an owner-approved setup; they are not evidence of a completed push.

## Wiki

The canonical wiki source is [wiki/Home.md](../wiki/Home.md). Review it alongside the source release. A GitHub Wiki is a separate content repository: enable it if available for the selected repository and create its initial Home page. Clone the wiki remote supplied by GitHub into a separate directory, copy the Markdown pages and sidebar from `wiki/`, inspect the diff and commit/push only after approval. If a wiki is not available, the same pages remain readable in the main repository using GitHub's Markdown rendering and explicit page filenames.

The wiki must not contain real entity IDs, private datasets, private paths, proof payloads, production measurements or credentials.

## What is excluded from the GitHub export

The export is constructed from an allowlist rather than packaging the full owner archive. Real inherited corpus packs, local reader configurations, integration snapshots, backup directories, qualification evidence, archived workflows, and historical owner-specific reports remain in the full private development source. The focused synthetic verification is retained; omitted legacy test fixtures and tools are not a supported validation target of the export.

No generated dependencies, build output, private deployment manifests or lockfile is bundled. The Windows launcher still requires the separately provisioned owner-approved generation. Keep it on the owner workstation. A private source repository does not grant permission to publish the corresponding data.

The exact export scope is recorded in [EXPORT-MANIFEST.json](../EXPORT-MANIFEST.json) at the repository root. The exported package retains only commands whose corresponding source and test fixtures are included. Exclusions are deliberate; request missing legacy material from the owner if required for compatibility work.

## Manage releases

1. Work in a reviewable branch; make the smallest coherent change and update tests and active documentation.
2. Run `npm run check:xkore:source`. Restore reviewed dependencies, then run `npm run check:xkore`.
3. Record passed, failed and blocked checks with environment and fixture. Do not claim qualification from static checks or historical reports.
4. Review permissions, API contracts, data authority, evidence semantics, resource limits, six-language UI, and changes to the dependency inventory.
5. Review every proposed file for private content, source licenses and redistribution rights. Do not create tags/releases, automate publishes, or change repository visibility without explicit authorization.
6. Update the version, current validation note, wiki, and changelog together when releasing a new version.

See [AGENTS.md](../AGENTS.md) and the [AI privacy/release guide](ai/xkore/PRIVACY_AND_RELEASE.md).

## Public release gate

No license grant is assumed. Public release requires the owner to confirm source redistribution rights, third-party and dataset licenses, the exact reviewed export, and publication authorization. Public source publishing is separate from any Kristal data authorization. The absence of a detected secret is not proof of safety. Until these gates are satisfied, keep the repository private.
