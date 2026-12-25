/* Where each vehicle stands at each aircraft. Pure numbers, no three.js: the sim may import this too. */
import { TYPES, anchorPoints } from './types.js';

/* contact point of each vehicle in its own frame (x forward, z right): y0 / y1 = height at lift 0 / 1 */
export const DOCK = {
  bags: { x: -4, y0: 0, y1: 1, z: 0 }, fuel: { x: -4, y0: 2.5, y1: 5.4, z: 1.05 }, stairs: { x: 5.7, y0: 1.0, y1: 5.6, z: 0 }, bus: { x: 0, y0: 0, y1: 1, z: 1.5 }, catering: { x: 4.12, y0: 2.47, y1: 5.4, z: 0 },
  belt: { x: 4.2, y0: 1.35, y1: 4.2, z: -.42 }, tug: { x: 6.6, y0: 0, y1: 1, z: 0 }, follow: { x: -2.3, y0: 0, y1: 1, z: 0 }, snow: { x: 5.4, y0: 0, y1: 1, z: 0 }, deice: { x: 6, y0: 2.8, y1: 8.2, z: .4 }, fire: { x: 5.6, y0: 0, y1: 1, z: 0 },
};

/* Pose in the plane's frame { x, z, h, lift }: add the plane's own position and heading. rear = the second stairs. */
export function dockPose(type, kind, { rear = false } = {}) {
  const spec = TYPES[type], a = anchorPoints(spec), d = DOCK[kind], at = (p, h, gap = 0) => {
    const c = Math.cos(h), s = Math.sin(h), dx = d.x + gap; return { x: p[0] - (dx * c - d.z * s), z: p[2] - (dx * s + d.z * c), h, lift: Math.min(1, Math.max(0, (p[1] - d.y0) / (d.y1 - d.y0))) };
  };
  switch (kind) {
    case 'stairs': return at(rear ? a.stairsRear : a.stairsFront, Math.PI / 2, .12);
    case 'belt': return at(a.bags, -Math.PI / 2, -.15);
    case 'catering': return at(a.catering, -Math.PI / 2, .15);
    /* high wing: reach in from the tip; low small jet: stand off in front, clear of the catering truck */
    case 'fuel': return type === 'prop' ? at(a.fuel, Math.PI / 2) : type === 'regio' ? at(a.fuel, .95, -2.4) : at(a.fuel, 0);
    case 'tug': return at(a.tug, Math.PI);
    case 'bags': return { ...at([a.bags[0], 0, a.bags[2] + 9.2], 0), lift: 0 };
    case 'bus': return { x: a.stairsFront[0] - 3.5, z: a.stairsFront[2] - 13.6, h: 0, lift: 0 };
    case 'deice': return at([a.fuel[0] + 2.5, a.fuel[1] + 2.5, a.fuel[2]], Math.PI);
    default: return { x: spec.gearX + 18, z: 0, h: 0, lift: 0 };
  }
}
