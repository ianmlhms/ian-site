// Adapted from Lux Drive's Oberanven church. Keep the ACT tower if present.
import { scalePoly } from './landmark-util.js';
import { PALETTE as C } from './landmark-palette.js';
export function steeple(soup, ground, b) {
  const yaw = b.ridgeDir,
    c = Math.cos(yaw),
    s = Math.sin(yaw);
  const half = Math.min(2.5, b.eave * 0.32),
    cx = b.cx,
    cz = b.cz;
  const h = ground(cx, cz) + b.ridge + 4;
  const corners = [
    [-half, -half],
    [half, -half],
    [half, half],
    [-half, half],
  ].map(([x, z]) => [cx + x * c - z * s, cz + x * s + z * c]);
  soup.prism(
    corners,
    corners.map(([x, z]) => ground(x, z) - 1),
    h,
    C.sandstone,
    { topColor: C.slate },
  );
  soup.pyramid(scalePoly(corners, 1.05), h, [cx, h + half * 5, cz], C.slate);
}
