// The city buses in the scene, adapted from Lux Drive: two instanced meshes, the detailed bus
// near the player and the simple one further away, each a single draw call.
import { buildBus, WHEEL } from './bus-parts.js';
import { BUS } from './bus-config.js';
import { createBusMaterial } from './bus-material.js';
import { BUS_LINES } from './bus-lines.js';
import { DWELL } from './city-buses.js';
const T = THREE;
const NEAR = 60; // m, as far as the detailed bus is drawn
const ROAD = 0.085; // m the tyres stand above the height of the road, as in motor-pool.js
const [BODY] = BUS.solo.sections,
  AXLE = BODY.base / 2 - (BODY.nose - BODY.tail) / 2; // m from the middle of the bus to the front axle
const LED = { width: 128, height: 24, dot: 4, on: 'rgb(255,168,28)', off: 'rgb(16,13,9)' };

// The destination boards of all lines, one below the other: amber dots like real ones.
function drawBoards(rows) {
  const small = document.createElement('canvas'),
    big = document.createElement('canvas'),
    slots = T.MathUtils.ceilPowerOfTwo(rows.length),
    slotH = LED.height * LED.dot;
  small.width = LED.width;
  small.height = LED.height;
  big.width = LED.width * LED.dot;
  big.height = slots * slotH;
  const s = small.getContext('2d', { willReadFrequently: true }),
    b = big.getContext('2d');
  b.fillStyle = 'rgb(5,5,6)';
  b.fillRect(0, 0, big.width, big.height);
  s.textAlign = 'center';
  s.fillStyle = '#fff';
  rows.forEach(({ line, text }, row) => {
    s.clearRect(0, 0, LED.width, LED.height);
    s.font = 'bold 22px "Arial Narrow", Arial, sans-serif';
    s.fillText(line, 15, 20, 27);
    s.font = 'bold 12px Arial, sans-serif';
    s.fillText(text[0], 80, 11, 92);
    s.font = 'bold 11px Arial, sans-serif';
    s.fillText(text[1], 80, 22, 92);
    const px = s.getImageData(0, 0, LED.width, LED.height).data;
    for (let y = 0; y < LED.height; y++)
      for (let x = 0; x < LED.width; x++) {
        b.fillStyle = px[(y * LED.width + x) * 4 + 3] > 110 ? LED.on : LED.off;
        b.fillRect(x * LED.dot, row * slotH + y * LED.dot, LED.dot - 1, LED.dot - 1);
      }
  });
  const texture = new T.CanvasTexture(big);
  texture.anisotropy = 4;
  return { texture, slots };
}

function toMesh(arrays, count, material) {
  const g = new T.BufferGeometry();
  for (const [name, n] of [['position', 3], ['normal', 3], ['color', 3], ['info', 4], ['part', 1]])
    g.setAttribute(name, new T.BufferAttribute(arrays[name], n));
  // The rear section of the long bus stays folded away (iRear.w = 0).
  for (const [name, n] of [['iRear', 4], ['iRearX', 3], ['iState', 4], ['iBrake', 1]])
    g.setAttribute(name, new T.InstancedBufferAttribute(new Float32Array(n * count), n));
  g.setIndex(new T.BufferAttribute(arrays.index, 1));
  const mesh = new T.InstancedMesh(g, material, count);
  mesh.frustumCulled = false;
  mesh.layers.enable(2); // casts a sun shadow (sun-shadow.js)
  mesh.count = 0;
  mesh.visible = false;
  return mesh;
}

export function busView(scene, env, buses) {
  const place = new T.Object3D(),
    rows = [],
    first = BUS_LINES.map(({ line, boards }) => {
      const at = rows.length;
      for (const [, ...text] of boards) rows.push({ line, text });
      return at;
    });
  place.rotation.order = 'YZX';
  // Built when the first bus comes near: most trips never meet one.
  let meshes;
  function build() {
    const { texture, slots } = drawBoards(rows),
      material = createBusMaterial(env, texture, slots);
    meshes = [true, false].map((fine) => toMesh(buildBus(fine), buses.length, material));
    scene.add(...meshes);
  }
  return (eye) => {
    const near = buses.filter((c) => c.e);
    if (!near.length && !meshes) return;
    if (!meshes) build();
    for (const mesh of meshes) mesh.count = 0;
    for (const c of near) {
      const mesh = meshes[Math.hypot(c.x - eye.x, c.z - eye.z) < NEAR ? 0 : 1],
        i = mesh.count++,
        { iState, iBrake } = mesh.geometry.attributes,
        cos = Math.cos(c.h),
        sin = Math.sin(c.h);
      // How the front wheels stand follows from the turn since the last frame.
      const { seen } = c,
        metres = seen ? Math.hypot(c.x - seen.x, c.z - seen.z) : 0;
      if (metres > 0.02 && metres < 3) {
        const turn = Math.atan2(Math.sin(c.h - seen.h), Math.cos(c.h - seen.h));
        c.steer = T.MathUtils.lerp(c.steer || 0, T.MathUtils.clamp(Math.atan((BODY.base * turn) / metres), -0.7, 0.7), 0.2);
      }
      c.spin = ((c.spin || 0) + (metres < 3 ? metres : 0) / WHEEL.r) % (Math.PI * 2);
      const slower = seen && c.v < seen.v - 0.01;
      c.seen = { x: c.x, z: c.z, h: c.h, v: c.v };
      place.rotation.set(0, -c.h, c.pitch);
      place.position.set(c.x + cos * AXLE, c.y + ROAD + Math.tan(c.pitch) * AXLE, c.z + sin * AXLE);
      place.updateMatrix();
      mesh.setMatrixAt(i, place.matrix);
      const doors = c.hold > 0 ? T.MathUtils.clamp(Math.min(c.hold, DWELL - c.hold) - 0.4, 0, 1) : 0;
      iState.setXYZW(i, c.spin, c.steer || 0, first[c.bus.row] + c.bus.board(), doors);
      iBrake.setX(i, slower || c.v === 0 ? 1 : 0);
    }
    for (const mesh of meshes) {
      mesh.visible = mesh.count > 0;
      if (!mesh.visible) continue;
      mesh.instanceMatrix.needsUpdate = mesh.geometry.attributes.iState.needsUpdate = mesh.geometry.attributes.iBrake.needsUpdate = true;
    }
  };
}
