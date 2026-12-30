# Resynchronize the private current federation

Use this procedure on the authorized owner workstation when N15 reports committed federation drift or when the launcher reports `Registry verification refused`. Daily startup runs the live Manager verification. An explicitly authorized resynchronization creates a new generation in a separate directory.

## Inputs

- The local Kristal Manager, Light, Full, diK and federation clone roots. XKore uses Full's existing `scripts/current-native/prepare.py` and runs the ML6 audit against its own reader and Engine.
- The current Manager registry and the existing `SELECTED.json`. Pass the current registry with `--registry`. To explicitly capture locally after HEAD changes, pass `--capture-from` with the previous current registry instead.
- The reviewed Light R7 run and its catalog SHA-256, including the `sha256:` prefix. The R7 catalog is under `PRIVATE-STATIC-CANDIDATE/private-site/data/catalog.json` in that run. Use the owner's pin accepted by FINISH. R7 supplies sealed graph sidecars and their linked private R6 proofs.
- The local diK V5, V6 and R7 resources required for the profile. Use the paths from Light's `scripts/final-ml6/INSTALLER-FINAL.ps1` or explicit reviewed local equivalents.

## Build and verify

From the XKore root, resolve the variables below to the authorized local paths. The parent of `$Candidate` must exist. The candidate directory must be new, outside Git, and kept at its original location after preparation because the manifest contains absolute paths.

```powershell
python -B scripts/current-native/resync.py build `
  --manager $Manager --light $Light --owner-full $Full --clones $Clones `
  --node $NodeExe --selection $Selection --registry $Registry --out $Candidate `
  --r7-run $LightR7 --r7-catalog-sha256 $LightR7CatalogSha `
  --dik $DiK --v5 $V5Db --v6 $V6Collection --r7 $R7Db
```

The command captures the current committed Light surface, projects R9, builds a new FINISH and Final ML6, checks Light over loopback HTTP, prepares the native manifest and runs the XKore audit. It writes stage logs as each step starts. Each candidate retains its own input references and seals. The legacy FINISH R9 path from the final installer is a historical input for its legacy procedure.

Light reuses graph presentation only when the graph, state and proof bindings match exactly. The current chain refreshes a changed document-only pack from current committed blobs when its identity and applicable reference checks pass. A graph change that breaks the existing scope binding stops the run. To admit that change, the owners must supply a matching R6/R7 chain and validate the FINISH catalog pin, reader asset seals and expected proof counts for that baseline. This run uses local inputs and derives private reader resources with publication disabled.

For an already rebuilt, owner-verified Final ML6 run, the corresponding entry point is `resync.py prepare`. Pass the same `--manager`, `--light`, `--owner-full`, `--clones`, `--node`, `--selection`, `--registry` and `--out` options and pass the existing run as `--light-run`. Use a fresh output directory on each attempt and retain failed logs.

Review `CURRENT-NATIVE.json`, `AUDIT.json`, `ACTIVATION.json` and the stage logs locally. The gates cover the private Light resource inventory, 45 repositories, 127 Kristals, 77 graphs, 50 native views, and 762 scopes across six languages. Keep the candidate and its referenced inputs local.

## Activate and start

Activation requires a distinct command. Close any earlier XKore runner normally and confirm port 4331 is free.

```powershell
python -B scripts/current-native/resync.py activate --candidate $Candidate --selection $Selection
.\Konstallation-XKore.cmd --locale fr --no-open
```

Activation checks the manifest, audit, registry and Light resource seals, runs the same live Manager recheck as startup, and compares the existing pointer to the one observed during preparation. It saves the previous bytes in `PREVIOUS-SELECTED.json` and atomically replaces the pointer. A concurrently changed selection requires fresh preparation. The launcher's HTTP checks cover catalog and graph/native bootstraps in six languages and the four-core projection and paged evidence route in the chosen language. Confirm the terminal reports `FULL CURRENT (127)` before using the reader at [the local XKore URL](http://127.0.0.1:4331/).

The default selection path is `%LOCALAPPDATA%\Konstellation\current-native\SELECTED.json`. In an isolated environment use the explicit owner path for `--selection` and run the Windows launcher in the owner environment. Full's current-native launcher uses the same pointer. Retain the prior generation and the exact pointer backup for recovery.

## Verify orchestrator changes

```powershell
python -B -m unittest discover -s tests -p test_current_resync.py -v
npm run check
```

Keep the synthetic results, private runtime results and owner authority trace together in local evidence. Treat coverage as an audit of supported read paths. Publication and independent qualification remain separate owner decisions.
