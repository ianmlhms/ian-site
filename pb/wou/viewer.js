/* Wou ass dat? picture viewer: a small three.js (r160, window.THREE) panorama viewer written for this game.
 *  - 360 pictures: an inside-out sphere; the picture's centre column faces the camera heading of the frame, so the world
 *    yaw (a compass bearing) stays the same when you step to the next frame.
 *  - Flat pictures: a plane in front of you, pan/zoom limited to the photo.
 *  - Move mode: chevrons on the ground towards the neighbouring frames (own sequence white, other roads amber); tap one,
 *    double-tap the picture in a direction, or W/S / arrow up/down.
 *  - Sharper picture: once you look at a 360 for a moment, the visible 720 px tiles of the full picture replace the 2048 px one.
 * Input: one pointer drags, two pointers pinch, wheel zooms, arrow left/right pan. The map lives in its own element, so the
 * two never fight over a touch. */
import { imgUrl, tileUrl, loadImage } from './api.js';

const THREE = window.THREE;
const RAD = Math.PI / 180;
const MIN_FOV = 22;
const MAX_FOV = 100;
const BIG_W = 4096;            // the sharpened panorama canvas (tiles are scaled into it)
const TILE_IDLE_MS = 650;
const ARROW_R = 3.6;           // metres from the camera on the ground plane
const GROUND_Y = -1.7;
const TAP_SLOP = 8;
const DOUBLE_TAP_MS = 320;

const norm = (a) => ((a % 360) + 360) % 360;
const angleDiff = (a, b) => Math.abs(((a - b + 540) % 360) - 180);

export function createViewer(canvas, opts = {}) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setClearColor(0x16171a, 1);
  if ('outputColorSpace' in renderer) renderer.outputColorSpace = THREE.SRGBColorSpace;
  const maxTex = renderer.capabilities.maxTextureSize || 4096;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(75, 1, 0.1, 2000);

  const sphereGeo = new THREE.SphereGeometry(500, 72, 36);
  sphereGeo.scale(-1, 1, 1);
  const sphereMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const sphere = new THREE.Mesh(sphereGeo, sphereMat);
  sphere.visible = false;
  scene.add(sphere);

  const planeMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const plane = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), planeMat);
  plane.visible = false;
  scene.add(plane);

  const arrows = new THREE.Group();
  scene.add(arrows);

  const state = {
    yaw: 0, pitch: 0, fov: 85,          // yaw = compass bearing the camera looks at
    pano: true, heading: 0, flatHfov: 70, flatAspect: 1.5,
    canPan: true, canZoom: true, canMove: false,
    links: [], token: null, tiles: null, frameId: 0,
    dirty: true, hover: null,
  };
  let texture = null;
  let bigCanvas = null;
  let tileTimer = 0;
  const tilesDone = new Set();
  let onStep = opts.onStep || (() => {});
  let onView = opts.onView || (() => {});

  // ---------- arrows ----------
  function chevronGeometry(scale) {
    const s = new THREE.Shape();
    // an arrowhead with a notch at the back: tip forward
    s.moveTo(0, 0.55 * scale);
    s.lineTo(0.6 * scale, -0.4 * scale);
    s.lineTo(0, -0.08 * scale);
    s.lineTo(-0.6 * scale, -0.4 * scale);
    s.lineTo(0, 0.55 * scale);
    const g = new THREE.ShapeGeometry(s);
    g.rotateX(-Math.PI / 2);       // lie flat, tip towards -Z (= forward)
    return g;
  }
  const geoMain = chevronGeometry(1);
  const geoSmall = chevronGeometry(0.78);

  function clearArrows() {
    while (arrows.children.length) {
      const m = arrows.children.pop();
      m.traverse((o) => { if (o.material) o.material.dispose(); });
    }
  }

  function buildArrows() {
    clearArrows();
    if (!state.canMove) return;
    for (const link of state.links) {
      const group = new THREE.Group();
      const isX = link.kind === 'x';
      // a dark rim (the same arrow, a bit bigger, under it) keeps the white arrow readable on a bright road
      const shadow = new THREE.Mesh(isX ? geoSmall : geoMain, new THREE.MeshBasicMaterial({ color: 0x16171a, transparent: true, opacity: 0.55, depthTest: false }));
      shadow.scale.setScalar(1.22);
      shadow.position.set(0, -0.01, 0.03);
      const face = new THREE.Mesh(isX ? geoSmall : geoMain, new THREE.MeshBasicMaterial({ color: isX ? 0xf1b544 : 0xffffff, transparent: true, opacity: 0.92, depthTest: false }));
      face.renderOrder = 2; shadow.renderOrder = 1;
      group.add(shadow, face);
      const b = link.bearing * RAD;
      const r = (isX ? ARROW_R * 1.25 : ARROW_R) * (state.pano ? 1 : 1.5);   // a flat photo: smaller and further, off the bonnet
      group.position.set(Math.sin(b) * r, GROUND_Y, -Math.cos(b) * r);
      group.rotation.y = -b;
      group.userData = { link, face };
      group.scale.setScalar(state.pano ? 1 : 0.75);
      group.userData.base = state.pano ? 1 : 0.75;
      arrows.add(group);
    }
    state.dirty = true;
  }

  // ---------- picture ----------
  function setTexture(source, isCanvas) {
    if (texture) texture.dispose();
    texture = isCanvas ? new THREE.CanvasTexture(source) : new THREE.Texture(source);
    if ('colorSpace' in texture) texture.colorSpace = THREE.SRGBColorSpace;
    texture.minFilter = THREE.LinearFilter;
    texture.generateMipmaps = false;
    texture.needsUpdate = true;
    sphereMat.map = texture; sphereMat.needsUpdate = true;
    planeMat.map = texture; planeMat.needsUpdate = true;
    state.dirty = true;
  }

  // The 360 sphere: texture centre (u = .5) sits at -X after the flip; rotate it so it points at the frame's heading.
  function orientSphere(heading) {
    const h = heading * RAD;
    sphere.rotation.y = Math.atan2(-Math.cos(h), -Math.sin(h));
  }

  function layoutPlane() {
    const d = 100;
    const w = 2 * d * Math.tan((state.flatHfov / 2) * RAD);
    const h = w / state.flatAspect;
    plane.scale.set(w, h, 1);
    const b = state.heading * RAD;
    plane.position.set(Math.sin(b) * d, 0, -Math.cos(b) * d);
    plane.rotation.set(0, -b, 0);
  }

  /** Show a frame: nav = the Worker's answer for this token, img = the decoded sd picture. */
  function show(token, nav, img, { keepView = true, mode } = {}) {
    state.frameId += 1;
    state.token = token;
    state.pano = !!nav.pano;
    state.heading = norm(Number(nav.heading) || 0);
    state.links = Array.isArray(nav.links) ? nav.links : [];
    state.tiles = nav.pano && nav.tiles ? nav.tiles : null;
    if (mode) {
      state.canPan = mode.pan !== false;
      state.canZoom = mode.zoom !== false;
      state.canMove = !!mode.move;
    }
    tilesDone.clear();
    bigCanvas = null;
    clearTimeout(tileTimer);
    sphere.visible = state.pano;
    plane.visible = !state.pano;
    if (state.pano) {
      orientSphere(state.heading);
      setTexture(img, false);
      // start looking along the road (the Worker's `view`; a camera can be mounted sideways), else the camera's own heading
      if (!keepView) { state.yaw = Number.isFinite(nav.view) ? norm(nav.view) : state.heading; state.pitch = -4; state.fov = defaultFov(); }
    } else {
      state.flatHfov = Math.max(40, Math.min(120, Number(nav.fov) || 70));
      state.flatAspect = img.naturalWidth / Math.max(1, img.naturalHeight);
      layoutPlane();
      setTexture(img, false);
      state.yaw = state.heading; state.pitch = 0;
      state.fov = keepView ? Math.min(state.fov, flatMaxFov()) : flatMaxFov();
    }
    clamp();
    buildArrows();
    scheduleTiles();
    state.dirty = true;
  }

  function defaultFov() {
    return canvas.clientWidth < canvas.clientHeight ? 88 : 80;
  }

  // vertical field of view the flat photo fills completely
  function flatMaxFov() {
    const aspect = camera.aspect || 1;
    const vPhoto = 2 * Math.atan(Math.tan((state.flatHfov / 2) * RAD) / state.flatAspect) / RAD;
    const vFromH = 2 * Math.atan(Math.tan((state.flatHfov / 2) * RAD) / aspect) / RAD;
    return Math.max(MIN_FOV, Math.min(vPhoto, vFromH));
  }

  function clamp() {
    state.fov = Math.max(MIN_FOV, Math.min(state.pano ? MAX_FOV : flatMaxFov(), state.fov));
    if (state.pano) {
      state.yaw = norm(state.yaw);
      state.pitch = Math.max(-85 + state.fov / 2 * 0.5, Math.min(85 - state.fov / 2 * 0.5, state.pitch));
    } else {
      const hView = 2 * Math.atan(Math.tan((state.fov / 2) * RAD) * camera.aspect) / RAD;
      const vPhoto = 2 * Math.atan(Math.tan((state.flatHfov / 2) * RAD) / state.flatAspect) / RAD;
      const maxYaw = Math.max(0, (state.flatHfov - hView) / 2);
      const maxPitch = Math.max(0, (vPhoto - state.fov) / 2);
      const off = ((state.yaw - state.heading + 540) % 360) - 180;
      state.yaw = state.heading + Math.max(-maxYaw, Math.min(maxYaw, off));
      state.pitch = Math.max(-maxPitch, Math.min(maxPitch, state.pitch));
    }
  }

  // ---------- sharper tiles (360 only) ----------
  function scheduleTiles() {
    clearTimeout(tileTimer);
    if (!state.pano || !state.tiles || opts.noTiles) return;
    tileTimer = setTimeout(loadVisibleTiles, TILE_IDLE_MS);
  }

  function visibleTiles() {
    const { cols, rows } = state.tiles;
    const out = [];
    const hHalf = Math.atan(Math.tan((state.fov / 2) * RAD) * camera.aspect) / RAD + 12;
    const vHalf = state.fov / 2 + 10;
    for (let r = 0; r < rows; r++) {
      const latTop = 90 - (r * 180) / rows, latBot = 90 - ((r + 1) * 180) / rows;
      if (latBot > state.pitch + vHalf || latTop < state.pitch - vHalf) continue;
      for (let c = 0; c < cols; c++) {
        // tile centre as a bearing: u = (c + .5) / cols, u = .5 is the heading
        const bearing = norm(state.heading + ((c + 0.5) / cols - 0.5) * 360);
        const halfW = 180 / cols;
        const nearPole = Math.abs(state.pitch) + vHalf > 70;
        if (nearPole || angleDiff(bearing, state.yaw) <= hHalf + halfW) out.push([c, r, angleDiff(bearing, state.yaw)]);
      }
    }
    return out.sort((a, b) => a[2] - b[2]);
  }

  async function loadVisibleTiles() {
    if (!state.pano || !state.tiles || !texture || !texture.image) return;
    const frame = state.frameId;
    const token = state.token;
    const { cols, rows } = state.tiles;
    const W = Math.min(BIG_W, maxTex), H = W / 2;
    if (!bigCanvas) {
      bigCanvas = document.createElement('canvas');
      bigCanvas.width = W; bigCanvas.height = H;
      const ctx = bigCanvas.getContext('2d');
      ctx.drawImage(texture.image, 0, 0, W, H);
      setTexture(bigCanvas, true);
    }
    const ctx = bigCanvas.getContext('2d');
    const todo = visibleTiles().filter(([c, r]) => !tilesDone.has(c + '_' + r));
    let lastUpload = 0;
    const queue = todo.slice();
    const worker = async () => {
      while (queue.length) {
        const [c, r] = queue.shift();
        if (frame !== state.frameId) return;
        tilesDone.add(c + '_' + r);
        try {
          const img = await loadImage(tileUrl(token, c, r), 20000);
          if (frame !== state.frameId) return;
          ctx.drawImage(img, (c * W) / cols, (r * H) / rows, W / cols + 0.5, H / rows + 0.5);
          const now = performance.now();
          if (now - lastUpload > 120) { lastUpload = now; texture.needsUpdate = true; state.dirty = true; }
        } catch { tilesDone.delete(c + '_' + r); }
      }
    };
    await Promise.all([worker(), worker(), worker()]);
    if (frame === state.frameId) { texture.needsUpdate = true; state.dirty = true; }
  }

  // ---------- camera + render ----------
  function resize() {
    const w = canvas.clientWidth || 1, h = canvas.clientHeight || 1;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    clamp();
    state.dirty = true;
  }

  const look = new THREE.Vector3();
  function render() {
    if (!state.dirty) return;
    state.dirty = false;
    camera.fov = state.fov;
    camera.updateProjectionMatrix();
    const y = state.yaw * RAD, p = state.pitch * RAD;
    look.set(Math.sin(y) * Math.cos(p), Math.sin(p), -Math.cos(y) * Math.cos(p));
    camera.lookAt(look);
    for (const g of arrows.children) {
      const hot = state.hover === g;
      g.userData.face.material.color.setHex(hot ? 0x3fae76 : (g.userData.link.kind === 'x' ? 0xf1b544 : 0xffffff));
      g.scale.setScalar((g.userData.base || 1) * (hot ? 1.12 : 1));
    }
    renderer.render(scene, camera);
    onView(state);
  }

  let raf = 0;
  function loop() { raf = requestAnimationFrame(loop); tickKeys(); render(); }

  // ---------- input ----------
  const pointers = new Map();
  let drag = null, pinch = null, lastTap = 0, lastTapXY = null;
  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();

  function pickArrow(x, y) {
    if (!state.canMove || !arrows.children.length) return null;
    const r = canvas.getBoundingClientRect();
    ndc.set(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    const hits = raycaster.intersectObjects(arrows.children, true);
    if (!hits.length) return null;
    let o = hits[0].object;
    while (o && !o.userData.link) o = o.parent;
    return o || null;
  }

  // the compass bearing under a screen point (for double-tap moves)
  function bearingAt(x, y) {
    const r = canvas.getBoundingClientRect();
    ndc.set(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    const d = raycaster.ray.direction;
    return norm(Math.atan2(d.x, -d.z) / RAD);
  }

  canvas.addEventListener('pointerdown', (e) => {
    canvas.setPointerCapture?.(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY });
    if (pointers.size === 1) drag = { x: e.clientX, y: e.clientY, yaw: state.yaw, pitch: state.pitch, moved: 0 };
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), fov: state.fov };
      drag = null;
    }
  });
  canvas.addEventListener('pointermove', (e) => {
    const p = pointers.get(e.pointerId);
    if (!p) {
      if (e.pointerType === 'mouse') {
        const hit = pickArrow(e.clientX, e.clientY);
        if (hit !== state.hover) { state.hover = hit; canvas.style.cursor = hit ? 'pointer' : 'grab'; state.dirty = true; }
      }
      return;
    }
    p.x = e.clientX; p.y = e.clientY;
    if (pinch && pointers.size >= 2 && state.canZoom) {
      const [a, b] = [...pointers.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (d > 10) { state.fov = pinch.fov * (pinch.d / d); clamp(); state.dirty = true; scheduleTiles(); }
      return;
    }
    if (drag && state.canPan) {
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      drag.moved = Math.max(drag.moved, Math.hypot(dx, dy));
      const degPerPx = state.fov / (canvas.clientHeight || 1);
      state.yaw = drag.yaw - dx * degPerPx;
      state.pitch = drag.pitch + dy * degPerPx;
      clamp();
      state.dirty = true;
      scheduleTiles();
    } else if (drag) {
      drag.moved = Math.max(drag.moved, Math.hypot(e.clientX - drag.x, e.clientY - drag.y));
    }
  });
  const end = (e) => {
    const p = pointers.get(e.pointerId);
    pointers.delete(e.pointerId);
    if (pointers.size < 2) pinch = null;
    if (!p) return;
    const wasTap = drag && drag.moved < TAP_SLOP && e.type === 'pointerup';
    if (pointers.size === 0) drag = null;
    if (!wasTap) return;
    const hit = pickArrow(e.clientX, e.clientY);
    if (hit) { onStep(hit.userData.link); lastTap = 0; return; }
    const now = performance.now();
    if (state.canMove && now - lastTap < DOUBLE_TAP_MS && lastTapXY && Math.hypot(lastTapXY[0] - e.clientX, lastTapXY[1] - e.clientY) < 40) {
      const link = nearestLink(bearingAt(e.clientX, e.clientY), 70);
      if (link) onStep(link);
      lastTap = 0;
      return;
    }
    lastTap = now; lastTapXY = [e.clientX, e.clientY];
  };
  canvas.addEventListener('pointerup', end);
  canvas.addEventListener('pointercancel', end);
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    if (!state.canZoom) return;
    state.fov *= Math.exp(e.deltaY * 0.0012);
    clamp(); state.dirty = true; scheduleTiles();
  }, { passive: false });

  // keys: arrows left/right (and A/D) pan, up/down (and W/S) walk, +/- zoom
  const held = new Set();
  let lastKeyT = 0;
  function onKey(e) {
    if (e.target instanceof Element && e.target.closest('input,textarea,select,[contenteditable],.leaflet-container')) return;
    const k = e.key;
    if (e.type === 'keyup') { held.delete(k.toLowerCase()); return; }
    if (['ArrowLeft', 'ArrowRight', 'a', 'd', 'A', 'D'].includes(k)) { held.add(k.toLowerCase()); e.preventDefault(); }
    if ((k === 'ArrowUp' || k === 'w' || k === 'W') && !e.repeat) { e.preventDefault(); stepDir(0); }
    if ((k === 'ArrowDown' || k === 's' || k === 'S') && !e.repeat) { e.preventDefault(); stepDir(180); }
    if ((k === '+' || k === '=') && state.canZoom) { state.fov *= 0.85; clamp(); state.dirty = true; scheduleTiles(); }
    if ((k === '-' || k === '_') && state.canZoom) { state.fov /= 0.85; clamp(); state.dirty = true; scheduleTiles(); }
  }
  function tickKeys() {
    const now = performance.now();
    const dt = Math.min(0.05, (now - (lastKeyT || now)) / 1000);
    lastKeyT = now;
    if (!state.canPan || !held.size) return;
    const dir = (held.has('arrowright') || held.has('d') ? 1 : 0) - (held.has('arrowleft') || held.has('a') ? 1 : 0);
    if (!dir) return;
    state.yaw += dir * 70 * dt * (state.fov / 80);
    clamp(); state.dirty = true; scheduleTiles();
  }
  window.addEventListener('keydown', onKey);
  window.addEventListener('keyup', onKey);
  window.addEventListener('blur', () => held.clear());

  function nearestLink(bearing, maxDiff) {
    let best = null, bestD = maxDiff;
    for (const l of state.links) {
      const d = angleDiff(l.bearing, bearing) + (l.kind === 'x' ? 8 : 0);
      if (d < bestD) { best = l; bestD = d; }
    }
    return best;
  }
  /** walk towards the view direction (+0) or away from it (+180) */
  function stepDir(rel) {
    if (!state.canMove) return;
    const l = nearestLink(norm(state.yaw + rel), 100);
    if (l) onStep(l);
  }

  const ro = new ResizeObserver(resize);
  ro.observe(canvas);
  resize();
  loop();

  return {
    show,
    state,
    stepDir,
    setMode(mode) { state.canPan = mode.pan !== false; state.canZoom = mode.zoom !== false; state.canMove = !!mode.move; buildArrows(); },
    setLinks(links) { state.links = links || []; buildArrows(); },
    onStep(fn) { onStep = fn; },
    onView(fn) { onView = fn; },
    resetView() { state.yaw = state.heading; state.pitch = state.pano ? -4 : 0; state.fov = state.pano ? defaultFov() : flatMaxFov(); clamp(); state.dirty = true; },
    pulse() {   // a short "step" zoom: you walked
      const f0 = state.fov; state.fov = f0 * 0.9; clamp(); state.dirty = true;
      const t0 = performance.now();
      const tick = () => { const k = Math.min(1, (performance.now() - t0) / 260); state.fov = f0 * (0.9 + 0.1 * k); clamp(); state.dirty = true; if (k < 1) requestAnimationFrame(tick); };
      requestAnimationFrame(tick);
    },
    clear() { sphere.visible = false; plane.visible = false; clearArrows(); state.links = []; state.dirty = true; },
    resize,
    destroy() { cancelAnimationFrame(raf); ro.disconnect(); window.removeEventListener('keydown', onKey); window.removeEventListener('keyup', onKey); renderer.dispose(); },
    imgUrl,
  };
}
