# EncyKlopedia: private reference navigation

## Purpose and boundary

Use XKore's existing local catalogue and multicore workspace to explore a verified private EncyKlopedia federation and its individual branch views. This is a read-only, derived map of native state references, dossier inventories and explicitly attributed candidate cross-branch observations. A common external identifier or a shared neighbor is **not** an admitted identity, a qualified inter-Kristal query, a validated domain assertion, or permission to publish.

The dedicated current-native Manager launcher is for its existing selected Manager generation. Do not transplant its fleet constants, change the registry, regenerate that generation, or bypass its checks. The EncyKlopedia local catalogue is an independent runtime input, not a new application or canon.

## Runtime input contract

The operator supplies an external JSON backend configuration with
`adapter: "kristal-local-catalog-v10"`, a `directory` referring to a private, generated catalogue, and a `readModels` object keyed by catalogue item ID. Keep this configuration, all private source paths, proofs and generated views outside the source checkout.

Each immediate child workspace has a `kristal.workspace.json` and the exact pinned v9 state snapshot. Its optional read model uses `type: "node-edge-json/1"` and relative `manifest`, `nodes`, and `edges` paths. The manifest declares `noncanonical: true`, `rebuildable: true`, a bounded `canonical_input_sha256` map and exact graph counts. For the private map it additionally declares `navigation_semantics: "reference_topology_and_candidate_links"`.

For generated EncyKlopedia views, pin the manifest's bytes using `readModel.manifestSha256` and include `derived_output_sha256` with exactly the two configured node/edge relative paths and their lowercase raw SHA-256 hex digests. The reader verifies input and declared output bytes when opening the scope; it parses the same verified output bytes. Restart with a newly prepared view after a changed input, rather than editing a live cached snapshot. Legacy unsealed read models remain supported but must not be represented as sealed EncyKlopedia projections.

Nodes provide stable identities, labels and kinds; optional bounded aliases are for search only. A node may declare a `navigationTarget` catalogue ID for an explicitly prepared view, never a filesystem path. Edges have actual direction, a predicate and optional bounded original evidence. The proof detail shows this supplied evidence as data, with no link inference, automatic identity merge or elevation to canonical status. Preserve occurrence and namespace identities independently of labels and external QIDs. An explicitly generated single-child entity assertion projection uses `navigation_semantics: "single_native_candidate_entity_assertion_projection"`; it is partial, not an exhaustive dossier or a canon.

## Operator workflow

1. Prepare the private navigation output using the owner-approved and verified EncyKlopedia federation evidence. The source utility `scripts/prepare_navigation.py` accepts `--collection`, `--federation`, `--federation-sha256` (the exact operator-approved SHA-256), `--audit` and `--output` (a new external directory); optional repeated `--dossier` selectors prepare bounded native candidate graph views. Run it with the locally approved Python environment. It does not write to the collection or Manager. Refuse mismatched state references, receipt digests, manifest and graph output pins. Do not edit the original inputs.
2. With the approved local XKore dependencies present and its frontend built, start the regular server in the private loopback profile with `KONSTELLATION_BACKEND_CONFIG` pointing to the generated external configuration. Clear unrelated selected-generation, C1/v11, SA and external-export configuration; do not use the Manager-specific launcher for this backend.
3. Open **Mes Kristals**, choose the federation or a branch. The existing XKore workspace opens when its local graph has eligible direct relations. The scope selector switches branches; a new authorized bootstrap invalidates the earlier scope and its exploration session. In the entity inspector, **Ouvrir cette vue** is offered only for an explicitly prepared navigation target already present and available in the authorized catalogue.
4. Use direct neighbors, identifier/alias search, comparison cores and the paged evidence inspector within the selected view. Candidate links show the observed basis and must remain visibly unqualified. Consult the provenance details rather than treating a line in the graph as established identity.

This stage does not provide a global corpus search, arbitrary child-artifact opening, cross-Kristal joins or a complete qualified Human Mesh integration. Open only explicitly prepared and verified child views; any later on-demand child/dossier reader should resolve only a server-side sealed descriptor selected in the branch catalogue, reverify the child and open a separate authorized scope. Never accept a client-supplied filesystem path or silently combine identities.

## Validation

Run the producer synthetic tests with `python -B scripts/test_prepare_navigation.py` and the focused reader synthetic tests with `node --test tests/xkore-local-catalog.test.mjs` and the existing `npm run check:xkore:source`. These tests cover catalogue selection, initial anchors, identity separation and digest failure handling; they do not certify the actual private corpus or a compiled browser. With compatible dependencies available, run the existing Engine/HTTP integration and frontend build, followed by an owner-authorized local catalogue smoke check using the authenticated bootstrap and XKore APIs. Record the real results and any blocked gates; do not claim that these instructions prove private runtime or browser validation.
