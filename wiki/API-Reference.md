# API Reference

The XKore endpoints are a local, read-only HTTP interface. They require the existing authorized read scope, a local deployment profile and a loopback client. JSON requests use `Content-Type: application/json`. The project JSON Schemas in `contracts/` are authoritative.

| Method and path | Purpose |
| --- | --- |
| `GET /api/bootstrap` | Obtain the visible catalogue, context, and available capabilities |
| `GET /api/capabilities` | Check advertised capability, including `xkore` |
| `POST /api/xkore/constellation` | Project exact direct neighbors and relation groups for one to four cores |
| `POST /api/xkore/entity` | Read an entity, a page of authorized assertions, and their visible sources |

Use the exact context returned by a fresh bootstrap: `datasetRef`, `registryRef`, `readerPolicyRef` and `executionProfileRef`. Do not invent values or reuse an old context across dataset, policy, principal, routing or locale changes. Select entities only by eligible IDs from that bootstrap. Private routing must use the existing authorized application's mechanism, not arbitrary guessed Kristals.

## Constellation request

Repository contract: `contracts/xkore-constellation-request.schema.json`.

| Field | Requirement |
| --- | --- |
| `context` | Required exact current context |
| `cores` | Required array of 1–4 distinct entity IDs |
| `mode` | `all`, `shared`, `intersection`, or `exclusive` |
| `exactCoreIds` | Optional nonempty subset of cores, or null; takes precedence over mode |
| `direction` | `all`, `incoming`, or `outgoing` |
| `relationId` | Optional predicate ID, or null |
| `limit` / `offset` | Satellite page size 1–32 and nonnegative offset |
| `edgeLimit` / `edgeOffset` | Relation-group page size 1–1024 (default 256) and nonnegative offset |

### Synthetic demo example

Run the clean local demonstration from [Getting Started](Getting-Started). Use this in a local development script with Node's built-in fetch. It asks for two cores in the synthetic inventory; if there are fewer than two or XKore is unavailable, stop. The example does not target a private generation.

```js
const base = 'http://127.0.0.1:4331';
const bootstrap = await fetch(base + '/api/bootstrap');
if (!bootstrap.ok) throw new Error('Bootstrap failed');
const boot = await bootstrap.json();
if (boot.capabilities?.xkore !== true) throw new Error('XKore unavailable');
const cores = boot.entities.slice(0, 2).map(entity => entity.id);
if (cores.length !== 2) throw new Error('Two visible entities required');

const request = {
  context: boot.context,
  cores,
  mode: 'all',
  direction: 'all',
  relationId: null,
  limit: 8,
  offset: 0,
  edgeLimit: 16,
  edgeOffset: 0
};
const response = await fetch(base + '/api/xkore/constellation', {
  method: 'POST',
  headers: {'Content-Type': 'application/json'},
  body: JSON.stringify(request)
});
if (!response.ok) throw new Error('Projection refused');
const projection = await response.json();
console.log(projection.counts, projection.page, projection.edgePage);
```

## Constellation response

Repository contract: `contracts/xkore-constellation-response.schema.json`. The response schema marker is `xkore/1`.

- `cores`: selected IDs, labels and bounded descriptions.
- `nodes`: the current distinct satellite page, with each node's `coreIds` membership and `assertionCount`.
- `counts`: all, shared, intersection, exclusive counts before satellite pagination.
- `membership`: exact subset groups with a count, including empty results, for all 2^N − 1 nonempty combinations of N cores.
- `page`: satellite `offset`, `limit` and `total` after the membership mode/exact-subset filter.
- `edges`: directed groups keyed by from, to and relation ID; includes assertion count, bounded assertion and source reference arrays, and `evidenceTruncated`.
- `edgePage`: relation-group `offset`, `limit`, `total`, and `returned`. The total describes this satellite page and core-to-core edges, not all satellite pages.
- `relations`, `relationTotal`, `relationsTruncated`: visible predicate choices and whether the returned choices are incomplete.

For an unchanged projection context, relation-group pagination must not change membership or satellite counts. Page through edges using the actual returned count: the next offset is `edgePage.offset + edgePage.returned`. Stop when the total is reached. Reset edge offset when changing the satellite population or structural filters. The 2 MB response budget may cause a shorter page.

## Entity inspector request and response

Repository contracts: `contracts/xkore-entity-request.schema.json` and `contracts/xkore-entity-response.schema.json`.

Send the same exact `context` with one visible entity `id` and optional assertion-page `offset` and `limit` (1–50, default 24). Example, reusing the authorized synthetic context above:

```js
const detailResponse = await fetch(base + '/api/xkore/entity', {
  method: 'POST',
  headers: {'Content-Type': 'application/json'},
  body: JSON.stringify({context: boot.context, id: cores[0], offset: 0, limit: 24})
});
if (!detailResponse.ok) throw new Error('Inspector refused');
const detail = await detailResponse.json();
console.log(detail.page);
```

The response contains `entity`, `assertions`, deduplicated visible `sources`, and `page` (`offset`, `limit`, `total`, `returned`). As with edges, advance by the actual returned number. A partial page is not a partial count.

## Fail closed

A malformed request, unavailable context, denied read, hidden entity, or budget violation is not an empty successful result. Handle the HTTP status and error separately, re-bootstrap in the correct scope when appropriate, and never retry by widening permissions. A single assertion plus sources that cannot fit the response budget is refused rather than silently omitted.

See [Security and Data Boundaries](Security-and-Data-Boundaries) for limits and [Troubleshooting](Troubleshooting) for common refusals.
