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

    await h.page.setViewportSize({ width: 1440, height: 820 });
    await h.page.locator('[data-test="mode-career"]:not([disabled])').click({ timeout: 60000 });
    await h.page.waitForFunction(() => window.__tsTest.state().phase === 'running', null, { timeout: 90000 });
    await h.page.evaluate(() => {
      const area = document.getElementById('toasts');
      for (const [kind, key] of [['info', 'evDoorsOpened'], ['bad', 'evSpad']]) {
        const message = document.createElement('div');
        message.className = 'toast ' + kind;
        message.textContent = TS.t(key);
        area.appendChild(message);
      }
    });
    for (const [width, height, touch] of [[1440, 820, false], [1180, 820, true], [820, 1180, true]]) {
      await h.page.setViewportSize({ width, height });
      const layout = await h.page.evaluate(async (touch) => {
        __tsTest.setTouchUi(touch);
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        const bounds = id => document.getElementById(id).getBoundingClientRect();
        const canvas = bounds('world'), game = bounds('game'), strip = bounds('driveStrip');
        const above = id => bounds(id).bottom <= canvas.top + 0.5;
        const below = id => bounds(id).top >= canvas.bottom - 0.5;
        const problems = ['nextName', 'sched', 'delay', 'limitSign', 'sigLight', 'btnOptions', 'btnPause'].filter(id => !above(id));
        if (touch) problems.push(...['tlRail', 'tbEb', 'touchBtns'].filter(id => !below(id)));
        const messages = [...document.querySelectorAll('#msgStack [data-active-message]:not(#toasts)')].filter(el => el.checkVisibility());
        return {
          problems, header: strip.height, foot: game.bottom - canvas.bottom,
          statusInView: messages.every(el => {
            const box = el.getBoundingClientRect();
            return box.top >= canvas.top && box.bottom < canvas.top + 38 && box.left < 25;
          }),
          messages: messages.length, leverWidth: bounds('tlRail').width,
        };
      }, touch);
      h.eq(layout.problems, [], `${width} × ${height}: running information and touch controls sit outside the cab view`);
      h.expect(layout.header <= (width > height ? 64 : 104), `slim driving strip (${layout.header} px)`);
      h.expect(layout.statusInView && layout.messages === 1, 'competing messages share one chip at the upper left of the view');
      if (touch) h.expect(layout.foot <= 120 && layout.leverWidth >= 100, `touch band ${layout.foot} px with a ${layout.leverWidth.toFixed(0)} px lever`);
    }
  },
};
runIfMain(import.meta.url, flow);
