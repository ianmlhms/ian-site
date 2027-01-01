// What somebody on foot hears: their own steps, the cars that pass, a hum from the streets around, birds by day.
// It plays on the audio graph of Lux Roam's sound.js (`bus`), nothing but noise and a few tones.
const STRIDE = [0.74, 1.15], // m per step, walking and running
  CARS = 45, // m in which a car is heard by itself
  CITY = 220, // m for the hum
  BUSY = 14, // moving cars that make the hum full
  LOUD = 3, // over the other sounds of Lux Roam, which are made for a car with an engine
  BIRDS = [2.5, 9]; // s between two calls
const clamp = (v) => Math.min(1, Math.max(0, v));

/** The level and side (-1 left, 1 right) of the traffic for somebody at x, z who looks along `yaw`. */
export function trafficHeard(cars, x, z, yaw) {
  let near = 0,
    side = 0,
    moving = 0;
  for (const c of cars) {
    if (!c.e || c.stalled || !(c.v > 0.5)) continue;
    const dx = c.x - x,
      dz = c.z - z,
      d = Math.hypot(dx, dz);
    if (d < CITY) moving++;
    if (d > CARS) continue;
    const level = clamp(c.v / 14) * (1 - d / CARS) ** 2;
    near += level;
    side += (level * (dz * Math.cos(yaw) - dx * Math.sin(yaw))) / Math.max(d, 3);
  }
  return { near: clamp(near), side: near ? Math.max(-1, Math.min(1, side / near)) : 0, hum: clamp(moving / BUSY) };
}

export function createStreetSound(sound) {
  let nodes = null,
    gone = 0,
    foot = 1,
    bird = 3;
  const info = { steps: 0, near: 0, hum: 0 };
  function build({ ctx, out: master, noise }) {
    const out = ctx.createGain();
    out.gain.value = LOUD;
    out.connect(master);
    const voice = (type, hz, q) => {
      const source = ctx.createBufferSource(),
        filter = ctx.createBiquadFilter(),
        gain = ctx.createGain(),
        pan = ctx.createStereoPanner?.();
      source.buffer = noise;
      source.loop = true;
      Object.assign(filter, { type });
      filter.frequency.value = hz;
      filter.Q.value = q;
      gain.gain.value = 0;
      source.connect(filter).connect(gain);
      if (pan) gain.connect(pan).connect(out);
      else gain.connect(out);
      source.start();
      return { gain: gain.gain, hz: filter.frequency, pan: pan?.pan };
    };
    return { ctx, out, noise, pass: voice('bandpass', 620, 0.5), hum: voice('lowpass', 190, 0.4) };
  }
  // One short sound of noise through a filter.
  function puff(hz, q, level, long, pan = 0) {
    const { ctx, out, noise } = nodes,
      t = ctx.currentTime,
      source = ctx.createBufferSource(),
      filter = ctx.createBiquadFilter(),
      gain = ctx.createGain(),
      side = ctx.createStereoPanner?.();
    source.buffer = noise;
    filter.type = 'bandpass';
    filter.frequency.value = hz;
    filter.Q.value = q;
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(level, t + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + long);
    source.connect(filter).connect(gain);
    if (side) {
      side.pan.value = pan;
      gain.connect(side).connect(out);
    } else gain.connect(out);
    source.start(t, Math.random() * 1.5, long + 0.05);
  }
  function step(run, soft) {
    foot = -foot;
    info.steps++;
    const k = (run ? 1.5 : 1) * (0.85 + Math.random() * 0.3),
      tone = 0.9 + Math.random() * 0.2;
    if (soft) puff(520 * tone, 0.6, 0.1 * k, 0.13, foot * 0.12);
    else {
      puff(170 * tone, 1.1, 0.34 * k, 0.07, foot * 0.12);
      puff(1900 * tone, 0.8, 0.075 * k, 0.045, foot * 0.12);
    }
  }
  function chirp() {
    const { ctx, out } = nodes,
      base = 2700 + Math.random() * 1500,
      notes = 2 + Math.floor(Math.random() * 4),
      level = 0.012 + Math.random() * 0.014;
    for (let i = 0; i < notes; i++) {
      const t = ctx.currentTime + i * 0.13,
        tone = ctx.createOscillator(),
        gain = ctx.createGain();
      tone.frequency.setValueAtTime(base * (1 + 0.2 * Math.random()), t);
      tone.frequency.exponentialRampToValueAtTime(base * (0.8 + 0.5 * Math.random()), t + 0.08);
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(level, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.1);
      tone.connect(gain).connect(out);
      tone.start(t);
      tone.stop(t + 0.12);
    }
  }
  return {
    info,
    /** Every frame. `soft`: grass or earth under the feet; `outside`: 0 in a car or a tram, where the street is hardly heard. */
    update(dt, { player, yaw, cars, soft, outside, night, rain, active }) {
      const bus = sound.bus;
      if (!bus) return;
      nodes ??= build(bus);
      const heard = trafficHeard(cars, player.x, player.z, yaw),
        on = active ? outside : 0,
        set = (param, value) => param.setTargetAtTime(value, nodes.ctx.currentTime, 0.12);
      Object.assign(info, heard);
      set(nodes.pass.gain, on * heard.near * 0.3);
      set(nodes.pass.hz, 480 + 420 * heard.near);
      if (nodes.pass.pan) set(nodes.pass.pan, heard.side * 0.8);
      set(nodes.hum.gain, on * (0.05 + 0.13 * heard.hum) * (night ? 0.6 : 1));
      if (!active) return;
      if (player.mode === 'foot' && player.speed > 0.4) {
        const run = player.speed > 2.6;
        gone += player.speed * dt;
        if (gone > STRIDE[+run]) {
          gone = 0;
          step(run, soft);
        }
      } else gone = STRIDE[0] * 0.7;
      bird -= dt;
      if (bird < 0) {
        bird = BIRDS[0] + Math.random() * (BIRDS[1] - BIRDS[0]);
        if (on > 0.5 && !night && rain < 0.3) chirp();
      }
    },
  };
}
