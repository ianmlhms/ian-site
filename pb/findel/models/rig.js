/* Rigid moving parts (flaps, gear, fans, doors) inside one draw call: a skeleton whose matrices live in model space and are only
 * recomputed when a part moved. A parked plane costs nothing per frame. */

export class PartList {
  constructor() { this.list = [{ name: 'body', parent: -1, pivot: [0, 0, 0], axis: [0, 0, 1] }]; this.byName = { body: 0 }; }
  /* pivot: point the part turns round, axis: its axis; angles are set later by name */
  add(name, pivot = [0, 0, 0], axis = [0, 0, 1], parent = 0) {
    if (this.byName[name] === undefined) { this.byName[name] = this.list.length; this.list.push({ name, parent, pivot, axis }); }
    return this.byName[name];
  }
}

let RigClass = null;
export function createRig(THREE, parts) {
  RigClass ||= class Rig extends THREE.Skeleton {
    constructor(def) {
      super(def.map(() => new THREE.Bone()));
      this.def = def; this.dirty = true;
      this.state = def.map((p) => ({ angle: 0, scale: 1, offset: new THREE.Vector3(), pivot: new THREE.Vector3(...p.pivot), axis: new THREE.Vector3(...p.axis).normalize(), m: new THREE.Matrix4() }));
      this.q = new THREE.Quaternion(); this.v = new THREE.Vector3(); this.s = new THREE.Vector3(); this.t = new THREE.Matrix4();
    }
    set(i, angle, scale = 1, dx = 0, dy = 0, dz = 0) {
      const s = this.state[i];
      if (s.angle === angle && s.scale === scale && s.offset.x === dx && s.offset.y === dy && s.offset.z === dz) return;
      s.angle = angle; s.scale = scale; s.offset.set(dx, dy, dz); this.dirty = true;
    }
    update() {
      if (!this.dirty || !this.state) return;
      this.dirty = false;
      for (let i = 0; i < this.state.length; i++) {
        const s = this.state[i], parent = this.def[i].parent;
        s.m.compose(this.v.copy(s.pivot).add(s.offset), this.q.setFromAxisAngle(s.axis, s.angle), this.s.setScalar(s.scale || 1e-5));
        s.m.multiply(this.t.makeTranslation(-s.pivot.x, -s.pivot.y, -s.pivot.z));
        if (parent > 0) s.m.premultiply(this.state[parent].m);
        s.m.toArray(this.boneMatrices, i * 16);
      }
      if (this.boneTexture) this.boneTexture.needsUpdate = true;
    }
  };
  return new RigClass(parts.list);
}

export function riggedMesh(THREE, geometry, material, rig) {
  const mesh = new THREE.SkinnedMesh(geometry, material);
  mesh.bindMode = 'detached'; mesh.bind(rig, new THREE.Matrix4());
  mesh.boundingSphere = geometry.boundingSphere; mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}
