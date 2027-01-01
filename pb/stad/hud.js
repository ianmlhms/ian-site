// Everything that is written over the picture: the menu, the small map, one tip and one button.
import { drawMap } from '/pb/lux-roam/map.js';
import { onLanguage, t } from './i18n.js';
const TELL = 14; // s the way to a car is explained
const $ = (id) => document.getElementById(id);
export function createHud() {
  let chosen = 'hamilius',
    canStart = false,
    resume = false,
    words = null;
  const buttons = {};
  onLanguage(() => {
    for (const id of ['lead', 'where', 'settings']) $(id).textContent = t[id];
    for (const [id, key] of Object.entries({ reset: 'back', pause: 'pause', audio: 'sound', cam: 'camera', map: 'map', sky: 'weather' })) {
      $(id).title = t[key];
      $(id).setAttribute('aria-label', t[key]);
    }
    for (const [id, b] of Object.entries(buttons)) b.textContent = t.spots[id];
    label();
    words = null;
  });
  function label() {
    $('play').textContent = !canStart ? t.loading : resume ? t.resume : t.play;
  }
  // The own car on the small map, at the edge when it is further away. The same numbers as in map.js.
  function pin(s, car) {
    const g = $('map').getContext('2d'),
      scale = 2.72 / (1 + Math.abs(s.speed) * 0.019),
      u = -Math.sin(s.heading),
      v = Math.cos(s.heading),
      dx = car.x - s.x,
      dz = car.z - s.z,
      x = Math.max(26, Math.min(494, 260 + (dx * u + dz * v) * scale)),
      y = Math.max(26, Math.min(494, 331 + (dz * u - dx * v) * scale));
    g.beginPath();
    g.arc(x, y, 15, 0, 7);
    g.fillStyle = '#ffcc53';
    g.fill();
    g.lineWidth = 5;
    g.strokeStyle = '#102d41';
    g.stroke();
  }
  // What the player has done already needs no explaining any more.
  const done = { walked: 0, drove: 0, rode: false, told: 0, inTram: 0, drivenTram: 0 };
  let left = 0,
    note = '';
  const minutes = (s) => (s < 50 ? t.soon : t.inMinutes(Math.max(1, Math.round(s / 60))));
  function lesson({ player, touch, near, busy, tram, wait }) {
    if (player.mode === 'tramcab') {
      if (done.drivenTram < 7) return touch ? t.howTramTouch : t.howTram;
      return tram.advice ? t.advice[tram.advice](tram) : '';
    }
    if (player.mode === 'tram') return done.inTram < 9 ? t.howRide : '';
    if (wait) return wait.here ? t.tramHere(wait.to) : wait.seconds < Infinity ? t.tramComes(wait.to, minutes(wait.seconds)) : '';
    if (player.mode === 'car') return done.drove < 60 && !busy ? (touch ? t.howCarTouch : t.howCar) : '';
    if (done.walked < 5) return touch ? t.howWalkTouch : t.howWalk;
    if (!done.rode && !near && done.told < TELL) return t.howEnter;
    return '';
  }
  return {
    ready() {
      canStart = true;
      $('go').disabled = false;
      label();
    },
    result(text) {
      $('result').textContent = text;
      $('result').classList.add('error');
    },
    menu(open, started) {
      resume = started;
      $('menu').hidden = !open;
      $('hud').hidden = open;
      label();
    },
    spots(list, choose) {
      for (const id of Object.keys(list)) {
        const b = document.createElement('button');
        b.type = 'button';
        b.textContent = t.spots[id];
        b.onclick = () => {
          chosen = id;
          for (const [k, other] of Object.entries(buttons)) other.setAttribute('aria-pressed', String(k === id));
          choose(id);
        };
        b.setAttribute('aria-pressed', String(id === chosen));
        buttons[id] = b;
        $('spots').append(b);
      }
    },
    begin() {
      left = 0;
    },
    tip(text, seconds) {
      note = text;
      left = seconds;
    },
    update(dt, now) {
      const { player, out, near, road, speed, busy, tram } = now,
        cab = player.mode === 'tramcab';
      if (player.mode === 'car') {
        done.rode = true;
        done.drove += Math.abs(speed) * dt;
      } else done.walked += player.speed * dt;
      if (player.mode === 'tram') done.inTram += dt;
      if (player.mode === 'tramcab') done.drivenTram += dt;
      if (now.note) this.tip(t.notes[now.note.key](...(now.note.values || [])), now.note.seconds);
      left -= dt;
      if (words === t.howEnter) done.told += dt;
      const text = left > 0 ? note : out.d > 0 ? t.edge : lesson(now);
      if (text !== words) {
        words = text;
        // Only our own texts come here, never anything from outside.
        $('tip').innerHTML = text;
        $('tip').hidden = !text;
      }
      $('tip').classList.toggle('alert', left <= 0 && out.d > 0);
      $('road').textContent = tram ? (tram.here ? tram.next : t.nextStop(tram.next, tram.metres)) : road || t.title;
      $('use').hidden = busy || !near;
      if (near) $('useText').textContent = t[near];
      // The desk of the tram shows the speed and the limit itself, big enough on everything but a phone.
      $('speed').hidden = cab ? tram.desk && innerWidth >= 900 : player.mode !== 'car';
      $('limit').hidden = !cab;
      if (cab) $('limit').textContent = Math.round(tram.limit);
      $('hud').classList.toggle('driving', player.mode === 'car');
      $('hud').classList.toggle('cab', cab);
      $('km').textContent = Math.round(Math.abs(cab ? tram.speed : speed) * 3.6);
    },
    map(world, player, ai, land, time, car) {
      drawMap($('map'), world, player, [], 0, ai, land, time);
      if (car && Math.hypot(car.x - player.x, car.z - player.z) > 9) pin(player, car);
    },
  };
}
