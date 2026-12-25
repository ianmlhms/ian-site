/* Counting mock of THREE + DOM/Canvas/Audio for node tests (memory disposal, ghost, seasonal paints, camera). */
import { TYPES as PLANE_TYPES } from '../models/types.js';
import { DOCK } from '../models/dock.js';
import { SPECIAL_IDS } from '../models/index.js';

export function createCountingEnv() {
  const live = { geo: new Set(), mat: new Set(), tex: new Set(), rt: new Set(), rig: new Set(), engines: new Map() };
  const track = (bucket, obj) => { bucket.add(obj); return () => { bucket.delete(obj); }; };

  class Vec2 {
    constructor(x = 0, y = 0) { this.x = x; this.y = y; }
    set(x, y) { this.x = x; this.y = y; return this; }
  }
  class Vec3 {
    constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; }
    set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; }
    copy(v) { this.x = v.x; this.y = v.y; this.z = v.z; return this; }
    add(v) { this.x += v.x; this.y += v.y; this.z += v.z; return this; }
    addScaledVector(v, s) { this.x += v.x * s; this.y += v.y * s; this.z += v.z * s; return this; }
    multiplyScalar(s) { this.x *= s; this.y *= s; this.z *= s; return this; }
    setScalar(s) { this.x = this.y = this.z = s; return this; }
    lerp(v, k) { this.x += (v.x - this.x) * k; this.y += (v.y - this.y) * k; this.z += (v.z - this.z) * k; return this; }
    applyAxisAngle() { return this; }
    applyMatrix4() { return this; }
    project() { return this; }
    distanceTo(v) { return Math.hypot(this.x - v.x, this.y - v.y, this.z - v.z) || 1; }
  }
  class Vec4 {
    constructor(x = 0, y = 0, z = 0, w = 0) { this.x = x; this.y = y; this.z = z; this.w = w; }
    set(x, y, z, w) { this.x = x; this.y = y; this.z = z; this.w = w; return this; }
  }
  class Quat { copy() { return this; } multiply() { return this; } setFromEuler() { return this; } setFromAxisAngle() { return this; } }
  class Euler {
    constructor(x = 0, y = 0, z = 0, order = 'XYZ') { this.x = x; this.y = y; this.z = z; this.order = order; }
    set(x, y, z, order) { this.x = x; this.y = y; this.z = z; if (order) this.order = order; return this; }
    copy(e) { this.x = e.x; this.y = e.y; this.z = e.z; this.order = e.order; return this; }
  }
  class Mat4 {
    constructor() { this.elements = new Float32Array(16); }
    compose() { return this; } copy() { return this; } multiply() { return this; } invert() { return this; } makeScale() { return this; }
  }
  class Color {
    constructor(r = 1, g = 1, b = 1) { this.r = r; this.g = g; this.b = b; }
    setScalar(s) { this.r = this.g = this.b = s; return this; }
    setHex() { return this; }
    copy(c) { this.r = c.r; this.g = c.g; this.b = c.b; return this; }
    lerp() { return this; }
    multiplyScalar(s) { this.r *= s; this.g *= s; this.b *= s; return this; }
  }
  class Box3 { setFromObject() { return this; } getSize(out) { return out.set(6, 3, 2.5); } }
  class Attr {
    constructor(arr, itemSize) { this.array = arr; this.itemSize = itemSize; this.needsUpdate = false; }
    setUsage() { return this; }
    setXYZ(i, x, y, z) { this.array[i * 3] = x; this.array[i * 3 + 1] = y; this.array[i * 3 + 2] = z; }
    setXYZW(i, x, y, z, w) { this.array[i * 4] = x; this.array[i * 4 + 1] = y; this.array[i * 4 + 2] = z; this.array[i * 4 + 3] = w; }
    setZ(i, z) { this.array[i * 3 + 2] = z; }
    setY(i, y) { this.array[i * 3 + 1] = y; }
    getX(i) { return this.array[i * 3]; } getY(i) { return this.array[i * 3 + 1]; } getZ(i) { return this.array[i * 3 + 2]; }
  }
  class Geo {
    constructor() { this.attributes = {}; this._free = track(live.geo, this); }
    setAttribute(k, v) { this.attributes[k] = v; return this; }
    setDrawRange() {} translate() { return this; } rotateX() { return this; } rotateY() { return this; }
    dispose() { this._free(); }
  }
  class Mat {
    constructor(o = {}) {
      this.uniforms = o.uniforms || {}; this.transparent = Boolean(o.transparent); this.opacity = o.opacity ?? 1;
      this.color = new Color(); this.emissive = new Color(); this.defines = {};
      this._free = track(live.mat, this);
    }
    dispose() { this._free(); }
  }
  class ShaderMat extends Mat { constructor(o) { super(o); this.isShaderMaterial = true; } }
  class Tex { constructor() { this._free = track(live.tex, this); } dispose() { this._free(); } }
  class RenderTarget {
    constructor(w, h) { this.width = w; this.height = h; this.texture = {}; this._free = track(live.rt, this); }
    setSize(w, h) { this.width = w; this.height = h; }
    dispose() { this._free(); }
  }
  class Layers { enable() {} disable() {} set() {} }
  class Obj3D {
    constructor() {
      this.children = []; this.position = new Vec3(); this.rotation = new Euler(); this.scale = new Vec3(1, 1, 1);
      this.quaternion = new Quat(); this.matrixWorld = new Mat4(); this.matrixWorldInverse = new Mat4();
      this.layers = new Layers(); this.visible = true; this.userData = {}; this.parent = null;
      this.castShadow = false; this.receiveShadow = false;
    }
    add(...items) { for (const o of items) { o.parent = this; this.children.push(o); } }
    remove(...items) { for (const o of items) { o.parent = null; const i = this.children.indexOf(o); if (i >= 0) this.children.splice(i, 1); } }
    traverse(fn) { fn(this); for (const c of this.children) c.traverse(fn); }
    localToWorld(v) { return v.add(this.position); }
    updateMatrixWorld() {} lookAt() {} rotateX() {} rotateY() {} rotateZ() {}
  }
  Obj3D.DEFAULT_UP = new Vec3(0, 1, 0);
  class Mesh extends Obj3D { constructor(g, m) { super(); this.isMesh = true; this.geometry = g; this.material = m; } dispose() {} }
  class InstancedMesh extends Mesh { constructor(g, m, count) { super(g, m); this.instanceMatrix = { needsUpdate: false }; this.count = count || 0; } setMatrixAt() {} }
  class Cam extends Obj3D {
    constructor(fov = 50, aspect = 1, near = 1, far = 9000) {
      super(); this.isPerspectiveCamera = true; this.fov = fov; this.aspect = aspect; this.near = near; this.far = far;
      this.projectionMatrix = new Mat4(); this.projectionMatrixInverse = new Mat4();
    }
    updateProjectionMatrix() {}
  }
  class Raycaster { constructor() { this.ray = { origin: new Vec3(0, 100, 0), direction: new Vec3(0, -1, 0) }; } setFromCamera() {} }
  class Path { moveTo() {} lineTo() {} quadraticCurveTo() {} }
  class Shape extends Path { constructor() { super(); this.holes = []; } }
  class WebGLRenderer {
    constructor() {
      this.info = { autoReset: true, reset() {}, render: { calls: 0, triangles: 0 } };
      this.shadowMap = { enabled: true, autoUpdate: true, needsUpdate: false };
      this._w = 1024; this._h = 768; this._dpr = 1;
    }
    setPixelRatio(d) { this._dpr = d; }
    setSize(w, h) { this._w = w; this._h = h; }
    getDrawingBufferSize(v) { return v.set(this._w * this._dpr, this._h * this._dpr); }
    getClearAlpha() { return 1; } getClearColor(c) { return c; } setClearColor() {}
    setRenderTarget() {} clear() {} render() {} dispose() {}
  }

  const THREE = {
    Object3D: Obj3D, Group: Obj3D, Scene: Obj3D, PerspectiveCamera: Cam, Mesh, InstancedMesh, Points: Mesh,
    Vector2: Vec2, Vector3: Vec3, Vector4: Vec4, Quaternion: Quat, Euler, Matrix4: Mat4, Color, Box3, Raycaster,
    BufferGeometry: Geo, PlaneGeometry: Geo, ExtrudeGeometry: Geo, BufferAttribute: Attr, InstancedBufferAttribute: Attr,
    MeshBasicMaterial: Mat, MeshStandardMaterial: Mat, ShaderMaterial: ShaderMat,
    CanvasTexture: Tex, WebGLRenderTarget: RenderTarget, WebGLRenderer,
    Shape, Path, DoubleSide: 2, DynamicDrawUsage: 35048, HalfFloatType: 1016, SRGBColorSpace: 'srgb',
    UniformsLib: { fog: {} }, UniformsUtils: { clone: (u) => ({ ...u }) },
  };

  let listenerBalance = 0;
  const wrapEvents = (obj) => {
    const sets = new Map();
    obj.addEventListener = (t, fn) => { const s = sets.get(t) || sets.set(t, new Set()).get(t); if (!s.has(fn)) { s.add(fn); listenerBalance++; } };
    obj.removeEventListener = (t, fn) => { const s = sets.get(t); if (s && s.delete(fn)) listenerBalance--; };
    obj.dispatch = (t, e = {}) => { const ev = { preventDefault() {}, ...e }; for (const fn of [...(sets.get(t) || [])]) fn(ev); };
    return obj;
  };
  const makeEl = (tag = 'div') => {
    const cls = new Set(), attrs = {}, props = {};
    const node = wrapEvents({
      tagName: tag.toUpperCase(), hidden: false, innerHTML: '', textContent: '', title: '', dataset: {},
      clientWidth: 1024, clientHeight: 768, offsetWidth: 100,
      style: { transform: '', setProperty(k, v) { props[k] = v; }, getPropertyValue(k) { return props[k]; } },
      classList: { add(...a) { a.forEach((c) => cls.add(c)); }, remove(...a) { a.forEach((c) => cls.delete(c)); }, toggle(c, on) { if (on === undefined ? !cls.has(c) : on) cls.add(c); else cls.delete(c); }, contains(c) { return cls.has(c); } },
      get className() { return [...cls].join(' '); },
      set className(v) { cls.clear(); String(v).split(/\s+/).filter(Boolean).forEach((c) => cls.add(c)); },
      setAttribute(k, v) { attrs[k] = String(v); }, getAttribute(k) { return attrs[k]; },
      getBoundingClientRect() { return { left: 0, top: 0, width: 1024, height: 768 }; },
      getContext() { return { createRadialGradient: () => ({ addColorStop() {} }), fillRect() {}, fillStyle: '' }; },
      setPointerCapture() {}, blur() {}, focus() {}, remove() {}, appendChild(c) { return c; },
      querySelector(sel) { return node._q[sel] || (node._q[sel] = makeEl()); },
      get firstElementChild() { return node._fc || (node._fc = makeEl('span')); },
      get lastElementChild() { return node._lc || (node._lc = makeEl('small')); },
      _q: {},
    });
    return node;
  };

  const win = wrapEvents({
    innerWidth: 1024, innerHeight: 768, devicePixelRatio: 2,
    matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
    localStorage: (() => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) }; })(),
  });
  win.parent = win;
  const doc = wrapEvents({ hidden: false, head: { appendChild() {} }, getElementById: () => ({}), createElement: (t) => makeEl(t) });
  const canvas = makeEl('canvas');

  const models = {
    SPECIAL_IDS, WORKER: '#ffe100', POSE: { MARSHAL: -3, CARRY: -4 },
    dockPose: (t, k) => DOCK[k] || { x: 0, y0: 0, y1: 1, z: 4, h: 0, lift: 0.5 },
    createPlane(T, { type, airline }) {
      const spec = PLANE_TYPES[type] || PLANE_TYPES.narrow;
      const g = new T.Group();
      const mat1 = new T.MeshStandardMaterial(), mat2 = new T.MeshStandardMaterial(), lampMat = new T.ShaderMaterial();
      const freeRig = track(live.rig, {});
      g.add(new T.Mesh(null, mat1), new T.Mesh(null, lampMat));
      g.userData = {
        spec, type, airline,
        anchors: {
          stairsFront: new T.Vector3(5, 0, -2), bags: new T.Vector3(-4, 0, 2), bridge: new T.Vector3(6, 3, -2),
          cockpit: new T.Vector3(spec.length * 0.4, 3, 0), tug: new T.Vector3(spec.gearX - spec.gear.nose.X, 0, 0),
        },
        anim: {
          gear() {}, flaps() {}, engines() {}, lights() {}, doors() {}, steer() {}, rudder() {}, elevator() {}, aileron() {}, spoilers() {},
          dispose() { mat1.dispose(); mat2.dispose(); lampMat.dispose(); freeRig(); },
        },
      };
      return g;
    },
    createVehicle(T, { kind }) {
      const g = new T.Group(), lampMat = new T.ShaderMaterial(), freeRig = track(live.rig, {});
      g.add(new T.Mesh(null, lampMat));
      g.userData = { kind, anim: { wheels() {}, beacon() {}, lift() {}, load() {}, dispose() { lampMat.dispose(); freeRig(); } } };
      return g;
    },
    createCrowd(T) {
      const geo = new T.BufferGeometry(), mat = new T.MeshStandardMaterial(), depth = new T.MeshBasicMaterial(), group = new T.Group();
      return { group, set() {}, commit() {}, dispose() { geo.dispose(); mat.dispose(); depth.dispose(); } };
    },
    createCockpit(T) {
      const g = new T.Group(), geo1 = new T.BufferGeometry(), geo2 = new T.BufferGeometry();
      const mat1 = new T.MeshStandardMaterial(), mat2 = new T.MeshBasicMaterial();
      const tex1 = new T.CanvasTexture(), tex2 = new T.CanvasTexture(), freeRig = track(live.rig, {});
      g.userData = {
        eye: new T.Vector3(0, 0, 0),
        anim: {
          yoke() {}, throttle() {}, needles() {}, lights() {},
          dispose() { geo1.dispose(); geo2.dispose(); mat1.dispose(); mat2.dispose(); tex1.dispose(); tex2.dispose(); freeRig(); },
        },
      };
      return g;
    },
  };

  const audio = { play() {}, listener() {}, ambience() {}, engine(id, st) { if (!st) live.engines.delete(id); else live.engines.set(id, st); } };
  const env = {
    wet: 0, snow: 0, fog: 0, rain: 0, night: 0, weather: 'sun', windDir: 0, windKt: 6,
    wind: new Vec3(), sun: { castShadow: true, color: new Color(), intensity: 1 }, hemi: { color: new Color(), intensity: 1 },
    noise: {}, air: { atmView: { value: new Vec4() }, atmPicture: { value: null } },
    uniforms: { uGlow: { value: new Color() }, uSunColor: { value: new Color() } },
  };
  const world = { groundY: () => 0, bridge() {}, standMarks: { show() {}, hide() {} } };
  const counts = () => ({ geo: live.geo.size, mat: live.mat.size, tex: live.tex.size, rt: live.rt.size, rig: live.rig.size, listeners: listenerBalance, engines: live.engines.size });
  return { THREE, win, doc, canvas, models, audio, env, world, counts };
}
