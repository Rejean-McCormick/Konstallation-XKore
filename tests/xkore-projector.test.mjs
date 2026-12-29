import test from 'node:test';
import assert from 'node:assert/strict';
import { createXKoreProjectionCache, projectXKore, projectXKoreEntity } from '../server/navigation/xkore-projector.mjs';

// A minimal Engine.scope-like fixture: this is intentionally independent of
// AJV and private catalogues so its semantics can be exercised offline.
function fixture() {
  const coreIds = ['A', 'B', 'C', 'D'];
  const entityIds = [...coreIds, 'X', 'AB', 'AC', 'A-only', 'B-only', 'C-only', 'D-only', 'AB-twin', 'hidden'];
  const entities = new Map(entityIds.map(id => [id, { id, label: id === 'AB-twin' ? 'AB' : id }]));
  const relations = new Map([
    ['p', { valueKind: 'entity', label: { fr: 'Relation P' } }],
    ['q', { valueKind: 'entity', label: { fr: 'Relation Q' } }],
    ['literal', { valueKind: 'string', label: { fr: 'Non-relation' } }],
    ['secret', { valueKind: 'entity', label: { fr: 'Secret' } }],
  ]);
  const asserted = [
    ['a1', 'A', 'p', 'X'], ['a2', 'X', 'p', 'B'], ['a3', 'C', 'p', 'X'], ['a4', 'D', 'q', 'X'],
    ['a5', 'A', 'p', 'AB'], ['a6', 'B', 'q', 'AB'], ['a7', 'A', 'p', 'AC'], ['a8', 'C', 'p', 'AC'],
    ['a9', 'A', 'p', 'A-only'], ['a10', 'B', 'p', 'B-only'],
    ['a11', 'C-only', 'q', 'C'], ['a12', 'D', 'q', 'D-only'],
    ['a13', 'A', 'p', 'AB-twin'], ['a14', 'B', 'q', 'AB-twin'],
    ['a15', 'A', 'p', 'B'], ['a16', 'A', 'p', 'B'], ['a17', 'B', 'q', 'A'],
    ['a18', 'A', 'q', 'X'], ['a19', 'A', 'literal', 'some label'], ['a20', 'A', 'p', 'A'],
    // Hidden endpoint is excluded defensively even if a caller builds a malformed scope.
    ['a21', 'A', 'secret', 'hidden'],
    // No selected core endpoint: must not appear in the projection.
    ['a22', 'AB', 'p', 'X'],
  ];
  const assertions = new Map();
  const assertionsByEntity = new Map();
  for (const [id, subject, relation, value] of asserted) {
    const a = { id, subject, relation, value, sourceRefs: ['source1'] };
    assertions.set(id, a);
    for (const eid of new Set([subject, value])) {
      const list = assertionsByEntity.get(eid) || [];
      list.push(a);
      assertionsByEntity.set(eid, list);
    }
  }
  const engine = {
    entities, relations, sources: new Map([['source1', { id: 'source1' }]]),
    tick(state) { if (++state.operations > 2_000_000) throw new Error('operation budget'); },
    context(readerPolicyRef) { return { datasetRef: 'verified', registryRef: 'verified', executionProfileRef: 'verified', readerPolicyRef }; },
  };
  const state = { entityIds: new Set(entityIds.filter(id => id !== 'hidden')), assertions, assertionsByEntity, operations: 0 };
  const project = (request = {}) => projectXKore(engine, { ...state, operations: 0 }, {
    context: engine.context('restricted'), cores: coreIds, ...request,
  });
  return { engine, state, project };
}

test('exact union, shared, all-core intersection and exclusive counts before pagination', () => {
  const { project } = fixture();
  const p = project({ limit: 2 });
  assert.equal(p.schemaVersion, 'xkore/1');
  assert.deepEqual(p.counts, { all: 8, shared: 4, intersection: 1, exclusive: 4 });
  assert.equal(p.nodes.length, 2);
  assert.equal(p.page.total, 8);
  const intersection = project({ mode: 'intersection', limit: 1 });
  assert.deepEqual(intersection.nodes.map(n => [n.id, n.coreIds]), [['X', ['A','B','C','D']]]);
  assert.equal(intersection.page.total, 1);
  const shared = project({ mode: 'shared' });
  assert.deepEqual(new Set(shared.nodes.map(n => n.id)), new Set(['X','AB','AC','AB-twin']));
  assert.equal(shared.nodes.filter(n => n.label === 'AB').length, 2, 'same label does not merge distinct entities');
  assert.equal(project({ mode: 'exclusive' }).nodes.length, 4);
  assert.deepEqual(project({ cores: ['A'] }).counts, { all: 6, shared: 0, intersection: 6, exclusive: 6 });
});

test('edges are real and oriented, aggregate assertion witnesses; direct core-core edges occur once', () => {
  const { project } = fixture();
  const p = project();
  const direct = p.edges.find(e => e.from === 'A' && e.to === 'B' && e.relationId === 'p');
  assert.equal(direct.assertionCount, 2);
  assert.deepEqual(direct.assertionRefs, ['a15','a16']);
  assert.deepEqual(direct.sourceRefs, ['source1']);
  assert(!direct.evidenceTruncated);
  assert.equal(p.edges.filter(e => e.from === 'A' && e.to === 'B').length, 1);
  assert(p.edges.some(e => e.from === 'B' && e.to === 'A' && e.relationId === 'q'));
  assert(p.edges.some(e => e.from === 'X' && e.to === 'B' && e.relationId === 'p'));
  assert(p.edges.some(e => e.from === 'A' && e.to === 'X' && e.relationId === 'q'));
  assert(!p.edges.some(e => e.from === 'AB' && e.to === 'X'));
  assert(!p.edges.some(e => e.from === e.to));
  assert.deepEqual(p.relations.map(r => r.id), ['p','q']);
  assert(!JSON.stringify(p).includes('hidden'));
  assert(!JSON.stringify(p).includes('Secret'));
});

test('predicate and direction filters apply before membership and counts; core-core direction is relative to either core', () => {
  const { project } = fixture();
  const p = project({ relationId: 'p', direction: 'incoming' });
  assert.deepEqual(p.nodes.map(n => [n.id, n.coreIds]), [['X',['B']]]);
  assert.deepEqual(p.counts, { all: 1, shared: 0, intersection: 0, exclusive: 1 });
  assert(p.edges.some(e => e.from === 'A' && e.to === 'B'));
  assert.equal(p.relations.length, 2);
  const outgoing = project({ relationId: 'p', direction: 'outgoing' });
  assert.deepEqual(outgoing.nodes.find(n => n.id === 'X').coreIds, ['A','C']);
  assert(outgoing.edges.every(e => ['A','B','C','D'].includes(e.from) && e.relationId === 'p'));
});

test('stable fair pagination has no duplicates or missing eligible satellites', () => {
  const { project } = fixture();
  const ids = [];
  const expected = project().nodes.map(n => n.id);
  for (let offset = 0; offset < expected.length; offset += 2) ids.push(...project({ offset, limit: 2 }).nodes.map(n => n.id));
  assert.deepEqual(ids, expected);
  assert.equal(new Set(ids).size, expected.length);
  assert.equal(project({ offset: 1000, limit: 2 }).page.offset, 6);
  // The strongest core does not consume all the top slots when another has unique nodes.
  const exclusive = project({ mode:'exclusive' }).nodes;
  assert.deepEqual(exclusive.map(n => n.coreIds[0]), ['A','B','C','D']);
  const zero = project({ mode:'shared', cores:['A'], offset: 5, limit:2 });
  assert.equal(zero.page.offset, 0);
  assert.equal(zero.page.total, 0);
  assert.deepEqual(zero.nodes, []);
});

test('inaccessible and nonexistent core/predicate identifiers return indistinguishable errors; malformed requests refuse', () => {
  const { project } = fixture();
  const getError = request => {
    try { project(request); assert.fail('expected failure'); }
    catch (error) { return [error.code,error.message,error.status]; }
  };
  assert.deepEqual(getError({ cores: ['hidden'] }), getError({ cores: ['unknown'] }));
  assert.deepEqual(getError({ relationId:'secret' }), getError({ relationId:'unknown' }));
  for (const bad of [
    { cores:[] }, { cores:['A','A'] }, { cores:['A','B','C','D','X'] },
    { cores:['A',null] }, { limit:33 }, { offset:-1 }, { direction:'both' }, { mode:'other' },
  ]) assert.equal(getError(bad)[0], 'INVALID_QUERY');
});

test('bounded witnesses retain exact assertion counts and explicit evidence truncation', () => {
  const { project, state } = fixture();
  for (let i=0;i<80;i++) {
    const a = { id:'w'+i, subject:'A', relation:'p', value:'X', sourceRefs:['source1'] };
    state.assertions.set(a.id,a);
    state.assertionsByEntity.get('A').push(a);
    state.assertionsByEntity.get('X').push(a);
  }
  const p = project();
  const e = p.edges.find(e => e.from==='A' && e.to==='X' && e.relationId==='p');
  assert.equal(e.assertionCount,81);
  assert.equal(e.assertionRefs.length,32);
  assert.equal(e.evidenceTruncated,true);
  assert.equal(p.counts.all,8);
});


test('membership contains every nonempty subset, including zero buckets, for one to four cores', () => {
  const { project } = fixture();
  for (const cores of [['A'], ['B','A'], ['D','B','A'], ['D','B','A','C']]) {
    const result = project({ cores, limit:32 });
    const expected = Array.from({length:(1 << cores.length)-1}, (_, i) => {
      const coreIds = cores.filter((_, j) => (i+1) & (1 << j));
      return { coreIds, count:result.nodes.filter(n => JSON.stringify(n.coreIds) === JSON.stringify(coreIds)).length };
    });
    assert.deepEqual(result.membership, expected);
    assert.equal(result.membership.reduce((n, b) => n + b.count, 0), result.counts.all);
    assert.equal(result.membership.filter(b => b.coreIds.length === 1).reduce((n,b) => n+b.count,0), result.counts.exclusive);
    assert.equal(result.membership.filter(b => b.coreIds.length >= 2).reduce((n,b) => n+b.count,0), result.counts.shared);
    assert.equal(result.membership.at(-1).count, result.counts.intersection);
    for (const bucket of expected) {
      const exact = project({ cores, exactCoreIds:[...bucket.coreIds].reverse(), mode:'exclusive', limit:1 });
      assert.deepEqual(exact.membership, result.membership);
      assert.deepEqual(exact.counts, result.counts);
      assert.equal(exact.page.total, bucket.count);
      assert(exact.nodes.every(n => JSON.stringify(n.coreIds) === JSON.stringify(bucket.coreIds)));
    }
  }
});

test('exact membership overrides mode and paginates only that bucket; filters and zero buckets remain exact', () => {
  const { project } = fixture();
  const all = project();
  const first = project({ exactCoreIds:['B','A'], mode:'intersection', limit:1 });
  const second = project({ exactCoreIds:['A','B'], mode:'exclusive', offset:1, limit:1 });
  assert.equal(first.page.total, 2);
  assert.equal(second.page.total, 2);
  assert.deepEqual(new Set([first.nodes[0].id, second.nodes[0].id]), new Set(['AB','AB-twin']));
  assert.deepEqual(first.membership, all.membership);
  assert.deepEqual(second.counts, all.counts);
  const zero = project({ exactCoreIds:['B','C'], mode:'all', offset:50, limit:1 });
  assert.deepEqual(zero.page, {offset:0,limit:1,total:0});
  assert.deepEqual(zero.nodes, []);
  assert(zero.edges.every(e => ['A','B','C','D'].includes(e.from) && ['A','B','C','D'].includes(e.to)));
  const filtered = project({ exactCoreIds:['B'], direction:'incoming', relationId:'p', mode:'shared' });
  assert.deepEqual(filtered.counts, {all:1,shared:0,intersection:0,exclusive:1});
  assert.deepEqual(filtered.nodes.map(n=>n.id), ['X']);
  assert.equal(filtered.membership.find(b=>b.coreIds.length===1 && b.coreIds[0]==='B').count, 1);
  assert.equal(filtered.membership.filter(b=>b.count>0).length, 1);
  assert.deepEqual(project({exactCoreIds:null,mode:'shared'}),project({mode:'shared'}));
  for (const exactCoreIds of [[],['A','A'],['hidden'],['A','unknown'],['A',null],'A',{},['A','B','C','D','X']])
    assert.throws(()=>project({exactCoreIds}),{code:'INVALID_QUERY', status:400});
});

function cachedProjection(fixture, cache, request = {}, state = fixture.state, engine = fixture.engine) {
  const scope = {...state, operations:0};
  const result = projectXKore(engine, scope, {
    context:engine.context('restricted'), cores:['A','B','C','D'], ...request,
  }, cache);
  return {result,operations:scope.operations};
}

test('cache hits reuse scan and ranking across pages and membership filters without polluting DTOs', () => {
  const data = fixture(), cache = createXKoreProjectionCache();
  const {state} = data;
  let reads=0;
  const get=state.assertionsByEntity.get.bind(state.assertionsByEntity);
  state.assertionsByEntity.get=(id)=>{reads++;return get(id);};
  const cold=cachedProjection(data,cache,{limit:1});
  assert.equal(reads,4);
  const warm=cachedProjection(data,cache,{limit:1,offset:1});
  assert.equal(reads,4, 'page navigation must not scan the authorized index again');
  assert(warm.operations<cold.operations);
  const shared=cachedProjection(data,cache,{mode:'shared',limit:1});
  const exact=cachedProjection(data,cache,{exactCoreIds:['A','B'],limit:1});
  assert.equal(reads,4, 'membership and mode filters reuse the same precomputed population');
  assert.deepEqual(shared.result,data.project({mode:'shared',limit:1}));
  assert.deepEqual(exact.result,data.project({exactCoreIds:['A','B'],limit:1}));
  const original=structuredClone(cold.result);
  cold.result.counts.all=0;
  cold.result.membership[0].coreIds.push('forged');
  cold.result.membership[0].count=99;
  cold.result.relations[0].label='forged';
  cold.result.nodes[0].coreIds.push('forged');
  cold.result.edges[0].assertionRefs.push('forged');
  assert.deepEqual(cachedProjection(data,cache,{limit:1}).result,original);
});

test('cache stays inside the exact Engine, scope snapshot, ReaderPolicy and access identity', () => {
  const data=fixture(), cache=createXKoreProjectionCache();
  const {engine,state}=data;
  let reads=0;
  const get=state.assertionsByEntity.get.bind(state.assertionsByEntity);
  state.assertionsByEntity.get=(id)=>{reads++;return get(id);};
  engine.accessRef='restricted-roles';
  const base=cachedProjection(data,cache).result;
  assert.equal(reads,4);
  assert(!JSON.stringify(base).includes('hidden'));
  cachedProjection(data,cache,{context:engine.context('another-policy')});
  assert.equal(reads,8,'policy ref is part of cache identity even if scope maps are the same');
  engine.accessRef='other-roles';
  cachedProjection(data,cache);
  assert.equal(reads,12,'access ref is part of cache identity');
  engine.accessRef='restricted-roles';
  // Identical context and index, different allowed-entity snapshot must miss.
  const wider={...state,entityIds:new Set([...state.entityIds,'hidden'])};
  const permitted=cachedProjection(data,cache,{},wider).result;
  assert(permitted.nodes.some(n=>n.id==='hidden'));
  assert.equal(reads,16);
  const restricted=cachedProjection(data,cache).result;
  assert(!JSON.stringify(restricted).includes('hidden'));
  assert.deepEqual(restricted,base);
  const otherEngine={...engine,entities:new Map(engine.entities)};
  otherEngine.entities.set('X',{label:'Other engine label'});
  const second=cachedProjection(data,cache,{},state,otherEngine).result;
  assert.equal(second.nodes.find(n=>n.id==='X').label,'Other engine label');
  assert.equal(cachedProjection(data,cache).result.nodes.find(n=>n.id==='X').label,'X');
});

test('cache LRU is bounded by entry count and aggregate logical weight', () => {
  const {engine,state}=fixture(), cache=createXKoreProjectionCache();
  for(let i=0;i<4;i++) cache.set(engine,state,String(i),{cacheWeight:1});
  assert(cache.get(engine,state,'0'));
  cache.set(engine,state,'4',{cacheWeight:1});
  assert(cache.get(engine,state,'0'));
  assert.equal(cache.get(engine,state,'1'),null);
  cache.set(engine,state,'large',{cacheWeight:400_000});
  cache.set(engine,state,'large2',{cacheWeight:200_000});
  assert.equal(cache.get(engine,state,'large'),null);
  assert(cache.get(engine,state,'large2'));
  cache.set(engine,state,'oversized',{cacheWeight:500_001});
  assert.equal(cache.get(engine,state,'oversized'),null);
});

test('bounded facet list remains exact about total and includes selected relation beyond its prefix', () => {
  const {engine,state}=fixture();
  for(let i=0;i<2049;i++){
    const relation='extra'+String(i).padStart(4,'0');
    engine.relations.set(relation,{valueKind:'entity',label:{fr:relation}});
    const a={id:'extra-assertion-'+i,subject:'A',value:'X',relation,sourceRefs:[]};
    state.assertions.set(a.id,a);
    state.assertionsByEntity.get('A').push(a);
    state.assertionsByEntity.get('X').push(a);
  }
  const cache=createXKoreProjectionCache();
  const result=cachedProjection({engine,state},cache,{cores:['A'],relationId:'extra2048'}).result;
  assert.equal(result.relationTotal,2051);
  assert(result.relationsTruncated);
  assert.equal(result.relations.length,2048);
  assert(result.relations.some(r=>r.id==='extra2048'));
  assert.deepEqual(result.counts,{all:1,shared:0,intersection:1,exclusive:1});
  assert.deepEqual(result.membership,[{coreIds:['A'],count:1}]);
  assert.deepEqual(result.edges.map(e=>e.relationId),['extra2048']);
  assert.throws(()=>cachedProjection({engine,state},cache,{cores:['A'],relationId:'nonexistent'}),{code:'INVALID_QUERY'});
  const dense=cachedProjection({engine,state},cache,{cores:['A'],edgeLimit:16}).result;
  assert(dense.edgePage.total>2049);
  assert.deepEqual(dense.edgePage,{offset:0,limit:16,total:dense.edgePage.total,returned:16});
  assert.equal(dense.relationTotal,2051);
  assert.equal(dense.counts.all,6);
});

test('relation facets obey a byte budget independently of the number of facets', () => {
  const {engine,state}=fixture();
  for(let i=0;i<30;i++){
    const relation='long'+i;
    engine.relations.set(relation,{valueKind:'entity',label:{fr:'é'.repeat(10_000)+i}});
    const a={id:'long-assertion-'+i,subject:'A',value:'X',relation,sourceRefs:[]};
    state.assertions.set(a.id,a);
    state.assertionsByEntity.get('A').push(a);
  }
  const p=cachedProjection({engine,state},createXKoreProjectionCache(),{cores:['A'],relationId:'long29'}).result;
  assert(p.relationsTruncated);
  assert.equal(p.relationTotal,32);
  assert(p.relations.some(r=>r.id==='long29'));
  assert(Buffer.byteLength(JSON.stringify(p.relations),'utf8')<250_000);
  assert.equal(p.edges[0].label.length,10_002);
});

test('dense direct core-core graph retains exact totals and paginates real edges', () => {
  const {engine,state}=fixture();
  for(let i=0;i<1025;i++){
    const relation='core'+i;
    engine.relations.set(relation,{valueKind:'entity',label:{fr:relation}});
    const a={id:'core-assertion-'+i,subject:'A',value:'B',relation,sourceRefs:[]};
    state.assertions.set(a.id,a);
    state.assertionsByEntity.get('A').push(a);
    state.assertionsByEntity.get('B').push(a);
  }
  const cache=createXKoreProjectionCache();
  const first=cachedProjection({engine,state},cache,{limit:1,edgeLimit:32}).result;
  assert(first.edgePage.total>1025);
  assert.equal(first.edgePage.returned,32);
  assert.equal(first.edges.length,32);
  const next=cachedProjection({engine,state},cache,{limit:1,edgeLimit:32,edgeOffset:first.edgePage.returned}).result;
  assert.equal(next.edgePage.total,first.edgePage.total);
  assert.equal(next.edgePage.offset,32);
  const keys=new Set(first.edges.map(e=>JSON.stringify([e.from,e.to,e.relationId])));
  assert(next.edges.every(e=>!keys.has(JSON.stringify([e.from,e.to,e.relationId]))));
  const result=cachedProjection({engine,state},cache,{relationId:'core1024',limit:1}).result;
  assert.equal(result.page.total,0);
  assert.equal(result.membership.reduce((n,b)=>n+b.count,0),0);
  assert.deepEqual(result.edges.map(e=>e.relationId),['core1024']);
});

test('dense one-satellite graph still exposes facets, exact groups and all paginated triplets', () => {
  const A='A', X='X', entities=new Map([A,X].map(id=>[id,{id,label:id}]));
  const relations=new Map(), assertions=new Map(), indexed=[];
  for(let i=0;i<513;i++){
    const relation='p'+String(i).padStart(3,'0');
    relations.set(relation,{valueKind:'entity',label:{fr:relation}});
    for(const [subject,value] of [[A,X],[X,A]]){
      const a={id:'a'+i+subject,subject,relation,value,sourceRefs:[]};
      assertions.set(a.id,a); indexed.push(a);
    }
  }
  const engine={entities,relations,sources:new Map(),context:r=>({datasetRef:'d',registryRef:'r',executionProfileRef:'e',readerPolicyRef:r}),tick(s){s.operations++;}};
  const state={entityIds:new Set(entities.keys()),assertions,assertionsByEntity:new Map([[A,indexed],[X,indexed]])};
  const cache=createXKoreProjectionCache(), query={context:engine.context('r'),cores:[A],limit:1};
  const get=(args={})=>projectXKore(engine,{...state,operations:0},{...query,...args},cache);
  const first=get();
  assert.deepEqual(first.edgePage,{offset:0,limit:256,total:1026,returned:256});
  assert.equal(first.relationTotal,513);
  assert.deepEqual(first.counts,{all:1,shared:0,intersection:1,exclusive:1});
  assert.deepEqual(first.membership,[{coreIds:[A],count:1}]);
  const delivered=[];
  let offset=0;
  while(offset<first.edgePage.total){
    const data=get({edgeOffset:offset,edgeLimit:101});
    assert.deepEqual(data.membership,first.membership);
    assert.deepEqual(data.relations,first.relations);
    assert.deepEqual(data.counts,first.counts);
    assert.deepEqual(data.page,first.page);
    assert.equal(data.edgePage.total,1026);
    assert.equal(data.edgePage.offset,offset);
    delivered.push(...data.edges);
    offset+=data.edgePage.returned;
  }
  assert.equal(delivered.length,1026);
  assert.equal(new Set(delivered.map(e=>JSON.stringify([e.from,e.to,e.relationId]))).size,1026);
  assert(delivered.every(e=>e.assertionCount===1&&e.assertionRefs.length===1&&assertions.has(e.assertionRefs[0])));
  assert.deepEqual(get({edgeOffset:99_999,edgeLimit:100}).edgePage,{offset:1000,limit:100,total:1026,returned:26});
  assert.equal(get({relationId:'p000'}).edgePage.total,2);
  for(const args of [{edgeOffset:-1},{edgeOffset:1.5},{edgeLimit:0},{edgeLimit:1025}])
    assert.throws(()=>get(args),{code:'INVALID_QUERY',status:400});
});

test('byte-short edge pages preserve exact edge total and resume at returned count',()=>{
  const {engine,state}=fixture();
  for(let i=0;i<24;i++){
    const relation='longedge'+i;
    engine.relations.set(relation,{valueKind:'entity',label:{fr:'é'.repeat(50_000)+i}});
    const a={id:'longedge-assertion-'+i,subject:'A',value:'X',relation,sourceRefs:[]};
    state.assertions.set(a.id,a);
    state.assertionsByEntity.get('A').push(a);
  }
  const cache=createXKoreProjectionCache(), query={cores:['A'],edgeLimit:32};
  const first=cachedProjection({engine,state},cache,query).result;
  assert.equal(first.edgePage.returned,first.edges.length);
  assert(first.edgePage.returned>0&&first.edgePage.returned<first.edgePage.total);
  assert(Buffer.byteLength(JSON.stringify(first),'utf8')<=2_000_000);
  let offset=0, keys=[];
  while(offset<first.edgePage.total){
    const result=cachedProjection({engine,state},cache,{...query,edgeOffset:offset}).result;
    assert(Buffer.byteLength(JSON.stringify(result),'utf8')<=2_000_000);
    assert.equal(result.edgePage.total,first.edgePage.total);
    assert.equal(result.edgePage.offset,offset);
    assert(result.edgePage.returned>0);
    keys.push(...result.edges.map(e=>JSON.stringify([e.from,e.to,e.relationId])));
    offset+=result.edgePage.returned;
  }
  assert.equal(keys.length,first.edgePage.total);
  assert.equal(new Set(keys).size,keys.length);
});

test('paged inspector only transforms requested assertions, returns exact count and scoped sources',()=>{
  let viewed=0;
  const entities=new Map([['A',{id:'A',label:'A'}],['hidden',{id:'hidden',label:'hidden'}]]);
  const sources=new Map([['s',{id:'s',title:'Visible'}]]);
  const list=Array.from({length:63},(_,i)=>({id:'a'+i,subject:'A',sourceRefs:i%2?[]:['s']}));
  const state={entityIds:new Set(['A']),assertionsByEntity:new Map([['A',list]]),assertions:new Map(list.map(a=>[a.id,a]))};
  const engine={entities,sources,tick(){},publicEntity:e=>({...e}),publicSource:s=>({...s}),
    viewAssertion(a,s){assert(s.assertions.has(a.id));viewed++;return {assertionRef:a.id,upstreamContractRef:'test',payload:{...a}};}};
  const first=projectXKoreEntity(engine,state,{id:'A'});
  assert.equal(viewed,24);
  assert.deepEqual(first.page,{offset:0,limit:24,total:63,returned:24});
  assert.deepEqual(first.sources,[{id:'s',title:'Visible'}]);
  const next=projectXKoreEntity(engine,state,{id:'A',offset:24,limit:24});
  assert.equal(viewed,48);
  assert.equal(next.assertions[0].assertionRef,'a24');
  const last=projectXKoreEntity(engine,state,{id:'A',offset:100,limit:24});
  assert.deepEqual(last.page,{offset:48,limit:24,total:63,returned:15});
  for(const id of ['hidden','nonexistent'])assert.throws(()=>projectXKoreEntity(engine,state,{id}),{code:'NOT_FOUND',status:404});
  assert.throws(()=>projectXKoreEntity(engine,state,{id:'A',limit:51}),{code:'INVALID_QUERY'});
});

test('paged inspector stops at byte cap without omitting sources for returned assertions',()=>{
  const entities=new Map([['A',{id:'A',label:'A'}]]), sources=new Map();
  const list=Array.from({length:30},(_,i)=>{
    const sid='s'+i;sources.set(sid,{id:sid,title:'é'.repeat(40_000)});
    return {id:'a'+i,subject:'A',sourceRefs:[sid]};
  });
  const state={entityIds:new Set(['A']),assertionsByEntity:new Map([['A',list]]),assertions:new Map(list.map(a=>[a.id,a]))};
  const engine={entities,sources,tick(){},publicEntity:e=>e,publicSource:s=>s,
    viewAssertion(a){return {assertionRef:a.id,upstreamContractRef:'test',payload:{...a}};}};
  const request={id:'A',limit:30};
  const first=projectXKoreEntity(engine,state,request);
  assert(first.page.returned>0&&first.page.returned<30);
  assert.equal(first.assertions.length,first.sources.length);
  const second=projectXKoreEntity(engine,state,{...request,offset:first.page.returned});
  assert.equal(second.page.total,30);
  assert(second.page.returned>0);
  assert.equal(second.assertions[0].assertionRef,'a'+first.page.returned);
  for(const result of [first,second]){
    assert(Buffer.byteLength(JSON.stringify(result),'utf8')<=2_000_000);
    assert.deepEqual(result.assertions.flatMap(a=>a.payload.sourceRefs),result.sources.map(s=>s.id));
  }
});
