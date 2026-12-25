/* The city buses in the scene: two instanced meshes, the detailed bus near the player and the simple one far away (at low quality everywhere), each one draw call and
 * none at all while no bus is in its range.  The driving is bus-sim.js, the shape bus-parts.js. */
import { buildBus, WHEEL } from './bus-parts.js';
import { createBusMaterial } from './bus-material.js';
import { createRailGround } from './rail-ground.js';

const THREE = window.THREE;
const NEAR = { low: 0, medium: 55, high: 80 };           // m: how far the detailed bus is drawn
const SOFT = 1.2;                                         // m before and behind an axle that count for its height
const FAR = 1100;                                         // m: beyond it a bus is a dot
const LED = Object.freeze({ width: 128, height: 24, dot: 4, on: 'rgb(255,168,28)', off: 'rgb(16,13,9)' });

/** The destination boards of all the lines, one below the other: amber dots like the LEDs of the real ones. */
function drawBoards(rows) {
  const small = document.createElement('canvas'), big = document.createElement('canvas');
  small.width = LED.width; small.height = LED.height;
  const slots = THREE.MathUtils.ceilPowerOfTwo(rows.length), slotH = LED.height * LED.dot;
  big.width = LED.width * LED.dot; big.height = slots * slotH;
  const s = small.getContext('2d', { willReadFrequently: true }), b = big.getContext('2d');
  b.fillStyle = 'rgb(5,5,6)'; b.fillRect(0, 0, big.width, big.height);
  rows.forEach(({ line, text }, row) => {
    s.clearRect(0, 0, LED.width, LED.height); s.fillStyle = '#fff'; s.textBaseline = 'alphabetic';
    s.font = 'bold 22px "Arial Narrow", Arial, sans-serif'; s.textAlign = 'center'; s.fillText(line, 15, 20, 27);
    s.font = 'bold 12px Arial, sans-serif'; s.fillText(text[0], 80, 11, 92);
    s.font = 'bold 11px Arial, sans-serif'; s.fillText(text[1], 80, 22, 92);
    const px = s.getImageData(0, 0, LED.width, LED.height).data;
    for (let y = 0; y < LED.height; y++) for (let x = 0; x < LED.width; x++) { b.fillStyle = px[(y * LED.width + x) * 4 + 3] > 110 ? LED.on : LED.off; b.fillRect(x * LED.dot, row * slotH + y * LED.dot, LED.dot - 1, LED.dot - 1); }
  });
  const texture = new THREE.CanvasTexture(big);
  texture.anisotropy = 4;
  return { texture, slots };
}

function toGeometry(a, count) {
  const g = new THREE.BufferGeometry();
  const set = (name, array, size) => g.setAttribute(name, new THREE.BufferAttribute(array, size));
  set('position', a.position, 3); set('normal', a.normal, 3); set('color', a.color, 3); set('info', a.info, 4); set('part', a.part, 1);
  for (const [name, size] of [['iRear', 4], ['iRearX', 3], ['iState', 4], ['iBrake', 1]]) { const at = new THREE.InstancedBufferAttribute(new Float32Array(count * size), size); at.setUsage(THREE.DynamicDrawUsage); g.setAttribute(name, at); }
  g.setIndex(new THREE.BufferAttribute(a.index, 1));
  return g;
}

export function createBusView({ scene, env, sim, surface, deckNetwork, quality }) {
  const ground = createRailGround(surface, deckNetwork);
  /** The road under an axle, over the length of a suspension: the small steps at the ends of the bridges do not jerk the bus. */
  const level = (x, z, dx, dz) => (ground(x, z, dx, dz) + ground(x + dx * SOFT, z + dz * SOFT, dx, dz) + ground(x - dx * SOFT, z - dz * SOFT, dx, dz)) / 3;
  const rows = [], firstRow = sim.lines.map((line) => { const at = rows.length; for (const [, ...text] of line.route.boards) rows.push({ line: line.route.line, text }); return at; });
  const boards = drawBoards(rows), material = createBusMaterial(env, boards.texture, boards.slots);
  const group = new THREE.Group();
  const triangles = {}, make = (fine) => {
    const arrays = buildBus(fine), mesh = new THREE.InstancedMesh(toGeometry(arrays, sim.buses.length), material, sim.buses.length);
    triangles[fine ? 'near' : 'far'] = arrays.triangles;
    mesh.frustumCulled = false; mesh.count = 0; mesh.visible = false; mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    group.add(mesh);
    return mesh;
  };
  const far = make(false);
  let near = null;                                        // (built when it is first needed: never at low quality)
  scene.add(group);

  const order = sim.buses.map((bus) => ({ bus, d: 0 })), byDistance = (a, b) => b.d - a.d;
  const m4 = new THREE.Matrix4(), X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0), way = { x: 0, z: 0, dx: 0, dz: 0 };

  function write(mesh, slot, bus) {
    const sec = bus.sections[0], g = mesh.geometry.attributes;
    const yf = level(sec.fx, sec.fz, sec.dx, sec.dz), yr = level(sec.rx, sec.rz, sec.dx, sec.dz);
    X.set(sec.fx - sec.rx, yf - yr, sec.fz - sec.rz).normalize(); Z.crossVectors(X, UP).normalize(); Y.crossVectors(Z, X);
    mesh.setMatrixAt(slot, m4.makeBasis(X, Y, Z).setPosition(sec.fx, yf, sec.fz));
    if (bus.sections.length > 1) {
      const r = bus.sections[1], y0 = level(r.fx, r.fz, r.dx, r.dz), y1 = level(r.rx, r.rz, r.dx, r.dz);
      X.set(r.fx - r.rx, y0 - y1, r.fz - r.rz).normalize();
      g.iRear.setXYZW(slot, r.fx, y0, r.fz, 1); g.iRearX.setXYZ(slot, X.x, X.y, X.z);
    } else { g.iRear.setXYZW(slot, 0, 0, 0, 0); g.iRearX.setXYZ(slot, 1, 0, 0); }
    sim.lines[bus.line].at(bus.s, way);
    const steer = Math.atan2(sec.dx * way.dz - sec.dz * way.dx, sec.dx * way.dx + sec.dz * way.dz);
    g.iState.setXYZW(slot, (bus.spin / WHEEL.r) % (Math.PI * 2), steer, firstRow[bus.line] + sim.boardOf(bus), bus.doors);
    g.iBrake.setX(slot, bus.brake);
  }

  function update(dt, camX, camZ) {
    sim.update(dt);
    const range = NEAR[quality.id] ?? NEAR.medium;
    for (const o of order) { const s = o.bus.sections[0]; o.d = Math.hypot(s.cx - camX, s.cz - camZ); }
    order.sort(byDistance);                                // (the far ones first: their glass is behind)
    let nNear = 0, nFar = 0;
    for (const { bus, d } of order) {
      if (d > FAR) continue;
      if (d < range) write(near || (near = make(true)), nNear++, bus); else write(far, nFar++, bus);
    }
    show(far, nFar); if (near) show(near, nNear);
  }
  function show(mesh, count) {
    mesh.count = count; mesh.visible = count > 0;
    if (!count) return;
    mesh.instanceMatrix.needsUpdate = true;
    const g = mesh.geometry.attributes;
    g.iRear.needsUpdate = g.iRearX.needsUpdate = g.iState.needsUpdate = g.iBrake.needsUpdate = true;
  }
  return { update, group, sim, triangles };
}
