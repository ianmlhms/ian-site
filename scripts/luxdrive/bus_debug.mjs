/* Pictures of a baked bus line for the eye: <dir>/line<n>.png, 1 px = 0.8 m. */
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { isCarRoad } from '../../pb/lux-drive/road-index.js';
export function draw(dir, name, X, Z, roads, tracks, stops) {
  const S = 1.25, x0 = Math.min(...X) - 40, z0 = Math.min(...Z) - 40, W = Math.round((Math.max(...X) + 40 - x0) * S), H = Math.round((Math.max(...Z) + 40 - z0) * S);
  const b = Buffer.alloc(W * H * 3, 246);
  const dot = (x, z, r, c) => { for (let a = -r; a <= r; a += 0.6) for (let d = -r; d <= r; d += 0.6) { const i = Math.floor((x + a - x0) * S), j = Math.floor((z + d - z0) * S); if (a * a + d * d <= r * r && i >= 0 && j >= 0 && i < W && j < H) c.forEach((v, k) => { b[(j * W + i) * 3 + k] = v; }); } };
  for (const r of roads) if (isCarRoad(r) && !r.tunnel) for (let i = 1; i < r.pts.length; i++) { const [a, c] = [r.pts[i - 1], r.pts[i]], n = Math.ceil(Math.hypot(c[0] - a[0], c[1] - a[1])); for (let k = 0; k <= n; k++) dot(a[0] + ((c[0] - a[0]) * k) / n, a[1] + ((c[1] - a[1]) * k) / n, r.width / 2, [205, 205, 210]); }
  for (const t of tracks) for (let i = 0; i < t.pts.length; i += 2) dot(t.pts[i], t.pts[i + 1], 0.7, [0, 130, 200]);
  for (let i = 0; i < X.length; i++) dot(X[i], Z[i], 0.8, [200, 30, 0]);
  for (const s of stops) dot(X[s.i], Z[s.i], 4, [0, 0, 0]);
  fs.writeFileSync(`${dir}/line${name}.ppm`, Buffer.concat([Buffer.from(`P6 ${W} ${H} 255\n`), b]));
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', `${dir}/line${name}.ppm`, `${dir}/line${name}.png`]);
  fs.unlinkSync(`${dir}/line${name}.ppm`);
}

/** Close-ups of the places a line still touches something: <dir>/spots<n>.png, 60 m wide each (grey street, green the rest, red solid, blue rails, the body every 3 m). */
export function spots(dir, name, X, Z, list, kerb, solid, railNear) {
  if (!list.length) return;
  const S = 8, HALF = 32, N = HALF * 2 * S, cols = Math.min(4, list.length), rows = Math.ceil(list.length / cols), b = Buffer.alloc(N * cols * N * rows * 3), n = X.length;
  list.forEach((c, q) => {
    const [cx, cz] = c.at, ox = (q % cols) * N, oy = Math.floor(q / cols) * N;
    const px = (x, z, col) => { const i = Math.floor((x - cx + HALF) * S), j = Math.floor((z - cz + HALF) * S); if (i >= 0 && j >= 0 && i < N && j < N) col.forEach((v, k) => { b[((oy + j) * N * cols + ox + i) * 3 + k] = v; }); };
    for (let x = cx - HALF; x < cx + HALF; x += 0.5) for (let z = cz - HALF; z < cz + HALF; z += 0.5) {
      const col = solid(x, z) ? [230, 60, 60] : kerb(x, z) < 0 ? [190, 190, 195] : [205, 225, 195], r = railNear(x, z);
      for (let a = 0; a < 0.5; a += 1 / S) for (let d = 0; d < 0.5; d += 1 / S) px(x + a, z + d, r && r.d < 0.6 ? [0, 130, 210] : col);
    }
    for (let i = 0; i < n; i++) {
      if (Math.abs(X[i] - cx) > HALF + 12 || Math.abs(Z[i] - cz) > HALF + 12) continue;
      const r = (i + n - 6) % n, l = Math.hypot(X[i] - X[r], Z[i] - Z[r]), dx = (X[i] - X[r]) / l, dz = (Z[i] - Z[r]) / l;
      for (const u of i % 3 ? [0] : Array.from({ length: 121 }, (_, k) => 2.7 - k * 0.1)) for (const w of i % 3 ? [0] : [-1.275, 1.275]) px(X[i] + dx * u - dz * w, Z[i] + dz * u + dx * w, i % 3 ? [0, 0, 0] : [40, 60, 160]);
    }
  });
  fs.writeFileSync(`${dir}/s${name}.ppm`, Buffer.concat([Buffer.from(`P6 ${N * cols} ${N * rows} 255\n`), b]));
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', `${dir}/s${name}.ppm`, `${dir}/spots${name}.png`]);
  fs.unlinkSync(`${dir}/s${name}.ppm`);
}
