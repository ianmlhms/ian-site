/* Bus / Zuch stops (29 Nov 2026, "connect-all"): where the real way between two parts of a resort is a bus or a train (Davos: Parsenn <-> Jakobshorn
 * <-> Rinerhorn <-> Madrisa, Livigno: Mottolino <-> Carosello, the Sölden glacier road ...) the data has NO piste, so data/<rid>/transfers.json lists the
 * stops (beside a lift station, at the real stop) and the links between them: { stops: [{ id, name, x, z, osm }], links: [{ from, to, kind, name, min, oneway? }] }.
 *   - the Navigatioun (modes/nav.js) plans «Bus: A → B, ~10 Min» as a step (stop = a node, walking to the lift stations / pistes round it);
 *   - the game: a simple static stop (pole, sign, shelter; ONE instanced mesh, no moving bus) and, standing at it, the prompt «Mam Bus op …» that fades
 *     and puts the skier at the other stop (main.js goFree, the same fade / tile-ready code as every fast travel).
 * The pure part (stopLinks, stopAt) is exported for the Node checks. */
import { t as tr } from '../i18n.js';
const THREE = typeof window !== 'undefined' ? window.THREE : null;

export const BUS = Object.freeze({ trigger: 24, rearm: 70, maxSpeed: 7, arrive: 6 });
const KIND_LB = { bus: 'Bus', train: 'Zuch', shuttle: 'Shuttle' };
export const kindLabel = (k) => tr(KIND_LB[k] || 'Bus');

/** Map stop id -> [{ to: stop, kind, name, min }] (a link is both ways unless `oneway`). */
export function stopLinks(transfers) {
  const out = new Map(), byId = new Map();
  for (const s of (transfers && transfers.stops) || []) { byId.set(s.id, s); out.set(s.id, []); }
  for (const lk of (transfers && transfers.links) || []) {
    const a = byId.get(lk.from), b = byId.get(lk.to);
    if (!a || !b) continue;
    const add = (u, v) => out.get(u.id).push({ to: v, kind: lk.kind || 'bus', name: lk.name || 'Skibus', min: lk.min || 10 });
    add(a, b);
    if (!lk.oneway) add(b, a);
  }
  return out;
}

/** The stop within `radius` m of (x, z), nearest first, or null. */
export function stopAt(transfers, x, z, radius = BUS.trigger) {
  let best = null, bd = radius;
  for (const s of (transfers && transfers.stops) || []) {
    const d = Math.hypot(s.x - x, s.z - z);
    if (d < bd) { bd = d; best = s; }
  }
  return best;
}

/** Where the skier is put at stop `s`: 9 m in front of the sign on the side away from the shelter, looking at the stop. */
export function arrivalSpot(s) {
  const h = s.heading || 0;
  return { x: s.x - Math.cos(h) * 9, z: s.z - Math.sin(h) * 9, heading: h, kind: 'bus', ok: true };
}

const CSS = `
#busPrompt{position:fixed;left:50%;bottom:calc(18% + env(safe-area-inset-bottom,0px));transform:translateX(-50%);z-index:30;max-width:min(92vw,420px);display:none;flex-direction:column;gap:8px;
  background:rgba(16,24,34,.92);color:#fff;border:2px solid #f6c61a;border-radius:16px;padding:12px 14px;font:600 16px/1.25 system-ui,sans-serif;box-shadow:0 6px 24px rgba(0,0,0,.4)}
#busPrompt.on{display:flex}
html[data-ski-screen="map"] #busPrompt{display:none!important}
#busPrompt .bt{font-size:13px;opacity:.8;letter-spacing:.02em}
#busPrompt button{min-height:46px;border-radius:12px;border:0;background:#f6c61a;color:#14202b;font:700 16px/1.2 system-ui,sans-serif;padding:8px 14px;text-align:left;cursor:pointer}
#busPrompt button.no{background:rgba(255,255,255,.14);color:#fff;min-height:40px;text-align:center}
#busPrompt button small{display:block;font-weight:600;opacity:.75;font-size:12px}
/* room beside him: left under the counters, not over the rider and the lift button */
@media (min-width:760px) and (min-height:600px){#busPrompt{left:12px;top:230px;bottom:auto;transform:none}}
`;

export function createBusStops({ scene, transfers, height, ui, onGo }) {
  const stops = (transfers && transfers.stops) || [];
  const links = stopLinks(transfers);
  const state = { current: null, dismissed: null, shown: 0 };
  let mesh = null, style = null, box = null, busy = false;
  const heightOf = (s) => height(s.x, s.z);

  if (THREE && stops.length) {
    const parts = [];
    const add = (geo, color, x, y, z) => { const g = geo.toNonIndexed(); g.translate(x, y, z); parts.push([g, color]); };
    add(new THREE.CylinderGeometry(0.06, 0.07, 3.1, 6), 0x3a4048, 0, 1.55, 0);                // the pole
    add(new THREE.BoxGeometry(0.06, 0.85, 0.85), 0xf6c61a, 0, 3.3, 0);                         // the sign (yellow)
    add(new THREE.BoxGeometry(0.08, 0.5, 0.12), 0x1b2733, 0, 3.3, 0);                          // its dark bar
    add(new THREE.BoxGeometry(0.08, 0.12, 0.5), 0x1b2733, 0, 3.3, 0);
    add(new THREE.BoxGeometry(1.5, 0.12, 3.0), 0x2d3a46, 3.4, 2.35, 0);                        // the shelter: roof
    add(new THREE.BoxGeometry(1.62, 0.24, 3.12), 0xf1f5fb, 3.4, 2.53, 0);                      // the snow on it
    add(new THREE.BoxGeometry(0.1, 1.15, 3.0), 0x7d5638, 4.1, 0.57, 0);                        // timber to the hip, open above
    for (const z of [-1.44, 1.44]) {
      add(new THREE.BoxGeometry(1.4, 1.15, 0.08), 0x7d5638, 3.4, 0.57, z);
      for (const x of [2.72, 4.08]) add(new THREE.BoxGeometry(0.12, 2.3, 0.12), 0x5e4029, x, 1.15, z);
    }
    add(new THREE.BoxGeometry(1.2, 0.1, 2.4), 0xb98a52, 3.5, 0.55, 0);                         // the bench
    let count = 0;
    for (const [g] of parts) count += g.attributes.position.count;
    const pos = new Float32Array(count * 3), nrm = new Float32Array(count * 3), col = new Float32Array(count * 3);
    let o = 0;
    const c = new THREE.Color();
    for (const [g, hex] of parts) {
      c.setHex(hex);
      const P = g.attributes.position, N = g.attributes.normal;
      for (let i = 0; i < P.count; i++, o++) { pos.set([P.getX(i), P.getY(i), P.getZ(i)], o * 3); nrm.set([N.getX(i), N.getY(i), N.getZ(i)], o * 3); col.set([c.r, c.g, c.b], o * 3); }
      g.dispose();
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    mesh = new THREE.InstancedMesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true }), stops.length);
    mesh.name = 'ski-bus-stops';
    mesh.frustumCulled = false;
    scene.add(mesh);
    reseat();
  }

  /** (Re)place every stop on the ground (tiles stream in: the height changes). */
  function reseat() {
    if (!mesh) return;
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), sc = new THREE.Vector3(1, 1, 1), up = new THREE.Vector3(0, 1, 0);
    stops.forEach((s, i) => {
      q.setFromAxisAngle(up, -(s.heading || 0));
      p.set(s.x, heightOf(s), s.z);
      mesh.setMatrixAt(i, m.compose(p, q, sc));
    });
    mesh.instanceMatrix.needsUpdate = true;
  }

  function dom() {
    if (box) return box;
    style = document.createElement('style'); style.textContent = CSS; document.head.appendChild(style);
    box = document.createElement('div'); box.id = 'busPrompt'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-label', 'Bus');
    (ui || document.body).appendChild(box);
    return box;
  }
  function show(s) {
    const el = dom(), opts = links.get(s.id) || [];
    state.current = s;
    el.innerHTML = `<div class="bt">${esc(s.name)}</div>` + opts.map((o, i) => `<button type="button" data-i="${i}">${esc(tr('Mam {kind} op {to}', { kind: kindLabel(o.kind), to: o.to.name }))}<small>${esc(o.name)} · ~${tr('{min} Min', { min: o.min })}</small></button>`).join('') + `<button type="button" class="no">${tr('Net elo')}</button>`;
    el.classList.add('on');
    document.documentElement.dataset.skiBusPrompt = s.id;
    el.onclick = (ev) => {
      const b = ev.target.closest('button');
      if (!b) return;
      if (b.classList.contains('no')) { state.dismissed = s.id; hide(); return; }
      go(opts[Number(b.dataset.i)]);
    };
  }
  function hide() {
    state.current = null;
    if (box) box.classList.remove('on');
    document.documentElement.dataset.skiBusPrompt = '';
  }
  async function go(opt) {
    if (!opt || busy) return;
    const from = state.current;
    busy = true; state.dismissed = opt.to.id; hide();
    document.documentElement.dataset.skiBusGo = `${from ? from.id : ''}>${opt.to.id}`;
    try { await onGo(opt, from); } finally { busy = false; state.shown++; }
  }
  function esc(t) { return String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }

  return {
    stops, links, reseat, go, state,
    /** At the HUD rate while free riding: asks at a stop when the skier stands (nearly) still at it. */
    update(st, active = true) {
      if (busy || !stops.length) return;
      if (!active || !st) { if (state.current) hide(); return; }
      const s = stopAt(transfers, st.x, st.z), speed = Math.hypot(st.vx || 0, st.vz || 0);
      if (state.dismissed) { const d = stops.find((q) => q.id === state.dismissed); if (!d || Math.hypot(d.x - st.x, d.z - st.z) > BUS.rearm) state.dismissed = null; }
      if (s && s.id !== state.dismissed && speed <= BUS.maxSpeed && (links.get(s.id) || []).length) { if (!state.current || state.current.id !== s.id) show(s); }
      else if (state.current && (!s || s.id !== state.current.id)) hide();
    },
    dispose() { if (mesh) { scene.remove(mesh); mesh.geometry.dispose(); mesh.material.dispose(); mesh = null; } if (box) box.remove(); if (style) style.remove(); },
  };
}
