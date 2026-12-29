// Presentation only: the server still authorizes every request.
import { technicalReaderView } from '../reader-presentation.mjs';

export function eligibleEntities(boot) {
  return (boot?.entities || []).filter(e => typeof e?.id === 'string' && e.id &&
    typeof e.label === 'string' && !technicalReaderView(boot, e.type));
}

export function canExploreXKore(boot) {
  return Boolean(boot && !boot.currentNative && !boot.c1?.paged &&
    boot.capabilities?.xkore === true &&
    boot.registry?.relations?.some(r => r.valueKind === 'entity') &&
    eligibleEntities(boot).length);
}

// Memory-only scope key, never persisted with a session or proofs.
export function explorationScope(boot, context, routedKristal, authToken = '') {
  if (!boot || !context) return '';
  return JSON.stringify([routedKristal, context, boot.principal?.id,
    [...(boot.principal?.roles || [])].sort(), [...(boot.principal?.scopes || [])].sort(),
    boot.c1?.source?.graph_sha256, authToken]);
}

export function revalidateAnchors(boot, ids = [], active = '') {
  const permitted = new Set(eligibleEntities(boot).map(e => e.id));
  const coreIds = [...new Set(Array.isArray(ids) ? ids : [])].filter(id => permitted.has(id)).slice(0, 4);
  return { coreIds, activeCoreId: coreIds.includes(active) ? active : coreIds[0] || '' };
}

export function initialAnchors(boot, entityType) {
  if (!canExploreXKore(boot)) return { coreIds: [], activeCoreId: '' };
  const entities = eligibleEntities(boot);
  const entry = entities.find(e => e.id === boot.c1?.entrypoint?.id) ||
    entities.find(e => e.type === entityType) || entities[0];
  return { coreIds: [entry.id], activeCoreId: entry.id };
}

// Locale resume is one-time navigation intent, revalidated by the caller
// against the verified graph digest and dataset, then visible inventory.
export function localeResumeAnchors(boot, resume) {
  return revalidateAnchors(boot, Array.isArray(resume?.coreIds) ? resume.coreIds : [resume?.id], resume?.id);
}
