/**
 * A bounded, deterministic layout for Konstallation XKore.
 *
 * Canonical identity and membership are supplied by the reader. This module
 * changes only coordinates and presentation: it never infers relationships
 * from geometric proximity.
 */
export const XKORE_PALETTE = Object.freeze(['#4F8EF7', '#A78BFA', '#14947D', '#CE7827']);
const MAX_CORES = 4;
const MAX_NODES = 32;
const MAX_EDGES = 1024;
const MAX_LABEL = 16;
const LINE_HEIGHT = 14;
const NODE_GAP = 6;
const ROUTE_CLEARANCE = 2;
const VIEW_MARGIN = 9;
const LIMIT_VIEWPORT = 4096;
const SLOT_ANCHORS = Object.freeze([[0.30, 0.28], [0.70, 0.28], [0.30, 0.66], [0.70, 0.66]]);
const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const mean = (values) => values.reduce((sum, n) => sum + n, 0) / values.length;
const dist2 = (a, b) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2;

const chars = (value) => Array.from(String(value).normalize('NFC'));

/** Two bounded visual lines. The node's original label is retained in full. */
export function splitXKoreLabel(label, max = MAX_LABEL) {
  if (!Number.isSafeInteger(max) || max < 2) throw new Error('Invalid XKore label width.');
  const words = String(label ?? '').replace(/\s+/gu, ' ').trim().split(' ');
  const tokens = words.flatMap((word) => {
    const letters = chars(word);
    const chunks = [];
    for (let i = 0; i < letters.length; i += max) chunks.push(letters.slice(i, i + max).join(''));
    return chunks;
  });
  const lines = [];
  let current = '';
  let truncated = false;
  for (const token of tokens) {
    const next = current ? current + ' ' + token : token;
    if (chars(next).length <= max) {
      current = next;
      continue;
    }
    if (lines.length === 1) {
      truncated = true;
      break;
    }
    lines.push(current);
    current = token;
  }
  if (current || !lines.length) lines.push(current);
  if (truncated) {
    const i = lines.length - 1;
    lines[i] = chars(lines[i]).slice(0, max - 1).join('') + '…';
  }
  return lines;
}

// A conservative font metric for the 12px SVG labels. The footprint includes
// extra padding for font variation, focus rings, and the node marker itself.
function labelWidth(line) {
  return chars(line).reduce((sum, ch) => {
    if (/\p{Mark}/u.test(ch) || ch === '\u200d' || ch === '\ufe0f') return sum;
    if (/\s/u.test(ch)) return sum + 4;
    if (/^[\x00-\x7f]$/u.test(ch)) {
      return sum + (/[MW@%]/u.test(ch) ? 12 : /[A-Z0-9]/u.test(ch) ? 9 : /[ilI.,!'|:;]/u.test(ch) ? 5 : 8);
    }
    return sum + (/\p{Script=Latin}/u.test(ch) ? 10 : 14);
  }, 0);
}

function decorate(item, core = false) {
  const labelLines = splitXKoreLabel(item.label ?? item.id);
  const r = core ? 38 : 20;
  const lineY = r + 17;
  const halfWidth = Math.max(r + 12, ...labelLines.map((line) => labelWidth(line) / 2 + 9));
  const top = r + 11;
  const bottom = Math.max(r + 11, lineY + (labelLines.length - 1) * LINE_HEIGHT + 13);
  return { ...item, r, labelLines, lineY, lineHeight: LINE_HEIGHT, footprint: { halfWidth, top, bottom } };
}

function place(item, x, y) {
  const { footprint, ...rest } = item;
  return {
    ...rest, x, y,
    bounds: {
      left: x - footprint.halfWidth,
      right: x + footprint.halfWidth,
      top: y - footprint.top,
      bottom: y + footprint.bottom,
    },
  };
}

function intersects(a, b, gap = 0) {
  return a.left < b.right + gap && a.right + gap > b.left &&
    a.top < b.bottom + gap && a.bottom + gap > b.top;
}

function canPlace(item, x, y, width, height, occupied) {
  const { halfWidth, top, bottom } = item.footprint;
  const b = { left: x - halfWidth, right: x + halfWidth, top: y - top, bottom: y + bottom };
  return b.left >= VIEW_MARGIN && b.right <= width - VIEW_MARGIN && b.top >= VIEW_MARGIN && b.bottom <= height - VIEW_MARGIN &&
    !occupied.some((other) => intersects(b, other.bounds, NODE_GAP));
}

/** Legacy compact anchors for callers with no explicit slots. */
function coreAnchors(count) {
  switch (count) {
    case 1: return [[0.50, 0.46]];
    case 2: return [[0.29, 0.46], [0.71, 0.46]];
    case 3: return [[0.50, 0.23], [0.29, 0.66], [0.71, 0.66]];
    case 4: return SLOT_ANCHORS;
    default: return [];
  }
}

function validateInput(cores, nodes, width, height) {
  if (!Array.isArray(cores) || cores.length > MAX_CORES || !Array.isArray(nodes) || nodes.length > MAX_NODES) {
    throw new Error('XKore supports at most four cores and 32 visible satellites.');
  }
  if (!Number.isFinite(width) || !Number.isFinite(height) || width < 1 || height < 1 ||
      width > LIMIT_VIEWPORT || height > LIMIT_VIEWPORT) {
    throw new Error('Invalid XKore canvas dimensions.');
  }
  const ids = new Set();
  const hasId = (item) => typeof item?.id === 'string' && item.id.length > 0;
  for (const core of cores) {
    if (!hasId(core) || ids.has(core.id)) throw new Error('XKore core identities must be unique.');
    ids.add(core.id);
  }
  const known = new Set(ids);
  for (const node of nodes) {
    if (!hasId(node) || ids.has(node.id)) throw new Error('XKore satellite identities must be unique.');
    if (!Array.isArray(node.coreIds) || !node.coreIds.length || node.coreIds.some((id) => !known.has(id))) {
      throw new Error('A satellite must reference an existing core, never an inferred one.');
    }
    ids.add(node.id);
  }
}

function validatedSlots(cores, slots) {
  if (slots === undefined) return null;
  if (slots === null || typeof slots !== 'object' || Array.isArray(slots)) throw new Error('Invalid XKore slots.');
  const result = new Map();
  const used = new Set();
  for (const { id } of cores) {
    const slot = Object.hasOwn(slots, id) ? slots[id] : undefined;
    if (!Number.isInteger(slot) || slot < 0 || slot >= MAX_CORES || used.has(slot)) {
      throw new Error('Each XKore core must have its own explicit slot from 0 to 3.');
    }
    used.add(slot);
    result.set(id, slot);
  }
  return result;
}

function scoreCandidate(p, preferred, home, outward) {
  // Choose the nearest free point to the semantic anchor. For single-core
  // membership prefer the outside of that core's region over the shared area.
  let score = dist2(p, preferred);
  if (outward) {
    const projection = (p.x - home.x) * outward.x + (p.y - home.y) * outward.y;
    if (projection < 25) score += (25 - projection) ** 2 * 4;
    score += 0.14 * dist2(p, home);
  }
  return score;
}

function preferredPositions(nodes, positionedCores, width, height, anchorWidth = width, anchorHeight = height) {
  const coreById = new Map(positionedCores.map((core) => [core.id, core]));
  const groups = new Map();
  for (const node of nodes) {
    const coreIds = [...new Set(node.coreIds)].sort(cmp);
    const key = JSON.stringify(coreIds);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push({ ...node, coreIds });
  }
  const board = { x: anchorWidth / 2, y: anchorHeight * 0.47 };
  const result = [];
  // Shared groups reserve the central region first. The ordering is stable
  // across API ordering changes; the core ordinal remains the palette slot.
  const ordered = [...groups.values()].sort((a, b) => b[0].coreIds.length - a[0].coreIds.length ||
    cmp(JSON.stringify(a[0].coreIds), JSON.stringify(b[0].coreIds)));
  for (const group of ordered) {
    group.sort((a, b) => cmp(a.id, b.id));
    const anchors = group[0].coreIds.map((id) => coreById.get(id));
    const home = { x: mean(anchors.map((a) => a.x)), y: mean(anchors.map((a) => a.y)) };
    for (let i = 0; i < group.length; i++) {
      let preferred = home;
      let outward = null;
      if (anchors.length === 1 && positionedCores.length === 1) {
        // Preserve the characteristic oval orbit of Konstellation when only
        // one centre is present. Additional members spill into a second ring.
        const count = group.length;
        const angle = -Math.PI / 2 + 2 * Math.PI * i / count;
        const ring = count > 14 && i % 2 === 0 ? 0.57 : 1;
        preferred = { x: home.x + width * 0.35 * ring * Math.cos(angle), y: home.y + height * 0.32 * ring * Math.sin(angle) };
      } else if (anchors.length === 1) {
        const base = Math.atan2(home.y - board.y, home.x - board.x);
        outward = { x: Math.cos(base), y: Math.sin(base) };
        const span = Math.min(Math.PI * 1.05, Math.max(0, (group.length - 1) * 0.61));
        const angle = base + (group.length > 1 ? span * (i / (group.length - 1) - 0.5) : 0);
        const radius = (i % 2) ? 170 : 140;
        preferred = { x: home.x + Math.cos(angle) * radius, y: home.y + Math.sin(angle) * radius };
      }
      result.push({ node: group[i], preferred, home, outward });
    }
  }
  return result;
}

function attempt(cores, nodes, width, height, slots, anchorWidth, anchorHeight) {
  const positions = slots ? SLOT_ANCHORS : coreAnchors(cores.length);
  const fixedWidth = slots ? anchorWidth : width;
  const fixedHeight = slots ? anchorHeight : height;
  const positionedCores = cores.map((core, i) => {
    const slot = slots?.get(core.id) ?? i;
    return place({ ...core, color: XKORE_PALETTE[slot], slot },
      Math.round(fixedWidth * positions[slot][0]), Math.round(fixedHeight * positions[slot][1]));
  }).sort((a, b) => a.slot - b.slot);
  for (let i = 0; i < positionedCores.length; i++) {
    const { bounds } = positionedCores[i];
    if (bounds.left < VIEW_MARGIN || bounds.right > width - VIEW_MARGIN || bounds.top < VIEW_MARGIN || bounds.bottom > height - VIEW_MARGIN ||
      positionedCores.slice(0, i).some((prior) => intersects(bounds, prior.bounds, NODE_GAP))) return null;
  }

  const occupied = [...positionedCores];
  const placed = [];
  const items = preferredPositions(nodes, positionedCores, width, height, fixedWidth, fixedHeight);
  // Keep candidate search bounded even if a large viewport was requested.
  const gridStep = Math.max(12, Math.ceil(Math.max(width, height) / 130));
  for (const { node, preferred, home, outward } of items) {
    const { halfWidth, top, bottom } = node.footprint;
    const minX = Math.ceil(halfWidth + VIEW_MARGIN);
    const maxX = Math.floor(width - halfWidth - VIEW_MARGIN);
    const minY = Math.ceil(top + VIEW_MARGIN);
    const maxY = Math.floor(height - bottom - VIEW_MARGIN);
    if (maxX < minX || maxY < minY) return null;
    let best = null;
    let bestScore = Infinity;
    const consider = (x, y) => {
      const point = { x: Math.round(x), y: Math.round(y) };
      const score = scoreCandidate(point, preferred, home, outward);
      if (score < bestScore && canPlace(node, point.x, point.y, width, height, occupied)) {
        best = point;
        bestScore = score;
      }
    };
    // Try the exact semantic anchor and a fine grid. Include boundaries so
    // dense, long-labelled satellites can use all available whitespace.
    consider(Math.min(maxX, Math.max(minX, preferred.x)), Math.min(maxY, Math.max(minY, preferred.y)));
    for (let y = minY; y <= maxY; y += gridStep) {
      for (let x = minX; x <= maxX; x += gridStep) consider(x, y);
      consider(maxX, y);
    }
    for (let x = minX; x <= maxX; x += gridStep) consider(x, maxY);
    consider(maxX, maxY);

    if (!best) return null;
    const fixed = place(node, best.x, best.y);
    occupied.push(fixed);
    placed.push(fixed);
  }
  return { width, height, cores: positionedCores, nodes: placed };
}

/**
 * @param {Array<{id:string,label:string}>} cores ordered by stable UI slot
 * @param {Array<{id:string,label:string,coreIds:string[]}>} nodes visible satellites
 * @param {{width?:number,height?:number,slots?:Record<string,number>}} options
 * Explicit slots use the same four spatial anchors regardless of occupancy.
 * Without slots, preserve the legacy compact 1/2/3/4-core layout.
 * @returns {{width:number,height:number,cores:Array,nodes:Array}}
 */
export function layoutXKore(cores, nodes, { width = 1000, height = 620, slots } = {}) {
  validateInput(cores, nodes, width, height);
  const explicitSlots = validatedSlots(cores, slots);
  if (!cores.length) return { width, height, cores: [], nodes: [] };
  const decoratedCores = cores.map((core) => decorate(core, true));
  const decoratedNodes = nodes.map((node) => decorate(node));
  // Grow the viewBox rather than overlap labels or silently omit a satellite.
  // The small visible set is explicitly limited by the graph API.
  width = Math.max(640, Math.ceil(width));
  height = Math.max(420, Math.ceil(height));
  // A small requested viewport can be too narrow for two maximum-width core
  // labels. Reserve a fixed, safe baseline before computing explicit anchors.
  if (explicitSlots) {
    width = Math.max(680, width);
    height = Math.max(420, height);
  }
  const anchorWidth = width;
  const anchorHeight = height;
  for (let retry = 0; retry < 8; retry++) {
    const layout = attempt(decoratedCores, decoratedNodes, width, height, explicitSlots, anchorWidth, anchorHeight);
    if (layout) return layout;
    if (width === LIMIT_VIEWPORT && height === LIMIT_VIEWPORT) break;
    width = Math.min(LIMIT_VIEWPORT, Math.ceil(width * 1.18));
    height = Math.min(LIMIT_VIEWPORT, Math.ceil(height * 1.18));
  }
  throw new Error('Unable to place the bounded XKore graph without overlapping nodes.');
}

const distance = (a, b) => Math.sqrt(dist2(a, b));

function expandBounds(bounds, clearance) {
  return {
    left: bounds.left - clearance, right: bounds.right + clearance,
    top: bounds.top - clearance, bottom: bounds.bottom + clearance,
  };
}

// An exact open-rectangle segment test. A visibility-graph segment may touch
// the boundary of an inflated rectangle, but never cross its interior.
function crossesRect(a, b, rect) {
  let enter = 0, leave = 1;
  for (const [start, end, low, high] of [
    [a.x, b.x, rect.left, rect.right],
    [a.y, b.y, rect.top, rect.bottom],
  ]) {
    const delta = end - start;
    if (Math.abs(delta) < 1e-9) {
      if (start <= low || start >= high) return false;
      continue;
    }
    const first = (low - start) / delta, second = (high - start) / delta;
    enter = Math.max(enter, Math.min(first, second));
    leave = Math.min(leave, Math.max(first, second));
    if (enter >= leave - 1e-9) return false;
  }
  return enter < leave - 1e-9;
}

function clearSegment(a, b, obstacles, skip = -1, secondSkip = -1) {
  return !obstacles.some((rect, i) => i !== skip && i !== secondSkip && crossesRect(a, b, rect));
}

// Endpoints are special: paths intentionally touch their marker, but should
// not pass through the text below it when leaving or approaching the marker.
function endpointLabelBounds(point) {
  const half = Math.max(...point.labelLines.map((line) => labelWidth(line) / 2), 0) + 3;
  return {
    left: point.x - half, right: point.x + half,
    top: point.y + point.lineY - 12,
    bottom: point.y + point.lineY + (point.labelLines.length - 1) * point.lineHeight + 4,
  };
}

/** One lazily-built visibility graph of the four padded corners of each
 * occupied footprint. At most 36 footprints/144 vertices. */
function visibilityGraph(obstacles) {
  const vertices = obstacles.flatMap(({ left, right, top, bottom }) => [
    { x: left, y: top }, { x: right, y: top },
    { x: left, y: bottom }, { x: right, y: bottom },
  ]);
  const usable = vertices.map((p) => !obstacles.some((r) =>
    p.x > r.left && p.x < r.right && p.y > r.top && p.y < r.bottom));
  const adjacent = vertices.map(() => []);
  for (let i = 0; i < vertices.length; i++) {
    if (!usable[i]) continue;
    for (let j = i + 1; j < vertices.length; j++) {
      if (!usable[j] || !clearSegment(vertices[i], vertices[j], obstacles)) continue;
      const cost = distance(vertices[i], vertices[j]) + 8; // modest bend penalty
      adjacent[i].push({ index: j, cost });
      adjacent[j].push({ index: i, cost });
    }
  }
  return { vertices, adjacent, usable };
}

function connectorDistances(point, index, obstacles, graph, cache) {
  if (cache.has(index)) return cache.get(index);
  const label = endpointLabelBounds(point);
  const distances = graph.vertices.map((p, i) =>
    graph.usable[i] && clearSegment(point, p, obstacles, index) && !crossesRect(point, p, label)
      ? distance(point, p) : Infinity);
  cache.set(index, distances);
  return distances;
}

function shortestFrom(a, aIndex, obstacles, graph, cache) {
  if (cache.searches.has(aIndex)) return cache.searches.get(aIndex);
  const { vertices, adjacent } = graph;
  const costs = connectorDistances(a, aIndex, obstacles, graph, cache.connectors).map((d) => d + 8);
  const previous = vertices.map(() => -1);
  const visited = vertices.map(() => false);

  // Dijkstra over a fixed-size graph; no random force simulation or
  // unbounded recursive retries. Scan ties keep vertex order deterministic.
  // Reuse the search for every link from this endpoint in the current layout.
  for (let step = 0; step < vertices.length; step++) {
    let next = -1, nextCost = Infinity;
    for (let i = 0; i < costs.length; i++) {
      if (!visited[i] && costs[i] < nextCost) { next = i; nextCost = costs[i]; }
    }
    if (next === -1) break;
    visited[next] = true;
    for (const edge of adjacent[next]) {
      const cost = nextCost + edge.cost;
      if (!visited[edge.index] && cost < costs[edge.index]) {
        costs[edge.index] = cost;
        previous[edge.index] = next;
      }
    }
  }
  const search = { costs, previous };
  cache.searches.set(aIndex, search);
  return search;
}

function routeAround(a, b, aIndex, bIndex, obstacles, graph, cache) {
  const { costs, previous } = shortestFrom(a, aIndex, obstacles, graph, cache);
  const endCosts = connectorDistances(b, bIndex, obstacles, graph, cache.connectors);
  let best = Infinity, end = -1;
  for (let i = 0; i < costs.length; i++) {
    if (costs[i] + endCosts[i] < best) { best = costs[i] + endCosts[i]; end = i; }
  }
  if (end === -1) return null;
  const path = [];
  for (let i = end; i !== -1; i = previous[i]) path.push(graph.vertices[i]);
  return [a, ...path.reverse(), b];
}

function directRoute(a, b, aIndex, bIndex, obstacles, twin) {
  const aLabel = endpointLabelBounds(a), bLabel = endpointLabelBounds(b);
  const clear = (p, q) => clearSegment(p, q, obstacles, aIndex, bIndex) &&
    !crossesRect(p, q, aLabel) && !crossesRect(p, q, bLabel);
  if (twin) {
    // Opposite directions occupy opposite sides of the centreline.
    const dx = b.x - a.x, dy = b.y - a.y;
    const length = Math.hypot(dx, dy) || 1;
    for (const bend of [Math.min(18, length * 0.085), 6]) {
      const p = { x: (a.x + b.x) / 2 - dy / length * bend, y: (a.y + b.y) / 2 + dx / length * bend };
      if (clear(a, p) && clear(p, b)) return [a, p, b];
    }
  }
  return clear(a, b) ? [a, b] : null;
}

function clipEnds(path, hasStartArrow) {
  const result = path.map(({ x, y }) => ({ x, y }));
  const last = result.length - 1;
  const toward = (p, q, offset) => {
    const d = distance(p, q);
    // Valid layout footprints leave more than enough room; the cap also
    // handles a synthetic, unusually short segment without reversing it.
    const scale = Math.min(offset, d * 0.95) / (d || 1);
    return { x: p.x + (q.x - p.x) * scale, y: p.y + (q.y - p.y) * scale };
  };
  const startOffset = path[0].r + (hasStartArrow ? 8 : 4), endOffset = path[last].r + 8;
  const scale = last === 1 ? Math.min(1, distance(path[0], path[last]) * 0.95 / (startOffset + endOffset)) : 1;
  result[0] = toward(path[0], path[1], startOffset * scale);
  result[last] = toward(path[last], path[last - 1], endOffset * scale);
  return result;
}

const interpolate = (a, b, t) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });

function roundedPath(points, obstacles) {
  const coords = ({ x, y }) => `${x.toFixed(3)} ${y.toFixed(3)}`;
  const commands = [`M ${coords(points[0])}`];
  for (let i = 1; i < points.length - 1; i++) {
    const before = points[i - 1], corner = points[i], after = points[i + 1];
    const incoming = distance(before, corner), outgoing = distance(corner, after);
    const trim = Math.min(16, incoming / 3, outgoing / 3);
    let bend = `L ${coords(corner)}`;
    for (const amount of [trim, trim / 2, trim / 4]) {
      if (amount < 0.5) break;
      const start = interpolate(corner, before, amount / incoming);
      const end = interpolate(corner, after, amount / outgoing);
      // Four chords bound a quadratic to within trim / 32 per axis.
      // The obstacles include that error and the stroke radius.
      const curve = [start, ...[0.25, 0.5, 0.75].map((t) =>
        interpolate(interpolate(start, corner, t), interpolate(corner, end, t), t)), end];
      if (curve.slice(1).every((p, j) => clearSegment(curve[j], p, obstacles))) {
        bend = `L ${coords(start)} Q ${coords(corner)} ${coords(end)}`;
        break;
      }
    }
    commands.push(bend);
  }
  commands.push(`L ${coords(points.at(-1))}`);
  return commands.join(' ');
}

// A reciprocal pair may use the same corners when the shortest paths are
// computed independently. Detect overlapping *segments*, not just equal
// vertex lists: a valid detour may share only part of its centreline.
function sharedSegments(first, second) {
  for (let i = 1; i < first.length; i++) {
    const p = first[i - 1], q = first[i];
    const dx = q.x - p.x, dy = q.y - p.y, len = Math.hypot(dx, dy);
    if (len < 1e-6) continue;
    const ux = dx / len, uy = dy / len;
    for (let j = 1; j < second.length; j++) {
      const a = second[j - 1], b = second[j];
      if (Math.abs((a.x - p.x) * uy - (a.y - p.y) * ux) > 1e-6 ||
          Math.abs((b.x - p.x) * uy - (b.y - p.y) * ux) > 1e-6) continue;
      const low = (a.x - p.x) * ux + (a.y - p.y) * uy;
      const high = (b.x - p.x) * ux + (b.y - p.y) * uy;
      if (Math.min(len, Math.max(low, high)) - Math.max(0, Math.min(low, high)) > 1) return true;
    }
  }
  return false;
}

// Try separate parallel bends on the same detour. Endpoints stay anchored;
// every moved segment is checked against the *actual* third-party
// footprint expanded by the highlighted stroke radius.
function offsetBends(path, amount) {
  if (!amount) return path;
  if (path.length === 2) path = [path[0], {
    x: (path[0].x + path[1].x) / 2, y: (path[0].y + path[1].y) / 2,
  }, path[1]];
  return path.map((p, i) => {
    if (!i || i === path.length - 1) return p;
    const before = path[i - 1], after = path[i + 1];
    const dl = distance(before, p) || 1, dr = distance(p, after) || 1;
    const lx = -(p.y - before.y) / dl, ly = (p.x - before.x) / dl;
    const rx = -(after.y - p.y) / dr, ry = (after.x - p.x) / dr;
    const n = Math.hypot(lx + rx, ly + ry);
    if (n < 1e-6) return { x: p.x + lx * amount, y: p.y + ly * amount };
    const nx = (lx + rx) / n, ny = (ly + ry) / n;
    // Cap miters at narrow/degenerate turns; clearance is checked below.
    const miter = Math.min(2, 1 / Math.max(0.5, nx * lx + ny * ly));
    return { x: p.x + amount * miter * nx, y: p.y + amount * miter * ny };
  });
}

function validLane(path, aIndex, bIndex, obstacles, layout) {
  const aLabel = endpointLabelBounds(path[0]), bLabel = endpointLabelBounds(path.at(-1));
  if (path.some(p => !Number.isFinite(p.x) || !Number.isFinite(p.y) ||
      p.x < 1.2 || p.y < 1.2 || p.x > layout.width - 1.2 || p.y > layout.height - 1.2)) return false;
  return path.slice(1).every((end, i) => {
    const start = path[i];
    return clearSegment(start, end, obstacles,
      i === 0 ? aIndex : -1, i === path.length - 2 ? bIndex : -1) &&
      !crossesRect(start, end, aLabel) && !crossesRect(start, end, bLabel);
  });
}

function separateReciprocal(path, aIndex, bIndex, obstacles, layout) {
  // At least 3 units between lanes at the bends, greater than the 2.2px
  // highlighted stroke. A nearby obstacle may prevent even that separation.
  for (const [left, right] of [[2.5,-2.5],[1.5,-1.5],[0,4],[0,-4],[0,3],[0,-3]]) {
    const a = offsetBends(path, left), b = offsetBends(path, right);
    if (validLane(a, aIndex, bIndex, obstacles, layout) &&
        validLane(b, aIndex, bIndex, obstacles, layout) && !sharedSegments(a, b))
      return [a, [...b].reverse()];
  }
  return null;
}

/**
 * Route supplied, directed edge groups without inventing or removing
 * relationships. Multiple predicates between the same ordered pair share
 * a stroke and are preserved in predicates. Unknown endpoints, self-loops,
 * or edges not incident to a visible core are outside this projection.
 *
 * Routes avoid unrelated markers and label footprints, and the endpoints'
 * own text. A direct fallback is marked blocked if no clear route is found.
 * Reciprocal routes use separate validated lanes when possible. Otherwise
 * coincident marks both oriented groups; sharedPrimary selects one visual
 * stroke for a double-ended arrow. Predicates and reverse labels remain
 * separate, never synthesizing a relation or changing its orientation.
 * Unrelated links can still share/cross: this is not a planar embedding.
 */
export function routeXKoreLinks(layout, edges) {
  if (!Array.isArray(edges) || edges.length > MAX_EDGES ||
      !Array.isArray(layout?.cores) || layout.cores.length > MAX_CORES ||
      !Array.isArray(layout?.nodes) || layout.nodes.length > MAX_NODES) {
    throw new Error('Invalid bounded XKore edge projection.');
  }
  const points = [...layout.cores, ...layout.nodes];
  const index = new Map(points.map((point, i) => [point.id, i]));
  const coreMap = new Map(layout.cores.map((point) => [point.id, point]));
  const groups = new Map();
  for (const edge of edges) {
    if (!index.has(edge.from) || !index.has(edge.to) || edge.from === edge.to ||
        (!coreMap.has(edge.from) && !coreMap.has(edge.to))) continue;
    const key = JSON.stringify([edge.from, edge.to]);
    if (!groups.has(key)) groups.set(key, { key, from: edge.from, to: edge.to, predicates: [] });
    groups.get(key).predicates.push(edge);
  }
  const obstacles = points.map((p) => expandBounds(p.bounds, ROUTE_CLEARANCE));
  const laneObstacles = points.map((p) => expandBounds(p.bounds, 1.2));
  const curveClearance = 1.4; // 0.8 stroke radius, 0.5 chord error, and coordinate rounding
  const curveObstacles = points.map((p) => expandBounds(p.bounds, curveClearance));
  const cache = { connectors: new Map(), searches: new Map() };
  let graph;
  const routes = [...groups.values()].sort((a, b) => cmp(a.key, b.key)).map((group) => {
    const aIndex = index.get(group.from), bIndex = index.get(group.to);
    const a = points[aIndex], b = points[bIndex];
    const reverseKey = JSON.stringify([group.to, group.from]);
    const bidirectional = groups.has(reverseKey);
    group.predicates.sort((p, q) => cmp(p.relationId, q.relationId) || cmp(p.label, q.label) || p.assertionCount - q.assertionCount);
    let centrePath = directRoute(a, b, aIndex, bIndex, obstacles, bidirectional);
    if (!centrePath) {
      graph ??= visibilityGraph(obstacles);
      centrePath = routeAround(a, b, aIndex, bIndex, obstacles, graph, cache);
    }
    return {
      ...group, centrePath: centrePath ?? [a,b], blocked: centrePath === null,
      aIndex, bIndex, bidirectional, reverseKey: bidirectional ? reverseKey : null,
      coincident: false, sharedPrimary: false,
      color: coreMap.get(group.from)?.color || coreMap.get(group.to)?.color || '#6e8d82',
      label: group.predicates.map((p) => `${p.label} (${p.assertionCount})`).join(' · '),
    };
  });
  const byKey = new Map(routes.map(route => [route.key, route]));
  for (const route of routes) {
    // Process each reciprocal pair exactly once in stable key order.
    const reverse = byKey.get(route.reverseKey);
    if (!reverse || cmp(route.key, reverse.key) >= 0) continue;
    if (!route.blocked && !reverse.blocked && !sharedSegments(route.centrePath, reverse.centrePath)) continue;
    const base = route.blocked && !reverse.blocked ? [...reverse.centrePath].reverse() : route.centrePath;
    const lanes = (route.blocked && reverse.blocked) ? null :
      separateReciprocal(base, route.aIndex, route.bIndex, laneObstacles, layout);
    if (lanes) {
      [route.centrePath, reverse.centrePath] = lanes;
      route.blocked = reverse.blocked = false;
    } else {
      // Use the valid path if only one direction found one. A renderer can
      // draw one double-arrow stroke, but both edge records remain intact.
      route.centrePath = base;
      reverse.centrePath = [...base].reverse();
      route.blocked = reverse.blocked = route.blocked && reverse.blocked;
      route.coincident = reverse.coincident = true;
      route.sharedPrimary = true;
    }
  }
  return routes.map(({centrePath, aIndex, bIndex, ...route}) => {
    const pathPoints = clipEnds(centrePath, route.coincident);
    const bendObstacles = pathPoints.length > 2 ? [
      ...curveObstacles.filter((_, i) => i !== aIndex && i !== bIndex),
      expandBounds(endpointLabelBounds(points[aIndex]), curveClearance),
      expandBounds(endpointLabelBounds(points[bIndex]), curveClearance),
    ] : [];
    const path = roundedPath(pathPoints, bendObstacles);
    return {...route, path, points:pathPoints, reverseLabel: byKey.get(route.reverseKey)?.label ?? null};
  });
}
