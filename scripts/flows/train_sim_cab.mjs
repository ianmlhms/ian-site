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
    for (const [width, height, touch] of [[1440, 820, false], [1000, 684, true], [820, 1180, true]]) {
      await h.page.setViewportSize({ width, height });
      const layout = await h.page.evaluate(async (touch) => {
        __tsTest.setTouchUi(touch);
        await new Promise(resolve => setTimeout(resolve, 400));
        const $ = id => document.getElementById(id), bounds = id => $(id).getBoundingClientRect();
        const shown = id => $(id).checkVisibility({ opacityProperty: true });
        const canvas = bounds('world'), game = bounds('game');
        const messages = [...document.querySelectorAll('#msgStack [data-active-message]:not(#toasts)')].filter(el => el.checkVisibility());
        const box = messages[0]?.getBoundingClientRect();
        return {
          full: Math.abs(canvas.height - game.height) < 1 && Math.abs(canvas.width - game.width) < 1, header: bounds('driveStrip').height,
          floating: ['touchLever', 'touchBtns', 'speedNum'].filter(shown),
          desk: ['lever', 'eb', 'horn', 'doors'].map(id => __tsTest.findCab(id)).filter(p => p && p.x > canvas.left + 22 && p.x < canvas.right - 22 && p.y < canvas.bottom - 22),
          messages: messages.length, centred: !!box && Math.abs(box.left + box.right - canvas.left - canvas.right) < 4 && box.top < canvas.top + 90,
        };
      }, touch);
      const size = `${width} × ${height}`;
      h.expect(layout.full && layout.header <= 64, `${size}: the view fills the game under one slim line (${layout.header} px)`);
      h.eq(layout.floating, [], `${size}: one lever and one speed, both on the desk`);
      const gaps = layout.desk.flatMap((a, i) => layout.desk.slice(i + 1).map(b => Math.hypot(a.x - b.x, a.y - b.y)));
      h.expect(layout.desk.length === 4 && Math.min(...gaps) >= 60, `${size}: lever, emergency brake, horn and doors are in reach and apart (${Math.round(Math.min(...gaps))} px)`);
      h.expect(layout.messages === 1 && layout.centred, `${size}: competing messages share one line below the top`);
    }
  },
};
runIfMain(import.meta.url, flow);
