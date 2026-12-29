/* Zuchsimulator: something to watch on the express services - now and then a train comes the other way on the second main track.
 * One baked train (luxtram-traffic.js createBake, <= 9 meshes), reused: TS.passingTrains.create(scene, track) -> { update(playerS, playerV, dt), dispose() } */
(function () {
  'use strict';
  const TS = (window.TS = window.TS || {});
  const T = THREE;
  const SPEED = 58, AHEAD = 1300, BEHIND = 300, CAR_GAP = 0.35;

  /* may a train run from ahead of the player to behind without meeting a station or the flat crossing where the second track changes sides? */
  function clear(track, s) {
    if (s + AHEAD + 250 > track.length) return false;
    for (let q = s - BEHIND; q <= s + AHEAD + 250; q += 50) if (Math.abs(track.second.lat(q)) < 3.5) return false;
    return !track.stations.some((st, i) => !(track.passFixed || []).includes(i) && st.platformEnd + 300 > s - BEHIND && st.platformStart - 300 < s + AHEAD + 250);
  }

  function create(scene, track) {
    if (!track.second || !TS.trains || !TS.luxTraffic || !TS.luxTraffic._bake) return null;
    const model = TS.trains.create({ model: track.length > 25000 ? 'hst' : 'ic' }, { quality: 'low' });
    const bake = TS.luxTraffic._bake(model, { doors: false });
    const group = new T.Group();
    model.cars.forEach((c, i) => bake.addCar(c, i));
    bake.finish(group);
    bake.setVisible(false);
    scene.add(group);
    const f = { pos: new T.Vector3(), tangent: new T.Vector3(), right: new T.Vector3(), up: new T.Vector3(0, 1, 0) };
    const m = new T.Matrix4(), x = new T.Vector3(), y = new T.Vector3(), z = new T.Vector3(), up = new T.Vector3(0, 1, 0);
    let front = null, next = 900, met = 0;
    function place() {
      let off = 0;
      model.cars.forEach((car, i) => {
        const s = front + off + car.length / 2;
        off += car.length + CAR_GAP;
        track.frameAt(s, f);
        const lat = track.second.lat(s);
        z.copy(f.tangent).normalize();          // it drives towards -s, so its local +z (the tail) points along +s
        x.crossVectors(up, z).normalize();
        y.crossVectors(z, x);
        m.makeBasis(x, y, z).setPosition(f.pos.x + f.right.x * lat, f.pos.y, f.pos.z + f.right.z * lat);
        bake.uCars.value.set(m.elements, i * 16);
      });
    }
    return {
      get front() { return front; },
      update(s, v, dt) {
        if (front === null) {
          if (s < next || v < 20 || !clear(track, s)) return;
          front = s + AHEAD;
          bake.setVisible(true);
        }
        front -= SPEED * dt;
        if (front + model.totalLength + CAR_GAP * model.cars.length < s - BEHIND) {
          front = null; met += 1; next = s + 2500 + ((met * 997) % 2000);
          bake.setVisible(false);
          return;
        }
        place();
      },
      dispose() {
        scene.remove(group);
        group.children.forEach((c) => { if (c.geometry) c.geometry.dispose(); if (c.material) c.material.dispose(); });
        model.dispose();
      },
    };
  }

  TS.passingTrains = Object.freeze({ create });
})();
