/* Zuchsimulator express services (brussels-x, paris-x, london, both directions): the stops, the passed stations (no temporary restriction, no hold signal), limits that let the
 * train hold its speed, menu entry and train rules, endless order (no express swallows a local line), a passing train. */
import { runIfMain } from './lib.mjs';
import { simOnPage } from '../zuch/zlib.mjs';

const LINES = [
  { id: 'brussels-x', train: 'ic', stops: ['Lëtzebuerg', 'Namur', 'Bruxelles-Midi'], top: 160, topM: 8000 },
  { id: 'paris-x', train: 'hst', stops: ['Lëtzebuerg', 'Metz-Ville', 'Paris-Est'], top: 300, topM: 12000 },
  { id: 'london', train: 'hst', stops: ['Lëtzebuerg', 'Bruxelles-Midi', 'Lille-Europe', 'London St Pancras'], top: 300, topM: 16000 },
];

export const flow = {
  name: 'train-sim-express', fullChromium: true,
  async run(h) {
    const sim = await simOnPage(await h.context.newPage(), h.origin, { quality: 'low' });
    const page = sim.page;

    h.step('menu: three express entries; a player with only the Lokalzuch is told which train is needed');
    for (const { id } of LINES) {
      const text = await page.locator(`[data-test="route-${id}"]`).innerText();
      h.expect(/Express/.test(text), id + ' is named Express: ' + text.replace(/\s+/g, ' '));
      h.expect(await page.locator(`[data-test="fits-${id}"]`).count() === 1, id + ' says which train fits');
    }

    h.step('endless: local lines stay, express lines join');
    const orders = await page.evaluate(() => ({ hst: TS.career.endlessOrder('hst'), ic: TS.career.endlessOrder('ic') }));
    for (const id of ['brussels', 'paris', 'brussels-x', 'paris-x', 'london', 'london~r']) h.expect(orders.hst.includes(id), 'TGV endless drives ' + id);
    h.expect(orders.ic.includes('brussels-x') && !orders.ic.includes('london'), 'IC endless: Brussels express yes, London no');

    for (const line of LINES) for (const rev of ['', '~r']) {
      h.step(`${line.id}${rev}: stops, passed stations, top speed, border calls`);
      await h.releaseMemory({ page, blank: false });
      await sim.start(line.id + rev, line.train, { lazy: true });
      const r = await sim.evalGame(({ track, world }) => {
        const plan = world.sim.plan;
        const stops = track.stations.filter((_, i) => !(track.passFixed || []).includes(i)).map((s) => s.name);
        const lim = track.limits.map((l, i) => ({ kmh: l.kmh, len: (i + 1 < track.limits.length ? track.limits[i + 1].s : track.length) - l.s }));
        return { stops, tsr: plan.tsr.length, pass: plan.pass.length, passFixed: track.passFixed.length, lim, callouts: (track.callouts || []).length, passing: !!world.passing };
      });
      h.eq(r.stops.join(' > '), (rev ? [...line.stops].reverse() : line.stops).join(' > '), 'stops');
      h.eq(r.tsr, 0, 'no temporary restriction');
      h.eq(r.pass, r.passFixed, 'every other station is passed');
      const fast = Math.max(...r.lim.filter((l) => l.kmh >= line.top).map((l) => l.len), 0);
      h.expect(fast >= line.topM, `one stretch of ${line.topM} m at ${line.top}: longest ${Math.round(fast)} m`);
      h.expect(r.callouts > 0, 'announcements on the way');
      h.expect(r.passing, 'passing trains set up');
    }

    h.step('a passing train comes the other way at speed');
    await sim.start('london', 'hst', { lazy: true });
    const front = await page.evaluate(() => new Promise((res) => {
      let n = 0;
      const tick = () => {
        __tsTest.placeAt(56000, 280);
        const p = __tsTest.internals().world.passing;
        if (p.front !== null || ++n > 120) return res(p.front);
        requestAnimationFrame(tick);
      };
      tick();
    }));
    h.expect(front !== null && front > 56000, 'a train ahead of the player: ' + front);
    h.eq(sim.errors.filter((e) => !/status of 404/.test(e)).join(' | '), '', 'no page errors');
  },
};

runIfMain(import.meta.url, flow);
