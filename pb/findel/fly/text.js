/* Findel, fly part: every word the player sees while flying. Short, spoken, Luxembourgish first. */
export const TEXT = {
  steerEasy: { lb: 'Zéi de Fanger dohin, wou s de fléie wëlls', en: 'Drag your finger where you want to fly' },
  steerReal: { lb: 'Zéi no ënnen, fir d\'Nues ze hiewen', en: 'Drag down to lift the nose' },
  steerKeysEasy: { lb: 'Flich mat de Feiler', en: 'Fly with the arrow keys' },
  steerKeysReal: { lb: 'Feiler: no ënnen hieft d\'Nues', en: 'Arrow keys: down lifts the nose' },
  gates: { lb: 'Flich duerch déi giel Rummen', en: 'Fly through the yellow frames' },
  left: { lb: 'Méi no lénks', en: 'More to the left' }, right: { lb: 'Méi no riets', en: 'More to the right' },
  up: { lb: 'Ze déif: méi héich', en: 'Too low: go up' }, down: { lb: 'Ze héich: méi déif', en: 'Too high: go down' },
  flareEasy: { lb: 'Elo eropzéien!', en: 'Now pull up!' }, flareReal: { lb: 'Elo zéien, Gas ewech!', en: 'Now pull, power off!' },
  brake: { lb: 'Bremsen!', en: 'Brake!' },
  gear: { lb: 'Rieder eraus!', en: 'Wheels down!' }, flaps: { lb: 'Klappe ganz eraus', en: 'Flaps all the way out' },
  slow: { lb: 'Ze lues: méi Gas!', en: 'Too slow: more power!' }, fast: { lb: 'Ze séier: manner Gas', en: 'Too fast: less power' },
  view: { lb: 'Siicht wiesselen', en: 'Change the view' }, frames: { lb: 'Giel Rummen un oder aus', en: 'Yellow frames on or off' },
  around: { lb: 'Nei ufléien', en: 'Go around' }, skip: { lb: 'Weider', en: 'Skip' }, replay: { lb: 'Nach eng Kéier gekuckt', en: 'Replay' },
  throttle: { lb: 'Gas', en: 'Power' }, flapsKey: { lb: 'Klappen', en: 'Flaps' }, gearKey: { lb: 'Rieder', en: 'Wheels' }, trimKey: { lb: 'Trimm', en: 'Trim' },
  r_player: { lb: 'Gutt decidéiert. Mir fléien nach eng Ronn.', en: 'Good call. We fly one more round.' },
  v_wind: { lb: 'Säitewand!', en: 'Side wind!' }, v_wet: { lb: 'Naass Pist', en: 'Wet runway' }, v_dusk: { lb: 'Owes mat Luuchten', en: 'Dusk, lights on' }, v_big: { lb: 'Grousse Fliger', en: 'Big plane' },
  r_hands: { lb: 'Du hues net gesteiert: de Pilot flitt nach eng Ronn.', en: 'You did not steer: the pilot goes round again.' },
  jobHard: { lb: 'Haart opgesat: zéi méi fréi erop.', en: 'A hard bump: pull up a bit sooner.' }, jobLong: { lb: 'Ze wäit geflunn: komm méi fréi erof.', en: 'Landed too far: stay lower on the way in.' },
  flareJobKeys: { lb: 'Elo: lues erop! (Feil erop)', en: 'Now: gently up! (Arrow up)' }, flareJobTouch: { lb: 'Elo: Fanger lues no uewen!', en: 'Now: thumb gently up!' },
  r_side: { lb: 'Mir waren net iwwer der Pist. Nach eng Ronn!', en: 'We were not over the runway. One more round!' },
  r_low: { lb: 'Dat war ze déif. Nach eng Ronn!', en: 'That was too low. One more round!' },
  r_long: { lb: 'Déi hallef Pist war scho laanscht. Nach eng Ronn!', en: 'Half the runway was gone. One more round!' },
  r_away: { lb: 'Mir waren ze wäit ewech. Nach eng Ronn!', en: 'We were too far off. One more round!' },
  r_gear: { lb: 'D\'Rieder waren nach dran. Nach eng Ronn!', en: 'The wheels were still up. One more round!' },
  r_slow: { lb: 'Mir ware vill ze lues. Nach eng Ronn!', en: 'We were much too slow. One more round!' },
  aroundTitle: { lb: 'Kee Problem!', en: 'No problem!' },
  s3: { lb: 'Perfekt gelant!', en: 'Perfect landing!' }, s2: { lb: 'Flott gelant!', en: 'Nice landing!' }, s1: { lb: 'Gelant!', en: 'You landed it!' },
  s0: { lb: 'Aua, dat war haart!', en: 'Ouch, that was hard!' }, s0b: { lb: 'Um Buedem!', en: 'On the ground!' },
  soft: { lb: 'Mëll opgesat', en: 'Soft' }, centre: { lb: 'An der Mëtt', en: 'In the middle' }, zone: { lb: 'An der gieler Zon', en: 'In the yellow zone' },
  tipSoft: { lb: 'Tipp: zéi kuerz virum Buedem erop.', en: 'Tip: pull up just before the ground.' },
  tipCentre: { lb: 'Tipp: hal déi wäiss Linn an der Mëtt.', en: 'Tip: keep the white line in the middle.' },
  tipShort: { lb: 'Tipp: du waars ze fréi um Buedem.', en: 'Tip: you touched down too early.' },
  tipLong: { lb: 'Tipp: zéi e bësse manner a komm méi fréi erof.', en: 'Tip: pull a little less to land earlier.' },
  again: { lb: 'Nach eng Kéier fléien', en: 'Fly again' }, ok: { lb: 'Weider', en: 'Continue' },
};
/** lang: 'lb' | 'en', or SiteLang ({ get() }), or nothing (the page decides). */
export const makeText = (lang) => (key) => {
  const site = lang ?? globalThis.SiteLang, code = typeof site === 'string' ? site : site?.get?.() ?? site?.lang;
  const row = TEXT[key];
  return row ? row[code === 'en' ? 'en' : 'lb'] : key;
};
