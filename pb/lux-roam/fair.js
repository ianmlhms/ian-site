// The fair uses Luxembourg's calendar day even for players abroad. The
// window is a seasonal approximation. No schedule or booking data is used.
export function fairSeason(date = new Date()) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Luxembourg', month: 'numeric', day: 'numeric' })
      .formatToParts(date)
      .map((p) => [p.type, +p.value]),
  );
  const d = parts.month * 100 + parts.day;
  return d >= 823 && d <= 914;
}
export async function loadFair(decode, world, day) {
  const { binary } = await import('./world.js');
  const data = await binary(['fair.bin']);
  const d = new DataView(data),
    n = d.getUint8(0),
    start = 1 + 10 * n;
  const m = {
    id: 'fouer',
    low: [36793, 270, 74204].map((v) => v - 32768 / 40),
    step: [0.025, 0.025, 0.025],
    triangles: (data.byteLength - start) / 21,
  };
  const mesh = decode(data.slice(start), m, world, day),
    walls = [];
  const c = Math.cos(0.7335),
    s = Math.sin(0.7335);
  for (let i = 0; i < n; i++) {
    const [dx, dz, dy, w, h] = Array.from({ length: 5 }, (_, k) => d.getInt16(1 + i * 10 + k * 2, true) / 40);
    const x = dx + 36793,
      z = dz + 74204,
      y = dy + 270;
    const corners = [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ].map(([u, v]) => [x + (u * w * c + v * h * s) * 0.43, z + (v * h * c - u * w * s) * 0.43]);
    for (let j = 0; j < 4; j++) walls.push([...corners[j], ...corners[(j + 1) % 4], 0.24, y - 1, y + 4]);
  }
  mesh.userData.walls = walls;
  return mesh;
}
