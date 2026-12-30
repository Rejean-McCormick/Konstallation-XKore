# Operations and diagnosis

Follow [AGENTS.md](../../../AGENTS.md) and [privacy boundaries](PRIVACY_AND_RELEASE.md) before accessing a runtime or private catalogue.

## Choose a runtime deliberately

| Profile | Intended use |
|---|---|
| Synthetic development | Bundled `data/demo.pack.json`; no private Manager generation. Prefer this for ordinary development and regressions. |
| XKore local owner runtime | Windows launcher, existing verified selected Manager generation, loopback port 4331 by default. Only with authorization and matching environment. |
| Inherited readers | Classic navigation, non-graph native, C1/MESH compatibility; consult their separate historical guides. Do not substitute their capabilities or qualification for XKore. |
| LAN/shared/public runtime | XKore endpoints unavailable. Do not bypass this restriction. |

Use the actual checked-out version and Node >= 24.15.0. The source snapshot does not include a verified package lockfile, installed dependencies, build output or private catalogue. Restore dependencies using the owner's validated source and compatible versions; do not generate a purported qualification lockfile yourself.

### Synthetic run

After dependencies are available, from a clean environment without private configuration:

```sh
npm run check:xkore:source
npm run build
node scripts/serve-xkore-demo.mjs
```

Open `http://127.0.0.1:4333/`. The test server explicitly supplies the synthetic pack and strips private reader environment variables from the child. Stop it before running the isolated Playwright test, which starts its own server on that port. Do not use a real Manager instance to satisfy a synthetic QA gate.

### Owner workstation

On Windows, only after confirming the existing selected generation, required PowerShell/Python/Node tooling and a free port:

```powershell
npm run test:xkore:unit
npm run test:xkore:integration
npm run build
.\Konstallation-XKore.cmd
```

The launcher uses the inherited read-only selected-generation verification, opens port 4331 and adds a four-core/15-group projection and inspector-page smoke test in the chosen locale. It does not authorize a generation rebuild, component upgrade, write to the Manager or publication. Stop if the manifest, audit seal, registry verification, launch prerequisites or port check fail. Do not terminate another service automatically.

Use XKore-Diag N15 for a pre-start check of the selected registry against live committed clone state. On committed drift, an owner-authorized operator can use the [resynchronization runbook](../../XKORE-RESYNC.md) to rebuild through Light's owner tools, audit the resulting reader and explicitly activate the candidate. Use the current verified capture when one already exists. Keep the generated evidence and pointer backup local.

## Calling the read-only API

Use the existing [contract schemas](../../../contracts/). Never send a guessed filesystem path, made-up dataset ID, secret or previously cached context. Discover the authorized catalogue with `GET /api/kristals`, select a returned dataset/locale appropriate to the runtime, and request `GET /api/bootstrap`. Preserve the real authorized routing headers (such as `X-Konstellation-Kristal: <dataset>:<locale>` when applicable) and principal credentials, without writing management logs containing the credential values.

This example is conceptual JavaScript for a running synthetic or owner-authorized local server; `base` and `headers` are already established for that server:

```js
const boot = await fetch(base + '/api/bootstrap', { headers });
if (!boot.ok) throw Error('Bootstrap refused');
const b = await boot.json();
if (!b.capabilities?.xkore) throw Error('XKore unavailable in this profile');
// "chosenCoreIds" must be one to four distinct IDs observed in this
// bootstrap's authorized entity catalogue and selected for the task.
const common = { headers: { ...headers, 'Content-Type': 'application/json' }, method: 'POST' };
const projection = await fetch(base + '/api/xkore/constellation', {
  ...common,
  body: JSON.stringify({
    context: b.context, cores: chosenCoreIds, mode: 'all',
    direction: 'all', limit: 24, offset: 0, edgeLimit: 256, edgeOffset: 0
  })
});
if (!projection.ok) throw Error('Projection refused; inspect error locally');
const result = await projection.json();
// Choose a visible entity ID from this same scope before inspection.
const inspector = await fetch(base + '/api/xkore/entity', {
  ...common,
  body: JSON.stringify({ context: b.context, id: visibleEntityId, limit: 24, offset: 0 })
});
if (!inspector.ok) throw Error('Inspection refused; inspect error locally');
```

For a new satellite page use its normalized offset; reset edge offset to zero. For a new edge page advance by actual nonzero returned groups. For inspector pages advance by the number of returned assertions. Detect the end via the corresponding total; do not repeatedly fetch an empty response. Refer to [architecture and invariants](ARCHITECTURE.md) for distinctions among counts and completeness.

## Diagnose without weakening controls

| Observation | First check | Safe response |
|---|---|---|
| No XKore view / capability false | Graph availability, bootstrap, local profile and `?xkore=0` | Use the supported reader, not a bypass. |
| HTTP 401 or 403 | Principal, token validity, allowed ReaderPolicy, read scope | Ask the owner for correct authorization. Do not escalate privileges or retry under another identity. |
| HTTP 404 | Correct route, visible entity, local-only gate and profile | Refresh authorized discovery; do not probe guessed IDs or expose which hidden IDs exist. |
| HTTP 409 / `CONTEXT_UNAVAILABLE` | Dataset/registry/policy revision or stale context | Re-bootstrap the same authorized scope and revalidate cores; discard prior projection. |
| HTTP 422 /`BUDGET_EXCEEDED` | Oversized group, proof, computation or byte budget | Reduce page limits or use supported relation/membership filters. Do not remove budgets. |
| Wrong membership totals | Mode, exact subset, direction, relation filter and page type | Reproduce on synthetic fixture; inspect projector and schema, not layout. |
| Seemingly missing relation | Edge pagination, predicate filter, and truncation flags | Fetch another page or inspect proof within the same scope. |
| Stale search / wrong locale | Worker generation, request cancellation, inventory rebuild, label fallback | Reproduce scope change in a unit test; never persist old-scope results. |
| Layout clipping / overlapping lines | Camera scale and viewport, route fallback, graph size | Use deterministic synthetic geometry tests; verify rendering separately. |
| Startup is slow | Verified start prerequisites and bootstrap timing | Measure each phase; avoid changing private selection, pins, or caches by guesswork. |

Measure only what is needed: projection duration, satellite/edge counts, inspector counts and bounded resource usage. Existing HTTP metrics intentionally use cardinalities and error codes for XKore. Do not add private dataset IDs, labels, query strings, credentials, policy IDs or raw responses as metric labels.
