import test from 'node:test';
import assert from 'node:assert/strict';
import { Engine } from '../server/engine.mjs';
import { createServer, loadLenses } from '../server/index.mjs';
import { loadConfig } from '../server/config.mjs';

const policies = [
  {id:'documented',statuses:['sourced']},
  {id:'research',statuses:['*']},
].map(p => ({...p,label:p.id,description:p.id,profile:'konstellation.normalized-reader.v1',showLabels:true,
  certainties:['*'],validationStatuses:['*'],validatedAs:['*'],authorities:['*'],requireSources:false}));

function fixture() {
  const relation = id => ({id,label:{fr:id,en:id},domain:['node'],range:'node',valueKind:'entity',operators:['exists','missing_in_view','in','none_of']});
  const assertion = (id,subject,rel,value,extra={}) => ({id,subject,relation:rel,value,status:'sourced',
    certainty:'known',validationStatus:'reviewed',validatedAs:'claim',authority:'authority:test',scope:{domain:'test'},sourceRefs:[],...extra});
  return {
    schemaVersion:'0.3',title:'XKore synthetic',description:'XKore access regression',synthetic:true,
    registry:{schemaVersion:'0.2',registryRef:'xkore-synthetic',entityTypes:['node'],relations:['p','q','r'].map(relation)},
    entities:['A','B','X','ownerOnly','hiddenReview','restrictedSourceOnly'].map(id=>({id,label:id,type:'node'})),
    sources:[{id:'source1',title:'Public source'},{id:'sourcePrivate',title:'Restricted source',roles:['private']}],
    assertions:[
      assertion('a1','A','p','X',{sourceRefs:['source1']}),
      assertion('a2','X','p','B'),
      assertion('a3','A','r','ownerOnly',{roles:['private']}),
      assertion('a4','A','q','hiddenReview',{status:'disputed'}),
      assertion('a5','A','r','restrictedSourceOnly',{sourceRefs:['sourcePrivate']}),
    ],
    policies,
  };
}

test('XKore Engine integration applies the same role, source, policy and dataset identity gates as entity/evidence', () => {
  const engine = new Engine(fixture(),{roles:['public']});
  const context = engine.context();
  const result = engine.xkoreConstellation({context,cores:['A','B'],mode:'intersection'});
  assert.deepEqual(result.nodes.map(n=>n.id),['X']);
  assert.deepEqual(result.counts,{all:1,shared:1,intersection:1,exclusive:0});
  assert.deepEqual(result.membership,[
    {coreIds:['A'],count:0},{coreIds:['B'],count:0},{coreIds:['A','B'],count:1},
  ]);
  assert.equal(result.relationTotal,1);
  assert.deepEqual(result.edgePage,{offset:0,limit:256,total:2,returned:2});
  const edgeOne=engine.xkoreConstellation({context,cores:['A','B'],edgeLimit:1});
  const edgeTwo=engine.xkoreConstellation({context,cores:['A','B'],edgeOffset:1,edgeLimit:1});
  assert.deepEqual([...edgeOne.edges,...edgeTwo.edges],result.edges);
  assert.deepEqual(edgeTwo.counts,result.counts);
  assert.throws(()=>engine.xkoreConstellation({context,cores:['A','B'],edgeLimit:1025}),{code:'INVALID_QUERY'});
  assert.equal(result.relationsTruncated,false);
  const exact=engine.xkoreConstellation({context,cores:['A','B'],exactCoreIds:['B','A'],mode:'exclusive'});
  assert.deepEqual(exact,result);
  assert.deepEqual(engine.xkoreConstellation({context,cores:['A','B'],exactCoreIds:['B']}).nodes,[]);
  assert.throws(()=>engine.xkoreConstellation({context,cores:['A','B'],exactCoreIds:['X']}),{code:'INVALID_QUERY'});
  assert.deepEqual(result.relations.map(r=>r.id),['p']);
  assert(!JSON.stringify(result).includes('ownerOnly'));
  assert(!JSON.stringify(result).includes('hiddenReview'));
  assert(!JSON.stringify(result).includes('restrictedSourceOnly'));
  assert.deepEqual(engine.evidence(result.edges.flatMap(e=>e.assertionRefs),context).map(a=>a.assertionRef).sort(),['a1','a2']);
  assert.throws(()=>engine.evidence(['a3'],context), {code:'NOT_FOUND'});
  assert.throws(()=>engine.xkoreConstellation({context:{...context,datasetRef:'other'},cores:['A']}),{code:'CONTEXT_UNAVAILABLE'});
  assert.throws(()=>engine.xkoreConstellation({context,cores:['ownerOnly']}),{code:'NOT_FOUND'});
  assert.throws(()=>engine.xkoreConstellation({context,cores:['missing']}),{code:'NOT_FOUND'});
  const researchRef=[...engine.policies].find(([,p])=>p.id==='research')[0];
  const research=engine.xkoreConstellation({context:engine.context(researchRef),cores:['A','B']});
  assert.deepEqual(new Set(research.nodes.map(n=>n.id)),new Set(['X','hiddenReview']));
  assert.deepEqual(research.membership,[
    {coreIds:['A'],count:1},{coreIds:['B'],count:0},{coreIds:['A','B'],count:1},
  ]);
  assert.deepEqual(engine.xkoreConstellation({context,cores:['A','B'],mode:'intersection'}),result,
    'revisiting a restricted policy after a wider policy must never reveal additional identities or counts');
  const owner=new Engine(fixture(),{roles:['public','private']});
  assert.deepEqual(new Set(owner.xkoreConstellation({context:owner.context(),cores:['A','B']}).nodes.map(n=>n.id)),new Set(['X','ownerOnly','restrictedSourceOnly']));
});

test('HTTP endpoint uses established read authorization / origin checks and leaves mono-core v0.1 operational', async t => {
  const engine=new Engine(fixture(),{roles:['public']});
  const config=loadConfig({});
  const lenses=loadLenses(engine,false);
  const server=createServer({engine,lenses,config});
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  const url='http://127.0.0.1:'+server.address().port;
  const post=(route,body,headers={})=>fetch(url+route,{method:'POST',headers:{'Content-Type':'application/json',...headers},body:JSON.stringify(body)});
  const context=engine.context(),request={context,cores:['A','B']};
  const bootResponse=await fetch(url+'/api/bootstrap');
  assert.equal(bootResponse.status,200);
  assert.equal((await bootResponse.json()).capabilities.xkore,true);
  assert.equal((await (await fetch(url+'/api/capabilities')).json()).xkore,true);
  const response=await post('/api/xkore/constellation',request);
  assert.equal(response.status,200);
  const result=await response.json();
  assert.equal(result.schemaVersion,'xkore/1');
  assert.equal(result.membership.length,3);
  assert.equal(result.edgePage.total,2);
  const edgeSecond=await post('/api/xkore/constellation',{...request,edgeLimit:1,edgeOffset:1});
  assert.equal(edgeSecond.status,200);
  assert.deepEqual((await edgeSecond.json()).edgePage,{offset:1,limit:1,total:2,returned:1});
  assert.equal((await post('/api/xkore/constellation',{...request,edgeOffset:-1})).status,400);
  const exact=await post('/api/xkore/constellation',{...request,exactCoreIds:['B','A'],mode:'exclusive'});
  assert.equal(exact.status,200);
  assert.equal((await exact.json()).page.total,1);
  const empty=await post('/api/xkore/constellation',{...request,exactCoreIds:['A']});
  assert.equal(empty.status,200);
  assert.equal((await empty.json()).page.total,0);
  assert.equal((await post('/api/xkore/constellation',{...request,exactCoreIds:['X']})).status,400);
  assert.equal((await post('/api/xkore/constellation',{...request,exactCoreIds:[]})).status,400);
  assert.equal((await post('/api/xkore/constellation',{context,cores:['A','A']})).status,400);
  assert.equal((await post('/api/xkore/constellation',{context,cores:['ownerOnly']})).status,404);
  assert.equal((await post('/api/xkore/constellation',request,{Origin:'https://untrusted.example'})).status,403);
  assert.equal((await post('/api/xkore/constellation',request,{'Content-Type':'text/plain'})).status,415);
  const detail=await post('/api/xkore/entity',{context,id:'X',limit:1});
  assert.equal(detail.status,200);
  const page=await detail.json();
  assert.deepEqual(page.page,{offset:0,limit:1,total:2,returned:1});
  assert.equal(page.assertions.length,1);
  assert.deepEqual(page.sources.map(s=>s.id),['source1']);
  const detailNext=await post('/api/xkore/entity',{context,id:'X',offset:page.page.returned,limit:1});
  assert.equal(detailNext.status,200);
  const pageNext=await detailNext.json();
  assert.deepEqual(pageNext.page,{offset:1,limit:1,total:2,returned:1});
  assert(!pageNext.assertions.some(a=>a.assertionRef===page.assertions[0].assertionRef));
  assert.deepEqual(pageNext.sources,[]);
  const legacyDetail=await post('/api/entity',{context,id:'X'});
  assert.equal(legacyDetail.status,200);
  const legacy=await legacyDetail.json();
  assert.deepEqual(legacy.assertions,[...page.assertions,...pageNext.assertions]);
  assert(!('page' in legacy));
  assert.equal((await post('/api/xkore/entity',{context,id:'ownerOnly'})).status,404);
  assert.equal((await post('/api/xkore/entity',{context:{...context,datasetRef:'not-current'},id:'X'})).status,409);
  assert.equal((await post('/api/xkore/entity',{context,id:'X',limit:51})).status,400);
  assert.equal((await post('/api/xkore/entity',{context,id:'X',offset:-1})).status,400);
  assert.equal((await post('/api/xkore/entity',{context,id:'X'},{Origin:'https://untrusted.example'})).status,403);
  const mono=await post('/api/constellation',{context,focus:{kind:'entity',id:'A'},lensRef:lenses[0].id,limit:8});
  assert.equal(mono.status,200);
  assert.equal((await mono.json()).schemaVersion,'0.1');
  const metrics=await (await fetch(url+'/api/metrics')).json();
  for(const name of ['xkore_projection_duration_ms','xkore_request_duration_ms','xkore_page_nodes','xkore_page_total'])
    assert(metrics.timings.some(metric=>metric.name===name && metric.count>0));
  assert(metrics.counters.some(metric=>metric.name==='xkore_errors_total' && metric.labels.code==='INVALID_QUERY'));
  for(const metric of [...metrics.timings,...metrics.counters].filter(metric=>metric.name.startsWith('xkore_')))
    assert(Object.keys(metric.labels).every(label=>['result','status','code'].includes(label)));

});


test('XKore bootstrap capability requires a distinct-endpoint policy-visible graph', async t=>{
  const pack=fixture();
  // The documented policy has only a self edge; the wider research policy
  // admits a distinct-endpoint assertion. Visible entity relations alone do
  // not advertise a projectable graph.
  pack.assertions=[
    {...pack.assertions[0],value:'A'},
    {...pack.assertions[3],subject:'A',value:'X'},
  ];
  const engine=new Engine(pack,{roles:['public']});
  const config=loadConfig({});
  const server=createServer({engine,lenses:loadLenses(engine,false),config});
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  const url='http://127.0.0.1:'+server.address().port;
  const boot=await(await fetch(url+'/api/bootstrap')).json();
  assert.equal(boot.capabilities.xkore,false);
  const researchRef=[...engine.policies].find(([,p])=>p.id==='research')[0];
  const research=await(await fetch(url+'/api/bootstrap?readerPolicyRef='+encodeURIComponent(researchRef))).json();
  assert.equal(research.capabilities.xkore,true);
});

test('paged XKore inspector preserves scope across ReaderPolicy and role changes',()=>{
  const engine=new Engine(fixture(),{roles:['public']});
  const documented=engine.context();
  const first=engine.xkoreEntity({context:documented,id:'A'});
  assert.deepEqual(first.page,{offset:0,limit:24,total:1,returned:1});
  assert.deepEqual(first.assertions.map(a=>a.assertionRef),['a1']);
  const researchRef=[...engine.policies].find(([,p])=>p.id==='research')[0];
  const research=engine.xkoreEntity({context:engine.context(researchRef),id:'A'});
  assert.equal(research.page.total,2);
  assert.deepEqual(research.assertions.map(a=>a.assertionRef).sort(),['a1','a4']);
  assert.deepEqual(engine.xkoreEntity({context:documented,id:'A'}),first);
  assert(!JSON.stringify(research).includes('sourcePrivate'));
  assert.throws(()=>engine.xkoreEntity({context:documented,id:'ownerOnly'}),{code:'NOT_FOUND'});
  assert.throws(()=>engine.xkoreEntity({context:documented,id:'restrictedSourceOnly'}),{code:'NOT_FOUND'});
  const owner=new Engine(fixture(),{roles:['public','private']});
  let offset=0, refs=[], sourceIds=new Set();
  while(true){
    const result=owner.xkoreEntity({context:owner.context(),id:'A',limit:1,offset});
    assert.equal(result.page.total,3);
    refs.push(...result.assertions.map(a=>a.assertionRef));
    result.sources.forEach(source=>sourceIds.add(source.id));
    offset+=result.page.returned;
    if(offset>=result.page.total)break;
  }
  assert.deepEqual(refs.sort(),['a1','a3','a5']);
  assert.deepEqual(sourceIds,new Set(['source1','sourcePrivate']));
});
