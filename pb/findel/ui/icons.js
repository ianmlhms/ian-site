// One icon set, drawn like airport wayfinding pictograms: 24x24, filled silhouettes, currentColor.
const PLANE = 'M21.6 12c0-.8-.9-1.4-2-1.4h-4.3L10.2 3H8.3l2.5 7.6H6.2L4.4 8.3H3l1 3.7-1 3.7h1.4l1.8-2.3h4.6L8.3 21h1.9l5.1-7.6h4.3c1.1 0 2-.6 2-1.4z';
const plane = (angle, y = 0) => `<path transform="translate(0 ${y}) rotate(${angle} 12 12)" d="${PLANE}"/>`;
const ground = '<rect x="3" y="20.5" width="18" height="2" rx="1"/>';
const line = d => `<path d="${d}" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>`;
const wheel = (x, y = 18, r = 2.2) => `<circle cx="${x}" cy="${y}" r="${r}"/>`;

const PATHS = {
  plane: plane(-45),
  land: `<g transform="translate(12 10) scale(.82) translate(-12 -12)">${plane(22)}</g>${ground}`,
  takeoff: `<g transform="translate(12 10) scale(.82) translate(-12 -12)">${plane(-22)}</g>${ground}`,
  stand: '<path d="M6 3h7.2a5.6 5.6 0 0 1 0 11.2H10V21H6zm4 3.6v4h3a2 2 0 0 0 0-4z"/>',
  service: '<path d="M9 3h6a1.5 1.5 0 0 1 1.5 1.5V7H19a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2h2.5V4.500A1.500 1.500 0 0 1 9 3zm.500 2v2h5V5zM7 10v7h2v-7zm8 0v7h2v-7z"/>',
  push: `<path d="M9.500 3 2.500 10l7 7v-4.200H15a2.500 2.500 0 0 1 2.500 2.500V21h4v-5.700A8.100 8.100 0 0 0 13.400 7.200H9.500z"/>`,
  fix: '<path d="M12 2.500 23 21H1zm-1.300 6.500.3 6.500h2l.3-6.500zM12 17a1.500 1.500 0 1 0 0 3 1.500 1.500 0 0 0 0-3z" fill-rule="evenodd"/>',
  joystick: '<circle cx="12" cy="5.500" r="3.800"/><path d="M11 8h2v8h-2z"/><path d="M7 15h10a3 3 0 0 1 3 3v3H4v-3a3 3 0 0 1 3-3z"/>',
  pause: '<rect x="6" y="4" width="4" height="16" rx="1"/><rect x="14" y="4" width="4" height="16" rx="1"/>',
  play: '<path d="M7 4v16l13-8z"/>',
  fast: '<path d="M3 5v14l9-7zM12 5v14l9-7z"/>',
  faster: '<path d="M1.500 6v12l7-6zM8.500 6v12l7-6zM15.500 6v12l7-6z"/>',
  gear: '<path fill-rule="evenodd" d="M10.300 2h3.400l.5 2.600 1.600.7 2.200-1.500 2.400 2.400-1.500 2.200.7 1.600 2.600.5v3.400l-2.600.5-.7 1.600 1.500 2.200-2.400 2.400-2.200-1.500-1.600.7-.5 2.600h-3.400l-.5-2.600-1.600-.7-2.200 1.500L3.600 18.200l1.500-2.200-.7-1.600-2.600-.5v-3.400l2.600-.5.7-1.600L3.600 6.200 6 3.800l2.200 1.500 1.600-.7zM12 8.500a3.500 3.500 0 1 0 0 7 3.500 3.500 0 0 0 0-7z"/>',
  coin: `<path fill-rule="evenodd" d="M12 2a10 10 0 1 1 0 20 10 10 0 0 1 0-20zm0 2.500a7.500 7.500 0 1 0 0 15 7.500 7.500 0 0 0 0-15z"/>${line('M15 9.200a4 4 0 1 0 0 5.600M7.500 11h5M7.500 13.400h5')}`,
  star: '<path d="m12 2 3 6.300 6.800.9-5 4.700 1.300 6.800L12 17.400l-6.1 3.300 1.300-6.800-5-4.700 6.8-.9z"/>',
  clock: `<path fill-rule="evenodd" d="M12 2a10 10 0 1 1 0 20 10 10 0 0 1 0-20zm0 2.400a7.600 7.600 0 1 0 0 15.200 7.600 7.600 0 0 0 0-15.200z"/>${line('M12 7.500V12l3.200 2')}`,
  chain: line('M10 14l4-4M8 11l-2.500 2.500a3.500 3.500 0 0 0 5 5L13 16M11 8l2.500-2.500a3.500 3.500 0 0 1 5 5L16 13'),
  arrow: '<path d="M4 10h9V4.500L22 12l-9 7.500V14H4z"/>',
  chevron: line('M6 9.500l6 6 6-6'),
  close: line('M6 6l12 12M18 6 6 18'),
  check: line('M4 12.500l5 5L20 6.500'),
  lock: '<path fill-rule="evenodd" d="M7 10V7.500a5 5 0 0 1 10 0V10h1a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2zm2.200 0h5.600V7.500a2.800 2.800 0 0 0-5.600 0z"/>',
  contract: '<path fill-rule="evenodd" d="M5 2h10l5 5v15H5zm9 2v4h4zM8 11v1.800h9V11zm0 3.500v1.800h9v-1.800zm0 3.500v1.800h5V18z"/>',
  smile: `<path fill-rule="evenodd" d="M12 2a10 10 0 1 1 0 20 10 10 0 0 1 0-20zM8.500 8a1.500 1.500 0 1 0 0 3 1.500 1.500 0 0 0 0-3zm7 0a1.500 1.500 0 1 0 0 3 1.500 1.500 0 0 0 0-3zM7 14c.8 2.400 2.700 3.800 5 3.800s4.200-1.400 5-3.800z"/>`,
  person: '<circle cx="12" cy="7" r="4"/><path d="M4 21c0-4.500 3.500-8 8-8s8 3.500 8 8z"/>',
  staff: `<circle cx="12" cy="8.500" r="4"/><path d="M4.500 22c0-4.500 3.300-8 7.500-8s7.500 3.500 7.500 8z"/>${line('M6 9V8a6 6 0 0 1 12 0v1M18 9v2.500a2.500 2.500 0 0 1-2.500 2.500H13')}`,
  bags: `<path d="M13 8h5l3 4v5h-8z"/><path d="M2 9h9v8H2z"/>${wheel(6)}${wheel(17.500)}`,
  fuel: `<path d="M2 8a3 3 0 0 1 3-3h7a3 3 0 0 1 3 3v6H2zM16 9h3.500L22 13v4h-6z"/><path d="M2 15h13v2H2z"/>${wheel(6)}${wheel(18.500)}`,
  stairs: `<path d="M3 17v-3h4v-3h4V8h4V5h6v12z"/>${wheel(7, 19.500)}${wheel(17, 19.500)}`,
  bus: `<path fill-rule="evenodd" d="M2 7a2 2 0 0 1 2-2h15a3 3 0 0 1 3 3v9H2zm2.500 1v4h4V8zm5.500 0v4h4V8zm5.500 0v4H20V8z"/>${wheel(7)}${wheel(17)}`,
  catering: `<path d="M3 4h12v8H3zM16 11h3l3 4v3h-6z"/>${line('M4 13l10 5M14 13 4 18')}${wheel(6, 20, 1.800)}${wheel(18, 20, 1.800)}`,
  vehicle: `<path d="M3 16v-5l3-5h9l3 5h3v5z"/>${wheel(7.500)}${wheel(16.500)}`,
  snow: line('M12 3v18M4.200 7.500l15.600 9M19.800 7.500l-15.6 9M9.500 4.500 12 7l2.500-2.500M9.500 19.500 12 17l2.500 2.500'),
  building: '<path fill-rule="evenodd" d="M3 21V8l9-5 9 5v13zm4-10v3h3v-3zm7 0v3h3v-3zm-4 5v5h4v-5z"/>',
  tower: '<path d="M7 3h10l-1.500 6h-7zM10 10h4l1 11H9z"/><path d="M11 1h2v2h-2z"/>',
  lights: '<path d="M9 15.500C6.800 14.200 6 12 6 9.500a6 6 0 0 1 12 0c0 2.500-.8 4.700-3 6zM9 17h6v2H9zm1 3h4v2h-4z"/>',
  looks: '<circle cx="12" cy="6" r="3.400"/><circle cx="6.500" cy="10.500" r="3.400"/><circle cx="17.500" cy="10.500" r="3.400"/><circle cx="9" cy="16" r="3.400"/><circle cx="15" cy="16" r="3.400"/><circle cx="12" cy="11.500" r="2.200" fill="var(--icon-hole,#fff)"/>',
  runway: '<path d="M9 2h6l5 20H4zm2 3v3h2V5zm0 6v3h2v-3zm0 6v3h2v-3z" fill-rule="evenodd"/>',
  sun: `<circle cx="12" cy="12" r="4.500"/>${line('M12 2v2.500M12 19.500V22M2 12h2.500M19.500 12H22M5 5l1.800 1.800M17.200 17.200 19 19M5 19l1.800-1.8M17.200 6.800 19 5')}`,
  clouds: '<path d="M7 19h11a4.500 4.500 0 0 0 .5-9 6.500 6.500 0 0 0-12.500 1.500A3.800 3.800 0 0 0 7 19z"/>',
  rain: `<path d="M7 14h11a4 4 0 0 0 .5-8A6 6 0 0 0 7 7.500 3.300 3.300 0 0 0 7 14z"/>${line('M8 17l-1.500 3.500M13 17l-1.500 3.500M18 17l-1.500 3.500')}`,
  fog: line('M4 7h13M7 11h13M4 15h13M7 19h10'),
  snowing: `<path d="M7 14h11a4 4 0 0 0 .5-8A6 6 0 0 0 7 7.500 3.300 3.300 0 0 0 7 14z"/><circle cx="8" cy="18" r="1.400"/><circle cx="12.500" cy="20.500" r="1.400"/><circle cx="17" cy="18" r="1.400"/>`,
  storm: '<path d="M7 14h11a4 4 0 0 0 .5-8A6 6 0 0 0 7 7.500 3.300 3.300 0 0 0 7 14z"/><path d="M12 13l-4 6h3l-1 4 5-6.500h-3l1.500-3.5z"/>',
  dice: '<path fill-rule="evenodd" d="M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zm3 3.500a1.700 1.700 0 1 0 0 3.400 1.700 1.700 0 0 0 0-3.400zm8 0a1.700 1.700 0 1 0 0 3.400 1.700 1.700 0 0 0 0-3.400zm-4 3.800a1.700 1.700 0 1 0 0 3.400 1.700 1.700 0 0 0 0-3.400zm-4 3.800a1.700 1.700 0 1 0 0 3.400 1.700 1.700 0 0 0 0-3.400zm8 0a1.700 1.700 0 1 0 0 3.400 1.700 1.700 0 0 0 0-3.4z"/>',
  moon: '<path d="M14 2a10 10 0 1 0 8 14A8 8 0 0 1 14 2z"/>',
  camera: '<path fill-rule="evenodd" d="M8 4h8l1.500 3H21v13H3V7h3.500zm4 5.500a4 4 0 1 0 0 8 4 4 0 0 0 0-8z"/>',
  sound: `<path d="M4 9h3.500l5-4v14l-5-4H4z"/>${line('M16 9a4.500 4.500 0 0 1 0 6M18.500 6.500a8 8 0 0 1 0 11')}`,
  book: '<path fill-rule="evenodd" d="M4 3h13a3 3 0 0 1 3 3v15H7a3 3 0 0 0-3 2V3zm3 3v2h9V6zm0 4v2h9v-2zm0 4v2h6v-2z"/>',
  trophy: '<path fill-rule="evenodd" d="M6 3h12v3h3v3a4 4 0 0 1-4 4h-.3A5.5 5.5 0 0 1 13 15.8V18h3v3H8v-3h3v-2.2A5.5 5.5 0 0 1 7.3 13H7a4 4 0 0 1-4-4V6h3zm-1 5v1a2 2 0 0 0 2 2V8zm14 0h-2v3a2 2 0 0 0 2-2z"/>',
  globe: `<path fill-rule="evenodd" d="M12 2a10 10 0 1 1 0 20 10 10 0 0 1 0-20zm0 2.2a7.8 7.8 0 1 0 0 15.6 7.8 7.8 0 0 0 0-15.6z"/>${line('M4.5 12h15M12 4.2c2.8 2.4 2.8 13.2 0 15.6M12 4.2c-2.8 2.4-2.8 13.2 0 15.6')}`,
};

export const ICON_NAMES = Object.keys(PATHS);
export const icon = (name, cls = '') =>
  `<svg class="fi-ic${cls ? ` ${cls}` : ''}" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" focusable="false">${PATHS[name] ?? PATHS.plane}</svg>`;
