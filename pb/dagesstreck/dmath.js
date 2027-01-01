/* Maths that gives the same bits in every browser: only + - * / and Math.sqrt / floor / round / abs / min / max.
 * Math.sin and friends are allowed to differ in the last digits between engines, and one digit is a different track. */
export const PI = 3.141592653589793;
const TAU = 2 * PI;
export const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const len = (x, z) => Math.sqrt(x * x + z * z);

export function dsin(a) {
  let x = a - Math.floor(a / TAU + 0.5) * TAU;
  if (x > PI / 2) x = PI - x; else if (x < -PI / 2) x = -PI - x;
  const q = x * x;
  return x * (1 - (q / 6) * (1 - (q / 20) * (1 - (q / 42) * (1 - (q / 72) * (1 - (q / 110) * (1 - q / 156))))));
}
export const dcos = (a) => dsin(a + PI / 2);
function atanUnit(z) {                      // 0 <= z <= 1
  let base = 0, t = z;
  if (z > 0.4142135623730951) { base = PI / 4; t = (z - 1) / (z + 1); }
  const q = t * t;
  return base + t * (1 - q * (1 / 3 - q * (1 / 5 - q * (1 / 7 - q * (1 / 9 - q * (1 / 11 - q * (1 / 13 - q / 15)))))));
}
export function datan2(y, x) {
  const ax = Math.abs(x), ay = Math.abs(y);
  if (ax === 0 && ay === 0) return 0;
  let a = ay <= ax ? atanUnit(ay / ax) : PI / 2 - atanUnit(ax / ay);
  if (x < 0) a = PI - a;
  return y < 0 ? -a : a;
}
export const wrap = (a) => a - Math.floor(a / TAU + 0.5) * TAU;

/** A text to a 32 bit seed (FNV-1a with a final mix). */
export function seedOf(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b); h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}
