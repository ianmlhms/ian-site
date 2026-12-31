import { distance } from './world.js';
import { signal } from './traffic.js';
const mapSize = 520;
export function drawMap(canvas, world, s, path, index, ai, land, time) {
  const g = canvas.getContext('2d');
  if (canvas.width !== mapSize) canvas.width = canvas.height = mapSize;
  const scale = 2.72 / (1 + Math.abs(s.speed) * 0.019),
    centre = 331;
  const { x, z } = s;
  const u = -Math.sin(s.heading),
    v = Math.cos(s.heading);
  const X = (a, b) => 260 + ((a - x) * u + (b - z) * v) * scale,
    Z = (a, b) => centre + ((b - z) * u - (a - x) * v) * scale;
  const move = (n) => g.moveTo(X(n.x, n.z), Z(n.x, n.z)),
    to = (n) => g.lineTo(X(n.x, n.z), Z(n.x, n.z));
  function dot(n, r, fill, border = '#fff') {
    g.beginPath();
    g.arc(X(n.x, n.z), Z(n.x, n.z), r, 0, Math.PI * 2);
    g.fillStyle = fill;
    g.fill();
    g.strokeStyle = border;
    g.lineWidth = 2;
    g.stroke();
  }
  g.lineCap = 'round';
  g.lineJoin = 'round';
  g.fillStyle = '#d6e5cb';
  g.fillRect(0, 0, 520, 520);
  // Footprints make turns recognisable even on streets without names.
  const radius = 425 / scale;
  g.fillStyle = '#bac9bc';
  g.beginPath();
  for (const c of land.town.all) {
    if (c.level === 0 || Math.abs(c.x - x) > radius + 91 || Math.abs(c.z - z) > radius + 91) continue;
    for (const b of c.items) {
      if (Math.abs(b.cx - x) > radius || Math.abs(b.cz - z) > radius) continue;
      const p = b.pts;
      g.moveTo(X(p[0], p[1]), Z(p[0], p[1]));
      for (let i = 2; i < p.length; i += 2) g.lineTo(X(p[i], p[i + 1]), Z(p[i], p[i + 1]));
      g.closePath();
    }
  }
  g.fill();
  const edges = world.area(x, z, radius);
  const roads = [new Path2D(), new Path2D(), new Path2D()];
  const labels = new Map();
  for (const e of edges) {
    const road = roads[e.kind <= 1 ? 2 : e.kind < 6 ? 1 : 0];
    road.moveTo(X(e.a.x, e.a.z), Z(e.a.x, e.a.z));
    road.lineTo(X(e.b.x, e.b.z), Z(e.b.x, e.b.z));
    if (e.name && (!labels.has(e.name) || distance(e.a, s) < distance(labels.get(e.name), s)))
      labels.set(e.name, e.a);
  }
  for (const edge of [true, false]) {
    roads.forEach((road, i) => {
      g.strokeStyle = edge ? '#acbaad' : i === 2 ? '#ffda79' : '#fffdf4';
      g.lineWidth = (i === 2 ? 10 : i === 1 ? 8 : 5.5) * scale + (edge ? 3 : 0);
      g.stroke(road);
    });
  }
  const used = [];
  g.font = '700 21px system-ui';
  g.textAlign = 'center';
  g.lineJoin = 'round';
  for (const [name, n] of labels) {
    const u = X(n.x, n.z),
      v = Z(n.x, n.z) - 24,
      w = Math.min(120, g.measureText(name).width * 0.5);
    const a = Math.max(14 + w, Math.min(506 - w, u));
    if (
      v < 34 ||
      v > 495 ||
      u < 5 ||
      u > 515 ||
      (Math.abs(v - centre) < 38 && Math.abs(a - 260) < w + 25) ||
      used.some(([x, z, r]) => Math.abs(a - x) < w + r + 16 && Math.abs(v - z) < 63)
    )
      continue;
    used.push([a, v, w]);
    g.lineWidth = 5;
    g.strokeStyle = '#f2f6ec';
    g.strokeText(name, a, v, 240);
    g.fillStyle = '#34495a';
    g.fillText(name, a, v, 240);
  }
  if (path.length > 1) {
    g.beginPath();
    move(s);
    for (let i = index; i < path.length; i++) {
      const n = path[i];
      to(n);
      if (distance(n, s) > 560 / scale) break;
    }
    g.strokeStyle = '#fff';
    g.lineWidth = 15;
    g.stroke();
    g.strokeStyle = '#137ee7';
    g.lineWidth = 10;
    g.stroke();
    dot(path.at(-1), 12, '#ef4e36');
  }
  for (const n of ai.lights) {
    const phase = signal(n, time);
    dot(n, 7, phase === 'red' ? '#dc3934' : phase === 'amber' ? '#f8941c' : '#229b6c');
  }
  for (const c of ai.cars) if (c.e && Math.abs(s.y - c.y) < 4) dot(c, 4.7, '#5e707b');
  g.save();
  g.translate(X(s.x, s.z), Z(s.x, s.z));
  g.beginPath();
  g.moveTo(0, -24);
  g.lineTo(17, 17);
  g.lineTo(0, 10);
  g.lineTo(-17, 17);
  g.closePath();
  g.strokeStyle = '#fff';
  g.lineWidth = 7;
  g.stroke();
  g.fillStyle = '#0f324b';
  g.fill();
  g.restore();
}
