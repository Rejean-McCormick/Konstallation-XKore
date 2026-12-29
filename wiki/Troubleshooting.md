# Troubleshooting

Start by identifying whether you are using a clean synthetic demonstration or the owner's private current installation. Do not let the environments inherit each other's configuration.

| Symptom | What to check |
| --- | --- |
| `astro` or a dependency is missing | Verify declared dependency versions and the matching installation/lockfile. The source archive does not include dependencies. |
| The build or browser suite does not start | Verify Node, build prerequisites, and Playwright. Build before running the isolated browser suite on port 4333. |
| Port 4331 is in use | Stop a server you own or choose an explicitly configured local port; do not terminate unknown processes. The Windows launcher refuses an occupied port. |
| Private launcher refuses selection or manifest | Stop. Ask the owner to verify the selected generation and its existing audit seals. Never bypass the recheck, reconstruct a generation, or alter a pin as a workaround. |
| XKore is not offered | Confirm an eligible complete graph, visible eligible entity IDs, and `capabilities.xkore === true` from the current local bootstrap. Native non-graph and historical paged MESH readers are not multicore-capable. Check whether `?xkore=0` requests classic mode. |
| Core cannot be found | Confirm the current Kristal and Reader Policy, then search by exact visible ID or label. Search cannot discover hidden entities. |
| Counts seem larger than visible nodes | Counts are computed before satellite pagination. Change the satellite page; relation pages are independent. |
| Some relation filters or references are missing | Check `relationsTruncated` or `evidenceTruncated`. Do not interpret a truncated list as exhaustive. |
| Relations overlap or look crowded | Try fewer satellites, the matrix, 100% camera scale or fit, and edge pagination. The routing algorithm does not guarantee a planar drawing. |
| Entity evidence seems incomplete | Use the inspector page controls; the returned count may be lower than the requested limit. Changing selections closes stale proof panels. |

## HTTP refusals

- **400**: validate the request against its JSON Schema (distinct cores, correct subset, valid limit/offset values).
- **403**: check read authorization, origin restrictions, and local configuration. Do not weaken them.
- **404**: the entity, capability or route may be unavailable within this scope. Do not probe hidden IDs or retry with broadened permissions.
- **409**: the saved/requested context or Reader Policy may be unavailable. Re-bootstrap within the same authorized scope; do not fabricate context references.
- **415**: send JSON using the required content type.
- **422 / budget exceeded**: use a narrower valid relation or direction filter, smaller pages, or fewer cores. Some single items remain indivisible; report the error instead of discarding hidden/oversized items or inventing results.

After a legitimate context change, fetch a new bootstrap and use only eligible IDs in the returned scope. Do not assume a successful earlier request authorizes a current request.

## A useful bug report

Use synthetic data and include the application version, platform/Node version, exact reproduction steps, expected vs actual behavior, sanitized error code, and checks run. Do not include private Kristals, proof text, logs with private IDs, tokens, policies, local paths or manifests. State clearly when a verification was blocked or not run.

For a clean start, see [Getting Started](Getting-Started). For debugging responsibilities and validation, see [Development and Validation](Development-and-Validation).
