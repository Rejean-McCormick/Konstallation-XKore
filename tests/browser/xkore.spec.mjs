import { test, expect } from './fixtures.mjs';

const endpoint = '/api/xkore/constellation';
function projection(page, predicate) {
  return page.waitForResponse(response => {
    if (new URL(response.url()).pathname!==endpoint || response.request().method()!=='POST') return false;
    try { return predicate(response.request().postDataJSON()); } catch { return false; }
  });
}

test('@xkore native workspace supports four cores, exact membership and advanced tools', async ({page}) => {
  const legacy=[];
  page.on('request',req=>{
    if (['/api/query','/api/facets','/api/navigation/plan'].includes(new URL(req.url()).pathname)) legacy.push(req.url());
  });
  const initial=projection(page,body=>body.cores?.length===1);
  await page.goto('/?ui=fr');
  expect((await initial).status()).toBe(200);
  const workspace=page.getByTestId('xkore-workspace');
  await expect(workspace).toBeVisible();
  await expect(workspace.getByTestId('xkore-graph')).toBeVisible();
  await expect(workspace).toHaveAttribute('aria-busy','false');
  expect(legacy).toEqual([]);
  const graph=workspace.getByTestId('xkore-graph');
  const originalBox=await graph.getAttribute('viewBox');
  await workspace.getByTestId('xkore-zoom-in').click();
  await expect(graph).not.toHaveAttribute('viewBox',originalBox);
  await workspace.getByTestId('xkore-actual-size').click();
  await expect(workspace.getByTestId('xkore-edge-page')).toBeVisible();
  await expect(page.locator('#astrolabe')).toHaveCount(0);
  await expect(workspace.locator('[data-mode]')).toHaveCount(0);
  for (let count=2; count<=4; count++) {
    await workspace.getByTestId('xkore-add-core').click();
    const candidate=workspace.getByTestId('xkore-picker').locator('button[data-entity-id]').first();
    await expect(candidate).toBeVisible();
    const exactId=await candidate.getAttribute('data-entity-id');
    await workspace.getByTestId('xkore-core-search').fill(exactId);
    await expect(candidate).toHaveAttribute('data-entity-id',exactId);
    await expect(workspace.getByTestId('xkore-picker').locator('button[data-entity-id]')).toHaveCount(1);
    const next=projection(page,body=>body.cores?.length===count);
    await candidate.click();
    const result=await next;
    expect(result.status()).toBe(200);
    const data=await result.json();
    expect(data.cores).toHaveLength(count);
    expect(new Set(data.cores.map(core=>core.id)).size).toBe(count);
    await expect(workspace.getByTestId('xkore-core-chip')).toHaveCount(count);
    await expect(workspace.getByTestId('xkore-graph')).toBeVisible();
    await expect(workspace).toHaveAttribute('aria-busy','false');
  }
  await expect(workspace.getByTestId('xkore-add-core')).toHaveCount(0);
  for(const mode of ['shared','intersection','exclusive']){
    const next=projection(page,body=>body.mode===mode && body.cores?.length===4);
    await workspace.locator('[data-mode="'+mode+'"]').click();
    const res=await next; expect(res.status()).toBe(200);
    const data=await res.json();
    expect(data.page.total).toBe(data.counts[mode]);
    expect(data.nodes.every(n=>mode==='shared'?n.coreIds.length>=2:mode==='intersection'?n.coreIds.length===4:n.coreIds.length===1)).toBe(true);
    await expect(workspace.getByTestId('xkore-graph')).toBeVisible();
    await expect(workspace.locator('[data-mode="'+mode+'"]')).toHaveAttribute('aria-pressed','true');
  }
  expect(legacy).toEqual([]);
  await workspace.locator('.membership-filter summary').click();
  await expect(workspace.getByTestId('xkore-membership')).toHaveCount(15);
  const exact=projection(page,body=>Array.isArray(body.exactCoreIds)&&body.exactCoreIds.length===1);
  await workspace.getByTestId('xkore-membership').first().click();
  const er=await exact;
  expect(er.status()).toBe(200);
  const ed=await er.json(), chosen=er.request().postDataJSON().exactCoreIds;
  expect(ed.membership).toHaveLength(15);
  expect(ed.page.total).toBe(ed.membership.find(m=>JSON.stringify(m.coreIds)===JSON.stringify(chosen)).count);
  await expect(workspace).toHaveAttribute('aria-busy','false');
  const coreC=await workspace.locator('.slot-c [data-core-choice]').getAttribute('data-core-choice');
  const removal=projection(page,body=>body.cores?.length===3);
  await workspace.locator('.slot-b .remove-core').click();
  expect((await removal).status()).toBe(200);
  await expect(workspace.locator('.slot-c [data-core-choice]')).toHaveAttribute('data-core-choice',coreC);
  await expect(workspace.getByTestId('xkore-core-chip')).toHaveCount(3);
  await expect(workspace).toHaveAttribute('aria-busy','false');
  const proof=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/xkore/entity' && r.request().method()==='POST');
  await workspace.getByTestId('xkore-inspect').click();
  const proofResponse=await proof;
  expect(proofResponse.status()).toBe(200);
  expect(proofResponse.request().postDataJSON().limit).toBe(24);
  const proofData=await proofResponse.json();
  expect(proofData.page.returned).toBe(proofData.assertions.length);
  await expect(page.locator('.inspector')).toBeVisible();
  await expect(page.getByTestId('xkore-proof-page')).toBeVisible();
  await workspace.getByTestId('xkore-exit').click();
  await expect(workspace).toHaveCount(0);
  await expect(page.locator('.constellation-canvas')).toBeVisible();
  await expect(page.getByTestId('xkore-open')).toBeVisible();
  expect(legacy.length).toBeGreaterThan(0);
  const restored=projection(page,body=>body.cores?.length===3);
  await page.getByTestId('xkore-open').click();
  expect((await restored).status()).toBe(200);
  await expect(workspace.getByTestId('xkore-core-chip')).toHaveCount(3);
  await expect(workspace.locator('.slot-c [data-core-choice]')).toHaveAttribute('data-core-choice',coreC);
});

test('@xkore mobile defaults to matrix and can switch to graph', async ({page})=>{
  await page.setViewportSize({width:390,height:844});
  const ready=projection(page,body=>body.cores?.length===1);
  await page.goto('/?ui=fr');
  expect((await ready).status()).toBe(200);
  const workspace=page.getByTestId('xkore-workspace');
  await expect(workspace.getByTestId('xkore-node-list')).toBeVisible();
  await expect(workspace.getByTestId('xkore-graph')).toHaveCount(0);
  await workspace.getByRole('button',{name:'Graphe',exact:true}).click();
  await expect(workspace.getByTestId('xkore-graph')).toBeVisible();
  await expect(workspace.locator('g[role="button"][tabindex="0"]')).toHaveCount(1);
});
