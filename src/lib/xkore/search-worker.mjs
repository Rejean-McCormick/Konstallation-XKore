import { createXKoreSearch } from './search.mjs';

/**
 * Isolated, local search protocol. The caller supplies one policy-scoped
 * catalogue, and a new generation for each catalogue/label/locale change.
 * Replies contain only IDs belonging to that catalogue; stale generations
 * cannot query the current catalogue. No graph, network, or persisted state.
 *
 * This helper is also callable in Node to test the worker without a browser.
 */
export function createXKoreSearchWorkerHandler(send) {
  let index = null, activeGeneration;
  return function receive(message) {
    if (!message || typeof message !== 'object') return;
    const { type, generation, requestId } = message;
    if (type === 'init') {
      // Drop the prior index before any work on the new scope.
      index = null;
      activeGeneration = generation;
      try {
        if (generation === undefined || !Array.isArray(message.catalog)) throw Error('invalid search initialization');
        // Use only fields needed for search. Returning IDs avoids sending
        // entity metadata back across the worker boundary.
        const catalog = message.catalog.map(entity => ({
          id: entity?.id, label: entity?.label,
          aliases: entity?.aliases, description: entity?.description,
        }));
        index = createXKoreSearch(catalog, message.labels, message.locale);
        send({type:'ready',generation});
      } catch {
        index = null;
        send({type:'error',generation});
      }
    } else if (type === 'search') {
      try {
        if (!index || generation !== activeGeneration) throw Error('stale search generation');
        const ids = index.search(message.term,{excludeIds:message.excludeIds,limit:message.limit}).map(entity=>entity.id);
        send({type:'result',generation,requestId,ids});
      } catch {
        send({type:'error',generation,requestId});
      }
    }
  };
}

// No listener is registered when this module is imported by pure tests.
if (typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope) {
  const receive = createXKoreSearchWorkerHandler(message=>self.postMessage(message));
  self.addEventListener('message', event=>receive(event.data));
}
