/* Tiny instanced people: one draw call for everybody. Faces, hats, backpacks, wheeled suitcases, children, wheelchair users,
 * flight crew and ramp workers are all posed and toggled in the vertex shader with zero per-frame allocations. */
import { Builder, rgb, range } from './geo.js';
import { patchGloss } from './materials.js';

/* pose: 0..1 = walk phase (1 = two steps, about 1.5 m); or one of these */
export const POSE = { STAND: -1, WAVE: -2, MARSHAL: -3, CARRY: -4 };
/* colour for ramp workers (high-visibility vest + helmet) and flight crew (dark navy uniform + peaked cap) */
export const WORKER = '#ffe100';
export const CREW = '#1a2744';

const SKIN = rgb(0xe3b08c), TROUSERS = rgb(0x36415c), SHOE = rgb(0x24262b), HAIR = rgb(0x4a3527), WHITE = [1, 1, 1];
const EYE = rgb(0x1b1e24), SMILE = rgb(0x9e3e36), CHEEK = rgb(0xe3968a), NAVY = rgb(0x182542), GOLD = rgb(0xe8bd42);
const METAL = rgb(0xadb5bd), DARK = rgb(0x23262c), SEAT = rgb(0x2d3748);
const LIMB = { body: 0, legL: 1, legR: 2, armL: 3, armR: 4, helmet: 5, hair: 6, bag: 7, cap: 8, beanie: 9, crewCap: 10, backpack: 11, chair: 12 };

function figure() {
  const b = new Builder(), o = (part, color, glow = 0) => ({ part, color, glow });
  /* tintMode (stored in glow): 0 raw colour, 1 coat/vest, 2 reflective band / crew shirt, 3 skin tone, 4 accessory tint */
  for (const s of [1, -1]) {
    const leg = s > 0 ? LIMB.legR : LIMB.legL, arm = s > 0 ? LIMB.armR : LIMB.armL;
    b.tube([0, .86, s * .1], [0, .1, s * .1], .1, .07, 6, { ...o(leg, TROUSERS), open: true });
    b.box([.27, .11, .13], { at: [.045, .055, s * .1], bevel: 0, ...o(leg, SHOE) });
    b.tube([0, 1.38, s * .235], [.02, .94, s * .27], .068, .05, 5, { ...o(arm, WHITE, 1), open: true });
    b.tube([.02, .94, s * .27], [.02, .89, s * .27], .052, .052, 5, { ...o(arm, WHITE, 2), open: true });
    b.box([.09, .11, .08], { at: [.02, .84, s * .27], bevel: 0, ...o(arm, SKIN, 3) });
  }
  /* torso with mid reflective vest band (mode 2) and crew shirt V-collar (mode 2 at top front) */
  const torso = [[.8, .13, .19], [.98, .135, .19], [1.02, .137, .192], [1.1, .14, .195], [1.14, .14, .196], [1.34, .135, .215], [1.44, .075, .11]];
  for (let i = 0; i < torso.length - 1; i++) {
    const [p, q] = [torso[i], torso[i + 1]], ym = (p[0] + q[0]) / 2, band = ym > 1.0 && ym < 1.12 ? 2 : 1;
    b.surf((u, v) => [Math.cos(v) * (p[1] + (q[1] - p[1]) * u), p[0] + (q[0] - p[0]) * u, Math.sin(v) * (p[2] + (q[2] - p[2]) * u)], [0, 1], range(8, 0, Math.PI * 2), { out: (P) => [P[0], .05, P[2]], ...o(LIMB.body, i ? WHITE : TROUSERS, i ? band : 0) });
  }
  /* neck & rounded head (tintMode 3 = varied natural skin tone) */
  b.lathe([0, 1.44, 0], [0, 1, 0], [[0, .055], [.05, .12], [.17, .142], [.28, .105], [.32, .01]], 8, o(LIMB.body, SKIN, 3));
  /* friendly face facing +x: two eyes, rosy cheeks and a small curved smile (3 convex quads, all +x outward) */
  const faceQuad = (x, y0, y1, z0, z1, col) => b.poly([[x, y0, z1], [x, y0, z0], [x, y1, z0], [x, y1, z1]], o(LIMB.body, col));
  for (const s of [1, -1]) {
    const ez = s > 0 ? [.034, .062] : [-.062, -.034], cz = s > 0 ? [.062, .09] : [-.09, -.062];
    faceQuad(.136, 1.615, 1.644, ez[0], ez[1], EYE);
    faceQuad(.127, 1.568, 1.59, cz[0], cz[1], CHEEK);
  }
  const sm = [[.136, 1.564, -.044], [.142, 1.55, -.018], [.142, 1.55, .018], [.136, 1.564, .044]];
  for (let i = 0; i < 3; i++) { const p = sm[i], q = sm[i + 1]; b.poly([q, p, [p[0], p[1] + .013, p[2]], [q[0], q[1] + .013, q[2]]], o(LIMB.body, SMILE)); }

  /* hair cap (LIMB.hair) */
  b.surf((u, v) => { const r = .154 * Math.cos(u), y = Math.sin(u) * .16; return [Math.cos(v) * r - .015, 1.6 + y + (Math.cos(v) < -.2 ? 0 : .02), Math.sin(v) * r]; }, [-.15, .5, 1.4], range(7, 0, Math.PI * 2), { out: (P) => [P[0], P[1] - 1.55, P[2]], ...o(LIMB.hair, HAIR) });
  /* worker safety helmet (LIMB.helmet) */
  b.lathe([0, 1.61, 0], [0, 1, 0], [[0, .19], [.03, .16], [.13, .11], [.17, .01]], 7, o(LIMB.helmet, WHITE));
  /* baseball cap with front visor (LIMB.cap) */
  b.lathe([0, 1.64, 0], [0, 1, 0], [[0, .155], [.08, .13], [.14, .01]], 7, o(LIMB.cap, WHITE, 4));
  b.poly([[.05, 1.645, -.11], [.25, 1.635, -.08], [.27, 1.635, 0], [.25, 1.635, .08], [.05, 1.645, .11]], { ...o(LIMB.cap, WHITE, 4), both: true });
  /* cozy knit beanie with rolled cuff and pom-pom (LIMB.beanie) */
  b.lathe([0, 1.63, 0], [0, 1, 0], [[0, .165], [.06, .162], [.14, .11], [.18, .01]], 7, o(LIMB.beanie, WHITE, 4));
  b.box([.075, .075, .075], { at: [0, 1.84, 0], bevel: 0, ...o(LIMB.beanie, WHITE) });
  /* peaked pilot/flight-crew cap with gold band, plus crisp white shirt V-front, tie & shoulder epaulettes (LIMB.crewCap) */
  b.lathe([0, 1.64, 0], [0, 1, 0], [[0, .156], [.045, .178], [.11, .165], [.125, .01]], 7, o(LIMB.crewCap, NAVY));
  b.lathe([0, 1.652, 0], [0, 1, 0], [[0, .162], [.024, .162]], 7, o(LIMB.crewCap, GOLD));
  b.poly([[.04, 1.645, -.11], [.23, 1.628, -.075], [.23, 1.628, .075], [.04, 1.645, .11]], { ...o(LIMB.crewCap, DARK), both: true });
  b.poly([[.139, 1.4, -.055], [.139, 1.4, .055], [.148, 1.24, 0]], { ...o(LIMB.crewCap, WHITE), both: true });
  b.poly([[.144, 1.39, -.014], [.144, 1.39, .014], [.15, 1.26, .012], [.15, 1.26, -.012]], { ...o(LIMB.crewCap, NAVY), both: true });
  for (const s of [1, -1]) b.box([.07, .025, .09], { at: [0, 1.4, s * .17], bevel: 0, ...o(LIMB.crewCap, GOLD) });

  /* backpack on the back (LIMB.backpack) */
  b.box([.18, .4, .3], { at: [-.22, 1.15, 0], bevel: 0, ...o(LIMB.backpack, WHITE, 4) });
  b.box([.08, .18, .22], { at: [-.31, 1.07, 0], bevel: 0, ...o(LIMB.backpack, DARK) });

  /* wheeled trolley suitcase with rolling wheels and telescoping handle (LIMB.bag) */
  b.box([.34, .48, .2], { at: [-.42, .35, .36], bevel: 0, ...o(LIMB.bag, WHITE) });
  for (const dx of [-.12, .12]) b.box([.1, .11, .16], { at: [-.42 + dx, .055, .36], bevel: 0, ...o(LIMB.bag, DARK) });
  for (const dz of [-.05, .05]) b.tube([-.28, .58, .36 + dz], [-.04, .85, .3 + dz * .5], .012, .012, 3, { ...o(LIMB.bag, METAL), open: true });
  b.box([.04, .035, .12], { at: [-.04, .86, .3], bevel: 0, ...o(LIMB.bag, DARK) });

  /* wheelchair (LIMB.chair): rear wheels, front casters, seat, backrest, armrests and footrests */
  b.box([.42, .07, .46], { at: [.02, .48, 0], bevel: 0, ...o(LIMB.chair, SEAT) });
  b.box([.07, .48, .46], { at: [-.2, .74, 0], bevel: 0, ...o(LIMB.chair, SEAT) });
  b.box([.14, .03, .42], { at: [.36, .16, 0], bevel: 0, ...o(LIMB.chair, DARK) });
  for (const s of [1, -1]) {
    /* large rear wheel + silver push rim */
    b.lathe([-.06, .31, s * .29], [0, 0, 1], [[-.028, .25], [-.028, .31], [.028, .31], [.028, .25]], 8, o(LIMB.chair, DARK));
    b.lathe([-.06, .31, s * .325], [0, 0, 1], [[-.01, .23], [.01, .23]], 8, o(LIMB.chair, METAL));
    for (let k = 0; k < 2; k++) { const a = k * Math.PI / 2; b.tube([-.06 - Math.cos(a) * .25, .31 - Math.sin(a) * .25, s * .29], [-.06 + Math.cos(a) * .25, .31 + Math.sin(a) * .25, s * .29], .01, .01, 3, { ...o(LIMB.chair, METAL), open: true }); }
    /* front caster wheel & side frame / armrest / push handle */
    b.box([.16, .16, .04], { at: [.28, .08, s * .25], bevel: 0, ...o(LIMB.chair, DARK) });
    b.tube([-.06, .31, s * .25], [.28, .12, s * .25], .02, .02, 3, { ...o(LIMB.chair, METAL), open: true });
    b.tube([-.22, .48, s * .24], [-.22, 1.02, s * .24], .02, .02, 3, { ...o(LIMB.chair, METAL), open: true });
    b.tube([-.22, 1.02, s * .24], [-.33, 1.02, s * .24], .022, .022, 3, { ...o(LIMB.chair, DARK), open: true });
    b.tube([-.2, .72, s * .25], [.22, .72, s * .25], .022, .022, 3, { ...o(LIMB.chair, DARK), open: true });
    b.tube([.22, .48, s * .24], [.36, .17, s * .21], .018, .018, 3, { ...o(LIMB.chair, METAL), open: true });
  }
  return b;
}

const HEAD = `attribute float limb; attribute float tintMode;
attribute vec4 who;   // phase, role (0 pax, 1 worker, 2 crew), bagMode (0 none, 1 trolley, 2 backpack), waveClock
attribute vec4 extra; // hatMode (0 hair, 1 cap, 2 beanie, 3 helmet, 4 crewCap), chair (0/1), skinSeed, colorSeed
vec3 bend( vec3 p, float hip, float a ) { float c = cos( a ), s = sin( a ); vec2 q = vec2( p.x, p.y - hip ); return vec3( c * q.x - s * q.y, s * q.x + c * q.y + hip, p.z ); }
vec3 lift( vec3 p, float side, float a ) { float c = cos( a ), s = sin( a ) * side; vec2 q = vec2( p.y - 1.36, p.z - side * .22 ); return vec3( p.x, c * q.x + s * q.y + 1.36, -s * q.x + c * q.y + side * .22 ); }
vec3 posePerson( vec3 p ) {
  float ph = who.x, walk = step( 0., ph ), w = sin( ph * 6.2831853 ) * walk;
  float hat = extra.x, chair = extra.y, bag = who.z;
  bool hide = false;
  if ( limb == 5. && abs( hat - 3. ) > .4 ) hide = true;
  if ( limb == 6. && hat > .4 ) hide = true;
  if ( limb == 8. && abs( hat - 1. ) > .4 ) hide = true;
  if ( limb == 9. && abs( hat - 2. ) > .4 ) hide = true;
  if ( limb == 10. && abs( hat - 4. ) > .4 ) hide = true;
  if ( limb == 7. && abs( bag - 1. ) > .4 ) hide = true;
  if ( limb == 11. && abs( bag - 2. ) > .4 ) hide = true;
  if ( limb == 12. && chair < .5 ) hide = true;
  if ( hide ) return vec3( 0., chair > .5 ? .78 : 1.15, 0. );
  if ( limb == 12. ) return p;
  if ( chair > .5 ) {
    if ( limb == 1. || limb == 2. ) {
      float t = clamp( (.86 - p.y) / .86, 0., 1. );
      p = vec3( p.x * .6 + .34 * sin( t * 1.45 ), .5 - .36 * t, p.z * 1.05 );
      return p;
    }
    if ( ph < -1.5 && ph > -2.5 && limb == 4. ) p = lift( p, 1., 2.55 + sin( who.w ) * .3 );
    else if ( limb == 3. || limb == 4. ) p = bend( p, 1.36, .52 + w * .28 );
    p.y -= .34; p.x -= .02;
    return p;
  }
  if ( limb == 1. ) p = bend( p, .86, w * .62 );
  if ( limb == 2. ) p = bend( p, .86, -w * .62 );
  if ( ph < -1.5 && ph > -2.5 && limb == 4. ) p = lift( p, 1., 2.65 + sin( who.w ) * .35 );
  else if ( ph < -2.5 && ph > -3.5 && limb >= 3. && limb <= 4. ) p = lift( p, limb == 4. ? 1. : -1., 1.9 + sin( who.w ) * .75 );
  else if ( ph < -3.5 && limb >= 3. && limb <= 4. ) p = bend( p, 1.36, 1.25 );
  else {
    if ( limb == 3. ) p = bend( p, 1.36, -w * .5 );
    if ( limb == 4. ) p = bend( p, 1.36, abs( bag - 1. ) < .4 ? -.35 : w * .5 );
  }
  p.y += abs( cos( ph * 6.2831853 ) ) * .035 * walk;
  return p;
}`;

const COLOUR = `
#if defined( USE_INSTANCING_COLOR )
  float role = who.y;
  if ( tintMode > 3.5 ) {
    vColor.xyz = mix( vec3( .82, .25, .18 ), instanceColor.yzx * .85 + vec3( .15 ), fract( extra.w * 5.31 ) );
  } else if ( tintMode > 2.5 ) {
    vec3 lightSkin = vec3( .86, .57, .42 ), medSkin = vec3( .62, .36, .22 ), deepSkin = vec3( .24, .12, .07 );
    float sk = extra.z;
    vColor.xyz = sk < .55 ? mix( lightSkin, medSkin, sk / .55 ) : mix( medSkin, deepSkin, ( sk - .55 ) / .45 );
  } else if ( tintMode > 1.5 ) {
    if ( role > 1.5 ) vColor.xyz = ( limb == 3. || limb == 4. ) ? vec3( .82, .62, .14 ) : vec3( .02, .038, .095 );
    else if ( role > .5 ) vColor.xyz = ( limb == 3. || limb == 4. ) ? vec3( .035, .055, .13 ) : vec3( .95 );
    else vColor.xyz = instanceColor.xyz;
  } else if ( tintMode > .5 ) {
    if ( role > 1.5 ) vColor.xyz = vec3( .02, .038, .095 );
    else if ( role > .5 && ( limb == 3. || limb == 4. ) ) vColor.xyz = vec3( .035, .055, .13 );
    else vColor.xyz = instanceColor.xyz;
  } else {
    vColor.xyz = color.xyz;
  }
  if ( limb == 6. ) vColor.xyz = mix( vec3( .035, .02, .012 ), vec3( .55, .34, .12 ), fract( extra.w * 7.13 ) * fract( extra.w * 7.13 ) );
  if ( limb == 7. && color.r > .5 ) vColor.xyz = role > 1.5 ? vec3( .025, .035, .065 ) : mix( vec3( .02, .03, .06 ), instanceColor.zxy, .65 );
#endif`;

export function createCrowd(THREE, { max = 100 } = {}) {
  const b = figure(), g = b.geometry(THREE, { skin: false });
  const who = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4);
  const extra = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4);
  g.setAttribute('limb', new THREE.Float32BufferAttribute(b.part, 1));
  g.setAttribute('tintMode', new THREE.Float32BufferAttribute(b.glow, 1));
  g.setAttribute('who', who); who.setUsage(THREE.DynamicDrawUsage);
  g.setAttribute('extra', extra); extra.setUsage(THREE.DynamicDrawUsage);
  g.deleteAttribute('uv');
  const patch = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + HEAD)
      .replace('#include <begin_vertex>', 'vec3 transformed = posePerson( position );')
      .replace('#include <color_vertex>', '#include <color_vertex>' + COLOUR);
  };
  const material = patchGloss(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .75 }), .02, .12), gloss = material.onBeforeCompile;
  material.onBeforeCompile = (s) => { gloss(s); patch(s); }; material.customProgramCacheKey = () => 'findel-people-v2';
  const mesh = new THREE.InstancedMesh(g, material, max), depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  depth.onBeforeCompile = patch; depth.customProgramCacheKey = () => 'findel-people-depth-v2';
  mesh.customDepthMaterial = depth; mesh.castShadow = true; mesh.frustumCulled = false; mesh.count = 0;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const m = new THREE.Matrix4(), c = new THREE.Color(), size = new THREE.Vector3(), group = new THREE.Group();
  group.add(mesh); mesh.setColorAt(0, c.set(0xffffff));
  return {
    group, stats: { tris: b.tris, calls: 1 },
    /* h = heading (0 = +x); hats, backpacks, suitcases, children, wheelchair users and crew follow `id` deterministically (the slot, if none is given) */
    set(i, x, y, z, h, pose = POSE.STAND, colour = '#4f7fbf', id = i) {
      if (i >= max) return;
      const worker = colour === WORKER || colour === 0xffe100;
      const explicitCrew = colour === CREW || colour === 0x1a2744;
      const seed = (id * .6180339) % 1, skinSeed = ((id * .381966 + .17) % 1);
      const crew = !worker && (explicitCrew || (id % 10 === 8 && pose > POSE.WAVE + .5));
      const chair = !worker && !crew && id % 11 === 5 && pose > POSE.MARSHAL + .5;
      const child = !worker && !crew && !chair && id % 7 === 3;
      const k = child ? .68 + seed * .07 : .94 + seed * .11;
      m.makeRotationY(-h).scale(size.set(child ? k * 1.06 : k, k, child ? k * 1.06 : k)).setPosition(x, y, z);
      mesh.setMatrixAt(i, m); mesh.setColorAt(i, c.set(colour));
      const role = worker ? 1 : crew ? 2 : 0;
      const hat = worker ? 3 : crew ? 4 : id % 6 === 1 ? 1 : id % 6 === 4 ? 2 : 0;
      const canBag = !worker && !chair && pose > POSE.WAVE + .5;
      const bagMode = !canBag ? 0 : crew ? 1 : child ? (id % 2 ? 2 : 0) : id % 5 < 2 ? 1 : id % 5 === 2 ? 2 : 0;
      const wave = pose <= POSE.WAVE + .5 && pose > POSE.CARRY + .5;
      who.setXYZW(i, pose, role, bagMode, wave ? performance.now() / 260 + i : seed);
      extra.setXYZW(i, hat, chair ? 1 : 0, skinSeed, seed);
    },
    commit(count) { mesh.count = Math.min(count, max); mesh.visible = count > 0; mesh.instanceMatrix.needsUpdate = true; mesh.instanceColor.needsUpdate = true; who.needsUpdate = true; extra.needsUpdate = true; },
    dispose() { g.dispose(); material.dispose(); depth.dispose(); mesh.dispose(); },
  };
}
