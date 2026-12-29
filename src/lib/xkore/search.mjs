// Local navigation search over one already-authorized catalogue. No network,
// graph inference, persistence, identity merging, or cross-scope cache.
// The caller must construct a new index when its catalogue/labels/locale change.
export const XKORE_SEARCH_LIMITS = Object.freeze({
  results: 32,
  queryCodePoints: 2200,
  prefixCodePoints: 3,
  prefixKeys: 100_000,
  prefixPostings: 2_000_000,
});

const string = value => typeof value === 'string' ? value : '';

// Fold accents and Arabic diacritics while retaining Unicode letters, numbers
// and symbols (CJK, Arabic, Cyrillic, etc.). Punctuation is a word boundary;
// exact IDs are independently compared without this normalization.
export function normalizeXKoreQuery(value) {
  return string(value).normalize('NFKD').replace(/\p{M}/gu, '')
    .toLowerCase().replace(/[^\p{L}\p{N}\p{S}]+/gu, ' ').trim();
}
const idFold = value => value.normalize('NFKC').toLowerCase();
const splitWords = value => value ? value.split(' ') : [];

function shownLabel(labels, entity) {
  const value = labels instanceof Map ? labels.get(entity.id) :
    labels && Object.hasOwn(labels, entity.id) ? labels[entity.id] : undefined;
  return string(value).trim() ? value : entity.label;
}

function firstPrefix(word) {
  let key = '', n = 0;
  for (const ch of word) {
    key += ch;
    if (++n === XKORE_SEARCH_LIMITS.prefixCodePoints) break;
  }
  return key;
}

function prepare(entity, labels) {
  const label = shownLabel(labels, entity), fields = [], seen = new Set();
  const add = (value, priority) => {
    const text = normalizeXKoreQuery(value);
    // Identical normalized fields need not be evaluated twice. Distinct
    // entities, including identical labels and aliases, are never merged.
    if (text && !seen.has(text)) {
      seen.add(text);
      fields.push({ text, words: splitWords(text), priority });
    }
    return text;
  };
  const key = add(label, 3);
  if (entity.label !== label) add(entity.label, 2);
  for (const alias of Array.isArray(entity.aliases) ? entity.aliases : []) add(alias, 1);
  return {
    entity, label, key, fields,
    // Retain the former weak description-word fallback without placing
    // potentially large descriptions in the prefix index.
    description: splitWords(normalizeXKoreQuery(entity.description)),
  };
}

function buildPrefixes(records, maxPostings, maxKeys) {
  const index = new Map();
  let postings = 0;
  // Each bucket is already ordered by locale/rank. Store one posting for
  // each record and distinct prefix, not each repetition/alias.
  for (let i = 0; i < records.length; i++) {
    const keys = new Set();
    for (const field of records[i].fields) {
      for (const word of field.words) {
        let prefix = '', length = 0;
        for (const ch of word) {
          prefix += ch;
          keys.add(prefix);
          if (++length === XKORE_SEARCH_LIMITS.prefixCodePoints) break;
        }
      }
    }
    for (const prefix of keys) {
      let bucket = index.get(prefix);
      if (!bucket) {
        if (index.size >= maxKeys) return null;
        bucket = [];
        index.set(prefix, bucket);
      }
      if (++postings > maxPostings) return null;
      bucket.push(i);
    }
  }
  return { index, postings };
}

// The first stage need only examine records with each token's prefix.
// Choosing the shortest posting list eliminates common-token scans when
// the query also contains a rarer token (e.g. "personne de 24000").
function shortestBucket(prefixes, words) {
  if (!prefixes) return null; // full pre-normalized fallback
  let shortest = null;
  for (const word of words) {
    const bucket = prefixes.index.get(firstPrefix(word));
    if (!bucket) return [];
    if (!shortest || shortest.length > bucket.length) shortest = bucket;
  }
  return shortest;
}

function primaryScore(record, query, words) {
  let best = 0;
  for (const field of record.fields) {
    const { text, words: indexedWords, priority } = field;
    let tier = 0;
    if (text === query) tier = 6;
    else if (text.startsWith(query)) tier = 5;
    else if (words.length === 1 && indexedWords.includes(query)) tier = 4;
    else if (words.length === 1 && indexedWords.some(word => word.startsWith(query))) tier = 3;
    else if (words.length > 1 && indexedWords.length >= words.length &&
             words.every(word => indexedWords.some(indexed => indexed.startsWith(word)))) tier = 2;
    if (tier) best = Math.max(best, tier * 10 + priority);
  }
  return best;
}

// Use contiguous substring fallback for multiword and non-Latin queries;
// for an ordinary Latin single word, preserve word boundaries (e.g.
// "aquin" must not match the suffix of "Joaquín").
function secondaryScore(record, query, words) {
  if (words.length > 1 || /[^\p{Script=Latin}\p{N} ]/u.test(query)) {
    let best = 0;
    for (const field of record.fields)
      if (field.text.includes(query)) best = Math.max(best, 10 + field.priority);
    if (best) return best;
  }
  if (words.length === 1 && query.length >= 4 && record.description.includes(query)) return 1;
  return 0;
}

function boundedLimit(limit, hasTerm) {
  if (!Number.isFinite(limit)) return hasTerm ? 12 : 8;
  return Math.min(XKORE_SEARCH_LIMITS.results, Math.max(0, Math.floor(limit)));
}

// Optional lower limits support deterministic testing of the degraded index
// path. Never allow callers to increase the index's resource bounds.
function lowerBudget(value, maximum) {
  return Number.isSafeInteger(value) && value >= 0 ? Math.min(value, maximum) : maximum;
}

/**
 * @param {Array<object>|Record<string,object>|Map<string,object>} entities authorized catalogue
 * @param {Record<string,string>|Map<string,string>} labels displayed labels
 * @param {string} locale presentation locale
 * @returns {{search: (term?:string, options?:{limit?:number,excludeIds?:string[]|Set<string>})=>object[], stats:object}}
 */
export function createXKoreSearch(entities, labels = {}, locale = 'fr', budgets = {}) {
  const input = Array.isArray(entities) ? entities : entities instanceof Map ? entities.values() : Object.values(entities || {});
  const original = [], byId = new Map(), byFoldedId = new Map();
  for (const entity of input) {
    if (!entity || typeof entity.id !== 'string' || !entity.id || typeof entity.label !== 'string' || byId.has(entity.id)) continue;
    const record = prepare(entity, labels);
    original.push(record);
    byId.set(entity.id, record);
  }
  let collator;
  try { collator = new Intl.Collator(locale, { sensitivity:'base', numeric:true }); }
  catch { collator = new Intl.Collator('en', { sensitivity:'base', numeric:true }); }
  const records = [...original].sort((a,b) => collator.compare(a.label,b.label) ||
    (a.entity.id < b.entity.id ? -1 : a.entity.id > b.entity.id ? 1 : 0));
  for (const record of records) {
    const folded = idFold(record.entity.id);
    if (!byFoldedId.has(folded)) byFoldedId.set(folded, []);
    byFoldedId.get(folded).push(record);
  }
  const prefixes = buildPrefixes(records,
    lowerBudget(budgets?.prefixPostings, XKORE_SEARCH_LIMITS.prefixPostings),
    lowerBudget(budgets?.prefixKeys, XKORE_SEARCH_LIMITS.prefixKeys));

  function search(term = '', { limit, excludeIds } = {}) {
    const raw = string(term).trim(), count = boundedLimit(limit, Boolean(raw));
    if (!count) return [];
    const excluded = excludeIds instanceof Set ? excludeIds :
      new Set(Array.isArray(excludeIds) ? excludeIds : []);
    const allowed = record => !excluded.has(record.entity.id);
    const top = list => {
      const result = [];
      for (const record of list) {
        if (allowed(record)) result.push(record.entity);
        if (result.length === count) break;
      }
      return result;
    };
    if (!raw) return top(original);
    // Exact identifiers are unambiguous and have priority over label/alias
    // matches. Case folding never merges two distinct physical identities.
    if (byId.has(raw)) return top([byId.get(raw)]);
    if (raw.length > XKORE_SEARCH_LIMITS.queryCodePoints * 2 ||
        [...raw].length > XKORE_SEARCH_LIMITS.queryCodePoints) return [];
    const folded = byFoldedId.get(idFold(raw));
    if (folded) return top(folded);
    const query = normalizeXKoreQuery(raw);
    if (!query) return [];
    const words = splitWords(query), candidateIndices = shortestBucket(prefixes, words);
    const groups = new Map();
    const addScored = (record, score) => {
      if (!score) return;
      if (!groups.has(score)) groups.set(score, []);
      groups.get(score).push(record);
    };
    if (candidateIndices) {
      for (const i of candidateIndices) {
        const record = records[i];
        if (allowed(record)) addScored(record, primaryScore(record, query, words));
      }
    } else {
      // Budget exhausted: search pre-normalized records in stable order.
      // Never silently drop an entity by truncating the index.
      for (const record of records)
        if (allowed(record)) addScored(record, primaryScore(record, query, words));
    }
    // No strong hit: retain useful Unicode/multiword substring and weak
    // exact description-word fallback. No per-keystroke normalization or
    // catalogue sorting, only comparison against already-normalized fields.
    if (!groups.size) for (const record of records)
      if (allowed(record)) addScored(record, secondaryScore(record, query, words));

    const result = [];
    // Scores have a fixed small domain (not a dataset-size sort). At equal
    // rank diversify visible labels before duplicates; exact IDs survive.
    for (const score of [...groups.keys()].sort((a,b) => b-a)) {
      const seen = new Set(), duplicate = [];
      for (const record of groups.get(score)) {
        if (seen.has(record.key)) duplicate.push(record);
        else {
          seen.add(record.key);
          result.push(record.entity);
          if (result.length >= count) return result;
        }
      }
      for (const record of duplicate) {
        result.push(record.entity);
        if (result.length >= count) return result;
      }
    }
    return result;
  }

  return {
    search,
    stats: Object.freeze({ entities:records.length, indexed:Boolean(prefixes),
      prefixKeys:prefixes?.index.size || 0, prefixPostings:prefixes?.postings || 0 }),
  };
}
