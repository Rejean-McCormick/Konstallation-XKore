import test from 'node:test';
import assert from 'node:assert/strict';
import { createXKoreSearch, normalizeXKoreQuery, XKORE_SEARCH_LIMITS } from '../src/lib/xkore/search.mjs';

const node = (id, label, extra = {}) => ({id, label, ...extra});
const ids = results => results.map(entry => entry.id);

test('exact identifiers take priority over visible labels and aliases; core exclusion is explicit', () => {
  const entity = node('KQ42', 'Cible');
  const a = node('a', 'KQ42');
  const b = node('b', 'Alias', {aliases:['KQ42']});
  const index = createXKoreSearch([a,b,entity]);
  assert.deepEqual(index.search('KQ42'), [entity]);
  assert.deepEqual(index.search('kq42'), [entity]);
  assert.deepEqual(index.search('KQ42', {excludeIds:['KQ42']}), []);
  assert.deepEqual(index.search('KQ42', {excludeIds:new Set(['a'])}), [entity]);
  // For replacement, the current core remains selectable (no exclusions).
  assert.equal(index.search('KQ42')[0], entity);
});

test('Unicode search retains CJK and Arabic, folds accents and supports non-Latin substring fallback', () => {
  const chinese = node('cn', '中国哲学');
  const kong = node('kong', '孔子');
  const arabic = node('ar', 'العَرَبِيَّة');
  const school = node('ec', 'École des arts');
  const joaquin = node('jo', 'Joaquín');
  const index = createXKoreSearch([chinese,kong,arabic,school,joaquin],{},'fr');
  assert.deepEqual(index.search('中国哲学'), [chinese]);
  assert.deepEqual(index.search('中国'), [chinese]);
  assert.deepEqual(index.search('哲学'), [chinese]);
  assert.deepEqual(index.search('孔'), [kong]);
  assert.deepEqual(index.search('العربية'), [arabic]);
  assert.deepEqual(index.search('العَرَبِيَّة'), [arabic]);
  assert.deepEqual(index.search('ecole'), [school]);
  assert.deepEqual(index.search('e\u0301cole'), [school]);
  assert.deepEqual(index.search('aquin'), []);
  assert.equal(normalizeXKoreQuery('École — 孔子 العربية'), 'ecole 孔子 العربية');
});

test('translated/disambiguated displayed labels, original labels and aliases are all searchable', () => {
  const physicist = node('p1', 'John Smith', {aliases:['J. Smith']});
  const poet = node('p2', 'John Smith', {aliases:['J. Smith', 'Le Poète']});
  const index = createXKoreSearch(
    {'p1':physicist,'p2':poet},
    {'p1':'Jean Dupont — physicien','p2':'Jean Dupont — écrivain'},
    'fr'
  );
  assert.deepEqual(index.search('Jean Dupont physicien'), [physicist]);
  assert.deepEqual(index.search('ecrivain'), [poet]);
  assert.deepEqual(index.search('poete'), [poet]);
  assert.deepEqual(new Set(index.search('John Smith')), new Set([physicist,poet]));
  assert.deepEqual(new Set(index.search('J Smith')), new Set([physicist,poet]));
  assert.deepEqual(ids(index.search('Dupont',{excludeIds:new Set(['p1'])})), ['p2']);
  const mapped = createXKoreSearch(new Map([['p1',physicist]]),new Map([['p1','Auteur traduit']]),'fr');
  assert.deepEqual(mapped.search('traduit'),[physicist]);
});

test('duplicates stay separate and results diversify labels without merging identities', () => {
  const a = node('a', 'Alpha');
  const b = node('b', 'Alpha');
  const c = node('c', 'Alpha Bêta');
  const d = node('d', 'Alpha Bêta');
  const index = createXKoreSearch([b,d,a,c]);
  assert.deepEqual(ids(index.search('Alpha',{limit:12})), ['a','b','c','d']);
  assert.deepEqual(ids(index.search('Alph',{limit:4})), ['a','c','b','d']);
  assert.deepEqual(index.search('Alpha',{excludeIds:['a'],limit:1}),[b]);
  const mixed = createXKoreSearch([node('id-A','un'),node('ID-A','deux')]);
  assert.deepEqual(new Set(ids(mixed.search('Id-a'))), new Set(['id-A','ID-A']));
  assert.deepEqual(ids(mixed.search('id-A')), ['id-A']);
});

test('blank search is stable, default limits are 8/12, limit is bounded and empty terms are handled', () => {
  const catalogue = Array.from({length:40},(_,i)=>node('n'+i,'Commun '+i));
  const index = createXKoreSearch(catalogue);
  assert.deepEqual(index.search(''),catalogue.slice(0,8));
  assert.deepEqual(index.search('  ',{excludeIds:['n0']}),catalogue.slice(1,9));
  assert.equal(index.search('Commun').length,12);
  assert.equal(index.search('Commun',{limit:9999}).length,XKORE_SEARCH_LIMITS.results);
  assert.deepEqual(index.search('Commun',{limit:0}),[]);
  assert.deepEqual(index.search('---'),[]);
  assert.deepEqual(index.search('x'.repeat(XKORE_SEARCH_LIMITS.queryCodePoints+1)),[]);
  assert.deepEqual(index.search('Commun 25'),[catalogue[25]]);
});

test('description is weak fallback only, index budget fallback preserves complete search', () => {
  const data = [
    node('a', 'Personne importante', {aliases:['Grand Auteur'],description:'Membre célèbre'}),
    node('b', 'Célèbre auteur'),
    node('c', '中国哲学'),
    node('d', 'Personne différente', {aliases:['Autre auteur']}),
  ];
  const normal = createXKoreSearch(data);
  const degraded = createXKoreSearch(data,{},'fr',{prefixPostings:0});
  assert.equal(normal.stats.indexed,true);
  assert.equal(degraded.stats.indexed,false);
  for (const term of ['person','auteur','célèbre','membre','哲学','grand aut','d','']) {
    assert.deepEqual(degraded.search(term),normal.search(term),term);
  }
  assert.deepEqual(ids(normal.search('célèbre')), ['b']);
  assert.deepEqual(ids(normal.search('membre')), ['a']);
  assert.ok(normal.stats.prefixPostings <= XKORE_SEARCH_LIMITS.prefixPostings);
  assert.ok(normal.stats.prefixKeys <= XKORE_SEARCH_LIMITS.prefixKeys);
});

test('separate authorized catalogues cannot share hidden entities or cached results', () => {
  const allowed = node('one', 'Personne publique');
  const hidden = node('two', 'Personne privée');
  const large = createXKoreSearch([allowed,hidden]);
  const small = createXKoreSearch([allowed]);
  assert.deepEqual(large.search('privée'),[hidden]);
  assert.deepEqual(small.search('privée'),[]);
  assert.deepEqual(small.search('two'),[]);
  assert.deepEqual(small.search('personne'),[allowed]);
});

test('worker protocol returns only authorized IDs, rejects stale generations and supports replacement', async () => {
  const {createXKoreSearchWorkerHandler} = await import('../src/lib/xkore/search-worker.mjs');
  const messages = [];
  const receive = createXKoreSearchWorkerHandler(message => messages.push(message));
  receive({type:'search',generation:0,requestId:1,term:'hidden'});
  assert.deepEqual(messages.pop(),{type:'error',generation:0,requestId:1});
  receive({type:'init',generation:1,catalog:[node('a','孔子'),node('b','Hidden')],labels:{a:'孔丘'},locale:'fr'});
  assert.deepEqual(messages.pop(),{type:'ready',generation:1});
  receive({type:'search',generation:1,requestId:2,term:'孔丘'});
  assert.deepEqual(messages.pop(),{type:'result',generation:1,requestId:2,ids:['a']});
  receive({type:'search',generation:1,requestId:3,term:'a',excludeIds:['a']});
  assert.deepEqual(messages.pop(),{type:'result',generation:1,requestId:3,ids:[]});
  receive({type:'init',generation:2,catalog:[node('a','孔子')],locale:'fr'});
  assert.deepEqual(messages.pop(),{type:'ready',generation:2});
  receive({type:'search',generation:1,requestId:4,term:'a'});
  assert.deepEqual(messages.pop(),{type:'error',generation:1,requestId:4});
  receive({type:'search',generation:2,requestId:5,term:'Hidden'});
  assert.deepEqual(messages.pop(),{type:'result',generation:2,requestId:5,ids:[]});
  receive({type:'init',generation:3,catalog:null});
  assert.deepEqual(messages.pop(),{type:'error',generation:3});
  receive({type:'search',generation:2,requestId:6,term:'a'});
  assert.deepEqual(messages.pop(),{type:'error',generation:2,requestId:6});
});
