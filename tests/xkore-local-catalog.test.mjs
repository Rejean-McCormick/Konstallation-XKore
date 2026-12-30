import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { loadLocalCatalog, listLocalCatalog, loadNeutralCatalog } from '../server/integrations/local-catalog.mjs';
import { canExploreXKore, initialAnchors } from '../src/lib/xkore/scope.mjs';
import { createXKoreSearch } from '../src/lib/xkore/search.mjs';

const TEST_DIR = path.dirname(fileURLToPath(import.meta.url));
const sha = filename => createHash('sha256').update(fs.readFileSync(filename)).digest('hex');
const save = (filename, value) => {
  fs.mkdirSync(path.dirname(filename), { recursive:true });
  fs.writeFileSync(filename, JSON.stringify(value));
};
const fresh = callback => {
  const tmp = fs.mkdtempSync(path.join(TEST_DIR, 'derived-catalog-test-'));
  try { return callback(tmp); }
  finally { fs.rmSync(tmp, {recursive:true,force:true}); }
};
const names = { manifest:'derived/manifest.json', nodes:'derived/nodes.json', edges:'derived/edges.json', state:'build/v9/state-snapshot.json' };
const candidateEvidence = {kind:'candidate_identity_observation',authority:'unqualified',identity_merge:false,external_id:'Q42'};

function workspace(root,id,{legacy=false}={}) {
  const dir = path.join(root,id), abs = p => path.join(dir,p), stateRef='urn:kristal:state:'+id;
  save(abs('kristal.workspace.json'),{format:'kristal.local-workspace/3.2.0',state_ref:stateRef,title:id});
  save(abs(names.state),{schema_version:'9.0',artifact_type:'kristal_state_snapshot',state_ref:stateRef,
    logical_commitment:{digest:'sha256:'+'a'.repeat(64)},members:[],references:[]});
  save(abs(names.nodes),[
    {id:'upstream:'+id,kind:'branch',label:'Branche '+id,navigationTarget:'federation'},
    {id:'source-occurrence:'+id,kind:'dossier',label:'Q42',aliases:['Candidat '+id]},
  ]);
  save(abs(names.edges),[
    {id:'candidate:'+id,from:'upstream:'+id,to:'source-occurrence:'+id,predicate:'external_candidate',evidence:candidateEvidence}
  ]);
  const manifest = {noncanonical:true,rebuildable:true,canonical_input_sha256:{[names.state]:sha(abs(names.state))},counts:{nodes:2,edges:1}};
  if(!legacy) {
    manifest.derived_output_sha256=Object.fromEntries([names.nodes,names.edges].map(f=>[f,sha(abs(f))]));
    manifest.navigation_semantics='reference_topology_and_candidate_links';
  }
  save(abs(names.manifest),manifest);
  const model={type:'node-edge-json/1',manifest:names.manifest,nodes:names.nodes,edges:names.edges,
    presentation:{preferredKind:'branch',featuredKinds:['branch'],predicateLabels:{external_candidate:'Correspondance candidate (non fusionnée)'}}};
  if(!legacy) model.manifestSha256=sha(abs(names.manifest));
  return {model,manifest,abs};
}
function boot(pack) {
  return {capabilities:{packAdapter:pack.integration.adapter,xkore:true},registry:pack.registry,entities:pack.entities};
}
test('eleven derived catalogue workspaces are selectable, keep identities, and offer XKore initial anchors', () => fresh(tmp => {
  const root=path.join(tmp,'catalogue'),config={directory:root,readModels:{}};
  const ids=['federation',...Array.from({length:10},(_,i)=>'branch-'+(i+1))];
  for(const id of ids) config.readModels[id]=workspace(root,id).model;
  const items=listLocalCatalog(config,tmp);
  assert.equal(items.length,11);
  assert.ok(items.every(x=>x.available));
  for(const id of ids) {
    const pack=loadLocalCatalog(config,tmp,id), b=boot(pack);
    assert.equal(pack.synthetic,false);
    assert.equal(pack.integration.checks.canonicalCommitmentVerified,false);
    assert.ok(canExploreXKore(b));
    const branch=pack.entities.find(e=>e.type==='branch'), dossier=pack.entities.find(e=>e.type==='dossier');
    assert.equal(pack.integration.navigationSemantics,'reference_topology_and_candidate_links');
    assert.equal(branch.navigationTarget,'federation');
    assert.equal(initialAnchors(b,'branch').activeCoreId,branch.id);
    assert.equal(dossier.upstreamRef,'source-occurrence:'+id);
    assert.ok(dossier.aliases.includes('Q42'));
    const edge=pack.assertions.find(a=>a.sourceEdgeId==='candidate:'+id);
    assert.deepEqual(edge.originalEvidence,candidateEvidence);
    assert.equal(edge.authority,'not_evaluated');
    assert.equal(edge.subject,branch.id);
    assert.equal(edge.value,dossier.id);
    const index=createXKoreSearch(pack.entities);
    assert.equal(index.search('Candidat '+id)[0].id,dossier.id);
  }
  assert.notEqual(loadLocalCatalog(config,tmp,ids[0]).entities.find(e=>e.type==='dossier').id,
    loadLocalCatalog(config,tmp,ids[1]).entities.find(e=>e.type==='dossier').id);
  assert.throws(()=>loadLocalCatalog(config,tmp,'unknown'),/non sélectionné|non autorisé/);
}));
test('exact derived bytes and manifest are verified; missing or foreign map entries are refused', () => fresh(tmp => {
  const root=path.join(tmp,'catalogue'), id='branch', {model,manifest,abs}=workspace(root,id);
  const config={directory:root,readModels:{[id]:model}}, load=()=>loadLocalCatalog(config,tmp,id);
  const before=fs.readFileSync(abs(names.nodes));
  assert.equal(load().integration.viewKind,'derived-node-edge-graph');
  fs.appendFileSync(abs(names.nodes),' ');
  assert.throws(load,/Empreinte de la ressource dérivée différente/);
  fs.writeFileSync(abs(names.nodes),before);
  fs.appendFileSync(abs(names.edges),' ');
  assert.throws(load,/Empreinte de la ressource dérivée différente/);
  fs.writeFileSync(abs(names.edges), fs.readFileSync(abs(names.edges)).subarray(0,-1));
  fs.appendFileSync(abs(names.manifest),' ');
  assert.throws(load,/Empreinte de la ressource dérivée différente/);
  delete model.manifestSha256;
  const map=manifest.derived_output_sha256;
  save(abs(names.manifest),{...manifest,derived_output_sha256:{[names.nodes]:map[names.nodes]}});
  assert.throws(load,/sortie dérivée invalides ou incomplètes/);
  save(abs(names.manifest),{...manifest,derived_output_sha256:{...map,'foreign.json':'b'.repeat(64)}});
  assert.throws(load,/sortie dérivée invalides ou incomplètes/);
  save(abs(names.manifest),manifest);
  fs.appendFileSync(abs(names.state),' ');
  assert.throws(load,/Entrées canoniques modifiées/);
}));
test('legacy local read model remains compatible and neutral startup uses app resources outside the private configuration', () => fresh(tmp => {
  const root=path.join(tmp,'legacy'),id='legacy', {model}=workspace(root,id,{legacy:true});
  const pack=loadLocalCatalog({directory:root,readModels:{[id]:model}},tmp,id);
  assert.equal(pack.integration.viewKind,'derived-node-edge-graph');
  assert.equal(pack.entities.find(e=>e.type==='branch').navigationTarget,undefined);
  assert.equal(loadNeutralCatalog(path.join(tmp,'private','config')).integration.adapter,'kristal-local-catalog-v10');
}));

test('private navigation targets are catalogue IDs, never resource paths', () => fresh(tmp => {
  const root=path.join(tmp,'catalogue'), id='branch', {model,manifest,abs}=workspace(root,id);
  const nodes=JSON.parse(fs.readFileSync(abs(names.nodes),'utf8'));
  nodes[0].navigationTarget='../private';
  save(abs(names.nodes),nodes);
  manifest.derived_output_sha256[names.nodes]=sha(abs(names.nodes));
  save(abs(names.manifest),manifest);
  model.manifestSha256=sha(abs(names.manifest));
  assert.throws(()=>loadLocalCatalog({directory:root,readModels:{[id]:model}},tmp,id),/Nœud de lecture invalide/);
  const shell=fs.readFileSync(new URL('../src/components/Explorer.svelte',import.meta.url),'utf8');
  assert.match(shell,/kristals\.some\(item=> item\.id===entityMap\[selected\]\.navigationTarget && item\.available\)/);
  assert.match(shell,/changeKristal\(entityMap\[selected\]\.navigationTarget\)/);
}));
