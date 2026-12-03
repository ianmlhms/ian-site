/* mp-games.js — the one list of online games the lobby, the friends page and the invite toasts agree on.
 * ES module (import it; classic pages use import()). Keep in step with the `mp_games` table in scripts/mp-lobby-v1.sql —
 * the server only accepts invites for ids that exist there; this file decides how each id looks and how it is joined.
 *
 *   id        the page slug used by game_invites.game (NOT the arcade id "o-connect4")
 *   arcade    (iframe games only) the arcade id: the game runs inside pixelbreak.html?g=<arcade>, so that is the page a lobby start opens
 *   lobby     true  = starts through lobby.html (code, add people, ready, settings)
 *   late      true  = a friend who comes after the start can join the running game (mp-lobby.js runningJoin; the game publishes `f`/`rs`/`c` in its presence)
 *             false = still the old  page?room=CODE&role=host|guest  link (migrate later by flipping this + the SQL row)
 *   min/max   players the game supports; the lobby enforces both
 *   settings  host options shown in the lobby, declarative so the lobby page never needs the game's code:
 *               { key, type: "multi",  label:{lb,de,en}, options:[{v,label}], min, def:[v...] }
 *               { key, type: "choice", label:{lb,de,en}, options:[{v,label}], def:v }
 *             a choice may depend on another one: dependsOn: "<key>" + options with when: "<value>" are only offered (and only
 *             valid) while that other setting has that value (Ski Alpen: the named pistes of the chosen resort)
 *             a setting with showIf: { <key>: <value> } is only shown while that other setting has that value (R7-D: Ski Alpen's
 *             piste / runs only in the race mode); sanitizeCfg still fills it (the game ignores it)
 *             the chosen values reach the game as ctx.cfg (see mp-gate.js)
 */
export const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ";   // no I / O: easy to read out loud
export const CODE_LEN = 4;
export const LOBBY_PAGE = "lobby.html";

// slf.html CATALOG order (index = value). A flow test compares this list with the page.
const SLF_CATEGORIES = ["Stadt", "Land", "Fluss", "Name", "Tier", "Beruf", "Pflanze", "Farbe", "Sportart", "Essen", "Getränk", "Automarke", "Film", "Band", "Körperteil"];

// intro-catalog.js order (index = value). A flow test compares this list with the page's catalogue.
const INTRO_CATEGORIES = ["🔥 Charts", "📀 2000er", "💿 2010er", "🎤 Rap", "🎸 Rock", "🎬 Filmmusek", "🇩🇪 Deutschrap", "🎉 Party"];

// casino games (roulette, blackjack): rounds per match and the play chips everybody starts with
const CASINO_ROUNDS = Object.freeze([5, 10, 15, 20].map((v) => Object.freeze({ v, label: String(v) })));
const CASINO_CHIPS = Object.freeze([500, 1000, 2500, 5000].map((v) => Object.freeze({ v, label: String(v) })));

// Ski Alpen (live race on one piste, 2-8 players): resort + piste (a few named pistes per resort, or random of a colour), weather /
// time of day (random by default), runs. The game resolves "random" itself from the lobby code + roster (pb/ski/net/plan.js), so every
// player loads the same resort and piste without a server. Keep the piste ids in step with pb/ski/data/<resort>/resort.json.
const SKI_RESORTS = Object.freeze([["killy", "Espace Killy"], ["3vallees", "Les 3 Vallées"], ["zermatt", "Zermatt"], ["arlberg", "St. Anton"], ["kronplatz", "Kronplatz"], ["vialattea", "Via Lattea"], ["obertauern", "Obertauern"], ["livigno", "Livigno"], ["davos", "Davos Klosters"], ["laax", "Laax"], ["soelden", "Sölden"]]);
const SKI_PISTES = Object.freeze([
  ["killy", "coupe-du-monde", "🔴 Coupe du Monde · 3.3 km"], ["killy", "face-de-bellevarde", "⚫ Face de Bellevarde · 2.5 km"], ["killy", "face", "🔴 Face · 1.1 km"],
  ["killy", "orange", "🔴 Orange · 1.6 km"], ["killy", "diebold", "🔵 Diebold · 2.2 km"], ["killy", "edelweiss", "🔵 Edelweiss · 1.7 km"], ["killy", "verte", "🟢 Verte · 2.2 km"],
  ["3vallees", "combe-de-la-saulire", "🔴 Combe de la Saulire · 2.2 km"], ["3vallees", "l-eclipse", "⚫ L'Éclipse · 2.5 km"], ["3vallees", "jean-blanc", "⚫ Jean Blanc · 2.1 km"],
  ["3vallees", "roc-de-fer", "🔵 Roc de Fer · 3.0 km"], ["3vallees", "moraine", "🔵 Moraine · 2.1 km"], ["3vallees", "plan-fontaine", "🟢 Plan Fontaine · 1.9 km"],
  ["zermatt", "riffelalp", "🔴 Riffelalp · 1.9 km"], ["zermatt", "gornergrat", "🔵 Gornergrat · 2.1 km"], ["zermatt", "white-hare", "🔴 White Hare · 2.3 km"],
  ["zermatt", "furgg-furi", "⚫ Furgg - Furi · 2.7 km"], ["zermatt", "untere-national", "🔴 Untere National · 1.6 km"], ["zermatt", "obere-national", "⚫ Obere National · 1.4 km"],
  ["arlberg", "kandahar", "⚫ Kandahar · 2.3 km"], ["arlberg", "st-christoph", "🔵 St. Christoph · 2.4 km"], ["arlberg", "balmen-unten", "🔴 Balmen unten · 1.9 km"],
  ["arlberg", "mittelstation-passage-stuben", "🔴 Passage Stuben · 2.0 km"], ["arlberg", "seekopf-standard", "🔵 Seekopf Standard · 2.2 km"], ["arlberg", "gampberg", "🔴 Gampberg · 1.2 km"],
  ["kronplatz", "sylvester", "⚫ Sylvester · 4.1 km"], ["kronplatz", "gassl", "🔴 Gassl · 2.9 km"], ["kronplatz", "piculin", "⚫ Piculin · 1.9 km"],
  ["kronplatz", "ruipa", "🔵 Ruipa · 1.9 km"], ["kronplatz", "spitzhorn", "🔵 Spitzhorn · 1.6 km"], ["kronplatz", "col-toron", "🔴 Col Toron · 1.6 km"],
  ["vialattea", "kandahar-nasi", "⚫ Kandahar Nasi · 2.7 km"], ["vialattea", "pattemouche", "🔴 Pattemouche · 3.0 km"], ["vialattea", "12-bassa", "🔴 12 bassa · 2.6 km"],
  ["vialattea", "baisses", "🔵 Baïsses · 2.8 km"], ["vialattea", "les-poussins", "🔵 Les Poussins · 2.4 km"], ["vialattea", "le-lac", "🟢 Le Lac · 2.2 km"],
  ["obertauern", "seekarspitz", "🔴 Seekarspitz · 2.0 km"], ["obertauern", "hundskogel", "🔴 Hundskogel · 1.8 km"], ["obertauern", "gamsleiten-2", "⚫ Gamsleiten 2 · 0.9 km"],
  ["obertauern", "zehnerkar", "🔵 Zehnerkar · 1.9 km"], ["obertauern", "schaidberg", "🔵 Schaidberg · 2.0 km"], ["obertauern", "zehnerkar-red", "🔴 Zehnerkar · 1.1 km"],
  ["livigno", "zuelli", "⚫ Zuelli · 2.6 km"], ["livigno", "centrale", "🔴 Centrale · 3.0 km"], ["livigno", "mottolino", "🔴 Mottolino · 2.0 km"],
  ["livigno", "degli-amanti", "🔵 Degli Amanti · 2.7 km"], ["livigno", "delle-cime", "🔵 Delle Cime · 2.5 km"], ["livigno", "blesaccia", "🔴 Blesaccia · 3.0 km"],
  ["davos", "kreuzweg-klosters", "🔴 Kreuzweg - Klosters · 7.2 km"], ["davos", "teufi", "⚫ Teufi · 2.7 km"], ["davos", "jakobshorn-standard", "🔵 Jakobshorn Standard · 2.2 km"],
  ["davos", "schifer-kublis", "🔴 Schifer - Küblis · 5.5 km"], ["davos", "traverse", "🔵 Traverse · 3.0 km"], ["davos", "madrisa-4", "🔵 Madrisa 4 · 2.0 km"],
  ["laax", "crap-masegn-plaun", "🔴 Crap Masegn - Plaun · 4.4 km"], ["laax", "curnius-laax", "🔴 Curnius - Laax · 2.7 km"], ["laax", "fuorcla-da-sagogn-sogn-marti", "🔵 Fuorcla da Sagogn - Sogn Martin · 4.2 km"],
  ["laax", "vorab-sattel-lavandinas", "⚫ Vorab Sattel - Lavandinas · 4.6 km"], ["laax", "vorab-sogn-martin", "🔵 Vorab - Sogn Martin · 2.8 km"], ["laax", "viwalti", "⚫ Viwalti · 2.2 km"],
  ["soelden", "22", "🔴 Piste 22 · 3.2 km"], ["soelden", "1", "🔴 Piste 1 · 2.7 km"], ["soelden", "11", "🔴 Piste 11 · 2.6 km"],
  ["soelden", "30", "🔵 Piste 30 · 5.2 km"], ["soelden", "7a", "🔵 Piste 7a · 3.2 km"], ["soelden", "14", "⚫ Piste 14 · 1.7 km"],
]);
const opt = (v, label, when) => Object.freeze(when ? { v, label, when } : { v, label });
const SKI_SETTINGS = Object.freeze([
  // R7-D: race (one piste, timed runs) or a shared free ride over the whole ski area (lifts together, no clock)
  { key: "mode", type: "choice", def: "race", label: { lb: "Modus", de: "Modus", en: "Mode" },
    options: Object.freeze([opt("race", "🏁 Rennen"), opt("free", "🏔️ Fräi fueren")]) },
  { key: "resort", type: "choice", def: "random", label: { lb: "Skigebitt", de: "Skigebiet", en: "Resort" },
    options: Object.freeze([opt("random", "🎲 Zoufälleg"), ...SKI_RESORTS.map(([v, label]) => opt(v, label))]) },
  { key: "piste", type: "choice", def: "random", dependsOn: "resort", showIf: Object.freeze({ mode: "race" }), label: { lb: "Pist", de: "Piste", en: "Piste" },
    options: Object.freeze([opt("random", "🎲 Zoufälleg"), opt("green", "🟢 Gréng"), opt("blue", "🔵 Blo"), opt("red", "🔴 Rout"), opt("black", "⚫ Schwaarz"),
      ...SKI_PISTES.map(([r, id, label]) => opt(`${r}/${id}`, label, r))]) },
  { key: "weather", type: "choice", def: "random", label: { lb: "Wieder", de: "Wetter", en: "Weather" },
    options: Object.freeze([opt("random", "🎲 Zoufälleg"), opt("sun", "☀️ Sonn"), opt("cloudy", "☁️ Wolleken"), opt("snow", "🌨️ Schnéi"), opt("fog", "🌫️ Niwwel")]) },
  { key: "time", type: "choice", def: "random", label: { lb: "Zäit", de: "Tageszeit", en: "Time of day" },
    options: Object.freeze([opt("random", "🎲 Zoufälleg"), opt("morning", "🌅 Moien"), opt("midday", "🕛 Mëtteg"), opt("evening", "🌇 Owend")]) },
  { key: "runs", type: "choice", def: 3, showIf: Object.freeze({ mode: "race" }), label: { lb: "Leef", de: "Läufe", en: "Runs" }, options: Object.freeze([1, 3, 5].map((v) => opt(v, String(v)))) },
]);

// English names (same as NAMES_EN in arcade-catalogue.js); `name` answers in the active language, the Luxembourgish name stays the default.
const NAME_EN = { connect4: "Connect 4", tictactoe: "Tic-Tac-Toe", battleship: "Battleship", dots: "Dots & Boxes", checkers: "Checkers", "dice-duel": "Dice Duel",
  color: "Colour Guess", draw: "Draw & Guess", meme: "Meme Party", intro: "Name That Tune", slf: "City, Country, River" };
const G = (o) => {
  const game = { lobby: false, late: false, arcade: "", ai: false, settings: Object.freeze([]), ...o };
  const en = NAME_EN[o.id], lb = o.name;
  if (en) Object.defineProperty(game, "name", { enumerable: true, get: () => (globalThis.SiteLang?.get?.() === "en" ? en : lb) });
  return Object.freeze(game);
};

export const MP_GAMES = Object.freeze({
  connect4: G({ id: "connect4", name: "Véier gewënnt", emoji: "🔴", page: "connect4.html", min: 2, max: 2, lobby: true, ai: true }),
  slf: G({
    id: "slf", name: "Stadt-Land-Fluss", emoji: "🔤", page: "slf.html", min: 2, max: 8, lobby: true,
    settings: Object.freeze([{
      key: "cats", type: "multi", min: 2, def: Object.freeze([0, 1, 2, 3, 4, 5]),
      label: { lb: "Kategorien", de: "Kategorien", en: "Categories" },
      options: Object.freeze(SLF_CATEGORIES.map((label, v) => Object.freeze({ v, label }))),
    }]),
  }),
  // ---- migrated in the second batch (2-player GameCommon games) ----
  tictactoe: G({ id: "tictactoe", name: "Dräi an enger Rei", emoji: "❌", page: "tictactoe.html", min: 2, max: 2, lobby: true, ai: true }),
  battleship: G({ id: "battleship", name: "Schëffer versenken", emoji: "🚢", page: "battleship.html", min: 2, max: 2, lobby: true, ai: true }),
  reversi: G({ id: "reversi", name: "Reversi", emoji: "⚪", page: "reversi.html", min: 2, max: 2, lobby: true, ai: true }),
  dots: G({ id: "dots", name: "Punkten a Këschten", emoji: "🟦", page: "dots.html", min: 2, max: 2, lobby: true, ai: true }),
  checkers: G({ id: "checkers", name: "Dammspill", emoji: "🟠", page: "checkers.html", min: 2, max: 2, lobby: true, ai: true }),
  maumau: G({ id: "maumau", name: "Mau-Mau", emoji: "🃏", page: "maumau.html", min: 2, max: 2, lobby: true, ai: true }),
  "dice-duel": G({ id: "dice-duel", name: "Kniffel", emoji: "🎲", page: "dice-duel.html", min: 2, max: 2, lobby: true, ai: true }),
  color: G({
    id: "color", name: "Faarf roden", emoji: "🎨", page: "color.html", min: 2, max: 8, lobby: true, ai: true,
    settings: Object.freeze([
      { key: "rounds", type: "choice", def: 5, label: { lb: "Ronnen", de: "Runden", en: "Rounds" }, options: Object.freeze([1, 3, 5, 7, 10].map((v) => Object.freeze({ v, label: String(v) }))) },
      { key: "mode", type: "choice", def: "visible", label: { lb: "Modus", de: "Modus", en: "Mode" }, options: Object.freeze([{ v: "visible", label: "👁 Bleift ze gesinn" }, { v: "flash", label: "⚡ Blitz (aus dem Kapp)" }]) },
    ]),
  }),
  // ---- arcade games (they run inside the arcade shell; their relay code = the lobby code) ----
  pong: G({ id: "pong", name: "Pong", emoji: "🏓", page: "pb/pong.html", arcade: "pong", min: 2, max: 2, lobby: true, ai: true }),
  "tank-wars": G({ id: "tank-wars", name: "Tank Battles", emoji: "💥", page: "pb/tank-wars.html", arcade: "tank-wars", min: 2, max: 2, lobby: true, ai: true }),
  fighters: G({ id: "fighters", name: "Platform Fighters", emoji: "🥊", page: "pb/fighters.html", arcade: "fighters", min: 2, max: 2, lobby: true, ai: true }),
  "air-hockey": G({ id: "air-hockey", name: "Air Hockey", emoji: "🥅", page: "pb/air-hockey.html", arcade: "air-hockey", min: 2, max: 2, lobby: true, ai: true }),
  // ---- not migrated: the lobby is off, links stay  page?room=CODE&role=guest ----
  draw: G({ id: "draw", name: "Zeechnen a roden", emoji: "✏️", page: "draw.html", min: 2, max: 8, lobby: true }),
  meme: G({ id: "meme", name: "Meme-Party", emoji: "😂", page: "meme.html", min: 2, max: 8, lobby: true }),
  intro: G({
    id: "intro", name: "Lidd roden", emoji: "🎵", page: "intro.html", min: 2, max: 8, lobby: true,
    settings: Object.freeze([
      { key: "cat", type: "choice", def: 0, label: { lb: "Kategorie", de: "Kategorie", en: "Category" }, options: Object.freeze(INTRO_CATEGORIES.map((label, v) => Object.freeze({ v, label }))) },
      { key: "count", type: "choice", def: 5, label: { lb: "Lidder", de: "Lieder", en: "Songs" }, options: Object.freeze([3, 5, 8, 10].map((v) => Object.freeze({ v, label: String(v) }))) },
      { key: "mode", type: "choice", def: "speaker", label: { lb: "Lauschteren", de: "Zuhören", en: "Listening" }, options: Object.freeze([{ v: "speaker", label: "📢 Ee Lautsprecher" }, { v: "each", label: "🎧 All Handy" }]) },
    ]),
  }),
  // ---- casino (play chips only: nothing to buy, nothing carries over, no leaderboard) ----
  roulette: G({
    id: "roulette", name: "Roulette", emoji: "🎰", page: "roulette.html", min: 2, max: 8, lobby: true, ai: true,
    settings: Object.freeze([
      { key: "rounds", type: "choice", def: 10, label: { lb: "Ronnen", de: "Runden", en: "Rounds" }, options: CASINO_ROUNDS },
      { key: "chips", type: "choice", def: 1000, label: { lb: "Jetonen", de: "Chips", en: "Chips" }, options: CASINO_CHIPS },
    ]),
  }),
  blackjack: G({
    id: "blackjack", name: "Blackjack", emoji: "♠️", page: "blackjack.html", min: 2, max: 7, lobby: true, ai: true,
    settings: Object.freeze([
      { key: "rounds", type: "choice", def: 10, label: { lb: "Ronnen", de: "Runden", en: "Rounds" }, options: CASINO_ROUNDS },
      { key: "chips", type: "choice", def: 1000, label: { lb: "Jetonen", de: "Chips", en: "Chips" }, options: CASINO_CHIPS },
    ]),
  }),
  ski: G({ id: "ski", name: "Ski Alpen", emoji: "⛷️", page: "pb/ski.html", arcade: "ski", min: 2, max: 8, lobby: true, late: true, settings: SKI_SETTINGS }),
  "kart-letzebuerg": G({ id: "kart-letzebuerg", name: "Kart Lëtzebuerg", emoji: "🏎️", page: "pb/kart-letzebuerg.html", min: 2, max: 8 }),
});

export const gameInfo = (id) => (typeof id === "string" && Object.hasOwn(MP_GAMES, id) ? MP_GAMES[id] : null);
export const gameName = (id) => gameInfo(id)?.name || String(id || "");
export const isLobbyGame = (id) => gameInfo(id)?.lobby === true;
/** arcade ids ("o-connect4") and slugs ("connect4") both resolve */
export const gameByArcadeId = (arcadeId) => gameInfo(String(arcadeId || "").replace(/^o-/, ""));

const CODE_RE = /^[A-Za-z0-9]{4,10}$/;
export const cleanCode = (s) => String(s ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 10);
export const isCode = (s) => CODE_RE.test(String(s ?? ""));

/** lobby.html link. code = "new" creates a lobby; a 4-letter code joins it. extra: { invite: [{id, name}...], back: true } */
export function lobbyUrl(id, code = "new", extra = {}) {
  const q = new URLSearchParams({ g: id, c: code === "new" ? "new" : cleanCode(code) });
  if (extra.back) q.set("back", "1");
  if (Array.isArray(extra.invite) && extra.invite.length) q.set("invite", extra.invite.map((p) => `${p.id}~${String(p.name || "").slice(0, 16)}`).join(","));
  return `${LOBBY_PAGE}?${q}`;
}
/** where an invite to `room` for game `id` leads (invites store the code lowercase) */
export function joinUrl(id, room) {
  const g = gameInfo(id);
  if (!g) return null;
  return g.lobby ? lobbyUrl(id, room) : `${g.page}?room=${encodeURIComponent(room)}&role=guest`;
}
/** the page a lobby hands the players to when the game starts: the same link the game always understood
 *  (arcade games: the arcade shell, which opens the game inside its frame) */
export function gameUrl(id, room, role, code) {
  const g = gameInfo(id);
  if (!g) return null;
  const q = new URLSearchParams(g.arcade ? { g: g.arcade } : {});
  q.set("room", String(room).toLowerCase());
  q.set("role", role === "host" ? "host" : "guest");
  if (code) q.set("lb", cleanCode(code));
  return `${g.arcade ? "pixelbreak.html" : g.page}?${q}`;
}
/** where "play against the computer" leads (the lobby's entry link) */
export const offlineUrl = (id) => { const g = gameInfo(id); return !g ? "pixelbreak.html" : g.arcade ? `pixelbreak.html?g=${g.arcade}` : `${g.page}?ai=1`; };

/** the options of setting `s` on offer for the values chosen so far (a dependsOn setting comes after the one it depends on) */
export const optionsFor = (s, cfg) => (s.dependsOn ? s.options.filter((o) => !o.when || o.when === cfg?.[s.dependsOn]) : s.options);

/** is setting `s` shown for the values chosen so far (showIf) */
export const settingShown = (s, cfg) => !s.showIf || Object.entries(s.showIf).every(([k, v]) => cfg?.[k] === v);

/** Validate a host-chosen config (it travels through Realtime presence, so peers treat it as untrusted). */
export function sanitizeCfg(id, raw) {
  const g = gameInfo(id);
  const src = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
  const out = {};
  for (const s of g?.settings || []) {
    const values = new Set(optionsFor(s, out).map((o) => o.v));
    if (s.type === "multi") {
      const list = Array.isArray(src[s.key]) ? [...new Set(src[s.key].filter((v) => values.has(v)))].sort((a, b) => a - b) : [];
      out[s.key] = list.length >= (s.min || 1) ? list : [...s.def];
    } else {
      out[s.key] = values.has(src[s.key]) ? src[s.key] : s.def;
    }
  }
  return out;
}
export const defaultCfg = (id) => sanitizeCfg(id, {});
