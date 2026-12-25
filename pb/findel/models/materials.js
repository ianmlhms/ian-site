/* Painted metal and glass. A cheap Fresnel term mirrors the hemisphere light (sky above, ground below) so curved skin reads as glossy
 * without an environment map; it follows the scene's day and night by itself. */

const SKY = `
  vec3 fV = normalize( vViewPosition ), fR = reflect( -fV, normal );
  float fUp = dot( fR, ( viewMatrix * vec4( 0., 1., 0., 0. ) ).xyz ), fF = pow( 1. - saturate( dot( normal, fV ) ), 3. );
  vec3 fSky = ambientLightColor * .6, fGround = fSky * .4;
  #if NUM_HEMI_LIGHTS > 0
    fSky += hemisphereLights[ 0 ].skyColor; fGround += hemisphereLights[ 0 ].groundColor * .7;
  #endif
  vec3 fMirror = mix( fGround, mix( fSky * 1.15, fSky * .7, saturate( fUp ) ), smoothstep( -.06, .1, fUp ) ) * RECIPROCAL_PI;
  outgoingLight += fMirror * ( GLOSS_A + GLOSS_B * fF ) GLASSY;
  #include <opaque_fragment>`;

export function patchGloss(material, a, b, glow = false) {
  material.onBeforeCompile = (s) => {
    s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', SKY.replace('GLOSS_A', a.toFixed(3)).replace('GLOSS_B', b.toFixed(3)).replace('GLASSY', glow === true && a < .05 ? '* ( 1. + 3. * vGlow )' : ''));
    if (!glow) return;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float glow; varying float vGlow;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvGlow = glow;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vGlow;').replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance *= vGlow;');
  };
  material.customProgramCacheKey = () => `findel-gloss-${a}-${b}-${glow}`;
  return material;
}

const WARM = 0xffcf8a;
export const skinMaterial = (THREE, map, glowMap, metal = false) => patchGloss(new THREE.MeshStandardMaterial({ map, emissiveMap: glowMap, emissive: WARM, emissiveIntensity: 0, vertexColors: true, roughness: metal ? .24 : .4, metalness: metal ? .35 : 0 }), metal ? .08 : .035, metal ? .85 : .5);
export const glassMaterial = (THREE) => patchGloss(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .12, metalness: 0, emissive: WARM, emissiveIntensity: 0, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4 }), .1, 1.1, true);
/* vertex-coloured vehicles and people */
export const paintMaterial = (THREE, opt = {}, glass = false) => patchGloss(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .5, metalness: 0, ...opt }), .03, .3, glass);
/* vehicles use the glow attribute as 'glassy' */

let blurTexture = null;
export function propBlurMaterial(THREE) {
  if (!blurTexture) {
    const cv = document.createElement('canvas'); cv.width = cv.height = 256; const c = cv.getContext('2d'), g = c.createRadialGradient(128, 128, 14, 128, 128, 127);
    for (const [t, a] of [[0, 0], [.08, .5], [.5, .3], [.9, .2]]) g.addColorStop(t, `rgba(52,54,60,${a})`); g.addColorStop(.915, 'rgba(242,192,25,.5)'); g.addColorStop(.985, 'rgba(242,192,25,.42)'); g.addColorStop(1, 'rgba(242,192,25,0)'); c.fillStyle = g; c.fillRect(0, 0, 256, 256);
    c.globalCompositeOperation = 'destination-out'; for (let i = 0; i < 6; i++) { const s = c.createConicGradient(i * Math.PI / 3, 128, 128); s.addColorStop(0, 'rgba(0,0,0,.55)'); s.addColorStop(.11, 'rgba(0,0,0,0)'); s.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = s; c.fillRect(0, 0, 256, 256); }
    blurTexture = new THREE.CanvasTexture(cv); blurTexture.colorSpace = THREE.SRGBColorSpace;
  }
  return new THREE.MeshLambertMaterial({ map: blurTexture, transparent: true, depthWrite: false, side: THREE.DoubleSide, opacity: 0 });
}
