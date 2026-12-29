# Getting Started

## Prerequisites

- Node.js **24.15.0 or newer**, compatible with the dependency versions in the repository's `package.json`.
- The project's verified dependencies, including the Astro/Svelte build toolchain.
- A terminal with port **4331** available for the default local server.
- For the owner-only Windows launcher: PowerShell, Python, and an already selected and verified local Kristal Manager generation.

Check the dependency versions and availability first. This alpha source does not include installed dependencies, a compiled `dist/`, or a lockfile. Use an existing matching, verified lockfile with `npm ci` when available; do not invent a lockfile or describe an unverified dependency resolution as a qualified build. A fresh development install must be approved by the project owner.

## Option 1 — Synthetic demonstration

Use a clean environment without private Manager configuration, authentication material, or inherited external integration settings. The default data pack is `data/demo.pack.json`. It is synthetic, not a copy of a private dataset.

From the source directory, after verifying dependencies:

```sh
npm run test:xkore:unit
npm run build
npm start
```

Open <http://127.0.0.1:4331/>. Select a graph-capable Kristal if selection is offered. For an eligible view, XKore opens automatically with one core; add up to three more and compare their neighbors.

Use Ctrl+C in the server console to stop the service.

## Option 2 — Existing authorized local Windows installation

This is an owner-only path, not a way to acquire Kristals. Keep XKore in a different directory from the original Konstellation application.

After all prerequisites and permissions are verified:

```powershell
npm run test:xkore:unit
npm run test:xkore:integration
npm run build
.\Konstallation-XKore.cmd -Locale en
```

The launcher selects Full-only mode, starts the service on port 4331, and verifies the existing selected private generation in read-only mode. It includes routing and XKore smoke checks. It does not reconstruct, re-pin, or publish the generation and does not start the Light service. The private generation is a prerequisite, not bundled content. A failed verification is a stop condition.

The user interface supports French, English, Spanish, Italian, Finnish, and German. Six-language validation in the actual private environment remains the owner's responsibility.

## Next steps

Read the [Explorer Guide](Explorer-Guide) to understand the graph and its filters, or [Troubleshooting](Troubleshooting) if XKore is unavailable. The [Security and Data Boundaries](Security-and-Data-Boundaries) page explains why the local server must stay local.
