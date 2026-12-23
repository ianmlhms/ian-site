// Tufts of grass around the car. A square of cells travels with it, each cell
// keeps its place in the instance list and is only filled again when it comes round.
import { scatter } from './landcover.js';
import { createRng } from './noise.js';
const T = THREE;
const CELL = 1.15, // m
  SIDE = 44, // cells
  REACH = (SIDE / 2 - 1) * CELL,
  BLADES = 13,
  BUDGET = 150; // cells per frame, eight times what the fastest car needs
const LAWN = 4; // the land of the villages is mown
// Colour of the tips per kind of land. No entry, no grass.
const TIPS = { 0: 0x9fc265, 1: 0x4f8a45, 3: 0xd0bf70, 4: 0x97bd62, 7: 0x86a84e, 8: 0x8fb863, 9: 0x8fb863 };

function tuft() {
  const rng = createRng(77),
    position = [],
    tip = [];
  for (let i = 0; i < BLADES; i++) {
    const x = (rng() - 0.5) * CELL * 1.25,
      z = (rng() - 0.5) * CELL * 1.25,
      a = rng() * Math.PI,
      w = 0.028 + 0.02 * rng(),
      h = 0.2 + 0.24 * rng(),
      lean = 0.16;
    const dx = Math.cos(a) * w,
      dz = Math.sin(a) * w;
    position.push(x - dx, -0.06, z - dz, x + dx, -0.06, z + dz);
    position.push(x + (rng() - 0.5) * lean, h, z + (rng() - 0.5) * lean);
    tip.push(0, 0, 1);
  }
  const g = new T.InstancedBufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(position, 3));
  g.setAttribute('tip', new T.Float32BufferAttribute(tip, 1));
  return g;
}
const VERTEX = `
attribute float tip; attribute vec4 place; attribute vec4 hue;
uniform vec3 uCar; uniform float uTime; uniform sampler2D uMask; uniform vec2 uCentre;
varying vec3 vHue;
void main(){
  float far=distance(place.xz,uCar.xz);
  float grow=place.w*(1.-smoothstep(${(REACH * 0.62).toFixed(1)},${REACH.toFixed(1)},far));
  // Paths and paving are painted on the ground (ground.js).
  vec3 paint=texture2D(uMask,(place.xz-uCentre)/224.+.5).rgb;
  grow*=step(max(paint.g,paint.b),.12);
  float a=place.x*7.+place.z*3.;
  mat2 turn=mat2(cos(a),sin(a),-sin(a),cos(a));
  vec3 p=vec3(turn*position.xz,position.y*grow).xzy;
  p.x+=tip*.05*sin(uTime*1.7+place.x*.6+place.z*.4);
  if(grow<.02) p=vec3(0.,-9.,0.);
  vHue=hue.rgb*(tip*.26+.80);
  gl_Position=projectionMatrix*viewMatrix*vec4(p+place.xyz,1.);
}`;
const FRAGMENT = `varying vec3 vHue; void main(){ gl_FragColor=vec4(vHue,1.); }`;

export function grass(scene, world, day, classAt, tiles, bare, { uMask, uCentre }) {
  const g = tuft(),
    count = SIDE * SIDE,
    place = new T.InstancedBufferAttribute(new Float32Array(count * 4), 4),
    hue = new T.InstancedBufferAttribute(new Uint8Array(count * 4), 4, true);
  g.setAttribute('place', place);
  g.setAttribute('hue', hue);
  g.instanceCount = count;
  const uCar = { value: new T.Vector3() };
  const mesh = new T.Mesh(
    g,
    new T.ShaderMaterial({
      uniforms: { uCar, uMask, uCentre, uTime: day.env.uniforms.uTime },
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      side: T.DoubleSide,
    }),
  );
  mesh.frustumCulled = false;
  scene.add(mesh);
  const cells = new Array(count).fill(0);
  function fill(slot, i, j) {
    const seed = scatter(i, j),
      x = (i + 0.5 + ((seed & 255) / 255 - 0.5) * 0.7) * CELL,
      z = (j + 0.5 + (((seed >>> 8) & 255) / 255 - 0.5) * 0.7) * CELL,
      tint = TIPS[classAt(x, z)];
    let size = 0;
    if (tint !== undefined) {
      const q = world.near(x, z);
      // Next to a road the verge or the footway comes first.
      const clear = !q || q.dist > q.e.w + (q.e.flags & 3 ? 3.4 : 1);
      if (clear && !bare(x, z) && !world.inTube(x, z)) size = (0.65 + ((seed >>> 16) & 255) / 320) * (classAt(x, z) === LAWN ? 0.42 : 1);
    }
    place.setXYZW(slot, x, size ? world.bed(x, z) - 0.1 : 0, z, size);
    if (!size) return;
    const k = 0.86 + ((seed >>> 24) / 255) * 0.24;
    hue.setXYZ(slot, ...[16, 8, 0].map((s) => Math.min(1, (((tint >> s) & 255) / 255) * k)));
  }
  let known = -1;
  return {
    update(car) {
      uCar.value.set(car.x, 0, car.z);
      // Another tile of the map has arrived: some cells were empty for want of it.
      if (known !== tiles.size) {
        cells.fill(0);
        known = tiles.size;
      }
      const i0 = Math.floor(car.x / CELL) - SIDE / 2,
        j0 = Math.floor(car.z / CELL) - SIDE / 2;
      // A cell that waits still holds its old place, out of reach and so out of sight.
      let left = BUDGET;
      for (let i = i0; i < i0 + SIDE; i++)
        for (let j = j0; left && j < j0 + SIDE; j++) {
          const slot = (((i % SIDE) + SIDE) % SIDE) * SIDE + (((j % SIDE) + SIDE) % SIDE),
            key = i * 100000 + j;
          if (cells[slot] === key) continue;
          cells[slot] = key;
          fill(slot, i, j);
          left--;
        }
      if (left < BUDGET) place.needsUpdate = hue.needsUpdate = true;
    },
  };
}
