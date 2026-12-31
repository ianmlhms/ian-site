// Season, time of day, weather and the picture. One set of lists serves the menu and the drive:
// it moves into the panel under the sky button and back.
import { SEASON_IDS, TIME_PRESETS, WEATHER_IDS } from './env.js';
import { onLanguage, t } from './i18n.js';
const LISTS = {
  season: ['random', 'today', ...SEASON_IDS],
  time: ['random', ...Object.keys(TIME_PRESETS)],
  weather: ['random', ...WEATHER_IDS],
};
export function skyMenu(env, onChange, picture) {
  const box = document.getElementById('skies'),
    home = box.parentElement,
    panel = document.getElementById('skyPanel'),
    button = document.getElementById('sky'),
    lists = {};
  const set = { season: (v) => env.setSeason(v), time: (v) => env.setTime(v), weather: (v) => env.setWeather(v), picture: picture.set };
  for (const [what, ids] of Object.entries({ ...LISTS, picture: picture.ids })) {
    const label = document.createElement('label'),
      name = document.createElement('span'),
      list = document.createElement('select');
    list.id = what;
    list.append(...ids.map((id) => new Option('', id)));
    onLanguage(() => {
      name.textContent = t[what];
      for (const option of list.options) option.text = t.sky[option.value];
    });
    list.onchange = () => {
      set[what](list.value);
      show();
      list.blur(); // the arrow keys steer again
      onChange();
    };
    label.append(name, list);
    box.append(label);
    lists[what] = list;
  }
  // Snow brings winter along, so one list can change another.
  function show() {
    const choice = { ...env.getChoice(), picture: picture.get() };
    for (const [what, list] of Object.entries(lists)) list.value = choice[what];
  }
  function toggle(open = panel.hidden) {
    panel.hidden = !open;
    button.setAttribute('aria-expanded', String(open));
    if (open) panel.append(box);
    else home.append(box);
  }
  button.onclick = () => toggle();
  show();
  return { close: () => toggle(false), toggle };
}
