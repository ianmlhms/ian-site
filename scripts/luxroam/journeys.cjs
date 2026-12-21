// Functions in this file run in the test page via Playwright evaluation.
const cases = ['Niederanven', 'Kirchberg', 'A1', 'Esch-sur-Alzette', 'Clervaux', 'Vianden'];
async function begin(name) {
  const { world, route, start, car, land } = roam;
  const p = world.places;
  const { departure } = await import('/pb/lux-roam/departures.js');
  roam.setManual(true);
  let path;
  if (name === 'Niederanven') {
    document.querySelector('#start').value = name;
    document.querySelector('#end').value = 'Lycée Aline Mayrisch';
    document.querySelector('#trip').requestSubmit();
    path = roam.path;
    if (!path.includes(p.Kirchberg) || path.at(-1) !== p['Lycée Aline Mayrisch'])
      throw Error('Default route');
  } else {
    if (name === 'Kirchberg') {
      const bridge = (n) =>
        world.edges.find((e) => e.name === n && e.bridge)?.a || world.edges.find((e) => e.name === n).a;
      const a = bridge('Pont Grande-Duchesse Charlotte'),
        b = bridge('Pont Adolphe');
      const prefix = departure(world, name, a);
      path = [...prefix.slice(0, -1), ...route(world, a, b).slice(0, -1), ...route(world, b, p.Gare)];
      path.spawn = prefix.spawn;
      path.origin = name;
    } else if (name === 'A1') {
      path = [];
      for (const e of world.edges) {
        if (!['A 1', 'Autoroute de Trèves'].includes(e.name) || e.limit !== 130) continue;
        const trial = [e.a, e.b];
        let len = e.len;
        while (len < 4500) {
          const r = trial
            .at(-1)
            .out.find((q) => q.kind === 0 && q.limit === 130 && q.one && !trial.includes(q.b));
          if (!r) break;
          trial.push(r.b);
          len += r.len;
        }
        if (len > 3000) {
          path = trial;
          break;
        }
      }
    } else {
      const goal = { 'Esch-sur-Alzette': 'Schifflange', Clervaux: 'Marnach', Vianden: 'Bettel' }[name];
      path = departure(world, name, p[goal]);
    }
    if (path.length < 2) throw Error('Missing path ' + name);
    document.querySelector('#end').value = Object.keys(p).find((k) => p[k] === path.at(-1)) || name;
    start(path);
  }
  const edges = path.slice(1).map((b, i) => path[i].out.find((e) => e.b === b || (!e.one && e.a === b)));
  if (edges.some((e) => !e)) throw Error('Illegal route');
  const sleep = () => new Promise((r) => setTimeout(r, 16));
  for (let k = 0; k < 32; k++) {
    land.update(car.state);
    await sleep();
  }
  roam.paint(0);
  roam.display(0);
  return {
    start: path[0].i,
    end: path.at(-1).i,
    length: Math.round(roam.nav.total),
    turns: edges.length,
    bridges: [...new Set(edges.filter((e) => e.bridge).map((e) => e.name))],
    tunnels: edges.filter((e) => e.tube).length,
  };
}
module.exports = { begin, cases };
