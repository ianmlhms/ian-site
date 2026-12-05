/* Wou ass dat? texts: Luxembourgish (default) and English, from /lang.js (window.SiteLang) or the hub's window.__pbLang. */
export const lang = () => {
  const l = window.SiteLang ? window.SiteLang.get() : window.__pbLang;
  return l === 'en' ? 'en' : 'lb';
};
export const isEn = () => lang() === 'en';

const T = {
  title: ['Wou ass dat?', 'Wou ass dat?'],
  tagline: ['Du stees iergendwou zu Lëtzebuerg. Kuck dech ëm, géi e Stéck, a setz däi Pin op d\'Kaart.', 'You are standing somewhere in Luxembourg. Look around, walk a bit, then drop your pin on the map.'],
  daily: ['Dagesfuerderung', 'Daily challenge'],
  dailyText: ['Déi selwecht 5 Plazen fir jiddereen, eemol den Dag.', 'The same 5 places for everyone, once a day.'],
  dailyPlay: ['Spillen', 'Play'],
  dailyResume: ['Weiderspillen', 'Continue'],
  dailyDone: ['Haut gespillt', 'Played today'],
  dailyBoard: ['Klassement vun haut', 'Today\'s ranking'],
  dailyNobody: ['Haut huet nach keen ofgeschloss. Sief deen Éischten!', 'Nobody has finished today yet. Be the first!'],
  dailyGuest: ['Mell dech un, fir an d\'Klassement ze kommen.', 'Sign in to get on the ranking.'],
  free: ['Fräi Spill', 'Free game'],
  freeText: ['5 zoufälleg Plazen am ganze Land.', '5 random places all over the country.'],
  modeMove: ['Lafen', 'Move'],
  modeMoveText: ['Kucken a laanscht d\'Strooss goen', 'Look around and walk along the road'],
  modeLook: ['Kucken', 'No move'],
  modeLookText: ['Just ronderëm kucken', 'Look around only'],
  modePhoto: ['Foto', 'NMPZ'],
  modePhotoText: ['Ee Bild: net dréien, net zoomen', 'One view: no move, no pan, no zoom'],
  timer: ['Zäit pro Ronn', 'Time per round'],
  timerOff: ['Ouni', 'None'],
  start: ['Lass', 'Start'],
  round: ['Ronn', 'Round'],
  points: ['Punkten', 'points'],
  pts: ['Pkt', 'pts'],
  map: ['Kaart', 'Map'],
  guess: ['Tippen', 'Guess'],
  placePin: ['Setz e Pin op d\'Kaart', 'Drop a pin on the map'],
  closeMap: ['Kaart zou', 'Close map'],
  backStart: ['Zréck op de Start', 'Back to start'],
  forward: ['Virun', 'Forward'],
  back: ['Zréck', 'Back'],
  loading: ['D\'Bild gëtt gelueden …', 'Loading the picture …'],
  next: ['Nächst Ronn', 'Next round'],
  results: ['Resultat', 'Results'],
  away: ['ewech', 'away'],
  timeUp: ['Zäit eriwwer!', 'Time\'s up!'],
  noGuess: ['Keen Tipp', 'No guess'],
  itWas: ['Et war', 'It was'],
  final: ['Ofgeschloss!', 'Finished!'],
  total: ['Total', 'Total'],
  playAgain: ['Nach eng Kéier', 'Play again'],
  menu: ['Menü', 'Menu'],
  yourRank: ['Deng Plaz', 'Your place'],
  of: ['vun', 'of'],
  best: ['Däi Bescht', 'Your best'],
  boardHint: ['Däi Resultat steet am Klassement (🏆 uewen).', 'Your score is on the leaderboard (🏆 at the top).'],
  guestHint: ['Als Gaascht gëtt näischt gespäichert. Mell dech un fir d\'Klassement.', 'As a guest nothing is saved. Sign in for the leaderboard.'],
  photos: ['Biller', 'Pictures'],
  duringCredit: ['Biller: Panoramax · CC BY-SA 4.0', 'Pictures: Panoramax · CC BY-SA 4.0'],
  andOthers: ['an aner Panoramax-Fotografen', 'and other Panoramax contributors'],
  errNet: ['Keng Verbindung. Probéier et nach eng Kéier.', 'No connection. Please try again.'],
  errImg: ['D\'Bild koum net. Nach eng Kéier probéieren?', 'The picture did not load. Try again?'],
  retry: ['Nei probéieren', 'Try again'],
  errRate: ['Lues, lues: waart eng Minutt a spill dann nach eng Kéier.', 'Slow down: wait a minute, then play again.'],
  errGeneric: ['Eppes ass schif gaang. Probéier et nach eng Kéier.', 'Something went wrong. Please try again.'],
  dailyAlready: ['Du hues d\'Dagesfuerderung haut scho gespillt.', 'You already played today\'s challenge.'],
  helpTitle: ['Wéi spillt een?', 'How to play'],
  help1: ['Zéi d\'Bild fir dech ëmzekucken, zwee Fanger oder d\'Rad fir ze zoomen.', 'Drag the picture to look around, pinch or scroll to zoom.'],
  help2: ['Lafen: tipp op d\'Feiler um Buedem, oder W / S (↑ / ↓).', 'Move: tap the arrows on the ground, or W / S (↑ / ↓).'],
  help3: ['Setz däi Pin op d\'Kaart a dréck op «Tippen». Wat méi no, wat méi Punkten (max. 5 000).', 'Drop your pin on the map and press «Guess». The closer, the more points (max. 5,000).'],
  compass: ['Kompass', 'Compass'],
  shareCopied: ['Kopéiert!', 'Copied!'],
  share: ['Deelen', 'Share'],
  rStad: ['Stad', 'Luxembourg City'],
  rMinett: ['Minett', 'Minett'],
  rEislek: ['Éislek', 'Éislek (north)'],
  rMellerdall: ['Mëllerdall', 'Mullerthal'],
  rMusel: ['Musel', 'Moselle'],
  rGuttland: ['Guttland', 'Guttland'],
  junction: ['Aner Strooss', 'Other road'],
  pano360: ['360°-Bild', '360° picture'],
  flat: ['Foto', 'Photo'],
};

export const t = (key) => {
  const v = T[key];
  if (!v) return key;
  return isEn() ? v[1] : v[0];
};

export const regionName = (r) => t('r' + String(r || '').charAt(0).toUpperCase() + String(r || '').slice(1));

/** a whole number with thousands separators (narrow no-break space in Luxembourgish) */
export const num = (n) => Math.round(Number(n) || 0).toLocaleString(isEn() ? 'en-GB' : 'de-LU').replace(/\./g, ' ');

export const dist = (m) => {
  if (m === null || m === undefined || !Number.isFinite(Number(m))) return '–';
  const v = Number(m);
  if (v < 1000) return Math.round(v) + ' m';
  const km = v / 1000;
  const s = km < 10 ? km.toFixed(1) : String(Math.round(km));
  return (isEn() ? s : s.replace('.', ',')) + ' km';
};

export const onLang = (fn) => {
  if (window.SiteLang && window.SiteLang.onChange) window.SiteLang.onChange(fn);
  window.addEventListener('message', (e) => { if (e.data && e.data.__pbLang !== undefined) setTimeout(fn, 0); });
};
