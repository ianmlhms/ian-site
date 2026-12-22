const assert = require('node:assert/strict');
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({
    executablePath: process.env.CHROME,
    args:
      process.platform === 'darwin' ? ['--use-angle=metal', '--enable-gpu'] : ['--enable-unsafe-swiftshader'],
  });
  try {
    const p = await b.newPage();
    const errors = [];
    p.on('pageerror', (e) => errors.push(e.message));
    await p.goto((process.env.HOST || 'http://127.0.0.1:8743') + '/pb/lux-roam.html?test');
    await p.waitForFunction(() => window.roam);
    const result = await p.evaluate(async () => {
      const { traffic, signal } = await import('/pb/lux-roam/traffic.js');
      const { controls } = await import('/pb/lux-roam/markings.js');
      const [west, east] = [22903, 166788].map((i) => roam.world.nodes[i]);
      const paired =
        west.cycle === east.cycle &&
        signal(west, 3) === signal(east, 3) &&
        controls(west, west.first) &&
        !controls(west, west.second) &&
        !controls(east, east.first) &&
        controls(east, east.second);
      const player = { x: 120, z: 120, y: 0, speed: 0, heading: 0, vx: 0, vz: 0 };
      let under = null; // the road below the player
      const ai = traffic(new THREE.Scene(), { area: () => [], near: () => under });
      function node(x, z, light = 0) {
        return { x, z, y: 0, i: 0, w: 2, out: [], degree: 0, light };
      }
      function edge(a, b, kind = 3, round = false) {
        const e = {
          a,
          b,
          kind,
          round,
          w: 2,
          one: true,
          limit: 50,
          lanes: 1,
          len: Math.hypot(a.x - b.x, a.z - b.z),
          h: Math.atan2(b.z - a.z, b.x - a.x),
        };
        a.out.push(e);
        a.degree++;
        b.degree++;
        return e;
      }
      function car(id, e, gap, v = 7) {
        const { a, b } = e;
        const c = ai.cars[id];
        Object.assign(c, {
          a,
          b,
          e,
          u: e.len - gap,
          h: e.h,
          v,
          x: b.x - gap * Math.cos(e.h),
          z: b.z - gap * Math.sin(e.h),
          y: 0,
          hold: 0,
          previous: null,
          ability: 0.85,
          wait: 0,
          plan: [],
          type: 'hatch',
          length: 4.25,
          width: 1.8,
        });
        return c;
      }
      function run(t, n) {
        const events = new Set();
        for (let i = 0; i < n; i++) {
          ai.move(player, 1 / 30, t + i / 30);
          events.add(ai.cars[0].reason);
        }
        return [...events];
      }
      const lamp = node(0, 0, 1),
        prev = node(-3, 0);
      const a = edge(node(-100, 0), prev),
        q = edge(prev, lamp);
      edge(lamp, node(160, 0));
      const stopped = car(0, a, 16),
        follower = car(1, a, 29);
      run(0, 140);
      const red = {
        v: stopped.v,
        x: stopped.x,
        back: follower.x,
        gap: stopped.x - follower.x,
        tail: follower.v,
      };
      run(10, 110);
      const green = { v: stopped.v, x: stopped.x, back: follower.x };
      ai.reset();
      const approach = car(0, a, 16, 8);
      run(21, 100);
      const amber = {
        x: approach.x,
        v: approach.v,
        phases: [0, 10, 20.9, 21, 23.9, 24].map((t) => signal(lamp, t)),
      };
      ai.reset();
      const close = car(0, a, 3, 10);
      run(21, 45);
      amber.cleared = close.x > 0 && close.v > 0;
      function encounter(circle) {
        ai.reset();
        const n = node(0, 0),
          minor = edge(node(0, 60), n, 6),
          major = edge(node(-60, 0), n, 2, circle);
        edge(n, node(100, 0), 2, circle);
        const entrant = car(0, minor, 11, 5),
          first = car(1, major, 15, 7);
        let closest = Infinity,
          conflict = false,
          reasons = new Set(),
          crossed = [];
        for (let i = 0; i < 195; i++) {
          ai.move(player, 1 / 30, i / 30);
          const d = Math.hypot(entrant.x - first.x, entrant.z - first.z);
          closest = Math.min(closest, d);
          if (d < 3.8) conflict = true;
          if (first.e !== major && !crossed.includes(1)) crossed.push(1);
          if (entrant.e !== minor && !crossed.includes(0)) crossed.push(0);
          reasons.add(entrant.reason);
        }
        return { closest, conflict, reasons: [...reasons], crossed };
      }
      const junction = encounter(false),
        roundabout = encounter(true);
      ai.reset();
      const corner = node(0, 0),
        approachRoad = edge(node(0, -50), corner),
        exitRoad = edge(corner, node(-100, 0));
      edge(node(40, 0), corner);
      const turning = car(0, approachRoad, 16, 8),
        queue = car(1, exitRoad, 93, 0);
      queue.hold = 10;
      run(0, 125);
      const blockedExit = { z: turning.z, speed: turning.v, reason: turning.reason };
      queue.hold = 0;
      run(5, 150);
      blockedExit.cleared = turning.e === exitRoad && turning.x < -5;
      // Another car approaches in the outer lane on a wide avenue, at
      // a greater distance than the narrow crossing's usual lookahead.
      ai.reset();
      const boulevard = edge(node(90, 0), corner, 2);
      boulevard.w = exitRoad.w = corner.w = 5.5;
      const cross = car(0, approachRoad, 14, 5);
      const through = { ...player, x: 27, z: -3.3, heading: Math.PI, vx: -10, speed: 10 };
      const movement = {
        node: corner,
        from: approachRoad.a,
        incoming: approachRoad,
        after: exitRoad,
        exit: exitRoad.b,
        priority: 3,
        d: 14,
      };
      const waits = ai.yields(cross, movement, through, boulevard);
      through.x = -12;
      const goes = !ai.yields(cross, movement, through, exitRoad);
      // A car turning left lets the player come through, even from a slow start.
      const oncoming = edge(node(0, 90), corner);
      const leftTurn = { ...movement, d: 9 };
      Object.assign(through, { x: 0, z: 14, heading: -Math.PI / 2, vx: 0, vz: -4, speed: 4 });
      under = { e: oncoming };
      const lets = ai.yields(cross, { ...leftTurn, exit: node(100, 0) }, through, oncoming);
      const nearSide = ai.yields(cross, leftTurn, through, oncoming);
      // Traffic on the motorway makes room for a player ahead on the slip road.
      ai.reset();
      const join = node(0, 0);
      const main = edge(node(-300, 0), join, 0),
        slip = edge(node(-300, 14), join, 0);
      Object.assign(main, { w: 3.65, limit: 130 });
      Object.assign(slip, { w: 2.25, limit: 130 });
      Object.assign(edge(join, node(300, 0), 0), { w: 3.65, limit: 130 });
      const fast = car(0, main, 104, 28);
      const guest = { ...player, x: -90, speed: 24, heading: slip.h };
      let room = Infinity;
      for (let i = 0; i < 260; i++) {
        guest.x += 24 / 30;
        guest.z = Math.max(0, (-guest.x * 14) / 300);
        guest.heading = guest.x < 0 ? slip.h : 0;
        under = { e: guest.x < 0 ? slip : join.out[0] };
        ai.move(guest, 1 / 30, i / 30);
        if (guest.x > -30) room = Math.min(room, Math.hypot(fast.x - guest.x, fast.z - guest.z));
      }
      // Nobody stands nose to nose with the player for good.
      ai.reset();
      const lane = edge(node(200, 200), node(100, 200));
      const facing = car(0, lane, 50);
      const blocker = { ...player, x: 140, z: 200 };
      let gone = 0;
      for (let i = 0; i < 600 && facing.e; i++) {
        ai.move(blocker, 1 / 30, i / 30);
        gone = i / 30;
      }
      // A hairpin made of short pieces, 24 degrees each, after a straight.
      ai.reset();
      under = null;
      let last = node(400, 0),
        from = node(300, 0);
      const straight = edge(from, last, 3);
      straight.limit = 90;
      for (let i = 1; i <= 7; i++) {
        const h = i * 0.42,
          to = node(last.x + 6 * Math.cos(h), last.z + 6 * Math.sin(h));
        edge(last, to, 3).limit = 90;
        last = to;
      }
      edge(last, node(last.x - 100, last.z), 3).limit = 90;
      const bending = car(0, straight, 20, 20);
      let inBend = 0;
      for (let i = 0; i < 400 && bending.e; i++) {
        ai.move({ ...player, x: 400, z: 80 }, 1 / 30, i / 30);
        if (bending.e && bending.e !== straight && bending.e.len < 10) inBend = Math.max(inBend, bending.v);
      }
      // The same across the bonnet, but a car queueing behind the player stays.
      const stays = (x, z, heading) => {
        ai.reset();
        const c = car(0, lane, 50);
        for (let i = 0; i < 600 && c.e; i++) ai.move({ ...player, x, z, heading }, 1 / 30, i / 30);
        return !!c.e;
      };
      const across = stays(141, 196, Math.PI / 2),
        queued = stays(140, 200, lane.h);
      under = null;
      ai.reset();
      const e = edge(node(-100, 0), node(100, 0));
      const c = car(0, e, 100);
      const hit = ai.collide(c.x, c.z + 0.5, 1, 0),
        above = ai.collide(c.x, c.z + 0.5, 1, 9);
      return {
        red,
        green,
        amber,
        paired,
        junction,
        roundabout,
        blockedExit,
        waits,
        goes,
        lets,
        nearSide,
        room,
        gone,
        inBend,
        across,
        queued,
        contact: !!hit,
        above: !!above,
      };
    });
    console.log(JSON.stringify(result));
    const { red, green, amber, junction, roundabout } = result;
    assert(red.v === 0 && red.x < -3.5 && red.x > -5 && red.tail < 0.1 && red.gap > 4.5);
    assert(green.v > 1 && green.x > 0 && green.back > red.back);
    assert.deepEqual(amber.phases, ['red', 'green', 'green', 'amber', 'amber', 'red']);
    assert(amber.cleared && amber.v === 0 && Math.abs(amber.x - red.x) < 0.1);
    const turn = result.blockedExit;
    assert(turn.cleared && turn.z < -4 && turn.speed === 0 && turn.reason === 'junction');
    assert(result.paired && result.waits && result.goes);
    assert(result.lets && result.room > 16, 'cars give way to the player');
    assert(result.gone > 9 && result.gone < 15, 'a stand-off ends');
    assert(result.inBend > 5 && result.inBend < 13, 'traffic slows down for a hairpin');
    assert(!result.across && result.queued, 'only a car across the bonnet leaves, not one in the queue');
    for (const [name, q] of Object.entries({ junction, roundabout })) {
      assert(q.reasons.includes(name) && !q.conflict);
      assert.deepEqual(q.crossed, [1, 0]);
    }
    assert(result.contact && !result.above);
    assert.deepEqual(errors, []);
  } finally {
    await b.close();
  }
})();
