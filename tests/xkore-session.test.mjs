import test from 'node:test';
import assert from 'node:assert/strict';
import { createXKoreSession, transitionXKoreSession as change, sessionCoreIds, sessionSlots, projectionRequest, projectionIdentity, mayPreview } from '../src/lib/xkore/session.mjs';

test('slot IDs are stable after deletion, re-use the gap, and replace only active slot', () => {
  let s = createXKoreSession(['a', 'b', 'c', 'd'], 'b');
  s = change(s, {type:'remove', id:'b'});
  assert.deepEqual(s.present.slots, ['a', null, 'c', 'd']);
  assert.equal(s.present.activeCoreId, 'c');
  assert.deepEqual(sessionSlots(s.present), {a:0,c:2,d:3});
  s = change(s, {type:'add', id:'e'});
  assert.deepEqual(s.present.slots, ['a','e','c','d']);
  s = change(s, {type:'replace', id:'f'});
  assert.deepEqual(s.present.slots, ['a','f','c','d']);
  assert.equal(s.present.activeCoreId, 'f');
  assert.strictEqual(change(s, {type:'add', id:'g'}), s);
});

test('history restores filters, page, view, zoom, selection and slots, but not results', () => {
  let s = createXKoreSession(['a','b'], 'a');
  for (const action of [{type:'direction',value:'incoming'},{type:'relation',value:'p'},{type:'exact',ids:['b','a']},{type:'limit',value:8},{type:'page',offset:16},{type:'view',value:'list'},{type:'zoom',value:1.5},{type:'select',id:'n'}]) s = change(s,action);
  const saved=s.present;
  assert.deepEqual(saved.exactCoreIds,['a','b']);
  assert.deepEqual(projectionRequest(saved,{scope:'real'}), {context:{scope:'real'},cores:['a','b'],mode:'all',direction:'incoming',relationId:'p',exactCoreIds:['a','b'],limit:8,offset:16,edgeOffset:0,edgeLimit:256});
  s=change(s,{type:'replace',id:'c'});
  assert.equal(s.present.exactCoreIds,null);
  assert.equal(s.present.offset,0);
  assert.equal(s.present.relationId,'');
  s=change(s,{type:'undo'});
  assert.deepEqual(s.present,saved);
  s=change(s,{type:'redo'});
  assert.deepEqual(sessionCoreIds(s.present),['c','b']);
  s=change(s,{type:'undo'}); s=change(s,{type:'mode',value:'shared'});
  assert.equal(s.future.length,0); assert.equal(s.present.exactCoreIds,null);
});

test('one core cannot retain comparison or exact-set filters',()=>{
  let s=createXKoreSession(['a','b'],'a');
  s=change(s,{type:'mode',value:'shared'});
  s=change(s,{type:'remove',id:'b'});
  assert.equal(s.present.mode,'all');
  assert.strictEqual(change(s,{type:'mode',value:'exclusive'}),s);
  assert.strictEqual(change(s,{type:'remove',id:'a'}),s);
});

test('restore requires matching authoritative bound core IDs and strips unknown history',()=>{
  let s=createXKoreSession(['a','b','c'],'b');
  s=change(s,{type:'remove',id:'c'});
  s=change(s,{type:'view',value:'list'});
  const initial={...s,present:{...s.present,authToken:'never',context:{secret:true},result:{proof:'never'}}};
  const restored=createXKoreSession(['a','b'],'b',initial,id=>['a','b'].includes(id));
  assert.equal(restored.present.view,'list'); assert.equal(restored.past.length,1);
  assert.ok(!JSON.stringify(restored).includes('never'));
  const rejected=createXKoreSession(['b'],'b',initial);
  assert.deepEqual(rejected.past,[]); assert.equal(rejected.present.view,'graph');
});

test('stale visual preview fails closed on changed core, scope, or authorization',()=>{
  const p=createXKoreSession(['a','b'],'a').present;
  const key=projectionIdentity('scope1',p), entry={identity:key};
  assert.equal(mayPreview(entry,key),true);
  assert.equal(mayPreview(entry,key,422,'BUDGET_EXCEEDED'),true);
  for (const status of [400,401,403,404,409,410,422,500]) assert.equal(mayPreview(entry,key,status),false);
  assert.equal(mayPreview(entry,projectionIdentity('scope2',p)),false);
  assert.equal(mayPreview(entry,projectionIdentity('scope1',createXKoreSession(['a','c'],'a').present)),false);
});

test('edge pages remain separate from exact neighbor pages and reset on population changes',()=>{
  let s=createXKoreSession(['a','b'],'a');
  s=change(s,{type:'page',offset:24});
  s=change(s,{type:'edgePage',offset:256});
  assert.equal(s.present.offset,24);
  assert.equal(projectionRequest(s.present,{}).edgeOffset,256);
  s=change(s,{type:'select',id:'b'});
  assert.equal(s.present.edgeOffset,256);
  s=change(s,{type:'zoom',value:3.2});
  assert.equal(s.present.zoom,3.2);
  assert.equal(s.present.edgeOffset,256);
  s=change(s,{type:'exact',ids:['a']});
  assert.equal(s.present.edgeOffset,0);
  assert.equal(s.present.offset,0);
  s=change(s,{type:'undo'});
  assert.equal(s.present.edgeOffset,256);
  assert.equal(s.present.offset,24);
});
