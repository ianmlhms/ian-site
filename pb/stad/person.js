// The figure: one body (person.bin), dressed with a palette and moved by rules instead of recorded clips.
// A foot that stands stays where it is in the world, so nothing slides; the legs follow with two-bone IK, also on stairs.
// The skin is computed here and not in the shader: the sun shadow draws every mesh with one material of its own.
import { PAINT_LIGHT_GLSL } from '/pb/lux-roam/light-glsl.js';
import { contactShadow } from '/pb/lux-roam/car-material.js';
import { MOVING } from '/pb/lux-roam/sun-shadow.js';
import { BONES, JOINTS, SLOTS } from './skeleton.js';
const T = THREE,
  TAU = 2 * Math.PI;
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)),
  mix = (a, b, t) => a + (b - a) * t,
  ease = (t) => t * t * (3 - 2 * t),
  rise = (a, b, v) => ease(clamp((v - a) / (b - a))),
  signed = (h) => Math.atan2(Math.sin(h), Math.cos(h));

const KIND = { skin: 1, hair: 2, top: 3, legs: 4 }; // 0: smooth
export const LOOKS = {
  player: { skin: 0xe0ac8a, hair: 0x3a2a1f, top: 0x35523f, legs: 0x2c3850, shoe: 0x3a5d93, sole: 0xe9e7e0, lace: 0xf2f0ea },
};
const SHIRTS = [0x8c3b34, 0x3b5f86, 0xc9b899, 0x54585e, 0xb98a35, 0x6b4a6d, 0xd8d5cc, 0x2f6d73],
  TROUSERS = [0x2c3850, 0x35353a, 0x6a5c49, 0x4a5568, 0x8a7a62],
  SKINS = [0xe0ac8a, 0xc98d66, 0x8a5a3c, 0xedc2a3],
  HAIRS = [0x2b2019, 0x5b3b22, 0x8a6a3c, 0x16120f, 0x77706a];
/** Somebody else, always the same for the same seed. */
export function stranger(seed) {
  const pick = (list, k) => list[Math.abs(Math.imul(seed + 31 * k, 2654435761) >> 8) % list.length];
  return { ...LOOKS.player, skin: pick(SKINS, 1), hair: pick(HAIRS, 2), top: pick(SHIRTS, 3), legs: pick(TROUSERS, 4), shoe: pick([0x2a2624, 0x6b4a33, 0xd9d6cf], 5) };
}

let bodies = null;
/** The two bodies, close and far. */
export function loadPerson() {
  bodies ||= fetch('/pb/stad/person.bin?v=6d271cb54c')
    .then((r) => {
      if (!r.ok) throw new Error('person.bin ' + r.status);
      return r.arrayBuffer();
    })
    .then((data) => {
      const head = new Uint32Array(data, 0, 4);
      let at = 16;
      const take = (Kind, n) => {
        const list = new Kind(data, at, n);
        at += Math.ceil(list.byteLength / 4) * 4;
        return list;
      };
      return [0, 1].map((k) => {
        const n = head[2 * k],
          rest = Float32Array.from(take(Int16Array, 3 * n), (v) => v / 16000);
        return { n, rest, index: take(Uint16Array, head[2 * k + 1]), normal: take(Int8Array, 3 * n), bone: take(Uint8Array, 4 * n), weight: take(Uint8Array, 4 * n), slot: take(Uint8Array, n), tone: take(Uint8Array, n) };
      });
    });
  return bodies;
}

const VERTEX = `
attribute vec4 color; attribute vec3 rest;
varying vec3 vN,vWorld,vRest,vView; varying vec4 vC;
void main(){
  vec4 mv=modelViewMatrix*vec4(position,1.);
  vN=mat3(modelMatrix)*normal; vC=color; vRest=rest; vWorld=(modelMatrix*vec4(position,1.)).xyz; vView=mv.xyz;
  gl_Position=projectionMatrix*mv;
}`;
const FRAGMENT = `
precision highp float;
varying vec3 vN,vWorld,vRest,vView; varying vec4 vC;
${PAINT_LIGHT_GLSL}
float h3(vec3 p){ return fract(sin(dot(p,vec3(12.99,78.23,37.72)))*43758.5); }
float soft(vec3 p){ vec3 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x),mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y),mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x),mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),f.x),f.y),f.z); }
// The face is painted here: eyes and brows are finer than the mesh.
vec3 face(vec3 c,vec3 p){
  vec2 q=vec2(abs(p.z),p.y); float px=max(length(fwidth(q)),.0004);
  float u=(q.x-.031)/.0142,open=1.-u*u,v=q.y-1.6752-.0012*u;
  float in_=smoothstep(-px,px,min(.0056*open-v,v+.0042*open));
  float r=length(vec2(q.x-.0305,q.y-1.6756));
  vec3 eye=mix(vec3(.90,.88,.85)*(.72+.28*smoothstep(.006,-.002,v)),vec3(.20,.135,.085),smoothstep(px,-px,r-.0054));
  eye=mix(eye,vec3(.03),smoothstep(px,-px,r-.0025));
  eye+=.7*smoothstep(px,-px,length(vec2(p.z-sign(p.z)*.0305-.0018,q.y-1.6776))-.0011);
  c=mix(c,eye,in_);
  c*=1.-.72*step(0.,open+.12)*smoothstep(.0013+px,.0006,abs(v-.0060*max(open,0.)-.0004));
  c*=1.-.16*step(0.,open)*smoothstep(.0016+px,.0005,abs(v-.0092*max(open,0.)-.001));
  float b=(q.x-.031)/.02,brow=.0028*(1.-.45*b)-abs(q.y-1.6925+.0035*b*b-.0012*b);
  c*=1.-.66*smoothstep(-px,px,brow)*step(abs(b),1.);
  float m=q.x/.0235,mouth=1.-m*m;
  c=mix(c,c*vec3(.86,.60,.56),.75*smoothstep(-px,px,min(.0052*mouth-.0015*exp(-m*m*40.)-(q.y-1.6125),(q.y-1.6125)+.0072*mouth)));
  c*=1.-.5*step(0.,mouth)*smoothstep(.0009+px,.0003,abs(q.y-1.6122-.0008*m*m));
  return c;
}
void main(){
  vec3 N=normalize(vN),c=vC.rgb; float kind=floor(vC.a*255.+.5),far=length(vView);
  if(kind>2.5){
    float fine=1.-smoothstep(3.,9.,far);
    c*=.93+.14*soft(vRest*vec3(38.,26.,38.));
    c*=1.+fine*.16*(soft(vRest*vec3(190.,90.,190.))-.5);
    if(kind<3.5) c*=1.-fine*.10*pow(abs(sin(atan(vRest.z,vRest.x)*58.)),6.);
  } else if(kind>1.5) c*=.86+.28*soft(vec3(vRest.x*60.,vRest.y*34.,vRest.z*90.));
  else if(kind>.5&&vRest.y>1.59&&vRest.x>.05&&far<14.) c=face(c,vRest);
  vec3 V=normalize(vWorld-cameraPosition);
  float rim=pow(1.-clamp(-dot(N,V),0.,1.),3.);
  vec3 lit=paintLightW(c*(1.-.15*uWet*step(1.5,kind)),N,mix(1.,.8,uCloud*.6),1.12,vWorld);
  // Light goes a little way into the skin.
  if(kind>.5&&kind<1.5) lit+=c*vec3(.16,.05,.02)*uDay*(1.-abs(dot(N,uSunDir)));
  lit+=rim*.16*uAmbSky*(.35+c);
  gl_FragColor=vec4(applyFogW(pow(lit,vec3(.97)),far,vWorld.y),1.);
}`;
let material = null,
  shadowMap = null;

const B = Object.fromEntries(BONES.map(([name], i) => [name, i])),
  PARENT = BONES.map(([, parent]) => (parent ? B[parent] : -1)),
  REST = BONES.map(([name]) => new T.Vector3(...JOINTS[name])),
  OFFSET = BONES.map((_, i) => (PARENT[i] < 0 ? REST[i].clone() : REST[i].clone().sub(REST[PARENT[i]])));
const X = new T.Vector3(1, 0, 0),
  Y = new T.Vector3(0, 1, 0),
  Z = new T.Vector3(0, 0, 1);
const THIGH = REST[B.shinR].distanceTo(REST[B.thighR]),
  SHIN = REST[B.footR].distanceTo(REST[B.shinR]),
  LEG = (THIGH + SHIN) * 0.9985,
  ANKLE = REST[B.footR],
  BALL = REST[B.toeR].x + 0.01 - ANKLE.x, // from the ankle to where the foot rolls off
  HEEL = -0.055,
  HIPS = REST[B.thighR].y - REST[B.pelvis].y,
  WIDE = 0.088, // m from the middle to a standing foot
  ARM = Math.atan2(REST[B.forearmR].z - REST[B.upperarmR].z, REST[B.upperarmR].y - REST[B.forearmR].y);
const q1 = new T.Quaternion(),
  q2 = new T.Quaternion(),
  q3 = new T.Quaternion(),
  v1 = new T.Vector3(),
  v2 = new T.Vector3(),
  v3 = new T.Vector3(),
  m1 = new T.Matrix4(),
  m2 = new T.Matrix4();
const turn = (into, axis, angle) => into.multiply(q3.setFromAxisAngle(axis, angle));

/** `ground(x, z, y)` gives the height of the floor for a foot, or NaN. */
export function createPerson({ scene, env, body, look = LOOKS.player, ground, size = 1 }) {
  material ||= new T.ShaderMaterial({ uniforms: env.uniforms, vertexShader: VERTEX, fragmentShader: FRAGMENT });
  const n = body.n,
    geometry = new T.BufferGeometry(),
    place = new Float32Array(3 * n),
    normal = new Float32Array(3 * n),
    colour = new Uint8Array(4 * n);
  const attribute = (name, list, k, normalised) => {
    const a = new T.BufferAttribute(list, k, normalised);
    geometry.setAttribute(name, a);
    return a;
  };
  const places = attribute('position', place, 3).setUsage(T.DynamicDrawUsage),
    normals = attribute('normal', normal, 3).setUsage(T.DynamicDrawUsage);
  attribute('rest', body.rest, 3);
  const colours = attribute('color', colour, 4, true);
  geometry.setIndex(new T.BufferAttribute(body.index, 1));
  geometry.boundingSphere = new T.Sphere(new T.Vector3(0, 0.9, 0), 1.5);
  const mesh = new T.Mesh(geometry, material);
  mesh.layers.enable(MOVING);
  mesh.scale.setScalar(size);
  shadowMap ||= contactShadow();
  const blot = new T.InstancedMesh(
    new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
    new T.MeshBasicMaterial({ map: shadowMap, color: 0x000000, transparent: true, opacity: 0.5, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
    2,
  );
  blot.frustumCulled = false;
  scene.add(mesh, blot);

  function dress(palette) {
    for (let i = 0; i < n; i++) {
      const slot = SLOTS[body.slot[i]],
        hex = palette[slot],
        tone = body.tone[i] / 160;
      for (let k = 0; k < 3; k++) colour[4 * i + k] = clamp(((hex >> (16 - 8 * k)) & 255) * tone, 0, 255);
      colour[4 * i + 3] = KIND[slot] || 0;
    }
    colours.needsUpdate = true;
  }
  dress(look);

  const P = BONES.map(() => new T.Vector3()),
    Q = BONES.map(() => new T.Quaternion()),
    skin = new Float32Array(12 * BONES.length);
  const foot = () => ({ x: 0, z: 0, y: 0, yaw: 0, fx: 0, fz: 0, fy: 0, fyaw: 0, tx: 0, tz: 0, ty: 0, swing: -1, pitch: 0, toe: 0, lift: 0, time: 0 });
  const feet = [foot(), foot()]; // left, right
  const s = { phase: 0, going: false, level: null, drop: 0, clock: Math.random() * 50, run: 0, go: 0, lean: 0, roll: 0, seat: 0, glance: 0, wake: 0, speed: 0, last: null, rest: 0 };

  const home = (p, side, ahead = 0) => {
    const c = Math.cos(p.heading),
      z = Math.sin(p.heading),
      w = side * WIDE * mix(1, 0.55, s.run);
    return [p.x + c * ahead - z * w, p.z + z * ahead + c * w];
  };
  const floorAt = (x, z, y) => {
    const h = ground(x, z, y + 0.45);
    return h === h && Math.abs(h - y) < 0.6 ? h : y;
  };
  function plant(p) {
    feet.forEach((f, i) => {
      const [x, z] = home(p, i ? 1 : -1, i ? 0.03 : -0.03);
      Object.assign(f, { x, z, y: floorAt(x, z, p.y), yaw: p.heading, swing: -1, pitch: 0, toe: 0, lift: 0 });
    });
    Object.assign(s, { level: p.y, going: false, drop: 0, run: 0, go: 0 });
  }
  const leave = (f) => Object.assign(f, { fx: f.x, fz: f.z, fy: f.y, fyaw: f.yaw, swing: 0, time: 0 });

  function steps(p, dt) {
    const v = p.speed,
      stride = v < 2.6 ? 0.62 + 0.56 * v : mix(2.08, 3.7, clamp((v - 2.6) / 3)),
      duty = mix(0.62, 0.34, rise(1.9, 3.4, v)),
      cycle = stride / Math.max(v, 0.3);
    const was = s.going;
    s.going = v > (was ? 0.22 : 0.3);
    if (s.going && !was) {
      // The foot that is further behind goes first.
      const back = feet.map((f) => (f.x - p.x) * Math.cos(p.heading) + (f.z - p.z) * Math.sin(p.heading));
      s.phase = back[0] < back[1] ? duty : duty + 0.5;
    }
    if (s.going) s.phase = (s.phase + dt / cycle) % 1;
    feet.forEach((f, i) => {
      const side = i ? 1 : -1,
        at = (s.phase + (i ? 0.5 : 0)) % 1;
      if (s.going) {
        if (at >= duty && f.swing < 0 && !(at > 0.93)) leave(f);
        if (f.swing >= 0) {
          const k = at >= duty ? (at - duty) / (1 - duty) : 1,
            left = (1 - k) * (1 - duty) * cycle;
          f.swing = Math.max(f.swing, k);
          const [x, z] = home(p, side, (v * duty * cycle) / 2 - 0.03);
          f.tx = x + p.vx * left;
          f.tz = z + p.vz * left;
          f.ty = floorAt(f.tx, f.tz, p.y);
        }
      } else if (f.swing >= 0 || (feet[1 - i].swing < 0 && s.seat < 0.01)) {
        const [x, z] = home(p, side, side * 0.03);
        if (f.swing < 0) {
          const off = Math.hypot(f.x - x, f.z - z);
          if (off < 0.09 && Math.abs(signed(f.yaw - p.heading)) < 0.42) return;
          leave(f);
        }
        f.swing = Math.min(1, f.swing + dt / 0.3);
        f.tx = x;
        f.tz = z;
        f.ty = floorAt(x, z, p.y);
      }
      if (f.swing < 0) {
        // On the ground: the heel lands first, then the foot rolls off over the ball.
        const k = s.going ? at / duty : 0.3,
          land = mix(-0.34, -0.05, s.run) * (1 - rise(0, 0.16, k)) * s.go,
          off = mix(0.62, 0.95, s.run) * rise(0.52, 1.02, k) * s.go;
        f.pitch += (land + off - f.pitch) * (s.going ? 1 : Math.min(1, dt * 12));
        f.toe = -Math.max(0, f.pitch) * 0.85;
        f.lift = 0;
        return;
      }
      const k = f.swing,
        e = s.going ? mix(k, ease(k), 0.75) : ease(k),
        high = Math.max(0, f.ty - f.fy);
      f.x = mix(f.fx, f.tx, e);
      f.z = mix(f.fz, f.tz, e);
      // Up early and down late where the next step is higher, so that no toe cuts through an edge.
      f.y = mix(f.fy, f.ty, high > 0.05 ? rise(0, 0.55, k) : ease(k));
      f.yaw = f.fyaw + signed(p.heading - f.fyaw) * e;
      const way = Math.hypot(f.tx - f.fx, f.tz - f.fz);
      f.lift = mix(mix(0.045, 0.06, s.go) * Math.min(1, way * 3) * Math.sin(Math.PI * k), 0.36 * Math.sin(Math.PI * k ** 0.72) ** 1.3, s.run) + high * 0.25 * Math.sin(Math.PI * k);
      const from = mix(0.62, 0.95, s.run) * s.go,
        fold = mix(0.72, 1.5, s.run) * s.go,
        land = mix(-0.34, -0.05, s.run) * s.go;
      f.pitch = k < 0.22 ? mix(from, fold, ease(k / 0.22)) : mix(fold, land, rise(0.22, 0.9, k));
      f.toe = -Math.max(0, from) * 0.85 * (1 - rise(0, 0.3, k));
      if (k >= 1) Object.assign(f, { swing: -1, x: f.tx, z: f.tz, y: f.ty, lift: 0 });
    });
  }

  // Where the ankle is in the frame of the figure.
  function ankle(f, p, out) {
    const c = Math.cos(p.heading),
      z = Math.sin(p.heading),
      dx = (f.x - p.x) / size,
      dz = (f.z - p.z) / size,
      yaw = signed(f.yaw - p.heading),
      pivot = f.pitch > 0 ? BALL : HEEL,
      cs = Math.cos(f.pitch),
      sn = Math.sin(f.pitch),
      ahead = pivot - pivot * cs + ANKLE.y * sn,
      up = pivot * sn + ANKLE.y * cs;
    return out.set(dx * c + dz * z + ahead * Math.cos(yaw), (f.y - p.y + f.lift) / size + up, -dx * z + dz * c + ahead * Math.sin(yaw));
  }

  function joint(i, local) {
    const parent = PARENT[i];
    if (parent < 0) return;
    P[i].copy(OFFSET[i]).applyQuaternion(Q[parent]).add(P[parent]);
    Q[i].copy(Q[parent]).multiply(local);
  }
  // A rotation that turns the rest direction `a` into `b` and keeps the hinge near `hinge`.
  function aim(out, a, b, hinge) {
    const basis = (m, d, h) => {
      const u = v2.copy(d).normalize(),
        w = v3.copy(h).addScaledVector(u, -h.dot(u)).normalize();
      return m.makeBasis(u, v1.crossVectors(w, u), w);
    };
    basis(m1, a, Z);
    basis(m2, b, hinge);
    return out.setFromRotationMatrix(m2.multiply(m1.transpose()));
  }
  const reach = new T.Vector3(),
    knee = new T.Vector3(),
    pole = new T.Vector3(),
    hinge = new T.Vector3(),
    span = new T.Vector3(),
    ankles = [new T.Vector3(), new T.Vector3()],
    none = new T.Quaternion();

  function pose(p, dt) {
    const wave = TAU * s.phase, // 0: the left heel lands
      walk = s.go * (1 - s.run),
      run = s.go * s.run,
      idle = 1 - s.go,
      breath = Math.sin(s.clock * 1.5) * mix(0.35, 1, idle),
      sway = Math.sin(s.clock * 0.37) * idle * (1 - s.seat);
    feet.forEach((f, i) => ankle(f, p, ankles[i]));
    if (s.seat > 0)
      [-1, 1].forEach((side, i) => {
        v1.set(0.43, ANKLE.y + 0.06, side * 0.11);
        ankles[i].lerp(v1, s.seat);
      });
    // The middle of the body: up over the standing leg, in running up between two steps.
    const bob = walk * 0.017 * -Math.cos(2 * wave - 0.5) + run * 0.038 * -Math.cos(2 * wave - 0.9) * 1;
    let high = 0.95 - 0.012 * walk - 0.045 * run + bob + 0.001 * breath + (s.level - p.y) / size - s.drop;
    const stretch = (k) => {
      const a = ankles[k],
        flat = Math.hypot(a.x - 0.0, a.z - (k ? 1 : -1) * REST[B.thighR].z);
      return a.y + Math.sqrt(Math.max(0.05, LEG * LEG - flat * flat)) - HIPS;
    };
    feet.forEach((f, i) => {
      if (f.swing < 0) high = Math.min(high, stretch(i) + 0.004);
    });
    high = mix(high, 0.5, s.seat);
    s.hip = s.hip === undefined || !dt ? high : mix(s.hip, high, 1 - Math.exp(-dt * 34));
    P[0].set(run * 0.0, s.hip, sway * 0.022 + walk * 0.014 * -Math.sin(wave - 0.4));
    const yaw = -(0.09 * walk + 0.13 * run) * Math.cos(wave),
      tip = s.lean;
    Q[0].setFromAxisAngle(Y, yaw);
    turn(Q[0], X, -s.roll * 0.6 + sway * 0.035 + (0.045 * walk + 0.05 * run) * Math.sin(wave));
    turn(Q[0], Z, -tip * 0.55 + 0.2 * s.seat);
    q1.setFromAxisAngle(Y, -yaw * 0.9);
    turn(q1, X, -s.roll * 0.3 - sway * 0.03 - (0.03 * walk + 0.03 * run) * Math.sin(wave));
    turn(q1, Z, -tip * 0.3 - 0.02 - 0.05 * s.seat);
    joint(B.spine, q1);
    q1.setFromAxisAngle(Y, -yaw * 1.15);
    turn(q1, X, -sway * 0.02);
    turn(q1, Z, -tip * 0.25 - 0.012 * breath + 0.02);
    joint(B.chest, q1);
    // The head stays level and looks a little ahead into a turn.
    q1.setFromAxisAngle(Y, yaw * 0.5 - s.glance * 0.4);
    turn(q1, Z, tip * 0.45 + 0.015 - 0.05 * s.seat);
    joint(B.neck, q1);
    q1.setFromAxisAngle(Y, yaw * 0.5 - s.glance * 0.6);
    turn(q1, X, s.roll * 0.5);
    turn(q1, Z, tip * 0.5);
    joint(B.head, q1);

    for (const side of [-1, 1]) {
      const S = side < 0 ? 'L' : 'R',
        beat = Math.cos(wave + (side < 0 ? Math.PI : 0) - 0.15), // the arm goes with the other leg
        swing = walk * (0.42 * beat * clamp(0.55 + p.speed / 4, 0, 1.1) + 0.02) + run * (0.72 * beat - 0.22) + idle * 0.02 * Math.sin(s.clock * 0.7 + side) + 0.95 * s.seat,
        bend = walk * (0.34 + 0.2 * beat) + run * (1.62 + 0.24 * beat) + idle * (0.24 + 0.02 * breath) + 0.75 * s.seat,
        away = mix(0.13, 0.2, run) + 0.05 * s.wake;
      q1.setFromAxisAngle(Y, side * 0.04 * beat * s.go);
      turn(q1, X, -side * 0.012 * breath);
      joint(B['clavicle' + S], q1);
      q1.setFromAxisAngle(Z, swing * (1 - 0.999 * 0));
      turn(q1, X, side * (ARM - away));
      v1.set(0, -Math.cos(ARM), side * Math.sin(ARM));
      turn(q1, v1, -side * (0.25 * idle + 0.22 * walk + 0.52 * run + 0.3 * s.seat));
      joint(B['upperarm' + S], q1);
      q1.setFromAxisAngle(v1.set(0, side * Math.sin(ARM), Math.cos(ARM)), bend);
      joint(B['forearm' + S], q1);
      q1.setFromAxisAngle(Z, -0.06 + 0.12 * beat * s.go);
      joint(B['hand' + S], q1);

      // The leg.
      const k = side < 0 ? 0 : 1,
        f = feet[k],
        thigh = B['thigh' + S],
        shin = B['shin' + S];
      P[thigh].copy(OFFSET[thigh]).applyQuaternion(Q[0]).add(P[0]);
      span.subVectors(ankles[k], P[thigh]);
      let d = span.length();
      if (d > LEG) {
        span.multiplyScalar(LEG / d);
        d = LEG;
      }
      const toe = signed(f.yaw - p.heading) * 0.6 + side * 0.05;
      pole.set(Math.cos(toe), 0.05, Math.sin(toe));
      hinge.crossVectors(pole, span).normalize(); // out of the plane of the leg, to the right
      if (hinge.z < 0) hinge.negate();
      const cosine = clamp((THIGH * THIGH + d * d - SHIN * SHIN) / (2 * THIGH * d), -1, 1);
      reach.copy(span).normalize();
      knee.copy(reach).applyAxisAngle(hinge, Math.acos(cosine)).multiplyScalar(THIGH).add(P[thigh]);
      aim(Q[thigh], OFFSET[shin], v1.subVectors(knee, P[thigh]).clone(), hinge);
      P[shin].copy(knee);
      reach.copy(P[thigh]).add(span);
      aim(Q[shin], OFFSET[B['foot' + S]], reach.clone().sub(knee), hinge);
      const at = B['foot' + S];
      P[at].copy(reach);
      Q[at].setFromAxisAngle(Y, -signed(f.yaw - p.heading) - side * 0.09);
      turn(Q[at], Z, -f.pitch * (1 - s.seat) + 0.35 * s.seat);
      q1.setFromAxisAngle(Z, -f.toe);
      joint(B['toe' + S], q1);
    }
  }

  function wrap() {
    for (let i = 0; i < BONES.length; i++) {
      const e = m1.makeRotationFromQuaternion(Q[i]).elements,
        o = 12 * i,
        r = REST[i];
      for (let k = 0; k < 3; k++) {
        skin[o + 4 * k] = e[k];
        skin[o + 4 * k + 1] = e[4 + k];
        skin[o + 4 * k + 2] = e[8 + k];
        skin[o + 4 * k + 3] = P[i].getComponent(k) - (e[k] * r.x + e[4 + k] * r.y + e[8 + k] * r.z);
      }
    }
    const { rest, normal: N, bone, weight } = body;
    for (let i = 0, a = 0, b = 0; i < n; i++, a += 3, b += 4) {
      const x = rest[a],
        y = rest[a + 1],
        z = rest[a + 2],
        nx = N[a],
        ny = N[a + 1],
        nz = N[a + 2];
      let px = 0, py = 0, pz = 0, qx = 0, qy = 0, qz = 0;
      for (let k = 0; k < 4; k++) {
        const w = weight[b + k] / 255;
        if (!w) break;
        const o = 12 * bone[b + k];
        px += w * (skin[o] * x + skin[o + 1] * y + skin[o + 2] * z + skin[o + 3]);
        py += w * (skin[o + 4] * x + skin[o + 5] * y + skin[o + 6] * z + skin[o + 7]);
        pz += w * (skin[o + 8] * x + skin[o + 9] * y + skin[o + 10] * z + skin[o + 11]);
        qx += w * (skin[o] * nx + skin[o + 1] * ny + skin[o + 2] * nz);
        qy += w * (skin[o + 4] * nx + skin[o + 5] * ny + skin[o + 6] * nz);
        qz += w * (skin[o + 8] * nx + skin[o + 9] * ny + skin[o + 10] * nz);
      }
      place[a] = px;
      place[a + 1] = py;
      place[a + 2] = pz;
      normal[a] = qx / 127;
      normal[a + 1] = qy / 127;
      normal[a + 2] = qz / 127;
    }
    places.needsUpdate = normals.needsUpdate = true;
  }

  const spot = new T.Matrix4(),
    spotAt = new T.Vector3(),
    spotSize = new T.Vector3();
  function blots(p) {
    blot.position.set(p.x, p.y, p.z);
    feet.forEach((f, i) => {
      const fade = clamp(1 - (f.lift + Math.max(0, f.pitch) * 0.12) * 4),
        c = Math.cos(f.yaw),
        z = Math.sin(f.yaw);
      spotAt.set(f.x - p.x + c * 0.03, f.y - p.y + 0.012, f.z - p.z + z * 0.03);
      q1.setFromAxisAngle(Y, -f.yaw);
      spot.compose(spotAt, q1, spotSize.set(0.48 * (0.4 + 0.6 * fade), 1, 0.27 * (0.4 + 0.6 * fade)));
      blot.setMatrixAt(i, spot);
    });
    blot.instanceMatrix.needsUpdate = true;
    blot.visible = mesh.visible && s.seat < 0.3;
  }

  return {
    mesh,
    feet,
    state: s,
    dress,
    plant,
    /** 0 stands, 1 sits with the hands at a wheel. */
    sit(value) {
      s.seat = value;
    },
    /** `p`: x, y, z (the floor), heading, speed, vx, vz and turn (rad/s). */
    update(dt, p) {
      if (s.level === null || (s.last && Math.hypot(p.x - s.last.x, p.z - s.last.z) > 3)) plant(p);
      s.last = { x: p.x, z: p.z };
      s.clock += dt;
      const follow = (v, to, rate) => v + (to - v) * (1 - Math.exp(-dt * rate)),
        v = p.speed,
        gain = dt ? (v - s.speed) / dt : 0;
      s.speed = v;
      s.go = follow(s.go, rise(0.1, 0.9, v), 9);
      s.run = follow(s.run, rise(2.1, 3.5, v), 7);
      s.lean = follow(s.lean, 0.05 * s.go + 0.14 * s.run + clamp(gain * 0.018, -0.12, 0.12) + 0.25 * (p.bumped || 0), 7);
      s.roll = follow(s.roll, clamp(-(p.turn || 0) * v * 0.035, -0.22, 0.22), 6);
      s.glance = follow(s.glance, clamp((p.turn || 0) * 0.16, -0.5, 0.5) + (1 - s.go) * 0.32 * Math.sin(s.clock * 0.23) * rise(0.3, 0.9, Math.abs(Math.sin(s.clock * 0.31))), 3.5);
      s.level = Math.abs(p.y - s.level) > 1 ? p.y : follow(s.level, p.y, 12);
      steps(p, dt);
      pose(p, dt);
      if (!mesh.visible) return;
      wrap();
      mesh.position.set(p.x, p.y, p.z);
      mesh.rotation.y = -p.heading;
      blots(p);
    },
    show(value) {
      mesh.visible = value;
      if (!value) blot.visible = false;
    },
    dispose() {
      scene.remove(mesh, blot);
      geometry.dispose();
      blot.geometry.dispose();
      blot.material.dispose();
      blot.dispose();
    },
  };
}
