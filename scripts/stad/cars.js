// Runs in the page (stad.html?test) after pilot.js: tries the three kinds of car. Every test answers { ok, text }.
window.carTests = (() => {
  const S = stad,
    { player, vehicles, ai, walk, orbit } = S,
    { settle, pause } = pilot,
    STILL = { x: 0, y: 0, run: false, throttle: 0, brake: 0, steer: 0 },
    GAS = { ...STILL, throttle: 1 };
  async function go(seconds, hand = STILL) {
    for (let k = 0; k < seconds * 60; k++) {
      S.advance(1 / 60, false, hand);
      orbit.update(player, 1 / 60);
      if (k % 10 === 0) await pause(0);
    }
  }
  const far = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
  const door = (c, side) => {
    const o = side * (c.width / 2 + 0.5);
    return { x: c.x - Math.sin(c.h) * o, z: c.z + Math.cos(c.h) * o, y: c.y, heading: c.h };
  };
  const halt = async () => {
    for (let k = 0; k < 80 && vehicles.state.speed > 0.5; k++) await go(0.1, { ...STILL, brake: 1 });
  };
  /** In, a drive, out. `c` stands beside the player. */
  async function ride(c, kind) {
    const wrong = [],
      want = (ok, text) => ok || wrong.push(text);
    await go(0.1);
    want(vehicles.near() === 'getIn', 'no button at the door');
    S.use();
    want(vehicles.busy, 'nothing happens');
    await go(4);
    want(player.mode === 'car', 'not in the car');
    if (wrong.length) return wrong;
    want(!!vehicles.live?.own === (kind === 'own'), 'the wrong car');
    if (kind === 'traffic') want(!ai.cars.some((q) => q !== vehicles.live && q.e && far(q, player) < 3), 'the car is still in the traffic');
    const from = { x: player.x, z: player.z };
    await go(3.5, GAS);
    want(far(from, player) > 4, 'does not drive');
    if (player.speed > 4) {
      S.use();
      want(!vehicles.busy && player.mode === 'car', 'gets out while driving');
    }
    await halt();
    const live = vehicles.live;
    S.use();
    await go(3.5);
    want(player.mode === 'foot', 'does not get out');
    if (wrong.length) return wrong;
    want(far(player, live) < 2.6 && far(player, live) > live.width / 2, 'stands at the wrong place');
    want(!walk.blocked(player.x, player.z, player.y), 'stands in a wall');
    want(live.stalled && ai.cars.includes(live), 'the car is gone');
    const at = { ...live };
    await go(8);
    want(ai.cars.includes(live) && far(at, live) < 0.01, 'the car does not stay');
    want(kind === 'own' ? vehicles.ownCar === live : vehicles.left.includes(live), 'the car is not remembered');
    return wrong;
  }
  // Another car in its lane: one that drives (the player would stand in it) or one that an earlier test left there.
  const ahead = (q) =>
    ai.cars.some((o) => {
      const x = o.x - q.x,
        z = o.z - q.z,
        along = x * Math.cos(q.h) + z * Math.sin(q.h);
      return o !== q && along > -6 && along < (o.stalled ? 50 : 32) && Math.abs(z * Math.cos(q.h) - x * Math.sin(q.h)) < 3.5;
    });
  async function moving(x, z, road) {
    await settle(x, z);
    vehicles.bring();
    for (let k = 0; k < 120; k++) {
      await go(0.5);
      const c = ai.cars.find((q) => q.e && !q.stalled && !q.bus && q.v > 4 && (!road || q.e.name === road) && !ahead(q) && !q.round && Math.abs(Math.sin(q.h - q.e.h)) < 0.03 && q.e.len > 30 && !q.e.tube && !q.e.bridge && q.u < q.e.len - 26 && far(q, player) < 130);
      if (c) return c;
    }
    return null;
  }
  const answer = (wrong, text = '') => ({ ok: !wrong.length, text: [text, ...wrong].join(' | ') });
  return {
    async 'own car'() {
      await settle(36978, 74830);
      vehicles.bring();
      const c = vehicles.ownCar;
      if (!c) return answer(['no own car']);
      const d = far(c, player);
      S.put(door(c, -1));
      return answer(await ride(c, 'own'), `${d.toFixed(0)} m away at the start`);
    },
    async 'parked car'() {
      await settle(36700, 73800);
      const all = [...S.land.blocks.values()].flatMap((b) => b.life?.cars || []).sort((a, b) => far(a, player) - far(b, player));
      // One with a free door on the side of the road.
      for (const c of all.slice(0, 12)) {
        S.put(door(c, -1));
        if (vehicles.near() && far(player, c) < 2) return answer(await ride(c, 'parked'), c.type);
      }
      return answer(['no parked car']);
    },
    async 'car in the traffic'() {
      let c,
        side = 0;
      for (let tries = 0; tries < 4; tries++) {
        c = await moving(36900, 74560);
        if (!c) return answer(['no traffic']);
        const bumps = walk.bumps;
        S.put({ x: c.x + Math.cos(c.h) * 18, z: c.z + Math.sin(c.h) * 18, y: c.y, heading: c.h + Math.PI });
        await go(5);
        side = (player.z - c.z) * Math.cos(c.h) - (player.x - c.x) * Math.sin(c.h);
        if (walk.bumps !== bumps) return answer(['runs into the player']);
        // One that was just changing lanes has room to drive past: take the next one.
        if (c.v < 0.3 || Math.abs(side) < 1.3) break;
      }
      if (c.v > 0.3) return answer([`does not stop for the player: ${c.v.toFixed(1)} m/s, side ${side.toFixed(1)}, ${c.reason}, ${c.e?.name}`]);
      const gap = far(c, player) - c.length / 2;
      S.put(door(c, -1));
      const drive = ride(c, 'traffic');
      await pause(0);
      const more = await drive;
      const d = S.drivers.list[0];
      if (!d) more.push('no driver got out');
      else if (far(d.p, d.car) < 3) more.push('the driver does not walk off');
      return answer(more, `${c.type} stopped ${gap.toFixed(1)} m before the player`);
    },
    async 'the traffic drives round a left car'() {
      const c = await moving(36900, 74560, 'Boulevard Royal');
      if (!c) return answer(['no traffic']);
      S.put(door(c, -1));
      c.v = 0;
      c.hold = 3;
      await go(0.1);
      S.use();
      await go(4);
      await go(1.2, GAS);
      await halt();
      const q = vehicles.live;
      S.use();
      await go(3.5);
      if (player.mode !== 'foot') return answer(['not out']);
      // Out of the way, onto the pavement.
      const right = q.e.w + 2.2 + (q.side || 0);
      S.put({ x: q.x - Math.sin(q.h) * -right, z: q.z + Math.cos(q.h) * -right, y: q.y, heading: q.h });
      const behind = new Set(),
        passed = new Set();
      let longest = 0;
      for (let k = 0; k < 600 && passed.size < 2; k++) {
        await go(0.5);
        for (const o of ai.cars) {
          if (o === q || !o.e || Math.cos(o.h - q.h) < 0.7) continue;
          const along = (o.x - q.x) * Math.cos(q.h) + (o.z - q.z) * Math.sin(q.h),
            beside = Math.abs((o.z - q.z) * Math.cos(q.h) - (o.x - q.x) * Math.sin(q.h));
          if (along < -4 && along > -40 && beside < 5) behind.add(o);
          if (along > 3 && along < 30 && beside < 6 && behind.has(o)) passed.add(o);
          if (behind.has(o) && !passed.has(o)) longest = Math.max(longest, o.wait || 0);
        }
      }
      return answer(passed.size ? [] : [`nobody passes, ${behind.size} came: ${[...behind].map((o) => `${o.reason} ${o.behind} wait ${o.wait.toFixed(0)} back ${o.back} half width ${o.e?.w}`)}, left car ${q.id} side ${q.side.toFixed(1)}, other left cars ${ai.cars.filter((o) => o.stalled && o !== q && far(o, q) < 40).map((o) => `${far(o, q).toFixed(0)} m side ${o.side.toFixed(1)}`)}`], `${passed.size} of ${behind.size} passed, longest wait ${longest.toFixed(0)} s`);
    },
    async 'people get out of the way of the player'() {
      const c = await moving(36900, 74560);
      if (!c) return answer(['no traffic']);
      S.put(door(c, -1));
      c.v = 0;
      c.hold = 3;
      await go(0.1);
      S.use();
      await go(4);
      const d = S.drivers.list[0];
      if (!d || player.mode !== 'car') return answer(['no driver or no car']);
      const s = vehicles.state;
      d.p.x = s.x + Math.cos(s.heading) * 9;
      d.p.z = s.z + Math.sin(s.heading) * 9;
      let deep = 0,
        touched = false;
      for (let k = 0; k < 30; k++) {
        await go(0.1, GAS);
        const hit = vehicles.hit(d.p.x, d.p.z, 0.27, player.y);
        touched ||= d.p.bumped > 0;
        deep = Math.max(deep, hit?.pen || 0);
      }
      return answer([...(deep < 0.35 ? [] : ['drives through somebody ' + deep.toFixed(2)]), ...(touched ? [] : ['nobody met'])], `${(s.speed * 3.6).toFixed(0)} km/h`);
    },
    async 'a hit is harmless'() {
      const c = await moving(36900, 74560);
      if (!c) return answer(['no traffic']);
      const bumps = walk.bumps,
        out = c.length / 2 + 0.6;
      S.put({ x: c.x + Math.cos(c.h) * out, z: c.z + Math.sin(c.h) * out, y: c.y, heading: c.h });
      const from = { x: player.x, z: player.z };
      await go(3);
      const way = far(from, player);
      return answer([...(walk.bumps > bumps ? [] : ['not touched']), ...(way > 0.3 && way < 9 ? [] : ['pushed ' + way.toFixed(1)]), ...(player.mode === 'foot' && !walk.blocked(player.x, player.z, player.y) ? [] : ['stuck'])], `${way.toFixed(1)} m aside`);
    },
  };
})();
