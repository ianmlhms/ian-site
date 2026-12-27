import { runIfMain } from './lib.mjs';

export const flow = {
  name: 'train-sim-cab',
  fullChromium: true,
  async run(h) {
    await h.goto('/pb/train-sim.html?test=1');
    const results = await h.page.evaluate(() => {
      const results = [];
      for (const kind of Object.keys(TS.cab.STYLES)) {
        const cab = TS.cab.create({ cab: kind }, { quality: 'low' });
        const eye = cab.group.userData.eye;
        const ray = new THREE.Raycaster();
        const aim = (id, notch) => {
          const point = cab.getControlWorldPoint(id, notch);
          ray.set(eye, point.clone().sub(eye).normalize());
          return cab.hitTest(ray);
        };
        for (const id of cab.controlIds) results.push([kind, id, aim(id, id === 'lever' ? 0 : undefined)?.id ?? null]);
        for (const notch of [-8, -4, 0, 3, 5]) {
          aim('lever', notch);
          results.push([kind, notch, cab.pickNotch(ray)]);
        }
        cab.dispose();
      }
      return results;
    });
    h.eq(results.filter(([, expected, hit]) => hit !== expected), [], 'all stock button centres and representative notches can be picked from the driver position');

    await h.page.setViewportSize({ width: 1440, height: 900 });
    await h.page.locator('[data-test="mode-career"]:not([disabled])').click({ timeout: 60000 });
    await h.page.waitForFunction(() => window.__tsTest.state().phase === 'running', null, { timeout: 90000 });
    for (const [width, height, touch] of [[1440, 900, false], [1180, 820, true], [820, 1180, true]]) {
      await h.page.setViewportSize({ width, height });
      const problems = await h.page.evaluate(async (touch) => {
        __tsTest.setTouchUi(touch);
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        const canvas = document.getElementById('world').getBoundingClientRect();
        const below = (id) => document.getElementById(id).getBoundingClientRect().top >= canvas.bottom;
        const above = (id) => document.getElementById(id).getBoundingClientRect().bottom <= canvas.top;
        const problems = ['nextName', 'sched', 'delay', 'limitSign', 'sigLight', 'btnOptions'].filter(id => !above(id));
        if (touch) problems.push(...['tlRail', 'tbEb', 'touchBtns'].filter(id => !below(id)));
        return problems;
      }, touch);
      h.eq(problems, [], `${width} × ${height}: running information and touch controls sit outside the cab view`);
    }

  },
};
runIfMain(import.meta.url, flow);
