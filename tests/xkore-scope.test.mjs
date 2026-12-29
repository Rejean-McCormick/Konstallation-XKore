import test from 'node:test';
import assert from 'node:assert/strict';
import { canExploreXKore, eligibleEntities, explorationScope, initialAnchors, revalidateAnchors, localeResumeAnchors } from '../src/lib/xkore/scope.mjs';

const boot = {
  capabilities:{xkore:true,packAdapter:'c1-v11'},
  registry:{relations:[{valueKind:'entity'}],entityTypes:['concept']},
  principal:{id:'owner',roles:['public'],scopes:['read']},
  context:{datasetRef:'d',readerPolicyRef:'r'},
  entities:['A','B','C','D'].map(id=>({id,label:id,type:'concept'})),
  c1:{source:{graph_sha256:'d1'},entrypoint:{id:'B'}},
};
test('graph eligibility is a capability, native non-graphs and paged MESH are excluded',()=>{
  assert(canExploreXKore(boot));
  assert.deepEqual(initialAnchors(boot,'concept'),{coreIds:['B'],activeCoreId:'B'});
  for (const blocked of [{...boot,currentNative:{}},{...boot,c1:{paged:true}},{...boot,capabilities:{xkore:false}},{...boot,registry:{relations:[]}}, {...boot,entities:[]}])
    assert(!canExploreXKore(blocked));
  assert(!canExploreXKore({...boot,capabilities:{xkore:true,packAdapter:'kristal-github-collection-v10'}}));
});
test('picker and retained positions share the same presentation gate',()=>{
  const restricted={...boot,capabilities:{xkore:true,packAdapter:'kristal-local-v10'},
    entities:[{id:'A',label:'A',type:'concept'},{id:'B',label:'B',type:'v9_state'}]};
  assert.deepEqual(eligibleEntities(restricted).map(x=>x.id),['A']);
  assert.deepEqual(revalidateAnchors(restricted,['B','A','lost','A'],'B'),{coreIds:['A'],activeCoreId:'A'});
  assert.deepEqual(localeResumeAnchors(boot,{id:'C',coreIds:['A','C','missing']}),{coreIds:['A','C'],activeCoreId:'C'});
});
test('scope key separates policy, graph, locale/dataset, roles and credentials',()=>{
  const key=explorationScope(boot,boot.context,'d:fr','one');
  for(const other of [
    explorationScope(boot,{...boot.context,readerPolicyRef:'other'},'d:fr','one'),
    explorationScope(boot,boot.context,'d:en','one'),
    explorationScope(boot,boot.context,'other:fr','one'),
    explorationScope({...boot,c1:{source:{graph_sha256:'d2'}}},boot.context,'d:fr','one'),
    explorationScope({...boot,principal:{...boot.principal,roles:['private']}},boot.context,'d:fr','one'),
    explorationScope(boot,boot.context,'d:fr','two'),
  ]) assert.notEqual(other,key);
});
