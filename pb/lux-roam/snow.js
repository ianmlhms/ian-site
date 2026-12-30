// Snow that moves: the flakes (and the rain) around the camera, the tracks of the player's tyres and the
// spray behind the wheels. Everything has a fixed size: buffers are rings, only uniforms and a few numbers
// per frame change. The snow that lies is painted by the materials (uSnow, light-glsl.js).
//
// The tracks are strokes in a mask around the car, seen from above. The ground reads it (ground.js), so a
// track follows every bump and nothing can flicker. The strokes stay in a ring of 16,384, a few kilometres.
import { COMMON_UNIFORMS_GLSL, LAMP_GLSL } from './light-glsl.js';
import { createRng } from './noise.js';
const T = THREE;
const FLAKES = 4000,
  BOX = 34; // m, the flakes repeat in a cube of this size around the camera
const FALL = {
  // m/s down, sideways, size in m, seconds of movement one streak shows, opacity
  snow: { speed: 1.5, wind: 0.7, size: 0.024, streak: 0.02, alpha: 0.95 },
  rain: { speed: 9.5, wind: 1.1, size: 0.006, streak: 0.045, alpha: 0.42 },
};
const STROKES = 16384,
  MASK = 2048, // px
  WIDTH = 128, // m the mask covers
  RECENTRE = 22, // m
  LONGEST = 5, // m of one stroke
  STRAIGHT = 0.9998, // cosine up to which a stroke grows on
  JUMP = 0.35, // m further in one frame than the car drives: it was put somewhere else
  TYRE = 0.125; // m, half of its width
const PUFFS = 90,
  PUFF_LIFE = 0.75; // s
const QUAD = [-1, 0, 1, 0, 1, 1, -1, 0, 1, 1, -1, 1];

function quads(count, attributes) {
  const g = new T.InstancedBufferGeometry();
  g.setAttribute('corner', new T.Float32BufferAttribute(QUAD, 2));
  // Three.js takes the number of corners from here.
  g.setAttribute('position', new T.Float32BufferAttribute(new Float32Array(18), 3));
  for (const [name, attribute] of Object.entries(attributes)) g.setAttribute(name, attribute);
  g.instanceCount = count;
  return g;
}
function weather(uniforms) {
  const rng = createRng(5),
    seeds = new Float32Array(FLAKES * 4).map(() => rng());
  const own = {
    uAt: { value: new T.Vector3() },
    uAhead: { value: new T.Vector3() },
    uPath: { value: new T.Vector3() },
    uFlake: { value: new T.Vector4() }, // size, metres one pixel covers per metre of distance, opacity, dance
  };
  const material = new T.ShaderMaterial({
    uniforms: { ...uniforms, ...own },
    transparent: true,
    depthWrite: false,
    vertexShader: `
attribute vec2 corner; attribute vec4 seed;
uniform vec3 uAt,uAhead,uPath; uniform vec4 uFlake;
${COMMON_UNIFORMS_GLSL}
${LAMP_GLSL}
varying vec2 vUv; varying vec4 vColour;
void main(){
  vec3 p=(fract(seed.xyz-uAt)-.5)*${BOX.toFixed(1)};
  p.xz+=uFlake.w*vec2(sin(uTime*(.7+seed.w)+seed.x*40.),cos(uTime*(.6+seed.y)+seed.z*40.));
  float rim=length(p);
  p+=uAhead;
  vec3 a=mat3(viewMatrix)*p,b=mat3(viewMatrix)*(p+uPath);
  float dist=-a.z,size=max(uFlake.x*(.55+.9*seed.w),uFlake.y*dist*.55);
  vec2 along=b.xy/max(.2,-b.z)-a.xy/max(.2,-a.z);
  float l=length(along);
  along=l>1e-5?along/l:vec2(0.,1.);
  vec3 q=mix(a,b,corner.y);
  q.xy+=(vec2(along.y,-along.x)*corner.x+along*(corner.y*2.-1.))*size;
  vUv=vec2(corner.x,corner.y*2.-1.);
  // Not on the lens, and gone before the edge of the cube shows.
  float seen=smoothstep(1.1,2.6,dist)*(1.-smoothstep(${(BOX * 0.36).toFixed(1)},${(BOX * 0.5).toFixed(1)},rim));
  vec3 light=min(vec3(1.),uDay*.92+.1);
  vColour=vec4(light+lampLight(cameraPosition+p,vec3(0.,1.,0.))*1.4,uFlake.z*seen);
  gl_Position=seen>.01?projectionMatrix*vec4(q,1.):vec4(0.,0.,2.,1.);
}`,
    fragmentShader: `
varying vec2 vUv; varying vec4 vColour;
void main(){
  float a=1.-smoothstep(.35,1.,length(vUv));
  gl_FragColor=vec4(vColour.rgb*vec3(.95,.97,1.),vColour.a*a);
}`,
  });
  const mesh = new T.Mesh(quads(FLAKES, { seed: new T.InstancedBufferAttribute(seeds, 4) }), material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 12;
  mesh.visible = false;
  return { mesh, ...own };
}
function trackMask() {
  const target = new T.WebGLRenderTarget(MASK, MASK, { format: T.RedFormat, depthBuffer: false, generateMipmaps: false });
  const line = new T.InstancedBufferAttribute(new Float32Array(STROKES * 4), 4),
    uMiddle = { value: new T.Vector2() };
  line.setUsage(T.DynamicDrawUsage);
  const mesh = new T.Mesh(
    quads(0, { line }),
    new T.ShaderMaterial({
      uniforms: { uMiddle },
      depthTest: false,
      depthWrite: false,
      side: T.DoubleSide,
      transparent: true,
      blending: T.CustomBlending,
      blendEquation: T.MaxEquation,
      blendSrc: T.OneFactor,
      blendDst: T.OneFactor,
      vertexShader: `
attribute vec2 corner; attribute vec4 line; uniform vec2 uMiddle; varying float vAcross;
void main(){
  vec2 a=line.xy-uMiddle,b=line.zw-uMiddle,d=b-a;
  float l=length(d);
  d=l>.001?d/l:vec2(1.,0.);
  a-=d*.05; b+=d*.05;
  vec2 p=mix(a,b,corner.y)+vec2(-d.y,d.x)*corner.x*${(TYRE * 1.7).toFixed(4)};
  vAcross=corner.x;
  gl_Position=l>.001?vec4(p*${(2 / WIDTH).toFixed(6)},0.,1.):vec4(0.,0.,2.,1.);
}`,
      fragmentShader: `varying float vAcross; void main(){ gl_FragColor=vec4(1.-smoothstep(.42,1.,abs(vAcross)),0.,0.,1.); }`,
    }),
  );
  mesh.frustumCulled = false;
  const scene = new T.Scene().add(mesh);
  return { target, line, uMiddle, mesh, scene };
}
function spray(uniforms) {
  const start = new T.InstancedBufferAttribute(new Float32Array(PUFFS * 4), 4),
    speed = new T.InstancedBufferAttribute(new Float32Array(PUFFS * 4), 4),
    uClock = { value: 0 };
  start.array.fill(-99);
  const mesh = new T.Mesh(
    quads(PUFFS, { start, speed }),
    new T.ShaderMaterial({
      uniforms: { ...uniforms, uClock },
      transparent: true,
      depthWrite: false,
      vertexShader: `
attribute vec2 corner; attribute vec4 start,speed; uniform float uClock; uniform vec3 uDay;
varying vec2 vUv; varying vec4 vColour;
void main(){
  float age=uClock-start.w,life=age/${PUFF_LIFE.toFixed(2)};
  vUv=vec2(corner.x,corner.y*2.-1.);
  vec3 p=(start.xyz-cameraPosition)+speed.xyz*age-vec3(0.,3.4*age*age,0.);
  vec3 v=mat3(viewMatrix)*p;
  v.xy+=vUv*speed.w*(.5+2.2*life);
  vColour=vec4(vec3(.90,.94,.99)*min(vec3(1.),uDay+.06),.8*(1.-life)*smoothstep(1.,2.5,-v.z));
  gl_Position=life<1.?projectionMatrix*vec4(v,1.):vec4(0.,0.,2.,1.);
}`,
      fragmentShader: `
varying vec2 vUv; varying vec4 vColour;
void main(){ gl_FragColor=vec4(vColour.rgb,vColour.a*(1.-smoothstep(.1,1.,length(vUv)))); }`,
    }),
  );
  mesh.frustumCulled = false;
  mesh.renderOrder = 11;
  mesh.visible = false;
  return { mesh, start, speed, uClock };
}

export function createSnow(scene, env, model) {
  const { uniforms, state } = env,
    flakes = weather(uniforms),
    tracks = trackMask(),
    puffs = spray(uniforms),
    eye = new T.Vector3(),
    flat = new T.Camera(), // the strokes place themselves
    middle = { x: 0, z: 0 },
    wheels = [];
  uniforms.uTracks.value = tracks.target.texture;
  scene.add(flakes.mesh, puffs.mesh);
  let clock = 0,
    total = 0, // strokes ever made
    lowest = Infinity, // first stroke of this frame that is new or longer
    highest = -1,
    stale = true,
    nextPuff = 0,
    owed = 0;

  function stroke(slot, x0, z0, x1, z1) {
    tracks.line.setXYZW(slot, x0, z0, x1, z1);
    lowest = Math.min(lowest, slot);
    highest = Math.max(highest, slot);
  }
  /** Four tyres draw. A stroke grows as long as the wheel rolls straight on. */
  function roll(s, lies, dt) {
    const far = JUMP + Math.hypot(s.vx, s.vz) * dt * 1.6,
      c = Math.cos(s.heading),
      d = Math.sin(s.heading);
    model.wheels.forEach(({ pivot }, i) => {
      const { x: u, z: v } = pivot.position,
        x = s.x + c * u - d * v,
        z = s.z + d * u + c * v,
        w = wheels[i];
      if (!lies || !w || Math.hypot(x - w.x, z - w.z) > far) {
        wheels[i] = lies ? { x, z, slot: -1 } : null;
        return;
      }
      const dx = x - w.x,
        dz = z - w.z,
        step = Math.hypot(dx, dz);
      if (step < 0.02) return;
      const long = w.slot < 0 ? Infinity : Math.hypot(x - w.x0, z - w.z0),
        ahead = long < LONGEST && (dx * (w.x - w.x0) + dz * (w.z - w.z0)) / (step * Math.hypot(w.x - w.x0, w.z - w.z0) || 1);
      if (!(ahead > STRAIGHT || long < 0.12)) Object.assign(w, { slot: total++ % STROKES, x0: w.x, z0: w.z });
      stroke(w.slot, w.x0, w.z0, x, z);
      w.x = x;
      w.z = z;
    });
  }
  function drawTracks(renderer, s) {
    if (Math.hypot(s.x - middle.x, s.z - middle.z) > RECENTRE) {
      middle.x = Math.round(s.x);
      middle.z = Math.round(s.z);
      stale = true;
    }
    if (highest >= 0) {
      tracks.line.clearUpdateRanges();
      tracks.line.addUpdateRange(lowest * 4, (highest - lowest + 1) * 4);
      tracks.line.needsUpdate = stale = true;
      lowest = Infinity;
      highest = -1;
    }
    if (!stale) return;
    stale = false;
    tracks.mesh.geometry.instanceCount = Math.min(total, STROKES);
    tracks.uMiddle.value.set(middle.x, middle.z);
    renderer.setRenderTarget(tracks.target);
    renderer.render(tracks.scene, flat);
    renderer.setRenderTarget(null);
  }
  function puff(s, deep, dt) {
    const speed = Math.abs(s.speed);
    owed = speed > 3 && s.grounded && deep ? Math.min(6, owed + dt * Math.min(75, speed * 5) * (0.35 + 0.65 * deep + 2 * s.slip)) : 0;
    const back = s.speed < 0 ? -1 : 1,
      c = Math.cos(s.heading),
      d = Math.sin(s.heading);
    for (; owed >= 1; owed--) {
      const rear = model.wheels.filter((w) => w.front === back < 0),
        { x: u, z: v } = rear[nextPuff % 2].pivot.position,
        side = Math.sign(v),
        r = Math.random;
      const kick = 0.32 + 0.3 * r(),
        out = side * (0.3 + r() * (0.5 + speed * 0.035));
      puffs.start.setXYZW(nextPuff, s.x + c * (u - 0.25 * back) - d * v, s.y - 0.36, s.z + d * (u - 0.25 * back) + c * v, clock);
      puffs.speed.setXYZW(nextPuff, s.vx * kick - d * out, 0.7 + r() * (0.6 + speed * 0.05), s.vz * kick + c * out, 0.1 + 0.1 * r() + 0.004 * speed);
      nextPuff = (nextPuff + 1) % PUFFS;
      puffs.start.needsUpdate = puffs.speed.needsUpdate = true;
    }
  }
  return {
    get strokes() {
      return Math.min(total, STROKES);
    },
    /** deep: how much snow lies under the wheels, 0 to 1. covered: a tunnel over the car. */
    update(renderer, camera, s, dt, { deep = 0, covered = false }) {
      clock += dt;
      const lies = state.weatherId === 'snow' && !covered,
        kind = covered ? null : FALL[state.weatherId];
      // The strokes stay in the ring while it does not snow, the next snowfall covers them.
      if (!lies && state.weatherId !== 'snow' && total) {
        total = 0;
        stale = true;
      }
      roll(s, lies && s.grounded, dt);
      drawTracks(renderer, s);
      uniforms.uTrail.value.set(camera.position.x - middle.x, camera.position.z - middle.z, state.weatherId === 'snow' ? 1 / WIDTH : 0);
      puffs.mesh.visible = lies;
      puffs.uClock.value = clock;
      if (lies && dt) puff(s, deep, dt);
      flakes.mesh.visible = Boolean(kind);
      if (!kind) return;
      // The cube travels with the camera, its flakes stay where they are in the world and fall.
      const angle = 0.6,
        wx = Math.cos(angle) * kind.wind,
        wz = Math.sin(angle) * kind.wind,
        share = (v) => (((v / BOX) % 1) + 1) % 1;
      camera.getWorldDirection(eye);
      eye.multiplyScalar(BOX * 0.27);
      flakes.uAhead.value.copy(eye);
      flakes.uAt.value.set(
        share(camera.position.x + eye.x - wx * clock),
        share(camera.position.y + eye.y + kind.speed * clock),
        share(camera.position.z + eye.z - wz * clock),
      );
      flakes.uPath.value.set(wx - s.vx, -kind.speed, wz - s.vz).multiplyScalar(kind.streak);
      const pixel = (2 * Math.tan((camera.fov * Math.PI) / 360)) / renderer.domElement.height;
      flakes.uFlake.value.set(kind.size, pixel, kind.alpha, kind === FALL.snow ? 0.22 : 0);
    },
  };
}
