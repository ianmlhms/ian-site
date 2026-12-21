// A destination stays at its mapped point. The initial lane can be on a
// different, nearby road with space for both the vehicle and its camera.
import { angle, other, route, mix } from './world.js';
import { laneAt } from './traffic.js';
import { roadHeight } from './profiles.js';

export function pose(e, reverse, metres) {
  const a = reverse ? e.b : e.a,
    b = other(e, a),
    h = angle(a, b),
    t = metres / e.len;
  const w = mix(laneAt(e, a), laneAt(e, b), t);
  const x = mix(a.x, b.x, t) - Math.sin(h) * w,
    z = mix(a.z, b.z, t) + Math.cos(h) * w;
  return { x, z, y: roadHeight(e, reverse ? 1 - t : t), h, e, metres };
}

export function departure(world, name, destination) {
  const p = world.places,
    source = p[name],
    start = world.starts[name];
  const free = !destination || source === destination;
  const via = source === p.Niederanven && destination === p['Lycée Aline Mayrisch'];
  const firstGoal = via ? p.Kirchberg : destination;
  let path;
  if (!start) path = free ? [source] : route(world, source, firstGoal);
  else {
    const { edge, dist, reverse, both } = start;
    let a = reverse ? edge.b : edge.a,
      b = other(edge, a);
    let tail = free ? [] : route(world, b, firstGoal, undefined, a);
    // Reverse the departure only when the opposite lane also passed
    // clearance checks. In a one-way system follow the next legal turn.
    if (tail[1] === a) {
      if (both) {
        [a, b] = [b, a];
        tail = route(world, b, firstGoal, undefined, a);
      } else if (b.out.length > 1) {
        try {
          tail = route(world, b, firstGoal, a);
        } catch {
          /* A cul-de-sac requires a U-turn. */
        }
      }
    }
    path = [a, ...tail];
    path.spawn = pose(edge, edge.b === a, edge.b === a ? edge.len - dist : dist);
    path.origin = name;
  }
  if (via) path.push(...route(world, p.Kirchberg, destination).slice(1));
  return path;
}
