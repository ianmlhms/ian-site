import { distance } from './world.js';
export function drawMap(canvas, world, s, path, index) {
  const ctx = canvas.getContext('2d'),
    big = canvas.classList.contains('big');
  const scale = big ? 0.0056 : 1.55,
    x = big ? 37500 : s.x,
    z = big ? 52000 : s.z;
  const X = (n) => 260 + (n.x - x) * scale,
    Z = (n) => 260 + (n.z - z) * scale;
  ctx.fillStyle = '#cee0b3';
  ctx.fillRect(0, 0, 520, 520);
  if (big) {
    ctx.fillStyle = '#9bbb91';
    ctx.beginPath();
    for (const [a, b] of world.border) ctx.lineTo(X({ x: a }), Z({ z: b }));
    ctx.fill();
  }
  const edges = big ? world.edges : world.area(x, z, 245);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const labels = new Map();
  ctx.beginPath();
  for (const e of edges) {
    if (big && e.kind > 2) continue;
    ctx.moveTo(X(e.a), Z(e.a));
    ctx.lineTo(X(e.b), Z(e.b));
    if (!big && e.name && distance(e.a, s) < 145 && !labels.has(e.name)) labels.set(e.name, e.a);
  }
  ctx.strokeStyle = '#fffbec';
  ctx.lineWidth = big ? 1 : 12;
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(X(s), Z(s));
  for (let i = index; i < path.length; i++) ctx.lineTo(X(path[i]), Z(path[i]));
  ctx.strokeStyle = '#1978da';
  ctx.lineWidth = big ? 4 : 8;
  ctx.stroke();
  ctx.fillStyle = '#f45d42';
  ctx.beginPath();
  ctx.arc(X(path.at(-1)), Z(path.at(-1)), 10, 0, 7);
  ctx.fill();
  if (big)
    for (const [name, n] of Object.entries(world.places)) {
      if ([...labels.values()].every((b) => distance(n, b) > 12500)) labels.set(name, n);
    }
  ctx.font = 'bold 19px system-ui';
  ctx.textAlign = 'center';
  ctx.lineWidth = 4;
  const used = [];
  for (const [name, n] of labels) {
    if (used.some((v) => Math.abs(Z(n) - Z(v)) < 38)) continue;
    used.push(n);
    ctx.strokeStyle = '#ffffffcb';
    ctx.fillStyle = '#294050';
    ctx.strokeText(name, X(n), Z(n));
    ctx.fillText(name, X(n), Z(n));
  }
  ctx.save();
  ctx.translate(X(s), Z(s));
  ctx.rotate(s.heading);
  ctx.beginPath();
  ctx.moveTo(20, 0);
  ctx.lineTo(-14, -14);
  ctx.lineTo(-8, 0);
  ctx.lineTo(-14, 14);
  ctx.closePath();
  ctx.strokeStyle = 'white';
  ctx.stroke();
  ctx.fillStyle = '#143956';
  ctx.fill();
  ctx.restore();
}
