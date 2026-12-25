/* Tiny instanced people: one draw call for everybody. The walk, wave and marshalling are bent in the vertex shader. */
import { Builder, rgb, range } from './geo.js';
import { patchGloss } from './materials.js';

/* pose: 0..1 = walk phase (1 = two steps, about 1.5 m); or one of these */
export const POSE = { STAND: -1, WAVE: -2, MARSHAL: -3, CARRY: -4 };
/* colour for ramp workers: high-visibility vest with white bands and a helmet */
export const WORKER = '#ffe100';

const SKIN = rgb(0xe3b08c), TROUSERS = rgb(0x36415c), SHOE = rgb(0x24262b), HAIR = rgb(0x4a3527), WHITE = [1, 1, 1];
const LIMB = { body: 0, legL: 1, legR: 2, armL: 3, armR: 4, helmet: 5, hair: 6, bag: 7 };

function figure() {
  const b = new Builder(), o = (part, color, glow = 0) => ({ part, color, glow });   // glow 1 = takes the instance colour, 2 = vest band
  for (const s of [1, -1]) {
    const leg = s > 0 ? LIMB.legR : LIMB.legL, arm = s > 0 ? LIMB.armR : LIMB.armL;
    b.tube([0, .86, s * .1], [0, .1, s * .1], .1, .07, 6, { ...o(leg, TROUSERS), open: true }); b.box([.27, .11, .13], { at: [.045, .055, s * .1], bevel: 0, ...o(leg, SHOE) });
    b.tube([0, 1.38, s * .235], [.02, .9, s * .27], .068, .05, 5, { ...o(arm, WHITE, 1), open: true }); b.box([.09, .11, .08], { at: [.02, .85, s * .27], bevel: 0, ...o(arm, SKIN) });
  }
  const torso = [[.8, .13, .19], [.98, .135, .19], [1.02, .137, .192], [1.1, .14, .195], [1.14, .14, .196], [1.36, .135, .215], [1.46, .07, .1]], bands = (y) => (y > 1.0 && y < 1.12 ? 2 : 1);
  for (let i = 0; i < torso.length - 1; i++) { const [p, q] = [torso[i], torso[i + 1]], g = bands((p[0] + q[0]) / 2); b.surf((u, v) => [Math.cos(v) * (p[1] + (q[1] - p[1]) * u), p[0] + (q[0] - p[0]) * u, Math.sin(v) * (p[2] + (q[2] - p[2]) * u)], [0, 1], range(8, 0, Math.PI * 2), { out: (P) => [P[0], .05, P[2]], ...o(LIMB.body, i ? WHITE : TROUSERS, i ? g : 0) }); }
  b.lathe([0, 1.44, 0], [0, 1, 0], [[0, .05], [.05, .12], [.17, .14], [.28, .1], [.32, .01]], 8, o(LIMB.body, SKIN));
  b.surf((u, v) => { const r = .155 * Math.cos(u), y = Math.sin(u) * .16; return [Math.cos(v) * r - .015, 1.6 + y + (Math.cos(v) < -.2 ? 0 : .02), Math.sin(v) * r]; }, [-.15, .4, .9, 1.5], range(8, 0, Math.PI * 2), { out: (P) => [P[0], P[1] - 1.55, P[2]], ...o(LIMB.hair, HAIR) });
  b.lathe([0, 1.6, 0], [0, 1, 0], [[0, .19], [.02, .165], [.1, .14], [.16, .06], [.17, .005]], 8, o(LIMB.helmet, WHITE));
  b.box([.34, .5, .2], { at: [-.42, .33, .36], bevel: .04, ...o(LIMB.bag, WHITE) }); b.tube([-.28, .58, .36], [-.02, .86, .3], .015, .015, 4, { ...o(LIMB.bag, SHOE), open: true });
  return b;
}

const HEAD = `attribute float limb; attribute float tintMode; attribute vec4 who; // phase, vest, trolley, seed
vec3 bend( vec3 p, float hip, float a ) { float c = cos( a ), s = sin( a ); vec2 q = vec2( p.x, p.y - hip ); return vec3( c * q.x - s * q.y, s * q.x + c * q.y + hip, p.z ); }
vec3 lift( vec3 p, float side, float a ) { float c = cos( a ), s = sin( a ) * side; vec2 q = vec2( p.y - 1.36, p.z - side * .22 ); return vec3( p.x, c * q.x + s * q.y + 1.36, -s * q.x + c * q.y + side * .22 ); }
vec3 posePerson( vec3 p ) {
  float ph = who.x, walk = step( 0., ph ), w = sin( ph * 6.2831853 ) * walk;
  if ( limb == 1. ) p = bend( p, .86, w * .62 ); if ( limb == 2. ) p = bend( p, .86, -w * .62 );
  if ( ph < -1.5 && ph > -2.5 && limb == 4. ) p = lift( p, 1., 2.65 + sin( who.w ) * .35 );
  else if ( ph < -2.5 && ph > -3.5 && limb >= 3. && limb <= 4. ) p = lift( p, limb == 4. ? 1. : -1., 1.9 + sin( who.w ) * .75 );
  else if ( ph < -3.5 && limb >= 3. && limb <= 4. ) p = bend( p, 1.36, 1.25 );
  else { if ( limb == 3. ) p = bend( p, 1.36, -w * .5 ); if ( limb == 4. ) p = bend( p, 1.36, who.z > .5 ? -.35 : w * .5 ); }
  if ( ( limb == 5. && who.y < .5 ) || ( limb == 6. && who.y > .5 ) || ( limb == 7. && who.z < .5 ) ) p = vec3( 0., 1.2, 0. );
  p.y += abs( cos( ph * 6.2831853 ) ) * .035 * walk; return p;
}`;
const COLOUR = `
#if defined( USE_INSTANCING_COLOR )
  vColor.xyz = tintMode > .5 ? instanceColor.xyz : color.xyz;
  if ( who.y > .5 && tintMode > 1.5 ) vColor.xyz = vec3( .95 );
  if ( who.y > .5 && ( limb == 3. || limb == 4. ) && tintMode > .5 ) vColor.xyz = vec3( .035, .055, .13 );
  if ( limb == 6. ) vColor.xyz = mix( vec3( .035, .02, .012 ), vec3( .5, .3, .1 ), fract( who.w * 7.13 ) * fract( who.w * 7.13 ) );
  if ( limb == 7. && color.r > .5 ) vColor.xyz = mix( vec3( .02, .03, .06 ), instanceColor.zxy, .6 );
#endif`;

export function createCrowd(THREE, { max = 100 } = {}) {
  const b = figure(), g = b.geometry(THREE, { skin: false }), who = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4);
  g.setAttribute('limb', new THREE.Float32BufferAttribute(b.part, 1)); g.setAttribute('tintMode', new THREE.Float32BufferAttribute(b.glow, 1)); g.setAttribute('who', who); who.setUsage(THREE.DynamicDrawUsage); g.deleteAttribute('uv');
  const patch = (s) => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + HEAD).replace('#include <begin_vertex>', 'vec3 transformed = posePerson( position );').replace('#include <color_vertex>', '#include <color_vertex>' + COLOUR); };
  const material = patchGloss(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .75 }), .02, .12), gloss = material.onBeforeCompile; material.onBeforeCompile = (s) => { gloss(s); patch(s); }; material.customProgramCacheKey = () => 'findel-people';
  const mesh = new THREE.InstancedMesh(g, material, max), depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }); depth.onBeforeCompile = patch; depth.customProgramCacheKey = () => 'findel-people-depth';
  mesh.customDepthMaterial = depth; mesh.castShadow = true; mesh.frustumCulled = false; mesh.count = 0; mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); const m = new THREE.Matrix4(), c = new THREE.Color(), size = new THREE.Vector3(), group = new THREE.Group(); group.add(mesh); mesh.setColorAt(0, c.set(0xffffff));
  return {
    group, stats: { tris: b.tris },
    /* h = heading like everywhere (0 = +x); trolley cases and hair follow the index, so nobody changes looks while walking */
    set(i, x, y, z, h, pose = POSE.STAND, colour = '#4f7fbf') {
      if (i >= max) return; const worker = colour === WORKER || colour === 0xffe100, seed = (i * .61803) % 1, k = .94 + seed * .12; m.makeRotationY(-h).scale(size.set(k, k, k)).setPosition(x, y, z); mesh.setMatrixAt(i, m); mesh.setColorAt(i, c.set(colour));
      const wave = pose <= POSE.WAVE + .5 && pose > POSE.CARRY + .5; who.setXYZW(i, pose, worker ? 1 : 0, !worker && pose > POSE.WAVE + .5 && i % 5 < 2 ? 1 : 0, wave ? performance.now() / 260 + i : seed);
    },
    commit(count) { mesh.count = Math.min(count, max); mesh.visible = count > 0; mesh.instanceMatrix.needsUpdate = true; mesh.instanceColor.needsUpdate = true; who.needsUpdate = true; },
    dispose() { g.dispose(); material.dispose(); depth.dispose(); mesh.dispose(); },
  };
}
