/* All lamps of one plane or vehicle in one additive draw call: camera-facing glows that stay visible far away, plus soft landing beams. */

const VERT = `
#include <common>
#include <fog_pars_vertex>
#include <logdepthbuf_pars_vertex>
attribute vec3 tint; attribute vec3 aim; attribute vec4 lamp; // lamp: corner xy, size, kind
uniform float uPower[8]; uniform float uHeight;
varying vec3 vTint; varying vec2 vCorner; varying float vBeam;
void main() {
  int kind = int( lamp.w + .5 ); float power = uPower[ kind ]; vTint = tint * power; vCorner = lamp.xy; vBeam = kind == 5 ? 1. : 0.;
  vec4 mvPosition = modelViewMatrix * vec4( position, 1. );
  if ( kind != 5 ) {
    vec3 dir = normalize( ( modelViewMatrix * vec4( aim, 0. ) ).xyz ), eye = normalize( -mvPosition.xyz ); float face = dot( dir, eye );
    float facing = dot( aim, aim ) > .01 ? ( kind == 2 || kind == 4 ? pow( saturate( face ), 3. ) : smoothstep( -.25, .35, face ) ) : 1.;
    vTint *= facing; float size = max( lamp.z * mix( .55, 1., facing ), -mvPosition.z * ( kind == 2 ? .0075 : .003 ) * 900. / max( uHeight, 500. ) * min( 1., 2.14 / projectionMatrix[1][1] ) ) * step( .004, power * facing );
    mvPosition.xy += lamp.xy * size; mvPosition.z += min( .5, lamp.z * .4 );
  } else { vec3 nrm = normalize( ( modelViewMatrix * vec4( 0., cos( lamp.x ), sin( lamp.x ), 0. ) ).xyz ), eye = normalize( -mvPosition.xyz ); float along = dot( normalize( ( modelViewMatrix * vec4( aim, 0. ) ).xyz ), eye ); // soft rim: a cone of light has no edge
    vTint *= pow( abs( dot( nrm, eye ) ) / max( .2, sqrt( 1. - along * along ) ), 2.5 ) * ( 1. - smoothstep( .6, .97, abs( along ) ) ); if ( power < .004 ) mvPosition = vec4( 0., 0., 9., 1. ); }
  gl_Position = projectionMatrix * mvPosition;
  #include <logdepthbuf_vertex>
  #include <fog_vertex>
}`;
const FRAG = `
#include <common>
#include <fog_pars_fragment>
#include <logdepthbuf_pars_fragment>
varying vec3 vTint; varying vec2 vCorner; varying float vBeam;
void main() {
  #include <logdepthbuf_fragment>
  float a; vec3 c;
  if ( vBeam > .5 ) { a = pow( 1. - vCorner.y, 2.6 ) * .13; c = vTint; }
  else { float r = length( vCorner ); a = pow( saturate( 1. - r ), 2.6 ) * .8 + smoothstep( .24, .12, r ); c = mix( vTint, vec3( length( vTint ) * .75 ), smoothstep( .22, .05, r ) * .75 ); }
  float f = 1.;
  #ifdef USE_FOG
    #ifdef FOG_EXP2
      f = exp( -fogDensity * fogDensity * vFogDepth * vFogDepth * .45 );
    #else
      f = 1. - .8 * smoothstep( fogNear, fogFar, vFogDepth );
    #endif
  #endif
  gl_FragColor = vec4( c * a * f, 1. );
  #include <colorspace_fragment>
}`;

export const LAMP = { nav: 0, beacon: 1, landing: 2, strobe: 3, taxi: 4, beam: 5, head: 6, amber: 7 };

/* lamps: { at, tint:[r,g,b], size, kind, aim? }; beams: { at, to, r } */
export function lampGeometry(THREE, lamps, beams = []) {
  const pos = [], tint = [], aim = [], lamp = [], idx = [];
  for (const l of lamps) { const b = pos.length / 3; for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { pos.push(...l.at); tint.push(...l.tint); aim.push(...(l.aim || [0, 0, 0])); lamp.push(x, y, l.size, l.kind); } idx.push(b, b + 1, b + 2, b, b + 2, b + 3); }
  for (const { at, to, r } of beams) {
    const n = 16, b = pos.length / 3, d = new THREE.Vector3(to[0] - at[0], to[1] - at[1], to[2] - at[2]).normalize();
    for (let i = 0; i <= n; i++) for (const e of [0, 1]) { const a = i / n * Math.PI * 2, c = e ? to : at, q = e ? r : .1; pos.push(c[0], c[1] + Math.cos(a) * q, c[2] + Math.sin(a) * q); tint.push(1, .95, .82); aim.push(d.x, d.y, d.z); lamp.push(a, e, 0, LAMP.beam); }
    for (let i = 0; i < n; i++) idx.push(b + i * 2, b + i * 2 + 1, b + i * 2 + 2, b + i * 2 + 1, b + i * 2 + 3, b + i * 2 + 2);
  }
  const g = new THREE.BufferGeometry(), F = THREE.Float32BufferAttribute;
  g.setAttribute('position', new F(pos, 3)); g.setAttribute('tint', new F(tint, 3)); g.setAttribute('aim', new F(aim, 3)); g.setAttribute('lamp', new F(lamp, 4)); g.setIndex(idx); g.computeBoundingSphere(); g.boundingSphere.radius += 2; return g;
}

export function lampMesh(THREE, geometry) {
  const power = new Float32Array(8);
  const material = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uPower: { value: null }, uHeight: { value: 900 } }]), fog: true, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor, side: THREE.DoubleSide });
  material.uniforms.uPower.value = power;
  const mesh = new THREE.Mesh(geometry, material); mesh.visible = false; mesh.renderOrder = 5; mesh.raycast = () => {};
  mesh.onBeforeRender = (renderer) => { material.uniforms.uHeight.value = renderer.domElement.height; };
  return { mesh, power, refresh() { let on = false; for (let i = 0; i < 8; i++) if (power[i] > .003) on = true; mesh.visible = on; } };
}
