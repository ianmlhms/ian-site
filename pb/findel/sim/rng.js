/** Small seeded generator (mulberry32). The sim uses nothing else for chance, so the same seed gives the same day. */
export function createRng(seed) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    range: (min, max) => min + next() * (max - min),
    int: (min, max) => Math.floor(min + next() * (max - min + 1)),   // both ends included
    pick: list => list[Math.floor(next() * list.length)],
    /** entries: [value, weight] */
    weighted(entries) {
      let roll = next() * entries.reduce((sum, entry) => sum + entry[1], 0);
      for (const [value, weight] of entries) if ((roll -= weight) < 0) return value;
      return entries[entries.length - 1][0];
    },
  };
}
export const hashSeed = text => [...String(text)].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0, 2166136261);
