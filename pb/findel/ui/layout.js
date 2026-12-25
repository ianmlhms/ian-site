// Pure screen-space layout of the want icons: no two overlap, planes outside the view get an icon at the edge. Stable from frame to
// frame: a pin keeps its last offset as long as that spot stays free.
export const PIN = 58;            // tile size
export const FLY = 46;            // extra width of the joystick button
const LIFT = 52;                  // the tile floats this far above the plane
const GAP = 4;
const EDGE = 20;                                  // an off-screen sign keeps this far from the border
const OFFSETS = (() => {
  const list = [];
  for (let ring = 1; ring <= 5; ring++) {
    const dx = (PIN + GAP) * ring, dy = (PIN + GAP) * ring;
    list.push([0, -dy], [-dx, 0], [dx, 0], [0, dy]);
    for (let k = 1; k <= ring; k++) {
      const x = (PIN + GAP) * k, y = (PIN + GAP) * k;
      list.push([-x, -dy], [x, -dy], [-x, dy], [x, dy]);
      if (k < ring) list.push([-dx, -y], [dx, -y], [-dx, y], [dx, y]);
    }
  }
  return list;
})();

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const widthOf = pin => pin.w ?? PIN + (pin.canFly ? FLY : 0);
// y is the middle of the top row; a taller sign (words or a button under it) grows downwards
const middle = a => a.y + (a.top ? ((a.h ?? PIN) - PIN) / 2 : 0);
const hits = (a, b) => Math.abs(a.cx - b.cx) < (a.w + b.w) / 2 + GAP && Math.abs(middle(a) - middle(b)) < ((a.h ?? PIN) + (b.h ?? PIN)) / 2 + GAP;

/**
 * list: [{id, sx, sy, patience, canFly, behind?}], box: {left, top, right, bottom} = area the tiles may use,
 * memory: Map id -> [dx, dy] kept between frames (mutated). avoid: [{left, top, right, bottom}] areas taken by the HUD.
 * -> [{id, x, y (tile centre), w, off (anchor outside the view), angle (rad, towards the anchor)}], most urgent first.
 */
export function layoutPins(list, box, memory, avoid = []) {
  const order = [...list].sort((a, b) => (a.patience ?? 1) - (b.patience ?? 1) || (a.id < b.id ? -1 : 1));
  const taken = avoid.map(a => ({ cx: (a.left + a.right) / 2, y: (a.top + a.bottom) / 2, w: a.right - a.left, h: a.bottom - a.top }));
  const placed = [];
  for (const pin of order) {
    const w = widthOf(pin), h = pin.h ?? PIN;
    const off = pin.behind === true || pin.sx < box.left || pin.sx > box.right || pin.sy < box.top - PIN || pin.sy > box.bottom + PIN;
    const rim = off ? EDGE : 0;                   // room for the arrow outside the sign
    const left = box.left + rim + PIN / 2, right = Math.max(left, box.right - rim - w + PIN / 2);
    const top = box.top + rim + PIN / 2, bottom = Math.max(top, box.bottom - rim - h + PIN / 2);
    // offsets start from where the sign rests inside the screen: a plane far above must still be able to move its sign down
    const bx = clamp(pin.sx, left, right), by = clamp(pin.sy - LIFT - (h - PIN), top, bottom);
    const fit = (dx, dy) => {
      const x = clamp(bx + dx, left, right), y = clamp(by + dy, top, bottom);
      return { id: pin.id, x, y, w, h, top: true, cx: x + (w - PIN) / 2, off, angle: 0 };   // x: tile centre, cx: centre including the joystick
    };
    const free = spot => !placed.some(other => hits(spot, other)) && !taken.some(other => hits(spot, other));
    let offset = memory.get(pin.id) ?? [0, 0];
    let spot = fit(0, 0);
    if (!free(spot)) {
      spot = fit(offset[0], offset[1]);
      if (!free(spot)) {
        for (const candidate of OFFSETS) {
          const next = fit(candidate[0], candidate[1]);
          if (free(next)) { offset = candidate; spot = next; break; }
        }
      }
    } else offset = [0, 0];
    memory.set(pin.id, offset);
    spot.angle = Math.atan2(pin.sy - spot.y, pin.sx - spot.x);
    spot.ax = pin.sx; spot.ay = pin.sy;
    placed.push(spot);
  }
  if (memory.size > list.length * 2 + 8) {
    const live = new Set(list.map(p => p.id));
    for (const id of memory.keys()) if (!live.has(id)) memory.delete(id);
  }
  return placed;
}
