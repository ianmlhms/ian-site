// Is a point inside a house? The outlines come from the town around the player.
export const createHouses = (world, land) => (x, z, y) => {
  for (const cell of land.town.all) {
    if (Math.abs(cell.x - x) > 130 || Math.abs(cell.z - z) > 130) continue;
    for (const b of cell.items) {
      if (Math.abs(b.cx - x) > 70 || Math.abs(b.cz - z) > 70) continue;
      const p = b.pts;
      let inside = false;
      for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) if (p[i + 1] > z !== p[j + 1] > z && x < ((p[j] - p[i]) * (z - p[i + 1])) / (p[j + 1] - p[i + 1]) + p[i]) inside = !inside;
      // Not in a tunnel below it and not on a bridge above it.
      if (inside && y < world.height(b.cx, b.cz) + b.ridge && !(world.tunnelRoof(x, z) > y + 2)) return true;
    }
  }
  return false;
};
