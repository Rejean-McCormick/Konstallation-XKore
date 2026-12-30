# Explorer Guide

The Explorer, graph, matrix and native document reader use Facet light with the kOA emblem. The graph keeps its A–D letter cues across core selection and comparison.

## Set your focal points

1. Open an authorized Kristal that exposes a complete compatible graph.
2. XKore starts at the declared entry point, or an eligible visible entity if the entry point is not available.
3. Add a core from search or an existing satellite. Search by exact identifier, displayed or raw label, or alias. Search matches do not merge identities.
4. Select a core to make it active. Navigate from a satellite by adding it to an available slot or replacing the active core.
5. Remove a core when you no longer need it, keeping at least one.

Up to four distinct cores may occupy stable slots A–D. Removing B does not shift C into B. Selecting or activating an already present core does not duplicate it. Add, replace, remove, and filtering decisions are recorded in a bounded in-memory navigation history.

## Read the comparison

| Mode | Meaning |
| --- | --- |
| All | Neighbors connected to at least one selected core |
| Shared | Neighbors connected to at least two selected cores |
| Intersection | Neighbors connected to every selected core |
| Exclusive | Neighbors connected to exactly one selected core |
| Exact group | Neighbors connected to precisely the selected subset of cores and no other selected core |

The comparison controls become meaningful with two or more cores. Four cores yield 15 nonempty membership groups, including zero-count groups. For example, a satellite connected only to A and B belongs to group AB, not to A-only, B-only, or ABC. A link between cores is separate from satellite membership.

A relation/predicate filter and an incoming/outgoing/both-directions filter determine which authorized relations count. All reported memberships and counts refer to the resulting visible inventory before satellite pagination. They are not counts of the entire unfiltered Kristal.

## Navigate the graph and matrix

- **Graph:** move or zoom the camera, return to the active core, choose 100% physical scale, or fit the graph into the viewport. At 100%, graph units correspond to CSS pixels.
- **Matrix:** inspect the membership list independently of graph geometry; useful on a narrow screen or a crowded projection.
- **Satellite pages:** move through the node inventory. This changes which satellites are shown.
- **Relation pages:** independently move through the relation groups belonging to the current satellite page, including core-to-core edges. The total is local to that page, not a total of all graph edges.

Reciprocal relations use separate paths when possible; otherwise a common path is explicitly displayed bidirectionally. Crossings or fallback routing do not imply an additional relation or a different direction. The graph does not invent connections between satellites.

## Inspect evidence

Select an entity and open its inspector. The inspector shows paginated assertions and their visible sources. Use its page controls instead of assuming that the first page contains all evidence. Edge-group references are bounded and marked when truncated. Distinguish the exact assertion count from the subset of references currently displayed.

Changing the selection or projection closes stale entity evidence. If a source is inaccessible under the current policy, do not try to bypass that policy.

## Advanced tools and scope changes

Use the Advanced Tools control to access the classic reader. Return to XKore to restore the multicore session only when the authenticated scope is unchanged. Start with `?xkore=0` to request the classic mode.

Changing Kristal or policy invalidates the old projection and history as needed for isolation. C1 locale resume revalidates graph identity and eligible cores; old filters and history are not transferred. The multicore session is temporary: it does not support persistent saved sets or multicore export in 0.2.1.

See [API Reference](API-Reference) for precise response semantics and [Security and Data Boundaries](Security-and-Data-Boundaries) for the meaning of authorization.
