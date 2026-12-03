/* The guidance display (29 Nov 2026): ONE reusable "go there" layer for everything that sends the player somewhere. The daily challenge
 * (modes/daily-coach.js) is one producer, the route navigation is another. A producer only says WHAT the steps are; this module shows them:
 *   chip     compact HUD chip (top-left block of the HUD): the title, the live progress, an arrow that turns with the camera + the distance to the
 *            next step's entry point, "Start" at a piste's start gate, an optional "wiesselen" button when the steps are in another ski area
 *   beam     a flag + a light beam at the next entry point (seen from afar, no fog)
 *   map      the target for the big map (pisteMap.setTarget: the steps' lifts + pistes outlined in the accent colour, a pulsing ring + the pill
 *            "<label> · Hei hin · <name>", the badges forced) and the minimap (outlines + ring / edge arrow)
 *   toggle   setEnabled(false) hides all of it (the pause menu row of the daily challenge; navigation can reuse it)
 * API (everything is plain data, nothing here knows the daily challenge):
 *   const guide = createGuide({ hud, scene, height(x, z), onStart(piste), storageKey? })
 *   guide.set({ id, title, label?, steps, onDone?, onStep?, wrong? })     show a route: steps = ordered list, advanced by events / distance
 *       step = { kind: 'lift',  lift (net lift: index, name, top, bottom), x, z, heading? }   ride this lift (x, z = where to board)
 *            | { kind: 'piste', piste, x, z, heading? }                                           ski this piste (x, z = its start gate)
 *            | { kind: 'point', x, z, name? }                                                      just go there (done within 40 m)
 *       wrong = { text, button, onSwitch }   the steps are in another ski area: the chip shows text + a button instead of the arrow
 *   guide.set({ id, title, label?, source, onDone?, wrong? })             a producer with its own state (the daily challenge):
 *       source = { progress() -> string, active() -> bool, next(pos) -> target | null, highlight() -> { pistes, lifts } }
 *       target = { kind: 'lift' | 'gate' | 'point', x, z, heading?, piste?, lift?, name? }
 *   guide.event({ t: 'lift', lift } | { t: 'finish', piste, valid })     tell it what happened (advances a steps list)
 *   guide.clear()    guide.current() (the target now or null)    guide.active
 *   guide.tick(st, camYaw, mode)   at the HUD rate, mode 'free' | 'run' | 'other'      guide.frame(time)   per frame
 *   guide.mapTarget() / guide.miniTarget()    for pisteMap.setTarget / minimap.draw; guide.setEnabled(v), guide.enabled, guide.beamOn
 * Optional extras of a source (the route navigation, modes/nav-coach.js): detail() -> a second line of text under the chip's row; route() -> [{ kind, pts }]
 * the route to draw on the maps; dest() -> { x, z, name }; focus() -> [[x, z], ...] what the map fits; target.label (the word before the distance, '' = none)
 * and target.hereText (the text when the player is there); spec.accent (a CSS colour), spec.onStop (a stop button in the chip), spec.stopText. */
import { distText, relativeDeg, NEAR_GATE_M } from './modes/daily-guide.js';
import { t as tr } from './i18n.js';      // `t` is a local name in tick()

const KEY = 'pb_ski_daily_hud';
const BEAM_H = 140, BEAM_R = 1.4, ACCENT = 0xf5a300, POINT_DONE_M = 40;

export function readEnabled(key = KEY) { try { return localStorage.getItem(key) !== '0'; } catch (error) { return true; } }

export function createGuide(ctx) {
  const key = ctx.storageKey || KEY;
  const THREE = typeof window !== 'undefined' ? window.THREE : null;
  let enabled = readEnabled(key), spec = null, source = null, stepIndex = 0, lastTarget = null, lastPos = { x: 0, z: 0 }, beam = null;

  const chip = document.createElement('div');
  chip.className = 'dgchip';
  chip.id = 'dgChip';
  chip.hidden = true;
  chip.innerHTML = `<div class="dgtop"><button type="button" class="dgtitle" id="dgTitle"></button><button type="button" class="btn dgstop" id="dgStop" hidden></button></div>
    <div class="dgrow"><span class="dgarrow" id="dgArrow" aria-hidden="true"></span><span class="dgdist" id="dgDist"></span><span class="dgprog" id="dgProg"></span>
    <button type="button" class="btn primary dgstart" id="dgStart" hidden>Start</button></div>
    <div class="dgdetail" id="dgDetail" hidden></div>
    <button type="button" class="btn dgswitch" id="dgSwitch" hidden></button>`;
  (ctx.hud.querySelector('.tl') || ctx.hud).appendChild(chip);
  const q = (id) => chip.querySelector(`#${id}`);
  let wrongOpen = false;      // the wrong-area chip: one line; a tap on it shows / hides the challenge's own title + progress
  q('dgTitle').addEventListener('click', (e) => {
    e.currentTarget.blur();
    if (chip.classList.contains('wrong')) { wrongOpen = !wrongOpen; chip.classList.toggle('open', wrongOpen); q('dgTitle').setAttribute('aria-expanded', String(wrongOpen)); return; }
    if (spec && spec.onTitle) spec.onTitle();
  });
  q('dgStart').addEventListener('click', (e) => { e.currentTarget.blur(); const t = lastTarget; if (t && t.piste) ctx.onStart(t.piste); });
  q('dgSwitch').addEventListener('click', (e) => { e.currentTarget.blur(); const w = spec && spec.wrong; if (w) w.onSwitch(); });
  q('dgStop').addEventListener('click', (e) => { e.currentTarget.blur(); if (spec && spec.onStop) spec.onStop(); });

  // ---- a steps list as a source
  const stepTarget = (s) => (s.kind === 'lift' ? { kind: 'lift', x: s.x, z: s.z, heading: s.heading, piste: null, lift: s.lift, name: `Lift ${s.lift.name}` }
    : s.kind === 'piste' ? { kind: 'gate', x: s.x, z: s.z, heading: s.heading, piste: s.piste, lift: null, name: s.piste.name }
      : { kind: 'point', x: s.x, z: s.z, piste: null, lift: null, name: s.name || tr('Ziel') });
  function stepsSource(steps) {
    return {
      progress: () => (stepIndex >= steps.length ? tr('Fäerdeg ✓') : tr('Schrëtt {i}/{n}', { i: stepIndex + 1, n: steps.length })),
      active: () => stepIndex < steps.length,
      next: (pos) => {
        if (stepIndex >= steps.length) return null;
        const s = steps[stepIndex];
        if (s.kind === 'point' && Math.hypot(s.x - pos.x, s.z - pos.z) < POINT_DONE_M) advance();
        return stepIndex < steps.length ? stepTarget(steps[stepIndex]) : null;
      },
      highlight: () => ({ pistes: steps.filter((s) => s.kind === 'piste').map((s) => s.piste), lifts: steps.filter((s) => s.kind === 'lift').map((s) => s.lift) }),
    };
  }
  function advance() {
    if (!spec || !spec.steps) return;
    stepIndex += 1;
    if (spec.onStep) spec.onStep(stepIndex);
    if (stepIndex >= spec.steps.length) { const done = spec.onDone; if (done) done(); }
  }

  // ---- the world marker
  function ensureBeam() {
    if (beam || !THREE) return beam;
    const group = new THREE.Group();
    const mat = new THREE.MeshBasicMaterial({ color: ACCENT, transparent: true, opacity: 0.32, depthWrite: false, fog: false, side: THREE.DoubleSide });
    const column = new THREE.Mesh(new THREE.CylinderGeometry(BEAM_R, BEAM_R * 1.6, BEAM_H, 12, 1, true), mat);
    column.position.y = BEAM_H / 2;
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 6, 6), new THREE.MeshBasicMaterial({ color: 0x2b2f36, fog: false }));
    pole.position.y = 3;
    const cloth = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 1.5), new THREE.MeshBasicMaterial({ color: ACCENT, fog: false, side: THREE.DoubleSide }));
    cloth.position.set(1.4, 5.1, 0);
    group.add(column, pole, cloth);
    group.visible = false; group.frustumCulled = false; column.frustumCulled = false;
    ctx.scene.add(group);
    beam = { group, mat, column, pole, cloth };
    return beam;
  }
  function placeBeam(t) {
    if (!t || !enabled) { if (beam) beam.group.visible = false; return; }
    const b = ensureBeam();
    if (!b) return;
    b.group.position.set(t.x, ctx.height(t.x, t.z), t.z);
    b.group.visible = true;
  }

  const hide = () => { chip.hidden = true; lastTarget = null; placeBeam(null); };
  const guide = {
    get enabled() { return enabled; },
    setEnabled(v) {
      enabled = !!v;
      try { localStorage.setItem(key, enabled ? '1' : '0'); } catch (error) { /* this visit only */ }
      if (!enabled) hide();
      document.documentElement.dataset.skiDailyHud = enabled ? '1' : '0';
      if (ctx.onToggle) ctx.onToggle(enabled);
    },
    get active() { return !!spec && !!source && source.active(); },
    get hasSpec() { return !!spec; },
    get id() { return spec ? spec.id : null; },
    get beamOn() { return !!beam && beam.group.visible; },
    get target() { return lastTarget; },
    /** Show a route / a producer's target (see the header). Replaces the one before. */
    set(next) {
      guide.clear();
      spec = next;
      stepIndex = 0;
      source = next.source || (next.steps ? stepsSource(next.steps) : null);
    },
    clear() { spec = null; source = null; stepIndex = 0; hide(); },
    current() { return lastTarget; },
    /** What the player did; a steps list advances when it was the current step. */
    event(ev) {
      if (!spec || !spec.steps || stepIndex >= spec.steps.length) return;
      const s = spec.steps[stepIndex];
      if (ev.t === 'lift' && s.kind === 'lift' && ev.lift && ev.lift.index === s.lift.index) advance();
      else if (ev.t === 'finish' && s.kind === 'piste' && ev.piste && ev.piste.id === s.piste.id && ev.valid !== false) advance();
    },
    /** The target now, computed (also without a tick: the map and the start spot use it). */
    resolve(pos) { if (pos) lastPos = pos; return spec && source && source.active() ? source.next(lastPos) : null; },
    /** HUD rate. */
    tick(st, camYaw, mode) {
      if (!spec || !source || !enabled || !st || (!source.active() && !(spec.wrong && spec.wrong.show))) { hide(); return; }
      lastPos = { x: st.x, z: st.z };
      chip.hidden = false;
      const fullTitle = typeof spec.title === 'function' ? spec.title() : spec.title;
      q('dgTitle').textContent = fullTitle;
      q('dgProg').textContent = source.progress();
      const det = source.detail ? source.detail() : '';
      q('dgDetail').textContent = det || ''; q('dgDetail').hidden = !det;
      q('dgStop').hidden = !spec.onStop; if (spec.onStop) { q('dgStop').textContent = spec.stopText || tr('Stoppen'); q('dgStop').setAttribute('aria-label', spec.stopText || tr('Stoppen')); }
      chip.classList.toggle('nav', spec.id === 'nav');
      chip.style.borderLeftColor = spec.accent || '';
      q('dgArrow').style.background = spec.accent || '';
      const wrong = spec.wrong && spec.wrong.show !== false ? spec.wrong : null;
      q('dgSwitch').hidden = !wrong;
      chip.classList.toggle('wrong', !!wrong);
      if (!wrong && wrongOpen) { wrongOpen = false; chip.classList.remove('open'); }
      if (wrong) {
        lastTarget = null; placeBeam(null);
        q('dgSwitch').textContent = wrong.short || wrong.button || tr("An d'Skigebitt wiesselen");
        q('dgSwitch').setAttribute('aria-label', wrong.button || tr("An d'Skigebitt wiesselen"));
        q('dgTitle').textContent = `${wrong.line || wrong.text} ${wrongOpen ? '⌄' : '›'}`;
        q('dgTitle').setAttribute('aria-expanded', String(wrongOpen));
        q('dgArrow').hidden = true; q('dgDist').textContent = fullTitle; q('dgStart').hidden = true;
        return;
      }
      const t = source.next(lastPos);
      lastTarget = t;
      placeBeam(t);
      chip.classList.toggle('run', mode === 'run');
      const arrow = q('dgArrow');
      if (!t || mode === 'run') { arrow.hidden = true; q('dgDist').textContent = ''; q('dgStart').hidden = true; return; }
      const d = Math.hypot(t.x - st.x, t.z - st.z), near = d < NEAR_GATE_M;
      arrow.hidden = false;
      arrow.style.transform = `rotate(${near ? 0 : relativeDeg(st.x, st.z, camYaw, t.x, t.z)}deg)`;
      arrow.textContent = near ? '●' : '▲';
      arrow.classList.toggle('here', near);
      const lab = t.label !== undefined ? t.label : t.kind === 'lift' ? 'Lift' : t.kind === 'point' ? tr('Ziel') : 'Start';
      q('dgDist').textContent = near ? (t.kind === 'lift' ? tr('Do bass du: Astegen') : t.hereText || tr('Do bass du')) : lab ? `${lab} · ${distText(d)}` : distText(d);
      q('dgStart').hidden = !(near && t.kind === 'gate' && mode === 'free');
      document.documentElement.dataset.skiDailyDist = String(Math.round(d));
      if (beam) { const close = d < 25; beam.column.visible = !close; beam.pole.visible = !close; beam.cloth.visible = !close; }      // standing at it: no flag in the face
    },
    frame(time) { if (beam && beam.group.visible) beam.mat.opacity = 0.26 + 0.1 * Math.sin(time * 3); },

    /** For pisteMap.setTarget: { x, z, kind, label, sub, pistes, lifts, focus, piste, lift } or null. */
    mapTarget() {
      if (!enabled || !spec || !source || !source.active() || (spec.wrong && spec.wrong.show !== false)) return null;
      const t = source.next(lastPos);
      if (!t) return null;
      const hl = source.highlight();
      let pts = [[t.x, t.z]];
      for (const p of hl.pistes) pts.push([p.top.x, p.top.z], [p.bottom.x, p.bottom.z]);
      for (const l of hl.lifts) pts.push([l.top.x, l.top.z], [l.bottom.x, l.bottom.z]);
      if (source.focus) pts = source.focus() || pts;
      return { x: t.x, z: t.z, kind: t.kind, label: spec.label || tr('Dagesfuerderung'), sub: tr('Hei hin · {name}', { name: t.name || '' }), pistes: hl.pistes, lifts: hl.lifts, focus: pts, piste: t.piste, lift: t.lift,
        route: source.route ? source.route() : null, dest: source.dest ? source.dest() : null, accent: spec.accent || null };
    },
    /** For minimap.draw: { x, z, lines } or null. */
    miniTarget() {
      if (!enabled || !spec || !source || !source.active() || (spec.wrong && spec.wrong.show !== false)) return null;
      const t = lastTarget || source.next(lastPos);
      if (!t) return null;
      const hl = source.highlight(), lines = [];
      for (const p of hl.pistes) { const a = []; for (let i = 0; i < p.n; i++) a.push(p.x[i], p.z[i]); lines.push(a); }
      for (const l of hl.lifts) lines.push([l.bottom.x, l.bottom.z, l.top.x, l.top.z]);
      return { x: t.x, z: t.z, lines, route: source.route ? source.route() : null, dest: source.dest ? source.dest() : null, accent: spec.accent || null };
    },
    dispose() { chip.remove(); if (beam) { ctx.scene.remove(beam.group); beam = null; } },
  };
  document.documentElement.dataset.skiDailyHud = enabled ? '1' : '0';
  return guide;
}
