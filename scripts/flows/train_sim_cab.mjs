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
  },
};
await runIfMain(import.meta.url, flow);
