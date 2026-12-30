// Interactive keyboard practice at a reproducible 60 Hz. Each input is a
// chord and a duration in frames, e.g. w90 wd12 w30 -20 s45. No path
// follower is injected. Read the next image before deciding the next keys.
const fs = require('node:fs');
const { join } = require('node:path');
const { createInterface } = require('node:readline');
const { chromium } = require('playwright');
const { begin, cases } = require('./journeys.cjs');
const { pulses, notes } = require('./practice.cjs');
const dir = join(process.env.C, 'shots-r2', process.env.VIEWS || 'hand');
fs.mkdirSync(dir, { recursive: true });

(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROME,
    args:
      process.platform === 'darwin' ? ['--use-angle=metal', '--enable-gpu'] : ['--enable-unsafe-swiftshader'],
  });
  const input = createInterface({ input: process.stdin, crlfDelay: Infinity });
  const log = [],
    held = new Set(),
    errors = [];
  let name = '',
    count = 0;
  try {
    const p = await browser.newPage({ viewport: { width: 1100, height: 700 } });
    p.on('pageerror', (e) => errors.push(e.message));
    p.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text());
    });
    await p.goto((process.env.HOST || 'http://127.0.0.1:8743') + '/pb/lux-roam.html?test' + (process.env.SKY || ''));
    await p.waitForFunction(() => window.roam);
    console.log(cases.join(' | '), ' | q');
    async function press(keys) {
      for (const k of held)
        if (!keys.includes(k)) {
          await p.keyboard.up(k === 'b' ? 'Space' : k);
          held.delete(k);
        }
      for (const k of keys)
        if (k !== '-' && !held.has(k)) {
          await p.keyboard.down(k === 'b' ? 'Space' : k);
          held.add(k);
        }
    }
    for await (const line of input) {
      const cmd = line.trim();
      let record;
      if (cmd === 'q') break;
      if (cases.includes(cmd)) {
        await press('');
        name = cmd;
        await p.evaluate(begin, name);
        await p.evaluate(() => {
          window.cruise = 32;
        });
      } else if (
        name &&
        cmd.split(/\s+/).every((token) => /^(?:v\d+|(?:[lr]\d*\.?\d+\/)?\d*\.?\d+)$/.test(token))
      ) {
        await press('');
        record = await p.evaluate(pulses, cmd);
      } else {
        if (!name || !cmd.split(/\s+/).every((token) => /^[wasdb-]+\d+$/.test(token))) {
          console.log('Use a place name or keys and frame counts. b is Space, - is coast.');
          continue;
        }
        for (const group of cmd.split(/\s+/)) {
          const [, keys, n] = group.match(/^([wasdb-]+)(\d+)$/);
          await press(keys);
          await p.evaluate(async (frames) => {
            for (let i = 0; i < frames && roam.trip.playing; i++) {
              const draw = i % 5 === 4 || i === frames - 1;
              roam.advance(1 / 60, draw);
              if (!draw) roam.chase.update(roam.car.state, 1 / 60, roam.trip.mode, roam.trip.elapsed);
              if (i % 30 === 0) await new Promise((r) => setTimeout(r, 0));
            }
          }, Number(n));
        }
      }
      const state = await p.evaluate(() => {
        const s = roam.car.state,
          t = roam.trip;
        const q = roam.world.near(s.x, s.z, s.y - 0.42, false, s.heading);
        const bearing = Math.cos(s.heading - q.e.h) < 0 ? q.e.h + Math.PI : q.e.h;
        const offset = (s.z - q.e.a.z) * Math.cos(bearing) - (s.x - q.e.a.x) * Math.sin(bearing);
        return {
          time: +t.elapsed.toFixed(2),
          kmh: +(s.speed * 3.6).toFixed(1),
          m: +t.metres.toFixed(1),
          h: +((s.heading * 180) / Math.PI).toFixed(1),
          steer: +s.steer.toFixed(2),
          side: +offset.toFixed(2),
          road: q.e.name,
          limit: q.e.limit,
          hits: s.hits,
          fines: t.fines,
          finished: t.finished,
          damage: t.damage,
          grounded: s.grounded,
          input: roam.input.source,
        };
      });
      const id = String(++count).padStart(3, '0') + '-' + name;
      await p.screenshot({ path: join(dir, id + '.png') });
      if (record) fs.writeFileSync(join(dir, id + '.json'), JSON.stringify(record));
      log.push({ id, cmd, ...state });
      fs.writeFileSync(join(dir, 'keys.json'), JSON.stringify(log, null, 2));
      console.log(id, JSON.stringify(state), await p.evaluate(notes));
    }
    if (errors.length) throw Error(errors.join('\n'));
  } finally {
    input.close();
    await browser.close();
  }
})();
