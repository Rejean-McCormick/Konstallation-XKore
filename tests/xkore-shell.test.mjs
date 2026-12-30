import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const read = name => fs.readFileSync(new URL('../'+name,import.meta.url),'utf8');
test('XKore has a standalone identity with a separate app identity and local port',()=>{
 const pkg=JSON.parse(read('package.json'));
 assert.equal(pkg.name,'konstallation-xkore');
 assert.match(pkg.version,/alpha/);
 assert.equal(pkg.private,true);
 assert.match(read('src/pages/index.astro'),/Konstallation XKore/);
 assert.ok(read('Konstallation-XKore.cmd').includes('node.exe'));
 assert.ok(read('Konstallation-XKore.cmd').includes('start-xkore-local.mjs'));
 assert.doesNotMatch(read('Konstallation-XKore.cmd'),/pwsh|powershell|ExecutionPolicy|Unblock-File/i);
 assert.ok(read('scripts/start-xkore-local.mjs').includes('/api/xkore/constellation'));
 assert.ok(read('scripts/start-xkore-local.mjs').includes('/api/xkore/entity'));
 assert.ok(read('scripts/DEMARRER-LECTURE-LOCALE.ps1').includes('/api/xkore/constellation'));
 assert.ok(read('scripts/DEMARRER-LECTURE-LOCALE.ps1').includes('/api/xkore/entity'));
 assert.match(read('server/config.mjs'),/env.PORT \|\| 4331/);
 assert.match(read('server/index.mjs'),/case '\/api\/constellation': return send\(requestEngine.constellation/);
 assert.match(read('server/index.mjs'),/case '\/api\/xkore\/constellation':/);
 assert.match(read('scripts/DEMARRER-LECTURE-LOCALE.ps1'),/\/api\/xkore\/constellation/);
 assert.match(read('scripts/DEMARRER-LECTURE-LOCALE.ps1'),/\/api\/xkore\/entity/);
});
test('scope-aware shell preserves native and MESH routes and the classic constellation',()=>{
 const src=read('src/components/Explorer.svelte');
 assert.match(src,/startXKoreFromBoot\(nextBoot,entityType\)/);
 assert.match(src,/canExploreXKore\(boot\)/);
 assert.match(src,/if\(xkoreOpen \|\| boot\?\.c1\?\.paged \|\| boot\?\.currentNative\)/);
 assert.match(src,/!selectionRequired && !boot\?\.currentNative && !xkoreOpen\) await run\(\)/);
 assert.match(src,/\{#if !xkoreOpen && !technicalView && !switchingKristal\}\{#key routedKristal\}<Astrolabe/);
 assert.match(src,/<CurrentNativeView/);
 assert.match(src,/meshPaged=\{true\}/);
 assert.match(src,/<ConstellationView/);
 assert.match(src,/<XKoreView/);
 assert.match(src,/\{#key xkoreScopeKey\}/);
 assert.match(src,/bind:coreIds=\{xkoreCoreIds\}/);
 assert.match(src,/bind:activeCoreId=\{xkoreActiveCoreId\}/);
 assert.match(src,/onExit=\{exitXKore\}/);
 assert.match(src,/onSession=\{rememberXKoreSession\}/);
 assert.match(src,/onSelect=\{onXKoreSelect\}/);
 assert.match(src,/get\('xkore'\) === '0'/);
});

test('root launcher accepts only local XKore startup arguments', async()=>{
  const {parseLaunchArgs}=await import('../scripts/start-xkore-local.mjs');
  assert.equal(parseLaunchArgs([]).locale,'fr');
  const options=parseLaunchArgs(['--locale','en','--no-open']);
  assert.equal(options.locale,'en');
  assert.equal(options.noOpen,true);
  assert.equal(parseLaunchArgs(['-Locale','de','-NoOpen']).locale,'de');
  assert.throws(()=>parseLaunchArgs(['--locale','en&bad']));
  assert.throws(()=>parseLaunchArgs(['--port','0']));
});

test('root launcher locks local reader environment and does not import previous credentials',async()=>{
  const {buildChildEnv}=await import('../scripts/start-xkore-local.mjs');
  const env=buildChildEnv({
    PATH:'example',HOST:'0.0.0.0',PORT:'88',
    KONSTELLATION_V11_CONFIG:'old',KONSTELLATION_BACKEND_CONFIG:'old',
    KONSTELLATION_AUTH_TOKENS:'old',KONSTELLATION_DEV_ORIGIN:'old',
    KONSTELLATION_CURRENT_LIGHT:'old',KONSTELLATION_PUBLIC_READONLY:'true'
  },{manifestPath:'synthetic-manifest.json',sha256:'sha256:synthetic'});
  assert.equal(env.HOST,'127.0.0.1');
  assert.equal(env.PORT,'4331');
  assert.equal(env.KONSTELLATION_DEPLOYMENT_PROFILE,'local');
  assert.equal(env.KONSTELLATION_CURRENT_CONFIG,'synthetic-manifest.json');
  assert.equal(env.KONSTELLATION_CURRENT_SHA,'sha256:synthetic');
  assert.equal(env.KONSTELLATION_PUBLIC_READONLY,'false');
  assert.equal(env.KONSTELLATION_AUTH_TOKENS,undefined);
  assert.equal(env.KONSTELLATION_V11_CONFIG,undefined);
  assert.equal(env.KONSTELLATION_BACKEND_CONFIG,undefined);
  assert.equal(env.KONSTELLATION_DEV_ORIGIN,undefined);
  assert.equal(env.KONSTELLATION_CURRENT_LIGHT,undefined);
});

test('root launcher verifies selected manifest and audit seals before launching anything',async()=>{
  const {prepareSelection}=await import('../scripts/start-xkore-local.mjs');
  const {createHash}=await import('node:crypto');
  const {fileURLToPath}=await import('node:url');
  const path=await import('node:path');
  const sandbox=fs.mkdtempSync(path.join(path.dirname(fileURLToPath(import.meta.url)),'xkore-launch-test-'));
  const app=path.join(sandbox,'app'), localAppData=path.join(sandbox,'local');
  const owner=path.join(sandbox,'owner');
  const write=(file,value)=>{fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,value);};
  const hash=value=>'sha256:'+createHash('sha256').update(value).digest('hex');
  const manifest=path.join(owner,'MANIFEST.json'), audit=path.join(owner,'AUDIT.json');
  const selection=path.join(localAppData,'Konstellation','current-native','SELECTED.json');
  const manifestText=JSON.stringify({format:'konstellation.current-native/1',publication_authorized:false});
  const digest=hash(manifestText);
  const auditText=JSON.stringify({scopes:762,manifest_sha256:digest,publication_authorized:false});
  const config=JSON.stringify({format:'konstellation.current-selection/1',publication_authorized:false,manifest,sha256:digest,audit_sha256:hash(auditText)});
  try {
    write(path.join(app,'dist','index.html'),'synthetic');
    write(path.join(localAppData,'Programs','Python','Launcher','py.exe'),'not executable: synthetic fixture');
    write(manifest,manifestText);write(audit,auditText);write(selection,'\uFEFF'+config);
    assert.equal(prepareSelection({root:app,localAppData}).sha256,digest);
    write(audit,auditText+' ');
    assert.throws(()=>prepareSelection({root:app,localAppData}),/Audit seal mismatch/);
    write(audit,auditText);write(manifest,manifestText+' ');
    assert.throws(()=>prepareSelection({root:app,localAppData}),/Current manifest changed/);
    write(manifest,manifestText);
    write(selection,JSON.stringify({...JSON.parse(config),publication_authorized:true}));
    assert.throws(()=>prepareSelection({root:app,localAppData}),/Invalid selected generation/);
  } finally {fs.rmSync(sandbox,{recursive:true,force:true});}
});

test('launcher rejects invalid scope and partial synthetic smoke results',async()=>{
 const {validateCatalog,validateProjection,validateProof,selectSmokeCores}=await import('../scripts/start-xkore-local.mjs');
 const items=[...Array.from({length:77},()=>({kind:'graph'})),...Array.from({length:50},()=>({kind:'native'}))];
 validateCatalog({currentFederation:true,publication_authorized:false,items},'fr');
 assert.throws(()=>validateCatalog({currentFederation:true,publication_authorized:true,items},'fr'),/catalog refused/);
 const cores=['a','b','c','d'];
 const graph={capabilities:{xkore:true},context:{synthetic:true},c1:{entrypoint:{id:'d'}},entities:cores.map(id=>({id}))};
 assert.deepEqual(selectSmokeCores(graph),['d','a','b','c']);
 assert.throws(()=>selectSmokeCores({...graph,entities:[]}),/four authorized cores/);
 const projection={schemaVersion:'xkore/1',cores,membership:Array.from({length:15},()=>({count:0})),edgePage:{returned:0},page:{total:0},counts:{all:0},edges:[]};
 validateProjection(projection);
 assert.throws(()=>validateProjection({...projection,membership:[]}),/projection smoke failed/);
 validateProof({page:{returned:1},assertions:[{}]});
 assert.throws(()=>validateProof({page:{returned:2},assertions:[{},{}]}),/proof smoke failed/);
});
