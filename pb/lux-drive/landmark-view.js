/* The landmarks in the scene: one mesh per landmark (so a landmark out of view costs no draw call), all with the shared
 * solid material (vertex colours + the painted light of the game).  The soups come from landmarks.js. */
const THREE = window.THREE;
/** The sights of the city that are lit from the ground at night. */
const FLOODLIT = new Set(['pont-adolphe', 'pont-rouge', 'philharmonie', 'cathedrale', 'palais-grand-ducal', 'gelle-fra', 'oberanven-kierch', 'bock', 'passerelle', 'fort-thuengen', 'mudam', 'bcee', 'gare-centrale']);

export function createLandmarkView({ scene, landmarks, material, floodMaterial }) {
  // CAMPUS: flat painted ground (info.decal) is drawn with a polygon offset, so it never flickers against the terrain tiles; it shares the uniforms
  const decalMaterial = new THREE.ShaderMaterial({
    uniforms: material.uniforms, vertexShader: material.vertexShader, fragmentShader: material.fragmentShader, side: THREE.DoubleSide,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4,
  });
  const group = new THREE.Group();
  group.name = 'luxdrive-landmarks';
  const meshes = [];
  let triangles = 0;
  for (const lm of landmarks.list) {
    const s = lm.soup;
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(s.pos, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(s.nor, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(s.col, 3));
    geometry.setIndex(s.idx.length > 65535 ? new THREE.Uint32BufferAttribute(s.idx, 1) : new THREE.Uint16BufferAttribute(s.idx, 1));
    const flood = FLOODLIT.has(lm.id);
    if (flood) geometry.setAttribute('aFlood', new THREE.Float32BufferAttribute(Float32Array.from({ length: s.pos.length / 3 }, (_, i) => s.pos[i * 3 + 1] - lm.bottom), 1));
    geometry.computeBoundingSphere();
    const mesh = new THREE.Mesh(geometry, lm.info.decal ? decalMaterial : flood ? floodMaterial : material);
    mesh.name = `landmark ${lm.id}`;
    mesh.matrixAutoUpdate = false;
    group.add(mesh);
    meshes.push(mesh);
    triangles += s.triangleCount;
  }
  scene.add(group);
  return { group, meshes, triangles, count: meshes.length };
}
