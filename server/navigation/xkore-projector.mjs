// Derived read-only multi-core projection over an Engine.scope() result.
// No label-based identity, invented relation, cross-dataset lookup or policy
// broadening. Counts refer to the complete authorized normalized graph.
import { fail } from '../errors.mjs';

const MAX_CORES = 4;
const MAX_NODES = 32;
const MAX_EDGE_LIMIT = 1024;
const DEFAULT_EDGE_LIMIT = 256;
const MAX_EDGE_INDEX_GROUPS = 100_000;
// Bound the temporary distinct-triplet index as well as the output page.
// This is conservative logical weight, not a measurement of V8 heap bytes.
const MAX_EDGE_INDEX_WEIGHT = 32_000_000;
const MAX_INSPECTOR_LIMIT = 50;
const MAX_RELATION_FACETS = 2048;
const MAX_RELATION_BYTES = 250_000;
const MAX_WITNESSES = 32;
const MAX_RESPONSE_BYTES = 2_000_000;
const MAX_CACHE_ENTRIES = 4;
// Conservative logical weight for retained assertion references, per-node
// metadata and all possible rankings. This is not a heap-byte estimate.
const MAX_CACHE_WEIGHT = 500_000;
const MODES = new Set(['all', 'shared', 'intersection', 'exclusive']);
const DIRECTIONS = new Set(['all', 'incoming', 'outgoing']);
const compare = (a, b) => a < b ? -1 : a > b ? 1 : 0;
const validId = id => typeof id === 'string' && id.trim().length > 0 && id.length <= 2200;
const invalid = () => fail('INVALID_QUERY', 'Requête XKore invalide.', 400);
const budget = (message = 'Projection XKore trop volumineuse. Réduisez les satellites ou filtrez les relations.') =>
  fail('BUDGET_EXCEEDED', message, 422);
const bitCount = Array.from({length: 1 << MAX_CORES}, (_, mask) =>
  mask.toString(2).replace(/0/g, '').length);
const idsFor = (mask, cores) => cores.filter((_, index) => mask & (1 << index));

function labelFor(relation, id) {
  return String(relation.label?.fr || relation.label?.en || id);
}

function validateRequest(request) {
  if (!request || typeof request !== 'object' || Array.isArray(request)) invalid();
  const { cores, mode = 'all', direction = 'all', limit = 24, offset = 0,
    relationId = null, exactCoreIds = null, edgeOffset = 0, edgeLimit = DEFAULT_EDGE_LIMIT } = request;
  if (!Array.isArray(cores) || cores.length < 1 || cores.length > MAX_CORES ||
      cores.some(id => !validId(id)) || new Set(cores).size !== cores.length ||
      !MODES.has(mode) || !DIRECTIONS.has(direction) ||
      !Number.isSafeInteger(limit) || limit < 1 || limit > MAX_NODES ||
      !Number.isSafeInteger(offset) || offset < 0 ||
      !Number.isSafeInteger(edgeOffset) || edgeOffset < 0 ||
      !Number.isSafeInteger(edgeLimit) || edgeLimit < 1 || edgeLimit > MAX_EDGE_LIMIT ||
      (relationId !== null && !validId(relationId))) invalid();
  let exactMask = null;
  if (exactCoreIds !== null) {
    if (!Array.isArray(exactCoreIds) || exactCoreIds.length < 1 ||
        exactCoreIds.length > cores.length || new Set(exactCoreIds).size !== exactCoreIds.length ||
        exactCoreIds.some(id => !cores.includes(id))) invalid();
    exactMask = exactCoreIds.reduce((mask, id) => mask | (1 << cores.indexOf(id)), 0);
  }
  return { cores, mode, direction, limit, offset, relationId, exactMask, edgeOffset, edgeLimit };
}

/**
 * The Engine owns this bounded, process-local LRU. Snapshot maps are immutable
 * once built by scope(); only matching map identities AND engine/context/access
 * may hit. An equivalent-looking context alone cannot authorize a cache hit.
 * The standalone projector is uncached unless an Engine supplies this cache.
 */
export function createXKoreProjectionCache() {
  const entries = [];
  let weight = 0;
  const matches = (entry, engine, state, key) =>
    entry.engine === engine && entry.key === key &&
    entry.assertions === state.assertions &&
    entry.entityIds === state.entityIds &&
    entry.assertionsByEntity === state.assertionsByEntity;
  return {
    get(engine, state, key) {
      const index = entries.findIndex(entry => matches(entry, engine, state, key));
      if (index < 0) return null;
      const [entry] = entries.splice(index, 1);
      entries.push(entry);
      return entry.projection;
    },
    set(engine, state, key, projection) {
      if (projection.cacheWeight > MAX_CACHE_WEIGHT) return;
      const index = entries.findIndex(entry => matches(entry, engine, state, key));
      if (index >= 0) weight -= entries.splice(index, 1)[0].projection.cacheWeight;
      while (entries.length && (entries.length >= MAX_CACHE_ENTRIES ||
          weight + projection.cacheWeight > MAX_CACHE_WEIGHT)) {
        weight -= entries.shift().projection.cacheWeight;
      }
      entries.push({ engine, key, assertions: state.assertions, entityIds: state.entityIds,
        assertionsByEntity: state.assertionsByEntity, projection });
      weight += projection.cacheWeight;
    },
  };
}

function addWitness(set, id, group) {
  if (set.has(id)) return;
  if (set.size < MAX_WITNESSES) set.add(id);
  else group.evidenceTruncated = true;
}

/**
 * Rank exact memberships by shared count, label availability, number of
 * actual assertions and stable identity. Fair mode rankings reuse this single
 * sorted population: interleave core queues to avoid one core monopolizing
 * ordinary pages. Exact membership buckets already have a common mask.
 */
function fairModeRank(ordered, coreCount, mode, tick) {
  const queues = Array.from({length: coreCount}, () => []);
  for (const node of ordered) {
    tick();
    if ((mode === 'shared' && bitCount[node.mask] < 2) ||
        (mode === 'exclusive' && bitCount[node.mask] !== 1) ||
        (mode === 'intersection' && bitCount[node.mask] !== coreCount)) continue;
    for (let i = 0; i < coreCount; i++) if (node.mask & (1 << i)) queues[i].push(node);
  }
  const cursors = queues.map(() => 0), included = new Set(), result = [];
  let found;
  do {
    found = false;
    for (let i = 0; i < queues.length; i++) {
      const queue = queues[i];
      while (cursors[i] < queue.length) {
        tick();
        const node = queue[cursors[i]++];
        if (included.has(node.id)) continue;
        included.add(node.id);
        result.push(node);
        found = true;
        break;
      }
    }
  } while (found);
  return result;
}

// Collect bounded, deterministic facet choices. The requested predicate is
// included even when it falls outside the retained prefix or facet byte budget.
// A truncated list must never imply that the remaining predicates do not exist.
function buildRelations(engine, facetIds, selected, tick) {
  const retainedIds = [];
  for (const id of facetIds) {
    if (retainedIds.length === MAX_RELATION_FACETS) break;
    retainedIds.push(id);
  }
  if (selected !== null && !retainedIds.includes(selected)) {
    if (retainedIds.length === MAX_RELATION_FACETS) retainedIds.pop();
    retainedIds.push(selected);
  }
  const facet = id => ({ id, label: labelFor(engine.relations.get(id), id) });
  const retained = retainedIds.map(facet).sort((a, b) => {
    tick();
    return compare(a.label, b.label) || compare(a.id, b.id);
  });
  const relations = [];
  let bytes = 2; // JSON array brackets
  // Reserve room for selected relation before admitting other facets.
  if (selected !== null) {
    const required = retained.find(r => r.id === selected);
    bytes += Buffer.byteLength(JSON.stringify(required), 'utf8') + 1;
    if (bytes > MAX_RELATION_BYTES)
      budget('Le libellé de la relation sélectionnée dépasse le budget de projection XKore.');
  }
  for (const relation of retained) {
    tick();
    if (relation.id === selected) {
      relations.push(relation);
      continue;
    }
    const cost = Buffer.byteLength(JSON.stringify(relation), 'utf8') + 1;
    if (bytes + cost > MAX_RELATION_BYTES) continue;
    bytes += cost;
    relations.push(relation);
  }
  return { relations, relationTotal: facetIds.size,
    relationsTruncated: relations.length !== facetIds.size };
}

function buildProjection(engine, state, request, tick) {
  const { cores, direction, relationId } = request;
  const coreBits = new Map(cores.map((id, i) => [id, 1 << i]));
  const facetIds = new Set();
  const satellites = new Map();
  const coreAssertions = [];
  const seen = new Set();
  let selectedCount = 0;

  for (const core of cores) {
    for (const assertion of state.assertionsByEntity.get(core) || []) {
      tick();
      // Deduplicate assertions incident to multiple selected cores.
      if (seen.has(assertion.id)) continue;
      seen.add(assertion.id);
      const relation = engine.relations.get(assertion.relation);
      const { subject: from, value: to } = assertion;
      if (relation?.valueKind !== 'entity' || from === to ||
          !state.entityIds.has(from) || !state.entityIds.has(to) ||
          !engine.entities.has(from) || !engine.entities.has(to)) continue;
      const outgoing = coreBits.get(from) || 0, incoming = coreBits.get(to) || 0;
      if (!outgoing && !incoming) continue;

      // Facets belong to the complete authorized incident graph, independent
      // of direction, membership mode, predicate selection and pagination.
      facetIds.add(assertion.relation);
      if ((relationId !== null && assertion.relation !== relationId) ||
          (direction === 'incoming' && !incoming) ||
          (direction === 'outgoing' && !outgoing)) continue;
      selectedCount++;
      if (outgoing && incoming) {
        coreAssertions.push(assertion);
        continue;
      }
      const id = outgoing ? to : from;
      let node = satellites.get(id);
      if (!node) {
        const entity = engine.entities.get(id);
        node = { id, label: entity.label, named: Boolean(entity.c1Presentation?.selected?.term),
          mask: 0, assertions: [] };
        satellites.set(id, node);
      }
      node.mask |= outgoing || incoming;
      node.assertions.push(assertion);
    }
  }
  if (relationId !== null && !facetIds.has(relationId))
    fail('INVALID_QUERY', 'Relation XKore indisponible pour ces cores.', 400);

  const allMask = (1 << cores.length) - 1;
  const bucketNodes = Array.from({length: allMask + 1}, () => []);
  const counts = { all: satellites.size, shared: 0, intersection: 0, exclusive: 0 };
  const ordered = [...satellites.values()].sort((a, b) => {
    tick();
    return bitCount[b.mask] - bitCount[a.mask] || Number(b.named) - Number(a.named) ||
      b.assertions.length - a.assertions.length || compare(a.id, b.id);
  });
  for (const node of ordered) {
    tick();
    bucketNodes[node.mask].push(node);
    if (bitCount[node.mask] >= 2) counts.shared++;
    if (node.mask === allMask) counts.intersection++;
    if (bitCount[node.mask] === 1) counts.exclusive++;
  }
  const relationFacets = buildRelations(engine, facetIds, relationId, tick);
  return {
    ordered, bucketNodes, counts, coreAssertions, ...relationFacets, modeRanks: new Map(),
    // Account for all four mode ranks even before they have been built.
    cacheWeight: 1 + selectedCount + 8 * ordered.length + 2 * relationFacets.relations.length,
  };
}

function pageRank(projection, cores, mode, exactMask, tick) {
  if (exactMask !== null) return projection.bucketNodes[exactMask];
  // Every member has the same mask in intersection mode, so the shared
  // sorted bucket is identical to the fair rank without building queues.
  if (mode === 'intersection') return projection.bucketNodes[(1 << cores.length) - 1];
  if (projection.modeRanks.has(mode)) return projection.modeRanks.get(mode);
  const rank = fairModeRank(projection.ordered, cores.length, mode, tick);
  projection.modeRanks.set(mode, rank);
  return rank;
}

// Stable pagination over a single satellite selection. The edge inventory is
// independent from the witness/output limit: count all real distinct triplets,
// then assemble witnesses only for groups in the requested edge page.
function pageStart(offset, limit, total) {
  return offset >= total ? Math.max(0, Math.floor((total - 1) / limit) * limit) : offset;
}

function eachPageAssertion(projection, page, visit) {
  for (const assertion of projection.coreAssertions) visit(assertion);
  for (const node of page) for (const assertion of node.assertions) visit(assertion);
}

const tripletKey = assertion => JSON.stringify([assertion.subject, assertion.relation, assertion.value]);

function edgeInventory(projection, page, tick) {
  const groups = new Map();
  let weight = 0;
  eachPageAssertion(projection, page, assertion => {
    tick();
    const key = tripletKey(assertion);
    let group = groups.get(key);
    if (!group) {
      // Retain identity references and counts only. Labels/witnesses are
      // materialized after choosing the page to avoid a huge intermediate DTO.
      weight += 128 + key.length * 2;
      if (groups.size >= MAX_EDGE_INDEX_GROUPS || weight > MAX_EDGE_INDEX_WEIGHT)
        budget('Inventaire de relations XKore trop volumineux. Réduisez les cores ou filtrez les relations.');
      group = { key, from: assertion.subject, to: assertion.value,
        relationId: assertion.relation, assertionCount: 0 };
      groups.set(key, group);
    }
    group.assertionCount++;
  });
  return [...groups.values()].sort((a, b) => {
    tick();
    return compare(a.from, b.from) || compare(a.to, b.to) || compare(a.relationId, b.relationId);
  });
}

function edgesForPage(engine, projection, page, inventory, response, edgeOffset, edgeLimit, tick) {
  const total = inventory.length, offset = pageStart(edgeOffset, edgeLimit, total);
  const selected = inventory.slice(offset, offset + edgeLimit).map(info => ({
    ...info, label: labelFor(engine.relations.get(info.relationId), info.relationId),
    assertionRefs: new Set(), sourceRefs: new Set(), evidenceTruncated: false,
  }));
  const requested = new Map(selected.map(group => [group.key, group]));
  if (requested.size) eachPageAssertion(projection, page, assertion => {
    tick();
    const group = requested.get(tripletKey(assertion));
    if (!group) return;
    addWitness(group.assertionRefs, assertion.id, group);
    for (const sid of assertion.sourceRefs || []) {
      // Once the retained sources are full and truncation is known, further
      // sources cannot change either the witnesses or the truncation flag.
      if (group.sourceRefs.size >= MAX_WITNESSES && group.evidenceTruncated) break;
      tick();
      if (engine.sources.has(sid)) addWitness(group.sourceRefs, sid, group);
    }
  });
  // Conservative reservation for the returned field's decimal representation.
  // The final JSON is checked too, and pagination is by actual returned count.
  response.edgePage = { offset, limit: edgeLimit, total, returned: selected.length };
  let bytes = Buffer.byteLength(JSON.stringify(response), 'utf8');
  if (bytes > MAX_RESPONSE_BYTES) budget('Métadonnées XKore trop volumineuses. Réduisez les satellites.');
  for (const { key, ...group } of selected) {
    tick();
    const edge = { ...group, assertionRefs: [...group.assertionRefs].sort(compare),
      sourceRefs: [...group.sourceRefs].sort(compare) };
    const cost = Buffer.byteLength(JSON.stringify(edge), 'utf8') + Number(response.edges.length > 0);
    if (bytes + cost > MAX_RESPONSE_BYTES) {
      // Do not silently omit a non-deliverable individual group, otherwise
      // the client could stall at returned=0 with total>offset.
      if (!response.edges.length)
        budget('Une seule relation dépasse le budget de réponse XKore. Réduisez les satellites ou filtrez les relations.');
      break;
    }
    response.edges.push(edge);
    bytes += cost;
  }
  response.edgePage.returned = response.edges.length;
}

export function projectXKore(engine, state, request, cache = null) {
  const query = validateRequest(request);
  const { cores, mode, direction, relationId, exactMask, limit, offset, edgeOffset, edgeLimit } = query;
  const tick = () => engine.tick(state);
  // Always validate visibility before consulting cached data.
  const coreDTO = cores.map(id => {
    const entity = engine.entities.get(id);
    if (!state.entityIds.has(id) || !entity) fail('NOT_FOUND', 'Entité XKore indisponible.', 404);
    return { id, label: entity.label, description: typeof entity.description === 'string' ? entity.description.slice(0, 1000) : '' };
  });
  const context = engine.context(request.context.readerPolicyRef);
  const key = JSON.stringify([context.datasetRef, context.registryRef, context.executionProfileRef,
    context.readerPolicyRef, engine.accessRef ?? null, cores, direction, relationId]);
  let projection = cache?.get(engine, state, key);
  if (!projection) {
    projection = buildProjection(engine, state, query, tick);
    cache?.set(engine, state, key, projection);
  }

  const ranked = pageRank(projection, cores, mode, exactMask, tick);
  const total = ranked.length;
  // Out-of-range offsets resolve to the last valid page, as before.
  const start = pageStart(offset, limit, total);
  const page = ranked.slice(start, start + limit);
  const nodes = page.map(node => ({
    id: node.id, label: node.label, coreIds: idsFor(node.mask, cores), assertionCount: node.assertions.length,
  }));
  const inventory = edgeInventory(projection, page, tick);
  const membership = projection.bucketNodes.slice(1).map((bucket, index) => ({
    coreIds: idsFor(index + 1, cores), count: bucket.length,
  }));

  const response = {
    schemaVersion: 'xkore/1',
    context,
    cores: coreDTO,
    nodes,
    edges: [],
    page: { offset: start, limit, total },
    counts: { ...projection.counts },
    membership,
    relations: projection.relations.map(relation => ({ ...relation })),
    relationTotal: projection.relationTotal,
    relationsTruncated: projection.relationsTruncated,
  };
  edgesForPage(engine, projection, page, inventory, response, edgeOffset, edgeLimit, tick);
  if (Buffer.byteLength(JSON.stringify(response), 'utf8') > MAX_RESPONSE_BYTES) budget();
  return response;
}

// The inspector reads an already authorized entity and its exact incident
// assertion index; legacy Engine.entity remains unchanged. No raw payload,
// hidden source or assertion from a different policy is ever introduced.
export function projectXKoreEntity(engine, state, request) {
  const { id, offset: requestedOffset = 0, limit = 24 } = request || {};
  if (!validId(id) || !Number.isSafeInteger(requestedOffset) || requestedOffset < 0 ||
      !Number.isSafeInteger(limit) || limit < 1 || limit > MAX_INSPECTOR_LIMIT) invalid();
  const entity = engine.entities.get(id);
  if (!state.entityIds.has(id) || !entity) fail('NOT_FOUND', 'Entité indisponible.', 404);
  const list = state.assertionsByEntity.get(id) || [];
  const total = list.length, offset = pageStart(requestedOffset, limit, total);
  const response = { entity: engine.publicEntity(entity), assertions: [], sources: [],
    page: { offset, limit, total, returned: limit } };
  const tick = () => engine.tick(state);
  const sourceIds = new Set();
  let bytes = Buffer.byteLength(JSON.stringify(response), 'utf8');
  if (bytes > MAX_RESPONSE_BYTES)
    budget('La fiche de cette entité dépasse le budget de réponse XKore.');
  for (let i = offset; i < Math.min(offset + limit, total); i++) {
    const a = list[i];
    tick();
    // viewAssertion may filter multiple reference arrays. Account for that
    // work before invoking the same shared, policy-aware transformation.
    for (const field of ['derivedFrom', 'evidenceRefs', 'provenanceRefs', 'supersedes', 'conflictsWith'])
      for (const ignored of a[field] || []) tick();
    const assertion = engine.viewAssertion(a, state);
    let cost = Buffer.byteLength(JSON.stringify(assertion), 'utf8') + Number(response.assertions.length > 0);
    const newSources = [], newIds = new Set();
    if (bytes + cost <= MAX_RESPONSE_BYTES) for (const sid of assertion.payload.sourceRefs || []) {
      tick();
      if (sourceIds.has(sid) || newIds.has(sid)) continue;
      const source = engine.sources.get(sid);
      if (!source) fail('INTERNAL_ERROR', 'Référence de source indisponible.', 500);
      const view = engine.publicSource(source);
      cost += Buffer.byteLength(JSON.stringify(view), 'utf8') + Number(response.sources.length + newSources.length > 0);
      if (bytes + cost > MAX_RESPONSE_BYTES) break;
      newIds.add(sid);
      newSources.push(view);
    }
    if (bytes + cost > MAX_RESPONSE_BYTES) {
      if (!response.assertions.length)
        budget('Une assertion et ses sources dépassent le budget de réponse XKore.');
      break;
    }
    response.assertions.push(assertion);
    for (const sid of newIds) sourceIds.add(sid);
    for (const source of newSources) response.sources.push(source);
    bytes += cost;
  }
  response.page.returned = response.assertions.length;
  if (Buffer.byteLength(JSON.stringify(response), 'utf8') > MAX_RESPONSE_BYTES) budget();
  return response;
}
