import { runIfMain } from './lib.mjs';
import { simOnPage } from '../zuch/zlib.mjs';

export const flow = {
  name: 'train-sim-incidents',
  fullChromium: true,
  viewport: { width: 1180, height: 820 },
  async run(h) {
    const { page: p, errors } = await simOnPage(h.page, h.origin, { quality: 'medium' });
    const running = () => p.waitForFunction(() => __tsTest.state().phase === 'running', null, { timeout: 90000 });
    const waitOpen = () => p.waitForFunction(() => __tsTest.state().doorPhase === 'open', null, { timeout: 20000 });
    const start = async (plan) => {
      await p.evaluate((plan) => {
        __tsTest.forcePlan(plan || { incidents: [] });
        __tsTest.startService('west', 'emu', 'career');
      }, plan);
      await running();
    };
    const stop = async index => {
      await p.evaluate(i => { __tsTest.teleport(i); __tsTest.stopAtMarker(-0.15); }, index);
      await p.waitForFunction(i => __tsTest.state().platformIndex === i || __tsTest.state().atStationIndex === i, index);
      await p.keyboard.press('d');
      await waitOpen();
    };
    const driver = () => p.evaluate(() => __tsTest.internals().world.driver);
    const feed = () => p.evaluate(() => __tsTest.internals().world.monitorFeed);
    const waitFeed = views => p.waitForFunction(views => __tsTest.internals().world?.monitorFeed?.viewCount === views, views, { timeout: 45000 });

    const capture = async name => {
      const out = process.env.FLOW_SHOTS_DIR;
      if (!out) return;
      for (const [device, width, touch] of [['mac', 1440, false], ['ipad', 1180, true]]) {
        await p.setViewportSize({ width, height: 820 });
        await p.evaluate(touch => __tsTest.setTouchUi(touch), touch);
        await p.screenshot({ path: `${out}/final-${name}-${device}.jpg`, type: 'jpeg', quality: 90 });
      }
      await p.evaluate(() => __tsTest.setTouchUi(false));
    };

    h.step('decision rules are repeatable, vary by context, and skip the first service');
    const logic = await p.evaluate(() => {
      const D = TS.decisions;
      const history = Array.from({ length: 60 }, (_, seed) => D.plan(seed, true, 0, 10000));
      const first = history.every((_, seed) => D.plan(seed, false, 0, 10000) === null);
      const same = JSON.stringify(history) === JSON.stringify(history.map((_, seed) => D.plan(seed, true, 0, 10000)));
      const c = { t: 60, s: 1000, speed: 15, doorsClosed: true, exposed: true, platform: 1, distance: 300, accessible: true };
      const a = { kind: 'alarm', at: 900, seconds: 12 };
      const bridge = D.encounter(a, c), openLine = D.encounter(a, { ...c, exposed: false });
      const late = D.answer(bridge, 'timeout', 72);
      return {
        first, same, variety: new Set(history.filter(Boolean).map(p => p.kind)).size,
        bridge: D.answer(bridge, 'platform', 61).correct, openLine: D.answer(openLine, 'stop', 61).correct,
        wrong: D.answer(bridge, 'stop', 61).penalty > 0, noSecondAnswer: D.answer(late, 'stop', 73) === late,
        restore: JSON.stringify(D.restore(bridge)) === JSON.stringify(bridge),
        noPlatformInReach: D.encounter(a, { ...c, distance: 2000 }) === a,
      };
    });
    h.eq(logic, { first: true, same: true, variety: 4, bridge: true, openLine: true, wrong: true, noSecondAnswer: true, restore: true, noPlatformInReach: true }, 'both choices, timeout, context and restoration');

    h.step('the open doors bring up actual platform views, including a crowded stop and held doors');
    await start({ incidents: [{ kind: 'crowd', station: 1, factor: 1.8 }, { kind: 'doorsHeld', station: 1 }] });
    h.eq((await driver()).decision, null, 'the first real service has no automatic decision');
    await stop(1);
    await waitFeed(2);
    h.expect(await p.locator('#doorMonitorGuide').isVisible(), 'the first monitor opening explains the runner trade-off');
    h.expect((await feed()).drawCalls > 0, 'two cameras actually draw the station and train');
    const views = await p.locator('#doorMonitorCanvas').evaluate(canvas => {
      const ctx = canvas.getContext('2d'), colors = [];
      for (let view = 0; view < 2; view++) {
        const pixels = ctx.getImageData(view * canvas.width / 2, 0, canvas.width / 2, canvas.height).data;
        const samples = new Set();
        for (let i = 0; i < pixels.length; i += 28) samples.add(pixels[i] + ',' + pixels[i + 1] + ',' + pixels[i + 2]);
        colors.push(samples.size);
      }
      return colors;
    });
    h.expect(views.every(colors => colors >= 16), 'every view contains a rendered image with different colors across the platform');
    await p.keyboard.press('d');
    await p.waitForFunction(() => __tsTest.state().events.includes('doorsHeld') &&
      __tsTest.internals().world.passengers.monitorPeople().held && __tsTest.internals().world.monitorFeed.personVisible);
    h.eq((await driver()).rushed, [], 'the door interlock reopening did not count as a rushed close');
    const marked = await p.locator('#doorMonitorLabels .attention').count();
    h.eq(marked, 1, 'one camera marks the person holding the door');
    await p.setViewportSize({ width: 1440, height: 820 });
    const overlay = () => p.locator('#doorMonitor').evaluate(el => getComputedStyle(el).opacity);
    h.eq(await overlay(), '0', 'in the cab the cameras are on the desk display, not on top of the view');
    await p.keyboard.press('2');
    await p.waitForFunction(() => !document.body.classList.contains('cockpit'));
    const tile = await p.locator('#doorMonitorLabels span').first().boundingBox();
    h.expect(await overlay() === '1' && tile.width >= 150 && tile.height <= 150, 'outside the cab they sit in the corner');
    await p.keyboard.press('1');
    await p.waitForFunction(() => document.body.classList.contains('cockpit'));
    await capture('held-door');
    await p.evaluate(() => __tsTest.setQuality('low'));
    await waitFeed(2);
    h.expect(await p.locator('#doorMonitor').isVisible(), 'switching to low keeps the open exchange and shows the cameras');
    await h.shot('door-cameras-low');
    await p.waitForFunction(() => __tsTest.internals().world.heldDoorsUntil <= __tsTest.state().simT);
    await p.keyboard.press('d');
    await p.waitForFunction(() => __tsTest.state().doorPhase === 'closed');
    h.expect(await p.locator('#doorMonitor').isHidden(), 'the monitor clears when the train can depart');

    h.step('a connection supplies a late runner, and closing with someone outside is recorded');
    await start({ incidents: [{ kind: 'connection' }] });
    const stopIndex = await p.evaluate(() => {
      const { world } = __tsTest.internals();
      const hold = world.sim.signals.find(signal => signal.hold);
      if (!hold) return -1;
      world.sim.place(hold.s - 150, 20 / 3.6);
      return world.track.stations.findIndex((st, i) => st.s > hold.s && !world.sim.isPass(i));
    });
    h.expect(stopIndex > 0, 'the connection generated a signal hold on this service');
    await p.waitForFunction(index => __tsTest.internals().world.driver.connection === index, stopIndex);
    await stop(stopIndex);
    h.expect(await p.locator('#doorMonitorGuide').isHidden(), 'the monitor instruction was shown once');
    await p.waitForFunction(() => {
      const w = __tsTest.internals().world;
      return w.passengers.monitorPeople().runner && w.monitorFeed?.personVisible;
    }, null, { timeout: 45000, polling: 'raf' });
    await p.keyboard.press('d');
    await p.waitForFunction(() => __tsTest.state().doorPhase === 'closed');
    h.eq((await driver()).rushed, [stopIndex], 'closing while a runner is still outside records one comfort penalty');

    const arm = async (kind, seconds = 12) => {
      await start();
      const bounds = await p.locator('#world').boundingBox();
      await p.evaluate(({ kind, seconds }) => {
        __tsTest.forceSimStep(38, 0);
        const w = __tsTest.internals().world;
        __tsTest.placeAt(w.track.stations[1].s - 340, 37);
        w.driver.decision = { kind, at: w.state.s, seconds };
      }, { kind, seconds });
      await p.locator('#decisionCard').waitFor({ state: 'visible', timeout: 8000 });
      h.expect(!(await p.evaluate(() => __tsTest.state().paused)), 'the decision card leaves the driving simulation live');
      h.eq(await p.locator('#world').boundingBox(), bounds, 'the decision card does not move or resize the 3D view');
    };
    h.step('stop now applies the brake, and an expired card also intervenes');
    await arm('obstruction');
    h.expect(await p.evaluate(() => {
      const w = __tsTest.internals().world;
      return w.decisionBranch?.parent && w.driver.decision.branchAt > w.state.s;
    }), 'the branch is rendered on the track ahead');
    await capture('decision-card');
    await p.locator('#decisionStop').click();
    await p.waitForFunction(() => __tsTest.state().lever <= -5);
    h.eq((await driver()).decision.choice, 'stop', 'stop choice saved in the service');
    await p.locator('#toasts [data-group=decision][data-active-message]').waitFor({ state: 'visible' });
    await capture('decision-result');
    await p.waitForFunction(() => {
      const w = __tsTest.internals().world;
      return w.state.v < 0.1 && w.driver.decision.releaseAt !== undefined;
    });
    h.expect(await p.evaluate(() => {
      const w = __tsTest.internals().world;
      return w.state.s < w.driver.decision.branchAt;
    }), 'the train comes to rest before the branch');
    await p.waitForFunction(() => {
      const w = __tsTest.internals().world;
      return w.driver.decision.complete && !w.decisionBranch;
    });
    await arm('door', 4);
    await p.waitForFunction(() => __tsTest.internals().world.driver.decision.choice === 'timeout');
    h.expect((await driver()).decision.penalty > 0, 'timeout has a consequence');

    h.step('the open card survives a resumed run, and the next platform choice is accepted');
    await arm('medical', 30);
    const raw = await p.evaluate(() => {
      if (!__tsTest.saveSnapshot()) return null;
      return JSON.parse(__tsTest.peekSnapshot()).dr.decision;
    });
    h.expect(raw && !raw.choice && raw.variant === 'medical', 'open card serialized');
    await p.evaluate(() => __tsTest.toMenu());
    await p.locator('[data-test="resume-go"]').click();
    await running();
    await p.locator('#decisionCard').waitFor({ state: 'visible' });
    h.eq((await driver()).decision.deadline, raw.deadline, 'resume keeps the original timer and context');
    await p.locator('#decisionPlatform').click();
    h.eq([(await driver()).decision.choice, (await driver()).decision.penalty], ['platform', 0], 'nearby accessible platform accepted for this passenger');
    h.expect(await p.locator('#decisionCard').isHidden(), 'the card clears after the choice');
    h.eq(errors.filter(error => !/404|favicon/.test(error)), [], 'no errors in the new paths');
  },
};
runIfMain(import.meta.url, flow);
