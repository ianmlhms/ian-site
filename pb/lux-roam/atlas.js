// The map of the whole country: drag, zoom, tap a street and start there.
import { clamp } from './world.js';
import { pose } from './departures.js';
import { onLanguage, t } from './i18n.js';
const $ = (id) => document.getElementById(id);
const CLOSEST = 1.6, // CSS pixels per metre
  STREET = 0.35, // from here on a finger hits the right street; a tap further out zooms in to it first
  FINGER = 26, // CSS pixels
  YARD = 9;
// Which roads are drawn at which scale: [from pixels per metre, up to kind].
const DETAIL = [[0, 1], [0.012, 2], [0.03, 4]];
const EVERYTHING = 0.11;
const LOOK = [
  ['#f3b64f', 20], // motorway: colour, metres wide on the map
  ['#f3b64f', 16],
  ['#ffd98a', 15],
  ['#fff0bf', 13],
  ['#ffffff', 11],
  ['#ffffff', 9],
];
const LAND = '#dbe8cf',
  ABROAD = '#e9ebe6',
  CASING = '#a9b5a4';
const BIG = ['Luxembourg', 'Esch-sur-Alzette', 'Clervaux', 'Vianden', 'Wiltz', 'Diekirch', 'Echternach', 'Remich', 'Grevenmacher', 'Mersch', 'Redange', 'Steinfort', 'Differdange', 'Dudelange', 'Troisvierges', 'Ettelbruck', 'Niederanven', 'Schengen'];

export function createAtlas(world) {
  const box = $('atlas'),
    canvas = $('atlasView'),
    g = canvas.getContext('2d'),
    sheet = document.createElement('canvas'), // the last full drawing, moved along during a gesture
    fingers = new Map(),
    bounds = [0, 1].map((i) => [Math.min(...world.border.map((p) => p[i])), Math.max(...world.border.map((p) => p[i]))]), // west to east, north to south
    names = [...BIG, ...Object.keys(world.places).filter((name) => !BIG.includes(name))].filter((name) => world.places[name]);
  const relief = new Image(); // woods, water and towns, loaded with the first opening
  relief.onload = () => {
    if (!box.hidden) show();
  };
  let view = { x: 37500, z: 52000, s: 0.008 },
    drawn = null,
    far, // the bigger roads by kind, collected on the first opening
    width = 0,
    height = 0,
    least = 0.005,
    me = null,
    way = [],
    picked = null,
    done = null,
    waiting = 0,
    moved = 0;
  const X = (x) => width / 2 + (x - view.x) * view.s,
    Y = (z) => height / 2 + (z - view.z) * view.s;

  function trace(path, e) {
    path.moveTo(e.a.x, e.a.z);
    path.lineTo(e.b.x, e.b.z);
  }
  function collect() {
    far = LOOK.map(() => new Path2D());
    for (const e of world.edges) if (e.kind <= DETAIL.at(-1)[1]) trace(far[Math.min(e.kind, LOOK.length - 1)], e);
  }
  // Everything that stays put on the map, on its own canvas.
  function redraw() {
    const ratio = Math.min(2, devicePixelRatio);
    sheet.width = canvas.width;
    sheet.height = canvas.height;
    const c = sheet.getContext('2d'),
      { x, z, s } = view;
    c.fillStyle = ABROAD;
    c.fillRect(0, 0, sheet.width, sheet.height);
    c.setTransform(ratio * s, 0, 0, ratio * s, ratio * (width / 2 - x * s), ratio * (height / 2 - z * s));
    c.lineCap = c.lineJoin = 'round';
    c.beginPath();
    for (const [a, b] of world.border) c.lineTo(a, b);
    c.fillStyle = LAND;
    c.fill();
    if (relief.naturalWidth) {
      c.save();
      c.clip();
      c.drawImage(relief, 0, 0, 80000, 100000);
      c.restore();
    }
    c.strokeStyle = '#8fa58d';
    c.lineWidth = 1.5 / s;
    c.stroke();
    let roads = far,
      near = [];
    if (s >= EVERYTHING) {
      roads = LOOK.map(() => new Path2D());
      near = world.area(x, z, Math.max(width, height) / 2 / s + 60).filter((e) => !e.tube && (e.kind < YARD || s > STREET));
      for (const e of near) trace(roads[Math.min(e.kind, LOOK.length - 1)], e);
    }
    const upTo = s >= EVERYTHING ? LOOK.length - 1 : DETAIL.findLast(([from]) => s >= from)[1];
    for (const casing of [true, false])
      for (let k = upTo; k >= 0; k--) {
        const [colour, metres] = LOOK[k],
          wide = Math.max(metres, (k < 2 ? 2.6 : k < 4 ? 1.8 : 1.1) / s);
        c.strokeStyle = casing ? CASING : colour;
        c.lineWidth = wide + (casing ? 1.6 / s : 0);
        c.stroke(roads[k]);
      }
    c.setTransform(ratio, 0, 0, ratio, 0, 0);
    write(c, near);
    drawn = { ...view };
  }
  function write(c, near) {
    const used = [];
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    function label(text, u, v, size, colour) {
      if (u < -40 || v < -20 || u > width + 40 || v > height + 20) return;
      c.font = `700 ${size}px system-ui`;
      const w = c.measureText(text).width / 2 + 7,
        h = size / 2 + 5;
      if (used.some((q) => Math.abs(q.u - u) < w + q.w && Math.abs(q.v - v) < h + q.h)) return;
      used.push({ u, v, w, h });
      c.lineWidth = 4;
      c.strokeStyle = '#ffffffd9';
      c.strokeText(text, u, v);
      c.fillStyle = colour;
      c.fillText(text, u, v);
    }
    names.forEach((name, i) => {
      if (i >= BIG.length && view.s < 0.02) return;
      const p = world.places[name];
      label(name, X(p.x), Y(p.z), i < BIG.length ? 15 : 13, '#1d3a4d');
    });
    if (view.s < STREET) return;
    const streets = new Map(),
      middle = (e) => ({ x: (e.a.x + e.b.x) / 2, z: (e.a.z + e.b.z) / 2 });
    for (const e of near)
      if (e.name && e.kind < YARD) {
        const p = middle(e),
          d = Math.hypot(p.x - view.x, p.z - view.z);
        if (!(streets.get(e.name)?.d <= d)) streets.set(e.name, { d, p });
      }
    for (const [name, { p }] of [...streets].sort((a, b) => a[1].d - b[1].d)) label(name, X(p.x), Y(p.z), 12, '#4b6170');
  }
  function dot(p, r, fill) {
    g.beginPath();
    g.arc(X(p.x), Y(p.z), r, 0, Math.PI * 2);
    g.fillStyle = fill;
    g.fill();
    g.strokeStyle = '#fff';
    g.lineWidth = 3;
    g.stroke();
  }
  function paint() {
    if (!width || !height) return;
    if (!drawn) redraw();
    const ratio = Math.min(2, devicePixelRatio),
      k = view.s / drawn.s;
    g.setTransform(ratio, 0, 0, ratio, 0, 0);
    g.fillStyle = ABROAD;
    g.fillRect(0, 0, width, height);
    g.drawImage(sheet, X(drawn.x) - (width / 2) * k, Y(drawn.z) - (height / 2) * k, width * k, height * k);
    if (way.length) {
      for (const [colour, w] of [['#fff', 8], ['#137ee7', 5]]) {
        g.beginPath();
        g.moveTo(X(me.x), Y(me.z));
        for (const n of way) g.lineTo(X(n.x), Y(n.z));
        g.strokeStyle = colour;
        g.lineWidth = w;
        g.lineJoin = g.lineCap = 'round';
        g.stroke();
      }
      dot(way.at(-1), 8, '#ef4e36');
    }
    if (me) {
      g.save();
      g.translate(X(me.x), Y(me.z));
      g.rotate(me.heading + Math.PI / 2);
      g.beginPath();
      for (const [u, v] of [[0, -15], [10, 11], [0, 6], [-10, 11]]) g.lineTo(u, v);
      g.closePath();
      g.strokeStyle = '#fff';
      g.lineWidth = 5;
      g.stroke();
      g.fillStyle = '#0f324b';
      g.fill();
      g.restore();
    }
    if (picked) dot(picked, 10, '#e05b39');
  }
  function show() {
    if (!width || !height) return;
    view.s = Math.min(CLOSEST, Math.max(least, view.s));
    // The whole country sits in the middle, closer up the map may move as far as its edge.
    const free = (from, to, size, at) => {
      const spare = Math.max(0, (to - from) / 2 - size / 2 / view.s + 3000),
        middle = (from + to) / 2;
      return Math.max(middle - spare, Math.min(middle + spare, at));
    };
    view.x = free(...bounds[0], width, view.x);
    view.z = free(...bounds[1], height, view.z);
    paint();
    clearTimeout(waiting);
    waiting = setTimeout(() => {
      redraw();
      paint();
    }, 90);
  }
  // Zoom with one point of the map staying where it is.
  function zoom(factor, u = width / 2, v = height / 2) {
    const x = view.x + (u - width / 2) / view.s,
      z = view.z + (v - height / 2) / view.s,
      s = Math.min(CLOSEST, Math.max(least, view.s * factor));
    view = { x: x - (u - width / 2) / s, z: z - (v - height / 2) / s, s };
    show();
  }
  function pick(u, v) {
    const x = view.x + (u - width / 2) / view.s,
      z = view.z + (v - height / 2) / view.s;
    if (view.s < STREET) {
      zoom((STREET * 1.3) / view.s, u, v);
      return;
    }
    let best = FINGER / view.s;
    picked = null;
    for (const e of world.area(x, z, best + 25)) {
      if (e.tube || e.round || e.kind === YARD || e.len < 5) continue;
      const { a, b, len } = e,
        dx = (b.x - a.x) / len,
        dz = (b.z - a.z) / len,
        along = (x - a.x) * dx + (z - a.z) * dz,
        d = Math.hypot(x - a.x - dx * Math.max(0, Math.min(len, along)), z - a.z - dz * Math.max(0, Math.min(len, along)));
      if (d >= best) continue;
      best = d;
      // On the side of the road that was tapped, driving on the right.
      const reverse = !e.one && (z - a.z) * dx - (x - a.x) * dz < 0,
        metres = clamp(Math.min(0.85, Math.max(0.15, along / len))) * len;
      picked = { e, reverse, ...pose(e, reverse, reverse ? len - metres : metres) };
    }
    card();
    paint();
  }
  function card() {
    $('atlasCard').hidden = !picked;
    if (picked) $('atlasStreet').textContent = picked.e.name || t.unnamed;
    $('atlasHint').hidden = !!picked;
  }
  function measure() {
    width = canvas.clientWidth;
    height = canvas.clientHeight;
    const ratio = Math.min(2, devicePixelRatio);
    canvas.width = width * ratio;
    canvas.height = height * ratio;
    least = Math.min(...bounds.map(([from, to], i) => [width, height][i] / (to - from + 9000)));
    drawn = null;
  }
  const spot = (e) => {
    const r = canvas.getBoundingClientRect();
    return { u: e.clientX - r.left, v: e.clientY - r.top };
  };
  canvas.onpointerdown = (e) => {
    moved = fingers.size ? Infinity : 0;
    fingers.set(e.pointerId, spot(e));
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch {
      /* a synthetic pointer of the tests */
    }
  };
  canvas.onpointermove = (e) => {
    const was = fingers.get(e.pointerId);
    if (!was) return;
    const now = spot(e),
      other = [...fingers].find(([id]) => id !== e.pointerId)?.[1];
    moved += Math.hypot(now.u - was.u, now.v - was.v);
    fingers.set(e.pointerId, now);
    if (other) {
      moved = Infinity;
      const before = Math.hypot(was.u - other.u, was.v - other.v),
        after = Math.hypot(now.u - other.u, now.v - other.v);
      view.x -= (now.u - was.u) / 2 / view.s;
      view.z -= (now.v - was.v) / 2 / view.s;
      zoom(Math.max(1, after) / Math.max(1, before), (now.u + other.u) / 2, (now.v + other.v) / 2);
    } else if (moved > 7) {
      view.x -= (now.u - was.u) / view.s;
      view.z -= (now.v - was.v) / view.s;
      show();
    }
  };
  canvas.onpointerup = canvas.onpointercancel = (e) => {
    const at = fingers.get(e.pointerId);
    fingers.delete(e.pointerId);
    if (at && e.type === 'pointerup' && moved <= 7 && !fingers.size) pick(at.u, at.v);
  };
  canvas.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      const { u, v } = spot(e);
      zoom(Math.exp(-Math.max(-240, Math.min(240, e.deltaY)) * 0.0022), u, v);
    },
    { passive: false },
  );
  const PAN = 90; // CSS pixels per key press
  const KEYS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
  canvas.onkeydown = (e) => {
    const pan = KEYS[e.key];
    if (pan) {
      view.x += (pan[0] * PAN) / view.s;
      view.z += (pan[1] * PAN) / view.s;
      show();
    } else if (e.key === '+' || e.key === '-') zoom(e.key === '+' ? 1.5 : 1 / 1.5);
    else if (e.key === 'Enter') pick(width / 2, height / 2);
    else return;
    e.preventDefault();
  };
  $('atlasIn').onclick = () => zoom(2);
  $('atlasOut').onclick = () => zoom(0.5);
  $('atlasClose').onclick = () => close();
  $('atlasGo').onclick = () => {
    const { e, reverse } = picked,
      nodes = [reverse ? e.b : e.a];
    nodes.spawn = picked;
    close(nodes);
  };
  function close(nodes = null) {
    box.hidden = true;
    clearTimeout(waiting);
    fingers.clear();
    // A big canvas is worth its memory only while it is seen.
    sheet.width = sheet.height = canvas.width = canvas.height = 1;
    drawn = null;
    const answer = done;
    done = null;
    answer?.(nodes);
  }
  onLanguage(() => {
    for (const [id, key] of [['atlasHint', 'tapStreet'], ['atlasGo', 'startHere']]) $(id).textContent = t[key];
    for (const [id, key] of [['atlasIn', 'zoomIn'], ['atlasOut', 'zoomOut'], ['atlasClose', 'closeMap'], ['atlasView', 'map']])
      $(id).setAttribute('aria-label', t[key]);
  });
  addEventListener('resize', () => {
    if (box.hidden) return;
    measure();
    show();
  });
  return {
    get isOpen() {
      return !box.hidden;
    },
    get view() {
      return { ...view };
    },
    /** `car`: where the player is, `route`: what is left of the trip, `answer` gets the start or nothing. */
    open(car, route, answer) {
      box.hidden = false;
      me = { x: car.x, z: car.z, heading: car.heading };
      way = route;
      done = answer;
      picked = null;
      if (!far) collect();
      relief.src ||= new URL('./data/atlas.png', import.meta.url).href;
      measure();
      view = { x: car.x, z: car.z, s: Math.max(least, 0.045) };
      card();
      show();
      canvas.focus({ preventScroll: true });
    },
    close,
  };
}
