/* Terrain tiles in the scene (copied from pb/mtb/terrain-view.js, plus invalidate() for streamed height tiles): selects the quadtree around the skier, builds the vertex data with the pure tile builder (tile-mesh.js) and keeps one
 * THREE.Mesh per tile. A tile is rebuilt only when its stitching changes (a neighbour got finer / coarser), never just because the skier moved. */
import { selectTiles } from './quadtree.js';
import { QUADTREE } from './config.js';
import { still } from './gpu-mem.js';
import { computeTileNodes, buildTileMesh, stitchSignature } from './tile-mesh.js';
import { refineRidges, ridgeTile } from './ridge-mesh.js';

const THREE = window.THREE;
const RESELECT_DISTANCE = QUADTREE.reselectDistance;   // m the skier moves before the tile set is re-evaluated
const CACHE_LIMIT = 400;                // R8f (memory): node data of the coarser tiles, 24.5 KB each (was 700)
const TILE_BUDGET_MS = 2;             // wall-clock ms per frame spent building terrain tiles (at least one tile per frame, even if it takes longer)

export function createTerrainView({ scene, surface, field, material: initialMaterial, quality }) {
  let material = initialMaterial;
  const group = new THREE.Group();
  group.name = 'ski-terrain'; still(group);
  scene.add(group);
  const nodeCache = new Map();              // tile key -> { leaf, nodes, lastUsed }
  const tiles = new Map();                  // tile key -> { mesh, signature, leaf }
  const retiring = [];                       // keep the previous surface until its replacements are ready
  let missingCount = 0;
  let split = null;
  let queue = [];                           // leaves waiting for a (re)build, missing tiles first
  const sigCache = new Map();               // leaf key -> stitch signature, valid for the current split set (only leaves next to a changed node are recomputed: the full scan cost 45-75 ms every ~4 m of riding)
  let last = { x: 1e9, z: 1e9 };
  let frame = 0;
  let lastScale = quality.lodScale;
  const stats = { leaves: 0, built: 0, rebuilt: 0, pending: 0 };

  function makeGeometry(mesh) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(mesh.positions, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(mesh.normals, 3));
    g.setAttribute('aInfo', new THREE.BufferAttribute(mesh.info, 4));
    g.setAttribute('aExtra', new THREE.BufferAttribute(mesh.extra, 4));
    g.setIndex(new THREE.BufferAttribute(mesh.indices, 1));
    let lo = Infinity, hi = -Infinity;
    for (let i = 1; i < mesh.positions.length; i += 3) { const y = mesh.positions[i]; if (y < lo) lo = y; if (y > hi) hi = y; }
    const s = mesh.size;
    g.boundingBox = new THREE.Box3(new THREE.Vector3(0, lo, 0), new THREE.Vector3(s, hi, s));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(s / 2, (lo + hi) / 2, s / 2), Math.hypot(s / 2, s / 2, (hi - lo) / 2));
    return g;
  }

  /** Boxes of the quadtree nodes whose split state differs between two selections (null = everything changed). */
  function changedBoxes(prev, next) {
    if (!prev) return null;
    const boxes = [];
    const add = (key) => { const [size, x0, z0] = key.split(':').map(Number); boxes.push([x0 - 1e-3, z0 - 1e-3, x0 + size + 1e-3, z0 + size + 1e-3]); };
    for (const k of next) if (!prev.has(k)) add(k);
    for (const k of prev) if (!next.has(k)) add(k);
    return boxes;
  }
  const touches = (boxes, l) => boxes.some((b) => l.x0 <= b[2] && l.x0 + l.size >= b[0] && l.z0 <= b[3] && l.z0 + l.size >= b[1]);

  function nodesFor(leaf) {
    let n = nodeCache.get(leaf.key);
    if (!n) { n = { leaf, nodes: computeTileNodes(leaf, surface, field), lastUsed: frame }; nodeCache.set(leaf.key, n); }
    n.lastUsed = frame;
    return n.nodes;
  }

  /** Builds (or rebuilds) one queued leaf into its mesh. */
  function buildLeaf(leaf, have) {
    const data = buildTileMesh(leaf, nodesFor(leaf), split, field);
    const geometry = makeGeometry(quality.ridges ? refineRidges(data, field) : data);
    if (have) { have.mesh.geometry.dispose(); have.mesh.geometry = geometry; have.signature = data.signature; stats.rebuilt++; return; }
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(leaf.x0, 0, leaf.z0);
    still(mesh);
    mesh.castShadow = true;                 // ridges and banks shade the snow next to them (the shadow map near the skier)
    mesh.name = `tile ${leaf.key}`;
    mesh.visible = !retiring.length;
    group.add(mesh);
    tiles.set(leaf.key, { mesh, signature: data.signature, leaf });
    stats.built++;
  }

  function remove(mesh) { group.remove(mesh); mesh.geometry.dispose(); }
  function reveal() {
    for (const mesh of retiring) remove(mesh);
    retiring.length = 0;
    for (const t of tiles.values()) t.mesh.visible = true;
  }

  /** Re-selects the tiles when the skier has moved RESELECT_DISTANCE and queues what is missing (nearest first) or stitched wrong (a sub-pixel seam behind the skirts, so after the missing ones);
   *  every call then builds from the queue for at most `budgetMs` of wall-clock time (always at least one tile), so a tile build never stacks into one long frame. */
  function update(px, pz, budgetMs = TILE_BUDGET_MS) {
    frame += 1;
    const move = Math.hypot(px - last.x, pz - last.z);
    if (move > RESELECT_DISTANCE || lastScale !== quality.lodScale) {
      lastScale = quality.lodScale;
      const sel = selectTiles(px, pz, { previous: split, scale: quality.lodScale, protect: quality.protect || undefined, maxDistance: quality.far * 1.45 });
      const dirty = changedBoxes(split, sel.split);
      split = sel.split;
      last = { x: px, z: pz };
      const centre = (l) => Math.hypot(l.x0 + l.size / 2 - px, l.z0 + l.size / 2 - pz);
      sel.leaves.sort((a, b) => centre(a) - centre(b));
      const wanted = new Set(sel.leaves.map((l) => l.key));
      for (const key of sigCache.keys()) if (!wanted.has(key)) sigCache.delete(key);
      // Changing graphics level or crossing an LOD boundary rebuilds whole rings over several frames.
      // Swap them together to avoid holes or coplanar overlap. On a teleport load the new location nearest-first.
      const jump = move > QUADTREE.minSize;
      if (jump && retiring.length) reveal();
      for (const [key, t] of tiles) if (!wanted.has(key)) {
        if (!jump && t.mesh.visible) retiring.push(t.mesh); else remove(t.mesh);
        tiles.delete(key);
      }
      const missing = [], stale = [];
      for (const leaf of sel.leaves) {
        const have = tiles.get(leaf.key);
        let sig = sigCache.get(leaf.key);
        if (sig === undefined || !dirty || touches(dirty, leaf)) { sig = stitchSignature(leaf, split); sigCache.set(leaf.key, sig); }
        if (!have) missing.push(leaf); else if (have.signature !== sig) stale.push(leaf);
      }
      queue = missing.concat(stale);
      missingCount = missing.length;
      stats.leaves = sel.leaves.length;
      if (nodeCache.size > CACHE_LIMIT) for (const [k, v] of nodeCache) if (frame - v.lastUsed > 300) nodeCache.delete(k);
    }
    const t0 = performance.now();
    let qi = 0;
    while (qi < queue.length && (qi === 0 || performance.now() - t0 < budgetMs)) {
      const leaf = queue[qi++];
      buildLeaf(leaf, tiles.get(leaf.key));
    }
    if (qi) queue = queue.slice(qi);
    missingCount = Math.max(0, missingCount - qi);
    if (!missingCount && retiring.length) reveal();
    stats.pending = queue.length;
    return stats;
  }

  /** Builds everything now (loading screen / harness). */
  function buildAll(px, pz) {
    last = { x: 1e9, z: 1e9 };
    update(px, pz, Infinity);
    while (stats.pending > 0) update(px, pz, Infinity);
    last = { x: px, z: pz };
    return stats;
  }

  /** A height tile arrived (or the resort changed): drop the cached node data and rebuild every tile that overlaps the rectangle. */
  function invalidate(x0, z0, x1, z1) {
    const overlaps = (l) => l.x0 <= x1 && l.x0 + l.size >= x0 && l.z0 <= z1 && l.z0 + l.size >= z0;
    for (const [k, n] of nodeCache) if (overlaps(n.leaf)) nodeCache.delete(k);
    for (const t of tiles.values()) {
      if (overlaps(t.leaf)) {
        t.signature = '#stale';
        if (!queue.some((l) => l.key === t.leaf.key)) queue.push(t.leaf);
      }
    }
  }

  /** Swaps the ground shader of every tile (the cheaper one for the `low` quality level). */
  function setMaterial(next, nextQuality = quality) {
    material = next;
    for (const mesh of retiring) mesh.material = next;
    for (const t of tiles.values()) {
      t.mesh.material = next;
      if (quality.ridges !== nextQuality.ridges && ridgeTile(t.leaf.step)) t.signature = '#stale';
    }
    quality = nextQuality;
  }

  return { group, update, buildAll, setMaterial, invalidate, tiles, stats, dispose() { reveal(); for (const t of tiles.values()) t.mesh.geometry.dispose(); } };
}
