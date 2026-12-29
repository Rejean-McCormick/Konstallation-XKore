// Pure navigation state. Contains choices and IDs only, never a token,
// query context, proof, result, label or authority. The shell owns scope checks.
const SLOT_COUNT = 4, HISTORY_LIMIT = 40;
export const XKORE_MODES = ['all', 'shared', 'intersection', 'exclusive'];
const DIRECTIONS = ['all', 'incoming', 'outgoing'];
const VIEWS = ['graph', 'list'];
const LIMITS = [8, 16, 24, 32];
const finiteZoom = value => typeof value === 'number' && Number.isFinite(value) ? Math.max(1/16384, Math.min(4, value)) : 1;
const isId = value => typeof value === 'string' && value.length > 0;
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const distinct = ids => [...new Set((Array.isArray(ids) ? ids : []).filter(isId))].slice(0, SLOT_COUNT);
const enumValue = (values, value, fallback) => values.includes(value) ? value : fallback;
export const sessionCoreIds = present => (present?.slots || []).filter(isId);
export const sessionSlots = present => Object.fromEntries((present?.slots || []).flatMap((id, index) => isId(id) ? [[id, index]] : []));

function normalize(value = {}, known = () => true) {
  const seen = new Set();
  const slots = Array.from({ length: SLOT_COUNT }, (_, index) => {
    const id = value.slots?.[index];
    if (!isId(id) || !known(id) || seen.has(id)) return null;
    seen.add(id); return id;
  });
  const cores = slots.filter(isId);
  const activeCoreId = cores.includes(value.activeCoreId) ? value.activeCoreId : cores[0] || '';
  const selectedId = isId(value.selectedId) && known(value.selectedId) ? value.selectedId : activeCoreId;
  const exact = Array.isArray(value.exactCoreIds) ? distinct(value.exactCoreIds) : [];
  const exactCoreIds = cores.length > 1 && exact.length && exact.every(id => cores.includes(id))
    ? cores.filter(id => exact.includes(id)) : null;
  return {
    slots, activeCoreId, selectedId,
    mode: cores.length < 2 || exactCoreIds ? 'all' : enumValue(XKORE_MODES, value.mode, 'all'),
    direction: enumValue(DIRECTIONS, value.direction, 'all'),
    relationId: isId(value.relationId) ? value.relationId : '', exactCoreIds,
    limit: enumValue(LIMITS, value.limit, 24),
    offset: Number.isSafeInteger(value.offset) && value.offset >= 0 ? value.offset : 0,
    edgeOffset: Number.isSafeInteger(value.edgeOffset) && value.edgeOffset >= 0 ? value.edgeOffset : 0,
    view: enumValue(VIEWS, value.view, 'graph'), zoom: finiteZoom(value.zoom),
  };
}

/** Restore only within the exact shell-verified scope. Bound IDs must agree
 * with occupied slots. History entries with unknown core IDs are excluded. */
export function createXKoreSession(coreIds, activeCoreId, initial = null, known = () => true) {
  const ids = distinct(coreIds).filter(known);
  const fresh = normalize({ slots: ids, activeCoreId }, known);
  if (!initial?.present || !ids.length) return { present: fresh, past: [], future: [] };
  const present = normalize(initial.present, known);
  if (!same(sessionCoreIds(present), ids) || present.activeCoreId !== fresh.activeCoreId)
    return { present: fresh, past: [], future: [] };
  const history = entries => (Array.isArray(entries) ? entries : []).slice(-HISTORY_LIMIT).flatMap(entry => {
    if (!Array.isArray(entry?.slots) || !sessionCoreIds(entry).length || sessionCoreIds(entry).some(id => !known(id))) return [];
    return [normalize(entry, known)];
  });
  return { present, past: history(initial.past), future: history(initial.future) };
}

/** Deliberate navigation actions form one immutable bounded history.
 * Reconcile is a server-driven fallback, not a new navigation action. */
export function transitionXKoreSession(session, action) {
  const { present: p, past, future } = session;
  const cores = sessionCoreIds(p);
  if (action.type === 'undo')
    return past.length ? { present: past.at(-1), past: past.slice(0, -1), future: [...future, p].slice(-HISTORY_LIMIT) } : session;
  if (action.type === 'redo')
    return future.length ? { present: future.at(-1), past: [...past, p].slice(-HISTORY_LIMIT), future: future.slice(0, -1) } : session;
  let next = { ...p };
  switch (action.type) {
    case 'select':
    case 'activate':
      if (!isId(action.id) || (action.type === 'activate' && !cores.includes(action.id))) return session;
      next.selectedId = action.id;
      if (cores.includes(action.id)) next.activeCoreId = action.id;
      break;
    case 'reconcile':
      if (action.ids?.includes(p.selectedId)) return session;
      next.selectedId = p.activeCoreId;
      return same(p, next) ? session : { ...session, present: next };
    case 'add':
    case 'replace': {
      if (!isId(action.id)) return session;
      if (cores.includes(action.id)) return transitionXKoreSession(session, { type: 'activate', id: action.id });
      const slot = action.type === 'replace' && cores.length ? p.slots.indexOf(p.activeCoreId) : p.slots.indexOf(null);
      if (slot < 0) return session;
      next.slots = p.slots.map((id, index) => index === slot ? action.id : id);
      next.activeCoreId = next.selectedId = action.id;
      next.offset = 0; next.exactCoreIds = null; next.relationId = '';
      break;
    }
    case 'remove': {
      if (cores.length <= 1 || !cores.includes(action.id)) return session;
      const slot = p.slots.indexOf(action.id);
      next.slots = p.slots.map((id, index) => index === slot ? null : id);
      if (p.activeCoreId === action.id) next.activeCoreId = next.slots.slice(slot+1).find(isId) || [...next.slots.slice(0,slot)].reverse().find(isId);
      next.selectedId = next.activeCoreId;
      next.offset = 0; next.exactCoreIds = null; next.relationId = '';
      break;
    }
    case 'mode': next.mode = action.value; next.exactCoreIds = null; next.offset = 0; break;
    case 'exact': next.exactCoreIds = action.ids; next.mode = 'all'; next.offset = 0; break;
    case 'direction': next.direction = action.value; next.offset = 0; break;
    case 'relation': next.relationId = action.value; next.offset = 0; break;
    case 'limit': next.limit = action.value; next.offset = 0; break;
    case 'page': next.offset = action.offset; break;
    case 'edgePage': next.edgeOffset = action.offset; break;
    case 'view': next.view = action.value; break;
    case 'zoom': next.zoom = action.value; break;
    default: return session;
  }
  // Edges are a separate page within the current satellite page. Any
  // change to its population invalidates the edge offset, never its counts.
  if (['add','replace','remove','mode','exact','direction','relation','limit','page'].includes(action.type)) next.edgeOffset = 0;
  next = normalize(next);
  if (same(p, next)) return session;
  return { present: next, past: [...past, p].slice(-HISTORY_LIMIT), future: [] };
}

export function projectionRequest(present, context) {
  const { mode, direction, relationId, exactCoreIds, limit, offset, edgeOffset } = present;
  return { context, cores: sessionCoreIds(present), mode, direction, relationId: relationId || null, exactCoreIds, limit, offset, edgeOffset, edgeLimit:256 };
}

/** Projection previews may never cross scope or a core-set change. Keep this
 * identity ephemeral; it can contain private context. */
export const projectionIdentity = (scopeKey, present) => JSON.stringify([scopeKey, sessionCoreIds(present)]);
export function mayPreview(entry, identity, errorStatus = 0, errorCode = '') {
  // Fail closed on ordinary HTTP errors including authorization/context.
  return Boolean(entry && entry.identity === identity &&
    ([0, 413, 429, 502, 503, 504].includes(errorStatus) || (errorStatus === 422 && errorCode === 'BUDGET_EXCEEDED')));
}
