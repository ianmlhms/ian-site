// Optional fine keyboard pulses for the interactive bench. Each instruction
// comes from the operator. 'v40 20 r18/14 5' means cruise at 40 km/h, go
// straight for 20 m, turn 18 degrees right over 14 m, then hold for 5 m.
// The wheel can only follow the relative angle requested with A/D. This
// function reads no road, route, position, AI, lights or collision data.
async function pulses(text) {
  const { car } = roam;
  const s = car.state,
    down = new Set(),
    keys = [];
  const rad = Math.PI / 180,
    dt = 1 / 60;
  let frames = 0;
  let cruise = window.cruise ?? 32;
  function set(code, on) {
    if (down.has(code) === on) return;
    if (on) down.add(code);
    else down.delete(code);
    keys.push([frames, code, on]);
    window.dispatchEvent(
      new KeyboardEvent(on ? 'keydown' : 'keyup', {
        code,
        key: code === 'Space' ? ' ' : code.slice(3).toLowerCase(),
        bubbles: true,
        cancelable: true,
      }),
    );
  }
  for (const item of text.split(/\s+/)) {
    if (item.startsWith('v')) {
      window.cruise = cruise = Number(item.slice(1));
      continue;
    }
    const match = item.match(/^(?:([lr])([.\d]+)\/)?([.\d]+)$/);
    if (!match) throw Error('Invalid manual pulse ' + item);
    const yaw = match[1] ? Number(match[2]) * rad * (match[1] === 'l' ? -1 : 1) : 0;
    const length = Number(match[3]),
      from = s.heading,
      start = roam.trip.metres;
    for (let i = 0; i < 45 * 60 && roam.trip.playing; i++) {
      const m = roam.trip.metres - start;
      const v = s.speed;
      if (m >= length - Math.max(0.008, dt * v * 0.5)) break;
      const desired = from + yaw * Math.min(1, (m + Math.max(0, v) * 0.06) / length);
      const error = Math.atan2(Math.sin(desired - s.heading), Math.cos(desired - s.heading));
      const delta = error - s.steer * Math.max(1, v) * 0.021;
      set('KeyA', delta < -0.0002);
      set('KeyD', delta > 0.0002);
      set('KeyW', v < cruise / 3.6 - 0.13);
      set('KeyS', v > cruise / 3.6 + 0.48 && v > 1.3);
      frames++;
      const draw = i % 8 === 7;
      roam.advance(dt, draw);
      if (!draw) roam.chase.update(s, dt, roam.trip.mode, roam.trip.elapsed);
      if (i % 30 === 0) await new Promise((r) => setTimeout(r, 0));
      if (i > 120 && Math.abs(v) < 0.25) break;
    }
  }
  for (const code of down) set(code, false);
  if (roam.trip.playing) {
    roam.display(0);
    roam.paint(0);
  }
  return { keys, frames, cruise };
}

// Read-only turn notes for a human at the bench. Run only after input has
// stopped. They are never used as instructions by the keyboard harness.
async function notes() {
  const { lane, signal } = await import('/pb/lux-roam/traffic.js');
  const { controls } = await import('/pb/lux-roam/markings.js');
  const { car, nav, path, ai, trip } = roam,
    s = car.state;
  if (trip.finished) return 'ARRIVED';
  const lines = [],
    traffic = [];
  const signed = (x) => Math.atan2(Math.sin(x), Math.cos(x));
  const degrees = (h) => +((signed(h) * 180) / Math.PI).toFixed(1);
  let length = 0;
  for (let i = nav.index; i < path.length && length < 280 && lines.length < 14; i++) {
    const a = path[i - 1],
      b = path[i],
      e = a.out.find((e) => e.a === b || e.b === b);
    const h = Math.atan2(b.z - a.z, b.x - a.x),
      dx = Math.cos(h),
      dz = Math.sin(h);
    const side = dx * (s.z - a.z) - dz * (s.x - a.x);
    if (!lines.length) length = -dx * (s.x - a.x) - dz * (s.z - a.z);
    const lamp = controls(b, e) ? signal(b, trip.elapsed)[0].toUpperCase() : '';
    const mark = lines.length ? '' : '@' + side.toFixed(1);
    length += e.len;
    lines.push([Math.round(length) + lamp, degrees(h), lane(e).toFixed(1) + mark, e.limit].join('/'));
  }
  for (const c of ai.cars) {
    if (!c.e || Math.abs(c.y - s.y) > 4.5) continue;
    const x = c.x - s.x,
      z = c.z - s.z;
    const a = x * Math.cos(s.heading) + z * Math.sin(s.heading);
    const side = z * Math.cos(s.heading) - x * Math.sin(s.heading);
    if (a < -6 || a > 115 || Math.abs(side) > 14) continue;
    traffic.push(
      [Math.round(a), Math.round(side), Math.round(c.v * 3.6), Math.round(degrees(c.h - s.heading))].join(
        '/',
      ),
    );
  }
  return 'Road ' + lines.join(' ') + ' Cars ' + traffic.join(' ');
}
module.exports = { pulses, notes };
