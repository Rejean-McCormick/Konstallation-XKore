import test from 'node:test';
import assert from 'node:assert/strict';
import { layoutXKore, routeXKoreLinks, splitXKoreLabel, XKORE_PALETTE } from '../src/lib/xkore/layout.mjs';

const core = (id, label = `Concept ${id}`) => ({ id, label });
const node = (id, coreIds, label = `Satellite ${id}`) => ({ id, coreIds, label });
const collide = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
const allCores = ['a', 'b', 'c', 'd'].map((id) => core(id));
const allSlots = { a: 0, b: 1, c: 2, d: 3 };
const anchor = ({ x, y, slot, color }) => ({ x, y, slot, color });
const edge = (from, to, relationId = 'rel') => ({
  from, to, relationId, label: relationId, assertionCount: 1, assertionRefs: ['assertion-' + relationId], sourceRefs: ['source'],
});

function verifyGeometry(layout, expectedCount) {
  assert.equal(layout.nodes.length, expectedCount);
  const points = [...layout.cores, ...layout.nodes];
  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    assert.ok(Number.isFinite(p.x) && Number.isFinite(p.y));
    assert.ok(p.bounds.left >= 0 && p.bounds.right <= layout.width, p.id + ' horizontal bounds');
    assert.ok(p.bounds.top >= 0 && p.bounds.bottom <= layout.height, p.id + ' vertical bounds');
    assert.ok(p.bounds.bottom >= p.y + p.lineY + (p.labelLines.length - 1) * p.lineHeight);
    for (let j = 0; j < i; j++) {
      assert.ok(!collide(p.bounds, points[j].bounds), p.id + ' overlaps ' + points[j].id);
      const a = p.bounds, b = points[j].bounds;
      assert.ok(Math.max(b.left - a.right, a.left - b.right, b.top - a.bottom, a.top - b.bottom) >= 6,
        p.id + ' has no routing gap beside ' + points[j].id);
    }
  }
}

test('core anchors form one centre, horizontal pair, triangle, and square in input order', () => {
  for (let n = 1; n <= 4; n++) {
    const { cores } = layoutXKore(allCores.slice(0, n), []);
    assert.deepEqual(cores.map((p) => p.color), XKORE_PALETTE.slice(0, n));
    assert.deepEqual(cores.map((p) => p.slot), Array.from({ length: n }, (_, i) => i));
    if (n === 1) assert.equal(cores[0].x, 500);
    if (n === 2) {
      assert.equal(cores[0].y, cores[1].y);
      assert.ok(cores[0].x < cores[1].x);
    }
    if (n === 3) {
      assert.equal(cores[1].y, cores[2].y);
      assert.ok(cores[0].y < cores[1].y);
      assert.equal(cores[0].x, (cores[1].x + cores[2].x) / 2);
    }
    if (n === 4) {
      assert.equal(cores[0].y, cores[1].y);
      assert.equal(cores[2].y, cores[3].y);
      assert.equal(cores[0].x, cores[2].x);
      assert.equal(cores[1].x, cores[3].x);
    }
  }
});

test('explicit slots preserve anchors and colours across adding, removing, reordering, and replacing cores', () => {
  const four = layoutXKore(allCores, [], { slots: allSlots });
  const expected = new Map(four.cores.map((p) => [p.id, anchor(p)]));
  for (const selection of [['a'], ['a', 'b'], ['a', 'b', 'c'], ['a', 'c', 'd'], ['d'], ['d', 'a', 'c', 'b']]) {
    const cores = selection.map((id) => core(id));
    const slots = Object.fromEntries(selection.map((id) => [id, allSlots[id]]));
    const layout = layoutXKore(cores, [], { slots });
    for (const p of layout.cores) assert.deepEqual(anchor(p), expected.get(p.id));
    assert.deepEqual(layout.cores.map((p) => p.slot), selection.map((id) => allSlots[id]).sort((a, b) => a - b));
    verifyGeometry(layout, 0);
  }
  const replaced = layoutXKore([core('d'), core('replacement'), core('a'), core('c')], [],
    { slots: { a: 0, replacement: 1, c: 2, d: 3 } });
  assert.deepEqual(anchor(replaced.cores.find((p) => p.id === 'replacement')), expected.get('b'));
  assert.deepEqual(anchor(replaced.cores.find((p) => p.id === 'c')), expected.get('c'));
});

test('dense pages can grow the viewBox without displacing explicit anchors', () => {
  const cores = allCores.map((p) => ({ ...p, label: '知識表現オントロジー国際関係言語学知識ネットワーク' }));
  const sparse = layoutXKore(cores, [], { slots: allSlots, width: 650, height: 425 });
  const dense = layoutXKore(cores, Array.from({ length: 32 }, (_, i) => node('n' + i, cores.map((c) => c.id),
    '知識表現オントロジー国際関係言語学知識ネットワーク' + i)), { slots: allSlots, width: 650, height: 425 });
  assert.ok(dense.width > sparse.width && dense.height > sparse.height, 'fixture requires expanded canvas');
  assert.deepEqual(dense.cores.map(anchor), sparse.cores.map(anchor));
  verifyGeometry(dense, 32);
});

test('explicit slots reject missing, duplicate, inherited, fractional and out-of-range assignments', () => {
  const cores = allCores.slice(0, 2);
  for (const slots of [{ a: 0 }, { a: 1, b: 1 }, { a: 0, b: 4 }, { a: 0, b: 0.5 }, Object.create({ a: 0, b: 1 })]) {
    assert.throws(() => layoutXKore(cores, [], { slots }), /explicit slot/);
  }
  assert.throws(() => layoutXKore(cores, [], { width: 1e10 }), /canvas/);
  const id = '__proto__';
  assert.equal(layoutXKore([core(id)], [], { slots: Object.fromEntries([[id, 2]]) }).cores[0].slot, 2);
});

test('shared satellite uses the shared area, exclusive satellites prefer outward regions', () => {
  const layout = layoutXKore(allCores.slice(0, 2), [
    node('s', ['a', 'b']),
    node('left', ['a']),
    node('right', ['b']),
  ]);
  const [a, b] = layout.cores;
  const p = new Map(layout.nodes.map((n) => [n.id, n]));
  assert.ok(Math.abs(p.get('s').x - (a.x + b.x) / 2) < 20);
  assert.ok(p.get('left').x < a.x);
  assert.ok(p.get('right').x > b.x);
  verifyGeometry(layout, 3);
});

test('four-core graph deduplicates nothing by label and is deterministic under node-order changes', () => {
  const input = Array.from({ length: 24 }, (_, i) => node('n' + i, [
    allCores[i % 4].id,
    ...(i % 3 === 0 ? [allCores[(i + 1) % 4].id] : []),
  ], i < 2 ? 'Same visible label' : 'Long, separate satellite ' + i));
  const sameInput = structuredClone(input);
  const a = layoutXKore(allCores, input);
  const b = layoutXKore(allCores, input.toReversed());
  assert.deepEqual(a, b);
  assert.deepEqual(input, sameInput, 'source data is read-only');
  assert.equal(a.nodes.filter((n) => n.label === 'Same visible label').length, 2);
  assert.deepEqual(new Set(a.nodes.map((n) => n.id)), new Set(input.map((n) => n.id)));
  for (const n of a.nodes) assert.deepEqual(new Set(n.coreIds), new Set(input.find((p) => p.id === n.id).coreIds));
  verifyGeometry(a, 24);
});

test('dense 32-satellite layouts with long multilingual labels never overlap or clip', () => {
  for (let count = 1; count <= 4; count++) {
    const cores = allCores.slice(0, count);
    const input = Array.from({ length: 32 }, (_, i) => node('n' + i,
      i % 2 === 0 ? cores.map((c) => c.id) : [cores[i % count].id],
      i % 2 ? 'WWWWWWWWWWWWWWWWWWW extrêmement long et complexe' : '知識表現オントロジー国際関係言語学知識ネットワーク' + i));
    const layout = layoutXKore(cores, input);
    assert.ok(layout.width >= 1000 && layout.height >= 620);
    verifyGeometry(layout, input.length);
  }
});

test('labels bounded to 2 lines with an ellipsis but full content survives in node data', () => {
  const label = 'Éléments de connaissance extrêmement complexes et interconnectés';
  const lines = splitXKoreLabel(label);
  assert.equal(lines.length, 2);
  assert.ok(lines.every((line) => Array.from(line).length <= 16));
  assert.ok(lines[1].endsWith('…'));
  assert.deepEqual(splitXKoreLabel('Une notion'), ['Une notion']);
  const { nodes: [satellite] } = layoutXKore([core('a')], [node('b', ['a'], label)]);
  assert.equal(satellite.label, label);
});

test('layout is strictly geometric and rejects dangling or duplicate identities and oversized pages', () => {
  assert.throws(() => layoutXKore([core('a')], [node('x', ['missing'])]), /existing core/);
  assert.throws(() => layoutXKore([core('a'), core('a')], []), /unique/);
  assert.throws(() => layoutXKore([core('a')], [node('a', ['a'])]), /unique/);
  assert.throws(() => layoutXKore([core('a')], Array.from({ length: 33 }, (_, i) => node('n' + i, ['a']))), /32/);
  assert.throws(() => layoutXKore([...allCores, core('e')], []), /four/);
  assert.deepEqual(layoutXKore([], []), { width: 1000, height: 620, cores: [], nodes: [] });
});

// Independent geometric assertion: split a segment at each rectangle border
// and inspect the open intervals. This catches any non-tangential intrusion.
function entersRect(a, b, r) {
  const cuts = [0, 1];
  for (const [start, end, low, high] of [[a.x, b.x, r.left, r.right], [a.y, b.y, r.top, r.bottom]]) {
    for (const border of [low, high]) {
      const t = (border - start) / (end - start);
      if (t > 0 && t < 1) cuts.push(t);
    }
  }
  cuts.sort((a, b) => a - b);
  for (let i = 1; i < cuts.length; i++) {
    const t = (cuts[i] + cuts[i - 1]) / 2;
    const x = a.x + (b.x - a.x) * t, y = a.y + (b.y - a.y) * t;
    if (x > r.left && x < r.right && y > r.top && y < r.bottom) return true;
  }
  return false;
}

function hitsThirdParty(layout, from, to, path) {
  return [...layout.cores, ...layout.nodes].some((p) =>
    p.id !== from && p.id !== to && path.slice(1).some((end, i) => entersRect(path[i], end, p.bounds)));
}

function sampleSvgPath(path) {
  const points = [];
  for (const segment of path.split(/ (?=[LQ] )/)) {
    const [command, ...coords] = segment.split(' ');
    const [x, y, endX, endY] = coords.map(Number);
    if (command !== 'Q') {
      points.push({ x, y });
      continue;
    }
    const start = points.at(-1);
    for (let step = 1; step <= 20; step++) {
      const t = step / 20, u = 1 - t;
      points.push({ x: u * u * start.x + 2 * u * t * x + t * t * endX,
        y: u * u * start.y + 2 * u * t * y + t * t * endY });
    }
  }
  return points;
}

test('route preserves directed predicates and routes an actual edge around a central satellite', () => {
  const layout = layoutXKore(allCores.slice(0, 2), [node('middle', ['a', 'b'])]);
  const original = [
    edge('a', 'b', 'z'), edge('a', 'b', 'a'), edge('b', 'a', 'reverse'),
    edge('missing', 'a'), edge('a', 'a'),
  ];
  const clone = structuredClone(original);
  const [a, b] = layout.cores;
  assert.ok(hitsThirdParty(layout, 'a', 'b', [a, b]), 'straight legacy link passes through middle node');
  const links = routeXKoreLinks(layout, original);
  assert.deepEqual(links, routeXKoreLinks(layout, original.toReversed()));
  assert.deepEqual(original, clone);
  assert.deepEqual(links.map((l) => [l.from, l.to]), [['a', 'b'], ['b', 'a']]);
  assert.deepEqual(links[0].predicates.map((p) => p.relationId), ['a', 'z']);
  assert.equal(links[0].label, 'a (1) · z (1)');
  for (const link of links) {
    assert.equal(link.blocked, false);
    assert.ok(link.points.length >= 3, 'route needs a detour');
    assert.ok(!hitsThirdParty(layout, link.from, link.to, link.points), 'avoids both marker and label footprint');
    assert.match(link.path, /^M -?\d/);
    const from = layout.cores.find((p) => p.id === link.from);
    const to = layout.cores.find((p) => p.id === link.to);
    const startGap = link.coincident ? 8 : 4;
    assert.ok(Math.abs(Math.hypot(link.points[0].x - from.x, link.points[0].y - from.y) - (from.r + startGap)) < 1e-6);
    const last = link.points.at(-1);
    assert.ok(Math.abs(Math.hypot(last.x - to.x, last.y - to.y) - (to.r + 8)) < 1e-6);
  }
});

test('opposite unoccluded directed links use different lanes', () => {
  const layout = layoutXKore(allCores.slice(0, 2), []);
  const [forward, backward] = routeXKoreLinks(layout, [edge('a', 'b'), edge('b', 'a')]);
  assert.equal(forward.blocked, false);
  assert.equal(backward.blocked, false);
  assert.ok(forward.points[1].y !== backward.points[1].y);
});

test('dense 128-link synthetic comparison: obstacle routing reduces third-party collisions compared with straight links', (t) => {
  const layout = layoutXKore(allCores, Array.from({ length: 32 }, (_, i) =>
    node('n' + i, allCores.map((c) => c.id), 'Satellite multilingue ' + i + ' 知識')), { slots: allSlots });
  const edges = layout.nodes.flatMap((p) => p.coreIds.map((id) => edge(id, p.id)));
  const pointMap = new Map([...layout.cores, ...layout.nodes].map((p) => [p.id, p]));
  const before = edges.filter(({ from, to }) => hitsThirdParty(layout, from, to, [pointMap.get(from), pointMap.get(to)])).length;
  const start = performance.now();
  const links = routeXKoreLinks(layout, edges);
  const elapsed = performance.now() - start;
  const after = links.filter(({ from, to, points }) => hitsThirdParty(layout, from, to, points)).length;
  t.diagnostic(`Synthetic only: ${edges.length} links, same fixed layout, straight ${before}/${edges.length} hit other footprints; routed ${after}/${edges.length}; ${elapsed.toFixed(1)} ms routing (not an SLA).`);
  assert.equal(links.length, edges.length);
  assert.ok(before > 0);
  assert.equal(after, 0);
  assert.ok(links.every((l) => !l.blocked), 'fixture has a clear route for every edge');
  assert.ok(links.some(({ path }) => path.includes(' Q ')), 'detours are visibly rounded');
  assert.ok(links.every(({ from, to, path }) => !hitsThirdParty(layout, from, to, sampleSvgPath(path))),
    'rendered curves avoid third-party footprints');
  assert.throws(() => routeXKoreLinks(layout, Array(1025).fill(edges[0])), /bounded/);
});

test('dense reciprocal detours use disjoint validated lanes or one explicitly shared double-arrow stroke', (t) => {
  const layout = layoutXKore(allCores, Array.from({ length: 32 }, (_, i) =>
    node('n' + i, allCores.map(c=>c.id), 'Satellite multilingue ' + i + ' 知識')), {slots:allSlots});
  const edges=layout.nodes.flatMap(n=>n.coreIds.flatMap(id=>[edge(id,n.id,'forward'),edge(n.id,id,'reverse')]));
  const start=performance.now();
  const links=routeXKoreLinks(layout,edges);
  const elapsed=performance.now()-start;
  const byKey=new Map(links.map(link=>[link.key,link]));
  assert.equal(links.length,256);
  assert.deepEqual(links,routeXKoreLinks(layout,edges.toReversed()));
  const coincident=links.filter(link=>link.sharedPrimary);
  assert.ok(coincident.length>0 && coincident.length<128,'fixture exercises both separated and shared tracks');
  for (const link of links) {
    const reverse=byKey.get(link.reverseKey);
    assert.ok(reverse);
    assert.equal(link.bidirectional,true);
    assert.equal(link.reverseLabel,reverse.label);
    assert.equal(link.coincident,reverse.coincident);
    assert.equal(link.blocked,false);
    assert.ok(!hitsThirdParty(layout,link.from,link.to,link.points),'lane avoids third-party footprint');
    assert.deepEqual(link.predicates,[edges.find(e=>e.from===link.from&&e.to===link.to)]);
    if (link.coincident) {
      assert.ok(link.sharedPrimary!==reverse.sharedPrimary);
      assert.deepEqual(link.points,[...reverse.points].reverse());
    } else {
      assert.ok(!link.sharedPrimary);
      assert.notDeepEqual(link.points.slice(1,-1),reverse.points.slice(1,-1).reverse());
    }
  }
  t.diagnostic(`128 reciprocal pairs: ${128-coincident.length} separate tracks, ${coincident.length} explicitly shared arrows; ${elapsed.toFixed(1)} ms routing (not an SLA).`);
});

test('an intentionally impossible synthetic layout keeps both blocked reciprocal directions for explicit fallback',()=>{
  const layout=layoutXKore(allCores.slice(0,2),[node('obstruction',['a','b'])]);
  // Invalid as a real layout: force an obstruction around the whole
  // canvas. The router must never silently erase either documented edge.
  layout.nodes[0].bounds={left:-100,right:layout.width+100,top:-100,bottom:layout.height+100};
  const edges=[edge('a','b','one'),edge('b','a','other')];
  const links=routeXKoreLinks(layout,edges);
  assert.equal(links.length,2);
  assert.equal(links.filter(l=>l.sharedPrimary).length,1);
  assert.ok(links.every(l=>l.bidirectional&&l.coincident&&l.blocked&&l.reverseLabel));
  assert.deepEqual(links.flatMap(l=>l.predicates),edges);
});
