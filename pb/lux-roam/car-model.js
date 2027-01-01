/* The player's car: the body and its skin (car-body.js, car-designs.js), four wheels that steer and roll, the lamps and the shadow on the ground.
 *
 * The local frame: +x is the front of the car, +y is up, +z is the right hand side. The car is turned with
 * rotation.y = -heading, because the heading runs from +x towards +z in the world frame (x east, z south).
 *
 * The draw calls: the body (with glass, lamps, mirrors, plates), four wheels that share one geometry, the contact shadow, and the glow of the tail lamps
 * while it is dark or the car brakes. */
import { CAR_COLOURS } from './config.js';
import { CAR_DESIGNS, DEFAULT_CAR_DESIGN } from './car-designs.js';
import { WHEEL_TRAVEL, wheelOffsets } from './car-wheels.js';
import { LOOK, Parts, buildBody, createSkin, shapeOf } from './car-body.js';
import { contactShadow, createCarMaterial } from './car-material.js';

const THREE = window.THREE;

const LIFT_FROM_PHYSICS = 0.35;   // 42 cm ride height over the 7 cm road surface
const ROLL_LIMIT = 0.3;           // rad
const SHADOW_OPACITY = 0.78;
const SHADOW_LIFT = 0.07;         // m over the model's ground (the mean of the four wheels): the shadow is never under a crowned road
const SUN_LAYER = 2;              // what throws a shadow in the sun
const TAIL = Object.freeze({ night: 0.62, brake: 1.7 });

const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);

/** A wheel with its axle along z and its face towards +z: the tyre, the rim with its spokes, the brake disc behind them. */
function buildWheel({ wheel: { r, halfWidth: w, spokes, rim } }) {
  const b = new Parts(), dark = rim === 'dark', segments = 36;
  const metal = { colour: dark ? [0.25, 0.26, 0.285] : [0.62, 0.64, 0.68], mat: [1.6, 0, 0, 0] }, lip = { colour: dark ? [0.5, 0.52, 0.55] : [0.8, 0.82, 0.85], mat: [2, 0, 0, 0] };
  const { rubber, under, steel, black } = LOOK, wall = { colour: [0.085, 0.085, 0.092], mat: [0.25, 0, 0, 0] };
  const rimR = r * 0.745, face = w * 0.9;
  b.turned([0, 0, 0], 'z', [[-w * 0.8, r * 0.6], [-w, r * 0.86, rubber, 0.3], [-w * 0.72, r * 0.985, rubber, 0.3], [0, r, rubber], [w * 0.72, r * 0.985, rubber], [w * 0.97, r * 0.9, rubber, 0.35], [w, r * 0.82, wall, 0.2], [w * 0.93, rimR, wall, 0.2]], segments);
  b.turned([0, 0, 0], 'z', [[w * 0.93, rimR], [w * 0.98, rimR - 0.006, lip], [w * 0.93, rimR - 0.016, lip], [w * 0.1, rimR - 0.03, under], [w * 0.05, 0.05, under]], segments);
  b.turned([0, 0, w * 0.2], 'z', [[-0.01, r * 0.56], [0.01, r * 0.56, steel], [0.012, r * 0.3, steel], [0.03, r * 0.28, steel], [0.03, 0, steel]], segments);
  // the spokes: bars with a bevelled ridge, forked when there are few of them
  const bars = spokes === 5 ? 10 : spokes;
  for (let k = 0; k < bars; k++) {
    const pair = spokes === 5 ? (k % 2 ? 1 : -1) : 0, middle = ((spokes === 5 ? Math.floor(k / 2) : k) / spokes) * 2 * Math.PI;
    const at = (radius, side, z) => { const a = middle + pair * (0.16 * radius) / rimR + pair * 0.04 + (side * (spokes === 5 ? 0.021 : 0.017)) / Math.max(radius, 0.05); return [Math.cos(a) * radius, Math.sin(a) * radius, z]; };
    const r0 = r * 0.12, r1 = rimR - 0.012, zIn = face * 0.86, zOut = face, deep = 0.028;
    const normal = (side, up) => { const a = middle, l = Math.hypot(side, up); return [(-Math.sin(a) * side) / l, (Math.cos(a) * side) / l, up / l]; };
    for (const s of [-1, 1]) {
      b.flat([at(r0, 0, zIn), at(r1, 0, zOut), at(r1, s, zOut - 0.007), at(r0, s, zIn - 0.007)], normal(s * 0.45, 1), metal);
      b.flat([at(r0, s, zIn - 0.007), at(r1, s, zOut - 0.007), at(r1, s, zOut - deep), at(r0, s, zIn - deep)], normal(s, 0.1), black);
    }
  }
  b.turned([0, 0, 0], 'z', [[face * 0.6, r * 0.2], [face * 0.86, r * 0.19, metal, 0.3], [face * 0.93, r * 0.12, metal, 0.3], [face * 0.95, r * 0.09, black], [face * 0.96, 0, black]], 20);
  return b.geometry();
}

/** The light of the tail lamps in the air and on the road, one mesh that is added to the picture. */
function buildGlow(design) {
  const { L } = shapeOf(design), y = design.lampY ?? L.top[0][1] - 0.11, z = L.width[0][1] * 0.72, x = L.rear;
  const at = [], uv = [], index = [];
  const quad = (points) => { const n = at.length / 3; at.push(...points.flat()); uv.push(0, 0, 1, 0, 1, 1, 0, 1); index.push(n, n + 1, n + 2, n, n + 2, n + 3); };
  for (const s of [-1, 1]) quad([[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => [x - 0.09, y + b * 0.26, s * z + a * 0.42]));
  quad([[x + 0.8, 0.09, -1.35], [x + 0.8, 0.09, 1.35], [x - 1.9, 0.09, 1.35], [x - 1.9, 0.09, -1.35]]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(index);
  return g;
}
const glowMaterial = () => new THREE.ShaderMaterial({
  uniforms: { uPower: { value: 0 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  vertexShader: 'varying vec2 vUv; varying float vPart; void main(){ vUv = uv * 2.0 - 1.0; vPart = position.y < 0.1 ? 0.5 : 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: 'varying vec2 vUv; varying float vPart; uniform float uPower; void main(){ float d = max(0.0, 1.0 - length(vUv)); gl_FragColor = vec4(vec3(1.0, 0.10, 0.06) * d * d * vPart * uPower, 1.0); }',
});

const designOf = (id) => CAR_DESIGNS[id] || CAR_DESIGNS[DEFAULT_CAR_DESIGN];
const wheelSpots = (d) => [[d.wheel.x[0], d.wheel.z], [d.wheel.x[0], -d.wheel.z], [d.wheel.x[1], d.wheel.z], [d.wheel.x[1], -d.wheel.z]];

/**
 * The car model. `designId` is a key of CAR_DESIGNS, `colourId` a key of CAR_COLOURS (null: the design's own colour).
 * Returns { group, body, wheels, setColour, setDesign, apply, headlight }.
 */
export function createCarModel({ colourId = null, designId = DEFAULT_CAR_DESIGN, material, groundAt = null }) {
  let design = designOf(designId);
  let colour = CAR_COLOURS[colourId] ? colourId : design.defaultColour;
  const group = new THREE.Group();
  group.name = 'car';
  const paint = createCarMaterial(material.uniforms, { skin: createSkin(design), player: true });
  const { uBody, uLights, uSkin, uOpen } = paint.uniforms;
  uBody.value.set(...rgb(CAR_COLOURS[colour]));
  const body = new THREE.Mesh(buildBody(design).geometry(), paint);
  body.name = 'car-body';
  body.layers.enable(SUN_LAYER);
  // the body tilts as a whole (the attitude of the physics); the wheels stay on the ground
  const tilt = new THREE.Group();
  const glow = new THREE.Mesh(buildGlow(design), glowMaterial());
  glow.name = 'car-glow';
  glow.visible = false;
  glow.renderOrder = 11;            // after the sky
  tilt.add(body, glow);
  group.add(tilt);

  // the contact shadow: on the ground under the car (not tilted with the body), drawn after the world, never written to depth
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({
    map: contactShadow(), color: 0x000000, transparent: true, opacity: SHADOW_OPACITY, depthWrite: false, fog: false, toneMapped: false,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  }));
  shadow.name = 'car-shadow';
  shadow.rotation.x = -Math.PI / 2;
  shadow.renderOrder = 1;
  group.add(shadow);
  const placeShadow = (d) => {
    const { front, rear, width } = d.lower, widest = Math.max(...width.map((w) => w[1]));
    shadow.position.set((front + rear) / 2, SHADOW_LIFT, 0);
    shadow.scale.set(front - rear + 0.7, 2 * widest + 0.7, 1);    // (the plane's x is the car's length, its y the width after the turn)
  };
  placeShadow(design);

  let wheelGeometry = buildWheel(design);
  const wheels = [];                                    // { pivot, tyre, front }
  for (const [x, z] of wheelSpots(design)) {
    const pivot = new THREE.Group();
    pivot.position.set(x, design.wheel.r, z);
    const tyre = new THREE.Mesh(wheelGeometry, paint);
    tyre.name = 'car-wheel';
    tyre.layers.enable(SUN_LAYER);
    pivot.add(tyre);
    group.add(pivot);
    wheels.push({ pivot, tyre, front: x > 0, travel: 0 });
  }
  let spots = wheelSpots(design);
  let spin = 0;
  let smoothHead = 0;

  const model = {
    group, body, wheels,
    get designId() { return design.id; },
    get colourId() { return colour; },
    wheelbase: design.wheel.x[0] - design.wheel.x[1],
    wheelRadius: design.wheel.r,
    /** Paints the car in another colour at once. */
    setColour(id) {
      if (!CAR_COLOURS[id]) throw new Error(`car-model: unknown colour "${id}"`);
      colour = id;
      uBody.value.set(...rgb(CAR_COLOURS[id]));
    },
    /** Builds another design (car-designs.js); keepColour = false takes the design's own colour. */
    setDesign(id, keepColour = true) {
      const next = typeof id === 'object' ? id : CAR_DESIGNS[id]; // or a design of its own, like those of the traffic
      if (!next) throw new Error(`car-model: unknown design "${id}"`);
      design = next;
      if (!keepColour) colour = design.defaultColour;
      body.geometry.dispose();
      body.geometry = buildBody(design).geometry();
      uBody.value.set(...rgb(CAR_COLOURS[colour]));
      uSkin.value.dispose();
      uSkin.value = createSkin(design);
      glow.geometry.dispose();
      glow.geometry = buildGlow(design);
      wheelGeometry.dispose();
      wheelGeometry = buildWheel(design);
      spots = wheelSpots(design);
      wheels.forEach((w, i) => { w.tyre.geometry = wheelGeometry; w.pivot.position.set(spots[i][0], design.wheel.r, spots[i][1]); });
      placeShadow(design);
      model.wheelbase = design.wheel.x[0] - design.wheel.x[1];
      model.wheelRadius = design.wheel.r;
    },
    /**
     * Puts the car on the ground and animates it: the wheels roll and the front ones steer, the body pitches and rolls,
     * the lamps follow the lights.  `lights` = { head: 0..1 (the headlamps), night: 0..1 } from the environment.
     */
    apply(state, dt, lights = { head: 0, night: 0 }) {
      const R = design.wheel.r;
      group.position.set(state.x, state.y - LIFT_FROM_PHYSICS, state.z);
      // the whole car lies on the slope: the yaw first, then the pitch (rotation.z lifts the nose), then the roll (rotation.x
      // leans the right side down); the body moves on top of that on its suspension
      group.rotation.order = 'YZX';
      group.rotation.set(Math.max(-ROLL_LIMIT, Math.min(ROLL_LIMIT, state.roll)), -state.heading, state.pitch);
      tilt.rotation.set(state.lean, 0, state.squat);
      // a wheel rolling forward (+x) turns by -v/R about its axle (+z)
      spin -= (state.speed * dt) / R;
      if (spin < -1e4 || spin > 1e4) spin %= 2 * Math.PI;
      // each drawn wheel on its own spring down to the ground under it (car-wheels.js; the body keeps the attitude of the physics)
      const roll = Math.max(-ROLL_LIMIT, Math.min(ROLL_LIMIT, state.roll));
      const offs = groundAt ? wheelOffsets(state.x, state.y - LIFT_FROM_PHYSICS, state.z, state.heading, state.pitch, roll, spots, groundAt) : null;
      const k = Math.min(1, dt * WHEEL_TRAVEL.rate);
      wheels.forEach((w, i) => {
        w.pivot.rotation.set(0, w.front ? -state.steer : 0, 0);
        // one geometry for both sides: on the left it is turned round
        w.tyre.rotation.set(0, i % 2 ? Math.PI : 0, i % 2 ? -spin : spin);
        w.travel += ((offs ? offs[i] : 0) - w.travel) * (dt > 0 ? k : 1);
        w.pivot.position.y = R + w.travel;
      });
      // the lamps: the headlamps follow the headlights, the tail lamps glow at night and flare when braking
      smoothHead += (lights.head - smoothHead) * Math.min(1, dt * 8);
      const tail = state.braking ? TAIL.brake : TAIL.night * smoothHead;
      uLights.value.set(tail, state.reversing ? 1 : 0, smoothHead);
      // in a tunnel (the lamps are on, the day does not ask for them) no sky to mirror
      const open = lights.head > paint.uniforms.uLampOn.value + 0.01 ? 0.25 : 1;
      uOpen.value += (open - uOpen.value) * (dt > 0 ? Math.min(1, dt * 4) : 1);
      const dark = Math.max(smoothHead, 1 - uOpen.value);
      glow.material.uniforms.uPower.value = tail * (0.06 + 0.34 * dark);
      glow.visible = tail > 0.05;
    },
    /** The headlight: the world position and the direction of the beam (for the lamp of the light shader). */
    headlight(state, outPos, outDir) {
      const cy = Math.cos(state.heading), sy = Math.sin(state.heading);
      outPos.set(state.x + cy * 2.0, state.y + 0.35, state.z + sy * 2.0);
      outDir.set(cy, -0.12, sy);
    },
  };
  return model;
}
