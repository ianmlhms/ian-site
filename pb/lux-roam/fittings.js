import { roadHeight } from './profiles.js';
import { frame, vergePoint } from './streets.js';
// Adapted from Lux Drive street-light-view, street-lights and bench-view,
// and the Train Sim crossing-roads-mesh speed and give-way atlas.
import { PartBuilder } from './part-builder.js';
import { createPartMaterial } from './part-material.js';
import { mix } from './world.js';
const THREE = window.THREE;
const spacing = [40, 30, 26, 26, 28, 32, 30, 26, 30, 0];
const POLE = [0.46, 0.49, 0.49],
  HEAD = [1.0, 0.93, 0.68],
  HOUSING = [0.3, 0.31, 0.31];

function lampGeometry() {
  const b = new PartBuilder();
  b.box(-0.09, 0.09, -0.05, 0.9, -0.09, 0.09, POLE); // the foot
  b.box(-0.045, 0.045, 0.9, 6.15, -0.045, 0.045, POLE); // the pole
  b.box(-0.03, 0.03, 6.08, 6.15, 0.0, 1.3, POLE); // the arm
  b.box(-0.13, 0.13, 5.96, 6.04, 0.95, 1.65, HEAD, 1); // the lit head (it keeps its colour at night)
  b.box(-0.16, 0.16, 6.04, 6.13, 0.9, 1.7, HOUSING); // its cap
  return b.build(THREE);
}
const WOOD = [0.52, 0.37, 0.22],
  STEEL = [0.26, 0.28, 0.28];

function benchGeometry() {
  const b = new PartBuilder();
  for (const x of [-0.75, 0.75]) b.box(x - 0.04, x + 0.04, 0, 0.45, -0.2, 0.2, STEEL); // the legs
  b.box(-0.9, 0.9, 0.43, 0.5, -0.24, 0.24, WOOD); // the seat
  b.box(-0.9, 0.9, 0.62, 0.95, -0.27, -0.22, WOOD); // the back (it leans away from the sitter: -z is the back)
  for (const x of [-0.8, 0.8]) b.box(x - 0.03, x + 0.03, 0.45, 0.95, -0.27, -0.2, STEEL); // the posts of the back
  return b.build(THREE);
}

function draw(g, kind, label, dests) {
  const o = { x: 0, y: 0 };
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  if (kind === 0) {
    g.beginPath();
    g.arc(64, 64, 59, 0, Math.PI * 2);
    g.fillStyle = '#c4161c';
    g.fill();
    g.beginPath();
    g.arc(64, 64, 43, 0, Math.PI * 2);
    g.fillStyle = '#fffcf4';
    g.fill();
    g.fillStyle = '#15161a';
    g.font = 'bold 54px Arial, Helvetica, sans-serif';
    g.fillText(label, 64, 67, 79);
  } else if (kind === 4) {
    const tri = (o, up, fill, border) => {
      g.beginPath();
      if (up) {
        g.moveTo(o.x + 64, o.y + 6);
        g.lineTo(o.x + 122, o.y + 112);
        g.lineTo(o.x + 6, o.y + 112);
      } else {
        g.moveTo(o.x + 6, o.y + 16);
        g.lineTo(o.x + 122, o.y + 16);
        g.lineTo(o.x + 64, o.y + 122);
      }
      g.closePath();
      g.fillStyle = border;
      g.fill();
      g.save();
      g.translate(o.x + 64, o.y + (up ? 80 : 50));
      g.scale(0.68, 0.68);
      g.translate(-(o.x + 64), -(o.y + (up ? 80 : 50)));
      g.beginPath();
      if (up) {
        g.moveTo(o.x + 64, o.y + 6);
        g.lineTo(o.x + 122, o.y + 112);
        g.lineTo(o.x + 6, o.y + 112);
      } else {
        g.moveTo(o.x + 6, o.y + 16);
        g.lineTo(o.x + 122, o.y + 16);
        g.lineTo(o.x + 64, o.y + 122);
      }
      g.closePath();
      g.fillStyle = fill;
      g.fill();
      g.restore();
    };
    tri(o, false, '#f4f2ea', '#c4161c');
  } else if (kind === 3) {
    g.fillStyle = '#0b4889';
    g.fillRect(1, 2, 317, 124);
    g.lineWidth = 3;
    g.strokeStyle = '#fffcf4';
    g.strokeRect(5, 6, 309, 116);
    g.fillStyle = '#ffffff';
    g.font = 'bold 30px Arial';
    const list = dests || [];
    if (label) {
      g.font = 'bold 21px Arial';
      g.fillText(label, 145, 24, 235);
    }
    g.font = 'bold 31px Arial';
    list.forEach((s, i) => g.fillText(s, 137, (list.length === 1 ? 73 : 56) + i * 36, 237));
    g.strokeStyle = '#fff';
    g.lineWidth = 7;
    g.beginPath();
    g.moveTo(270, 86);
    g.lineTo(298, 52);
    g.lineTo(273, 52);
    g.moveTo(298, 52);
    g.lineTo(298, 77);
    g.stroke();
  } else {
    g.fillStyle = '#ffe126';
    g.fillRect(1, 2, 317, 124);
    g.strokeStyle = '#22211b';
    g.lineWidth = 5;
    g.strokeRect(7, 8, 305, 112);
    g.font = 'bold 54px Arial, Helvetica, sans-serif';
    g.fillStyle = '#181718';
    g.fillText(label, 160, 65, 278);
    if (kind === 2) {
      g.strokeStyle = '#e1221a';
      g.lineWidth = 12;
      g.beginPath();
      g.moveTo(4, 119);
      g.lineTo(314, 7);
      g.stroke();
    }
  }
}
const N = 96,
  columns = 4,
  rows = 12,
  W = 320,
  H = 128;
function signBatch(scene, { uDay }) {
  const canvas = document.createElement('canvas');
  canvas.width = columns * W;
  canvas.height = rows * H;
  const g = canvas.getContext('2d'),
    texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const geometry = new THREE.BufferGeometry();
  const position = new THREE.BufferAttribute(new Float32Array(12 * N), 3),
    uv = new THREE.BufferAttribute(new Float32Array(8 * N), 2);
  geometry.setAttribute('position', position);
  geometry.setAttribute('uv', uv);
  geometry.setIndex(Array.from({ length: N }, (_, i) => [0, 1, 2, 0, 2, 3].map((k) => k + i * 4)).flat());
  const mat = new THREE.MeshBasicMaterial({ map: texture, alphaTest: 0.49, side: THREE.DoubleSide });
  mat.onBeforeCompile = (shader) => {
    // Signs throw the light back, so they stay readable at night.
    shader.uniforms.uDay = uDay;
    shader.fragmentShader = 'uniform vec3 uDay;\n' + shader.fragmentShader.replace(
      '#include <map_fragment>',
      `#include <map_fragment>
    if(!gl_FrontFacing)diffuseColor.rgb=vec3(.26,.29,.31);
    diffuseColor.rgb*=mix(vec3(1.),min(vec3(1.),uDay),.45);`,
    );
  };
  const mesh = new THREE.Mesh(geometry, mat);
  mesh.frustumCulled = false;
  scene.add(mesh);
  const atlas = new Map();
  function room() {
    if (atlas.size > columns * rows - 15) {
      atlas.clear();
      g.clearRect(0, 0, canvas.width, canvas.height);
    }
    mesh.count = 0;
  }
  function add(spec, x, y, z, w, h, angle) {
    const { label, kind, dests } = spec;
    const key = kind + '|' + label + '|' + (dests || '');
    let slot = atlas.get(key);
    if (slot == null) {
      slot = atlas.size;
      if (slot >= columns * rows) return;
      atlas.set(key, slot);
      g.save();
      g.translate((slot % columns) * W, Math.floor(slot / columns) * H);
      draw(g, kind, label, dests);
      g.restore();
      texture.needsUpdate = true;
    }
    const square = kind === 0 || kind === 4;
    const c = Math.cos(angle),
      s = Math.sin(angle);
    const i = mesh.count++ * 4;
    for (let j = 0; j < 4; j++) {
      const right = j === 1 || j === 2,
        top = j >= 2;
      const dx = w * (right ? 0.5 : -0.5);
      position.setXYZ(i + j, x - s * dx, y + h * (top ? 0.5 : -0.5), z + c * dx);
      uv.setXY(
        i + j,
        ((slot % columns) * W + (right ? (square ? 127 : 319) : 1)) / canvas.width,
        1 - (Math.floor(slot / columns) * H + (top ? 1 : 127)) / canvas.height,
      );
    }
  }
  function finish() {
    geometry.setDrawRange(0, mesh.count * 6);
    mesh.visible = mesh.count > 0;
    position.needsUpdate = uv.needsUpdate = true;
  }
  return { room, add, finish, mesh };
}

export function fittings(scene, world, day, transport) {
  const material = createPartMaterial(day.env),
    mat = new THREE.Matrix4(),
    scale = new THREE.Vector3();
  const make = (g, m, n) => {
    const mesh = new THREE.InstancedMesh(g, m, n);
    mesh.count = 0;
    mesh.frustumCulled = false;
    scene.add(mesh);
    return mesh;
  };
  const lamps = make(lampGeometry(), material, 420);
  const seats = make(benchGeometry(), material, 140);
  const poles = make(
    new THREE.BoxGeometry(1, 1, 1),
    new THREE.MeshLambertMaterial({ color: 0x848887 }),
    N * 3,
  );
  const signs = signBatch(scene, day.env.uniforms);
  function instance(mesh, x, y, z, yaw, w = 1, h = w, d = w) {
    if (mesh.count >= mesh.instanceMatrix.count) return;
    mat
      .makeRotationY(yaw)
      .scale(scale.set(w, h, d))
      .setPosition(x, y, z);
    mesh.setMatrixAt(mesh.count++, mat);
  }
  let origin = { x: -1e4, z: -1e4 },
    shown = [];
  function update(s) {
    if (Math.hypot(s.x - origin.x, s.z - origin.z) < 27) return;
    origin = { x: s.x, z: s.z };
    shown = [];
    lamps.count = seats.count = poles.count = 0;
    signs.room();
    const cells = [],
      candidates = [];
    for (let i = Math.floor((s.x - 310) / 250); i <= (s.x + 310) / 250; i++)
      for (let j = Math.floor((s.z - 310) / 250); j <= (s.z + 310) / 250; j++) {
        const cell = world.streets.get(i * 4096 + j);
        if (!cell) continue;
        cells.push(cell);
        for (const spec of cell.signs) {
          const d = Math.hypot(spec.x - s.x, spec.z - s.z);
          if (d < (spec.kind === 3 ? 305 : 185)) candidates.push({ d, spec });
        }
      }
    const occupied = new Set();
    function reserve(x, z) {
      const key = Math.floor(x / 2) * 65536 + Math.floor(z / 2);
      if (occupied.has(key)) return false;
      occupied.add(key);
      return true;
    }
    for (const { spec } of candidates.sort((a, b) => a.d - b.d).slice(0, N)) {
      const { e, t, dir, kind } = spec,
        angle = e.h + (dir === 1 ? 0 : Math.PI),
        c = Math.cos(angle),
        v = Math.sin(angle);
      const big = kind === 3,
        town = kind === 1 || kind === 2;
      const w = big ? 6.6 : town ? 2.77 : 1.04,
        h = big ? 2.58 : town ? 1.09 : 1.04,
        high = big ? 4.7 : 2.5;
      const [x, z] = vergePoint(e, frame(e), t, dir, big ? 4.15 : town ? 1.86 : 1.03);
      const q = world.near(x, z);
      if ((!big && !town && q && q.dist < q.e.w + 0.2) || !reserve(x, z)) continue;
      const y = roadHeight(e, t) + 0.08;
      const foot = Math.min(y - 0.38, world.bed(x, z) - 0.25),
        top = y + high + h * 0.34;
      for (const d of big || town ? [-1, 1] : [0]) {
        const p = big ? 0.19 : 0.075;
        instance(
          poles,
          x - d * v * w * 0.31 + c * 0.1,
          (top + foot) * 0.5,
          z + d * c * w * 0.31 + v * 0.1,
          -angle,
          p,
          top - foot,
          p,
        );
      }
      signs.add(spec, x, y + high, z, w, h, angle);
      shown.push(spec);
    }
    signs.finish();
    for (const cell of cells)
      for (const [x, z] of cell.benches) {
        if (Math.hypot(x - s.x, z - s.z) > 145) continue;
        const q = world.near(x, z);
        if ((q && q.dist < q.e.w + 0.8) || !reserve(x, z)) continue;
        const yaw = q
          ? Math.atan2(q.e.a.x - x + (q.e.b.x - q.e.a.x) * q.t, q.e.a.z - z + (q.e.b.z - q.e.a.z) * q.t)
          : x + z;
        instance(seats, x, world.bed(x, z) - 0.2, z, yaw);
      }
    // The lamp rows carry their distance from the beginning of the OSM way,
    // so short curved segments neither lose their lamps nor duplicate them.
    for (const e of world.area(s.x, s.z, 222)) {
      if (!(e.flags & 8) || e.tube || e.landmark || e.round || !spacing[e.kind]) continue;
      const gap = spacing[e.kind],
        f = frame(e);
      for (let u = (gap + gap * 0.33 - (e.along % gap)) % gap; u < e.len; u += gap) {
        if ((e.a.degree > 2 && u < 7) || (e.b.degree > 2 && e.len - u < 7)) continue;
        const t = u / e.len;
        // One row, in turn left and right. Only a wide road has two.
        const sides = e.kind < 4 && e.w > 4.6 ? [-1, 1] : [Math.floor((u + e.along) / gap) % 2 ? -1 : 1];
        for (const side of sides) {
          const [x, z] = vergePoint(e, f, t, side, 1.05);
          if (Math.hypot(x - s.x, z - s.z) > 232 || transport.keepClear(x, z)) continue;
          const y = roadHeight(e, t);
          if (world.occupied(x, y, z, null, 0.6) || !reserve(x, z)) continue;
          const size = e.kind <= 4 ? 1.1 : 0.88;
          instance(lamps, x, y + (e.flags & 3 ? 0.18 : -0.26), z, Math.atan2(side * f.s, -side * f.c), size);
        }
      }
    }
    for (const mesh of [lamps, seats, poles]) {
      mesh.instanceMatrix.needsUpdate = true;
      mesh.visible = mesh.count > 0;
    }
  }
  // The pools of light on the ground (ground.js): the lit heads around the camera, dimmed towards the last one.
  const head = new THREE.Vector3(),
    around = [];
  function light(eye, pools) {
    around.length = 0;
    for (let i = 0; i < lamps.count; i++) {
      lamps.getMatrixAt(i, mat);
      head.set(0, 5.9, 1.3).applyMatrix4(mat).sub(eye);
      around.push([head.length(), head.x, head.y, head.z]);
    }
    around.sort((a, b) => a[0] - b[0]);
    const reach = Math.min(130, around[pools.length]?.[0] || Infinity);
    pools.forEach((pool, i) => {
      const [d, x, y, z] = around[i] || [Infinity, 0, 0, 0];
      pool.set(x, y, z, d < reach ? 1.5 * Math.min(1, (reach - d) / (0.3 * reach)) : 0);
    });
  }
  return {
    update,
    light,
    lamps,
    seats,
    signs,
    get shown() {
      return shown;
    },
  };
}
