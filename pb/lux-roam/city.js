import { discard } from './discard.js';
import { Soup } from './landmark-soup.js';
import { steeple } from './steeple.js';
import { createSolidMaterial } from './solid-material.js';
import { createCampusMaterial } from './campus-material.js';
// Adapted from Lux Drive's building-view. Keep only offsets into the tile
// while distant. Decode detailed ACT roof polygons within the near ring.
import { createBuildingMaterial } from './building-material.js';
import { addBuilding, colourOf, createBuildingMesh, STYLE } from './building-mesh.js';
import { placeAt, resolvePlaces, styleFor } from './quarters.js';
import { buildBare, buildBareBush, buildBush, buildRound, buildSpruce } from './tree-models.js';
import { createPaintTextures } from './paint-textures.js';
import { createEnv } from './env.js';
import { createFoliage } from './foliage.js';
import { sunShadow } from './sun-shadow.js';
import { frontOf, isOld } from './fronts.js';

const T = THREE;
let treeMat; // one material for all trees, made with the light of the day
export function paintedDay(scene, renderer) {
  const textures = createPaintTextures(renderer, 'low');
  const env = createEnv({ noiseTexture: textures.noise, params: Object.fromEntries(new URLSearchParams(location.search)) });
  env.uniforms.uClouds.value = textures.clouds;
  scene.add(env.sky);
  const material = createBuildingMaterial(env, textures.noise);
  const foliage = createFoliage(renderer, env);
  treeMat = foliage.material;
  treeMat.userData.casts = material.userData.casts = true;
  sunShadow(scene, renderer, env, foliage.material);
  return {
    solid: createSolidMaterial(env),
    campus: createCampusMaterial(env, textures.noise),
    bodywork: createSolidMaterial(env, true),
    haze: scene.fog.density, // on a clear day
    material,
    textures,
    leaves: foliage.leaves,
    env,
    update(camera, t, quality) {
      env.update(0, camera, t);
      env.setHaze(scene.fog, this.haze);
      dress(env.state.seasonId === 'winter');
      material.uniforms.uDetail.value = quality < 0.8 ? 0.5 : 1;
      env.uniforms.uSunAt.value.w = quality < 0.8 ? 0 : 1.6;
    },
  };
}

function geometry(m) {
  const g = new T.BufferGeometry();
  for (const [name, values, n] of [
    ['position', m.pos, 3],
    ['normal', m.nor, 3],
    ['color', m.col, 3],
    ['aInfo', m.info, 4],
    ['aGeo', m.geo, 2],
    ['aStyle', m.sty, 2],
    ['aLeaf', m.leaf, 3],
  ]) {
    if (values) g.setAttribute(name, new T.Float32BufferAttribute(values, n));
  }
  g.setIndex(m.idx);
  g.computeBoundingSphere();
  return g;
}

// Fourteen instead of seventeen words per corner: the villages carry their trimmings.
const HOUSE = { pos: 'position', nor: 'normal', col: 'color', info: 'aInfo', geo: 'aGeo', sty: 'aStyle', front: 'aFront' };
function houseGeometry(m) {
  const g = new T.BufferGeometry();
  for (const [name, values, size] of m.fields())
    g.setAttribute(HOUSE[name], new T.BufferAttribute(values, size, name === 'nor' || name === 'col'));
  g.setIndex(new T.BufferAttribute(m.index(), 1));
  g.computeBoundingSphere();
  return g;
}

const treeGeo = geometry(buildRound(4)),
  midGeo = geometry(buildRound(4, false, true)),
  farGeo = geometry(buildRound(4, true)),
  tallGeo = geometry(buildRound(9, false, false, true)),
  tallMidGeo = geometry(buildRound(9, false, true, true)),
  tallFarGeo = geometry(buildRound(9, true, false, true)),
  spruceGeo = geometry(buildSpruce(2));
const TALL = 13; // m, from here on a tree has the full crown of a wood's edge
const SLIM = 0.52; // the least width of a crown for its height
const NEAR = 97, FAR = 205; // metres to the centre of a 125 m cell
const bushGeo = geometry(buildBush(42));
// All trees share these models. In winter the models lose their leaves, not the trees.
const wardrobe = [
  [treeGeo, buildRound(4), buildBare(4)],
  [midGeo, buildRound(4, false, true), buildBare(4)],
  [farGeo, buildRound(4, true), buildBare(4, true)],
  [tallGeo, buildRound(9, false, false, true), buildBare(9)],
  [tallMidGeo, buildRound(9, false, true, true), buildBare(9)],
  [tallFarGeo, buildRound(9, true, false, true), buildBare(9, true)],
  [bushGeo, buildBush(42), buildBareBush(42)],
].map(([shown, ...models]) => [shown, ...models.map(geometry)]);
let isBare = false;
function dress(bare) {
  if (bare === isBare) return;
  isBare = bare;
  for (const [shown, leafy, wood] of wardrobe) {
    const { attributes, index } = bare ? wood : leafy;
    for (const [name, values] of Object.entries(attributes)) shown.setAttribute(name, values);
    shown.setIndex(index);
  }
}
export function shrubs(points) {
  const mesh = new T.InstancedMesh(bushGeo, treeMat, points.length);
  const m = new T.Matrix4(),
    scale = new T.Vector3(),
    tint = new T.Color();
  points.forEach(([x, y, z, h, l, a, b], i) => {
    mesh.setMatrixAt(
      i,
      m
        .makeRotationY(-h)
        .scale(scale.set(l, a, b))
        .setPosition(x, y, z),
    );
    const k = 0.66 + 0.36 * Math.abs(Math.sin(x * 12.9 + z * 78.2));
    mesh.setColorAt(i, tint.setRGB(k * (1 + 0.12 * Math.cos(z * 3)), k * 1.05, k * 0.95));
  });
  mesh.computeBoundingSphere();
  return mesh;
}
export function trees(points, spruce = false, tall = false) {
  const [near, middle, far] = tall ? [tallGeo, tallMidGeo, tallFarGeo] : [treeGeo, midGeo, farGeo];
  const mesh = new T.InstancedMesh(spruce ? spruceGeo : near, treeMat, points.length);
  const matrix = new T.Matrix4(),
    scale = new T.Vector3(),
    tint = new T.Color();
  points.forEach(([x, y, z, h, width], i) => {
    const seed = Math.abs(Math.sin(x * 873.3 + z * 976.4));
    const height = h || 6 + 5 * seed;
    const lateral = width && Math.max(width / (spruce ? 0.43 : 0.65), height * SLIM * (0.85 + 0.3 * seed));
    matrix
      .makeRotationY(x + z)
      .scale(scale.set(lateral || height * (0.7 + seed * 0.4), height, lateral || height * 0.88))
      .setPosition(x, y - 0.2, z);
    mesh.setMatrixAt(i, matrix);
    mesh.setColorAt(i, spruce ? tint.setRGB(0.77 + seed * 0.15, 0.81 + seed * 0.13, 0.78 + seed * 0.15)
      : tint.setRGB(0.9 + seed * 0.23, 0.94 + seed * 0.14, 0.95 + seed * 0.17));
  });
  mesh.computeBoundingSphere();
  if (!spruce)
    mesh.onBeforeRender = (renderer, scene, camera) => {
      if (camera.isOrthographicCamera) return; // the sun
      const { center } = mesh.boundingSphere;
      const distance = center.distanceToSquared(camera.position);
      mesh.geometry = distance < NEAR * NEAR ? near : distance < FAR * FAR ? middle : far;
    };
  return mesh;
}

function readCellData(buf, x, z, places) {
  const d = new DataView(buf),
    cells = new Map();
  let i = 10000;
  const u8 = () => d.getUint8(i++),
    u16 = () => {
      const v = d.getUint16(i, true);
      i += 2;
      return v;
    };
  const dm = () => {
    const v = d.getInt16(i, true);
    i += 2;
    return v / 10;
  };
  const cell = (x, z) => {
    const a = Math.floor(x / 125),
      b = Math.floor(z / 125),
      id = a * 4096 + b;
    if (!cells.has(id))
      cells.set(id, { x: a * 125 + 62.5, z: b * 125 + 62.5, items: [], trees: [], level: 0 });
    return cells.get(id);
  };
  const treeHeader = u16(),
    surveyed = Boolean(treeHeader & 32768),
    compact = Boolean(treeHeader & 16384),
    nTrees = treeHeader & 16383,
    nBuildings = u16();
  for (let n = 0; n < nTrees; n++) {
    if (compact) {
      const word = d.getUint32(i, true), high = d.getUint8(i + 4);
      i += 5;
      const X = x + (word & 8191) / 8, Z = z + ((word >>> 13) & 8191) / 8;
      cell(X, Z).trees.push([X, Z, ((word >>> 26) | ((high & 1) << 6)) / 2,
        ((high >>> 1) & 63) / 2, Boolean(high & 128)]);
      continue;
    }
    const X = x + u16() / 10,
      Z = z + u16() / 10;
    const h = u8();
    if (surveyed) {
      const crown = u8();
      cell(X, Z).trees.push([X, Z, h / 4, (crown & 127) / 4, Boolean(crown & 128)]);
    } else cell(X, Z).trees.push([X, Z, h / 10]);
  }
  const forest = surveyed ? new Uint8Array(buf, i, 200) : null;
  if (forest) i += forest.length;
  const buildings = [];
  for (let n = 0; n < nBuildings; n++) {
    const flags = u8(),
      levels = u8(),
      eave = u16() / 10,
      ridge = u16() / 10,
      size = u16(),
      count = u16();
    const pts = new Float64Array(size * 2);
    let cx = 0,
      cz = 0,
      dir = 0,
      longest = 0;
    for (let v = 0; v < size; v++) {
      const X = x + dm(),
        Z = z + dm();
      pts[2 * v] = X;
      pts[2 * v + 1] = Z;
      cx += X;
      cz += Z;
      if (v) {
        const dx = X - pts[2 * v - 2],
          dz = Z - pts[2 * v - 1],
          len = dx * dx + dz * dz;
        if (len > longest) {
          longest = len;
          dir = Math.atan2(dz, dx);
        }
      }
    }
    cx /= size;
    cz /= size;
    const id = Math.imul(Math.round(cx * 10), 65537) ^ Math.round(cz * 10);
    const b = {
      id,
      pts,
      cx,
      cz,
      style: flags & 15,
      flags,
      eave,
      ridge,
      levels,
      roof: ridge > eave + 0.5 ? 1 : 0,
      ridgeDir: dir,
      count,
      start: i,
    };
    const place = placeAt(places, cx, cz);
    const district = place?.character || (flags & 128 ? 'modern' : 'village');
    if (district === 'modern' && (b.style & 7) < 2 && eave >= 10 && ridge - eave < 1.6)
      b.style = STYLE.office;
    Object.assign(b, styleFor(b, district));
    cell(cx, cz).items.push(b);
    buildings.push(b);
    for (let j = 0; j < count; j++) {
      const vertices = u16();
      i += vertices * 6;
    }
  }
  if (nBuildings && i + 2 * nBuildings === buf.byteLength) {
    for (const b of buildings) {
      const colour = u16();
      if (colour && !(b.flags & 48))
        b.measuredRoof = [(colour >>> 11) / 31, ((colour >>> 5) & 63) / 63, (colour & 31) / 31];
    }
  }
  if (i !== buf.byteLength) throw Error('Incorrect building stream length ' + x + ',' + z);
  function planes(b) {
    i = b.start;
    const faces = [];
    for (let f = 0; f < b.count; f++) {
      const n = u16(),
        ring = [];
      for (let j = 0; j < n; j++) ring.push([x + dm(), z + dm(), u16() / 10]);
      faces.push(ring);
    }
    return faces;
  }
  return { cells, planes, forest };
}

// Zero inside the footprint.
export function wallDistance(pts, x, z) {
  let inside = false,
    best = Infinity;
  for (let i = 0, j = pts.length - 2; i < pts.length; j = i, i += 2) {
    const ax = pts[j],
      az = pts[j + 1],
      dx = pts[i] - ax,
      dz = pts[i + 1] - az;
    if (pts[i + 1] > z !== az > z && x < ax + (dx * (z - az)) / dz) inside = !inside;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
    best = Math.min(best, Math.hypot(x - ax - t * dx, z - az - t * dz));
  }
  return inside ? 0 : best;
}
export function city(scene, world, day, hidden) {
  const places = resolvePlaces({ landmarks: world.quarters });
  const all = new Set();
  function drop(c, keepTrees = false) {
    if (c.mesh) {
      scene.remove(c.mesh);
      discard(c.mesh);
      c.mesh = null;
    }
    if (c.spire) {
      scene.remove(c.spire);
      discard(c.spire);
      c.spire = null;
    }
    if (!keepTrees) {
      for (const mesh of c.grove || []) {
        scene.remove(mesh);
        discard(mesh);
      }
      c.grove = null;
    }
    c.level = 0;
  }
  function load(buf, x, z) {
    const data = readCellData(buf, x, z, places);
    for (const c of data.cells.values()) {
      c.items = c.items.filter((b) => !hidden(b.cx, b.cz, b));
      c.trees = c.trees.filter((tree) => {
        const [x, z] = tree;
        if (hidden(x, z) || world.inTube(x, z)) return false;
        const q = world.near(x, z);
        tree[5] = Boolean(q && q.dist <= q.e.w + 48);
        return !q || q.dist > q.e.w + 0.35;
      });
      c.planes = data.planes;
      all.add(c);
    }
    return {
      cells: data.cells,
      forest: data.forest,
      dispose() {
        for (const c of data.cells.values()) {
          drop(c);
          all.delete(c);
        }
      },
    };
  }
  // A house on a tunnel stands with its eaves over the roof of the tube.
  function lift(b, base) {
    let roof = -Infinity;
    for (let i = 0, j = b.pts.length - 2; i < b.pts.length; j = i, i += 2)
      for (const t of [0, 0.25, 0.5, 0.75])
        roof = Math.max(
          roof,
          world.tunnelRoof(
            b.pts[j] + (b.pts[i] - b.pts[j]) * t,
            b.pts[j + 1] + (b.pts[i + 1] - b.pts[j + 1]) * t,
          ),
        );
    return Math.max(0, roof + 2.5 - base - b.eave);
  }
  function build(c, level) {
    drop(c, Boolean(level));
    c.level = level;
    if (!level) return;
    const m = createBuildingMesh(),
      spires = new Soup();
    const tunnel = world.area(c.x, c.z, 110).some((e) => e.tube);
    const bottom = tunnel ? (x, z) => Math.max(world.height(x, z), world.tunnelRoof(x, z)) : world.height;
    for (const b of c.items) {
      if (b.flags & 32 && b.ridge < 17 && b.eave > 2.4) steeple(spires, world.height, b, frontOf(b, world).front?.road, colourOf(b));
      const detail = level === 2;
      if (!detail && b.ridge < 3) continue;
      const base = bottom(b.cx, b.cz) + (tunnel ? lift(b, bottom(b.cx, b.cz)) : 0);
      // A large height spread on a stepped office block is not a giant pitched roof.
      const stepped = b.ridge - b.eave > 7 && !(b.flags & 32);
      const item =
        (detail || (stepped && b.ridge > 21)) && b.count
          ? { ...b, planes: c.planes(b) }
          : stepped
            ? { ...b, eave: b.ridge - 2, roof: 0 }
            : b;
      const paint = b.flags & 16
        ? { wall: [0.65, 0.32, 0.21], roof: [0.27, 0.26, 0.25] }
        : b.measuredRoof ? { roof: b.measuredRoof } : null;
      addBuilding(
        m,
        item,
        detail ? bottom : () => base,
        () => base,
        5,
        paint,
        tunnel ? world.tunnelRoof : null,
        detail ? frontOf(b, world) : { old: isOld(b) },
      );
    }
    if (spires.idx.length) {
      c.spire = new T.Mesh(geometry(spires), day.solid);
      scene.add(c.spire);
    }
    if (!m.empty) {
      c.mesh = new T.Mesh(houseGeometry(m), day.material);
      scene.add(c.mesh);
    }
    if (!c.grove && c.trees.length) {
      const points = [], high = [], spruces = [];
      for (const [X, Z, h, width, conifer] of c.trees) {
        (conifer ? spruces : h > TALL ? high : points).push([X, world.bed(X, Z), Z, h, width]);
      }
      c.grove = [];
      for (const [list, conifer, tall] of [[points], [high, false, true], [spruces, true]]) {
        if (!list.length) continue;
        const mesh = trees(list, conifer, tall);
        c.grove.push(mesh);
        scene.add(mesh);
      }
    }
  }
  function update(s) {
    const queue = [];
    for (const c of all) {
      const d = Math.sqrt((c.x - s.x) * (c.x - s.x) + (c.z - s.z) * (c.z - s.z));
      const level = d < (c.level === 2 ? 285 : 235) ? 2 : d < (c.level ? 650 : 565) ? 1 : 0;
      if (level === c.level) continue;
      if (!level) drop(c);
      else queue.push({ c, level, d });
    }
    queue.sort((a, b) => a.d - b.d);
    const start = performance.now();
    for (const { c, level, d } of queue) {
      if (d > 105 && performance.now() - start > 4) break;
      build(c, level);
    }
  }
  // Houses within reach of a 250 m block, with the distance to their walls.
  function around(x, z) {
    const list = [];
    for (const c of all) {
      if (Math.abs(c.x - x - 125) > 190 || Math.abs(c.z - z - 125) > 190) continue;
      for (const b of c.items) {
        const { pts } = b;
        let x0 = Infinity,
          x1 = -Infinity,
          z0 = Infinity,
          z1 = -Infinity;
        for (let i = 0; i < pts.length; i += 2) {
          x0 = Math.min(x0, pts[i]);
          x1 = Math.max(x1, pts[i]);
          z0 = Math.min(z0, pts[i + 1]);
          z1 = Math.max(z1, pts[i + 1]);
        }
        list.push({
          b,
          clear: (X, Z, reach = 5) => Math.max(x0 - X, X - x1, z0 - Z, Z - z1) > reach ? Infinity : wallDistance(pts, X, Z),
        });
      }
    }
    return list;
  }
  return { load, update, around, all };
}
