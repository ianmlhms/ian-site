import { runIfMain } from './lib.mjs';
import { simOnPage } from '../zuch/zlib.mjs';

export const flow = {
  name: 'train-sim-lesson',
  fullChromium: true,
  viewport: { width: 1440, height: 820 },
  async run(h) {
    const { page, errors } = await simOnPage(h.page, h.origin, { quality: 'low' });
    const step = n => page.waitForFunction(n => __tsTest.internals().world?.lesson?.step === n, n);
    const shot = async name => {
      if (process.env.FLOW_SHOTS_DIR) await page.screenshot({path: process.env.FLOW_SHOTS_DIR + '/step3-' + name + '.jpg', type: 'jpeg'});
    };
    await page.locator('[data-test="mode-lesson"]').click();
    await step(0);
    h.eq(await page.evaluate(() => __tsTest.internals().world.track.stations.length), 2, 'the practice train has a single leg');
    h.expect(await page.locator('#lessonTarget').isVisible(), 'keyboard coaching highlights the door control in the cab');
    await shot('instructor');
    await page.keyboard.press('d');
    await step(1);
    await page.keyboard.press('d');
    await step(2);
    await page.keyboard.press('w');
    await page.waitForFunction(() => __tsTest.internals().world.state.v > 2);
    await step(3);
    await page.evaluate(() => {
      const w = __tsTest.internals().world;
      __tsTest.placeAt(w.track.stations[0].s + 450, 37);
    });
    await step(5);
    const off = await page.evaluate(async () => {   // the marker must stay on the lever while the train moves
      await new Promise(requestAnimationFrame);
      const box = document.getElementById('lessonTarget').getBoundingClientRect(), lever = __tsTest.findCab('lever', 0);
      return { speed: __tsTest.state().kmh, px: Math.hypot(box.left + box.width / 2 - lever.x, box.top + box.height / 2 - lever.y) };
    });
    h.expect(off.speed > 5 && off.px < 40, `at ${Math.round(off.speed)} km/h the marker sits on the lever (${Math.round(off.px)} px off)`);
    await page.evaluate(() => {
      const w = __tsTest.internals().world;
      __tsTest.placeAt(w.track.stations[1].s - 180, 28);
    });
    await page.keyboard.press('x');
    await step(6);
    await page.evaluate(() => { __tsTest.teleport(1); __tsTest.stopAtMarker(-0.15); });
    await step(7);
    await page.keyboard.press('d');
    await step(8);
    await page.keyboard.press('t');
    await step(9);
    h.expect(await page.locator('#ttScreen').isVisible(), 'the timetable opens at the final instruction');
    await page.locator('#ttClose').click();
    await page.locator('#summary').waitFor({ state: 'visible', timeout: 90000 });
    const score = await page.evaluate(() => {
      const rows = [...document.querySelectorAll('#driveScoreRows tr')].map(tr => tr.cells[1].textContent.split('/').map(Number));
      return { rows, heading: document.getElementById('driveScoreTotal').textContent, submitted: __tsTest.state().scorePosted };
    });
    h.eq(score.rows.length, 6, 'all six score categories appear');
    h.eq(score.rows.reduce((total, [, max]) => total + max, 0), 1000, 'the category maxima sum to 1000');
    h.expect(score.heading.startsWith(score.rows.reduce((total, [points]) => total + points, 0) + ' / 1000'), 'the displayed total matches the categories');
    h.eq(score.submitted, 0, 'practice does not submit a leaderboard score');
    await shot('points');
    await page.locator('#sumAgain').click();
    await page.waitForFunction(() => __tsTest.internals().world?.lesson === null && !document.getElementById('hud').hidden);
    h.eq(await page.evaluate(() => __tsTest.internals().world.track.stations.length > 2), true, 'the button after the lesson starts the real service');
    await page.reload();
    await page.locator('[data-test="mode-lesson"]').waitFor();
    await page.setViewportSize({ width: 1180, height: 820 });
    await page.evaluate(() => __tsTest.setTouchUi(true));
    await page.locator('[data-test="mode-lesson"]').click();
    await step(0);
    h.expect(await page.locator('#tbDoors').evaluate(el => el.classList.contains('lesson-focus')), 'touch coaching highlights the door button');
    h.expect((await page.locator('#lessonLine').innerText()).includes('Tipp'), 'touch instructions describe tapping the control');
    await shot('instructor-ipad');
    await page.locator('#skipLesson').click();
    h.expect(await page.locator('#lessonPanel').isHidden(), 'the instructor can be skipped during the drive');
    h.eq(errors.filter(error => !/404|favicon/.test(error)), [], 'no playthrough errors');
  },
};
runIfMain(import.meta.url, flow);
