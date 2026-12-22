/* vir.html: who sits in front. Data: front_seat_* tables (scripts/front-seat-v1.sql), RLS keeps it to two accounts. */
import * as auth from "./auth.js?v=51";
import { balance, counts, lastFront, reversed, suggest, tripDelta } from "./vir-fair.js?v=1";

const MAX_LEGS = 12;
const PHOTON = "https://photon.komoot.io/api/";
const OSRM = "https://routing.openstreetmap.de/routed-car/route/v1/driving/";
const LUXEMBOURG = { lat: 49.61, lon: 6.13 };

const TXT = {
  title: { lb: "Wien sëtzt vir?", en: "Who sits in front?" },
  back: { lb: "‹ Heem", en: "‹ Home" },
  gateOut: { lb: "Dës Säit ass privat. Mell dech un.", en: "This page is private. Sign in." },
  gateNo: { lb: "Dës Säit ass net fir dëse Kont.", en: "This page is not for this account." },
  signIn: { lb: "Umellen", en: "Sign in" },
  loadError: { lb: "Lueden huet net geklappt.", en: "Could not load." },
  retry: { lb: "Nach eng Kéier", en: "Try again" },
  even: { lb: "Dir sidd quitt.", en: "You are even." },
  ahead: { lb: "{name} souz {min} Min. méi laang vir.", en: "{name} has had {min} more minutes in front." },
  newTrip: { lb: "Nei Faart", en: "New trip" },
  editTrip: { lb: "Faart änneren", en: "Edit trip" },
  wayBack: { lb: "Wee zréck", en: "Way back" },
  cancel: { lb: "Ofbriechen", en: "Cancel" },
  start: { lb: "Start", en: "Start" },
  stop: { lb: "Arrêt {n}", en: "Stop {n}" },
  dest: { lb: "Zil", en: "Destination" },
  home: { lb: "Doheem", en: "Home" },
  askGoogle: { lb: "Op Google Maps sichen", en: "Search Google Maps" },
  notFound: { lb: "Näischt fonnt. Probéier d'Strooss, oder looss den Numm stoen an tipp d'Minutten an.", en: "Nothing found. Try the street, or keep the name and type the minutes." },
  addStop: { lb: "+ Arrêt", en: "+ Stop" },
  remove: { lb: "Ewechhuelen", en: "Remove" },
  recent: { lb: "Viru kuerzem", en: "Recent" },
  minutes: { lb: "Minutten", en: "Minutes" },
  searching: { lb: "Sichen …", en: "Searching …" },
  noRoute: { lb: "Keng Streck fonnt. Tipp d'Minutten an.", en: "No route found. Type the minutes." },
  adult: { lb: "Erwuessene vir", en: "Adult in front" },
  inCar: { lb: "Am Auto", en: "In the car" },
  noCount: { lb: "Zielt net.", en: "Does not count." },
  frontSeat: { lb: "Vir", en: "Front seat" },
  whyEven: { lb: "Dir waart quitt.", en: "You were even." },
  whyBehind: { lb: "{name} huet {min} Min. gefeelt.", en: "{name} was {min} minutes behind." },
  thenEven: { lb: "Duerno sidd dir quitt.", en: "Afterwards you are even." },
  thenAhead: { lb: "Duerno läit {name} {min} Min. vir.", en: "Afterwards {name} is {min} minutes ahead." },
  nothing: { lb: "Op dëser Faart zielt näischt.", en: "Nothing counts on this trip." },
  changed: { lb: "Vun dir geännert.", en: "Changed by you." },
  suggestAgain: { lb: "Nees de Virschlag huelen", en: "Use the suggestion" },
  save: { lb: "Bestätegen a späicheren", en: "Confirm and save" },
  saving: { lb: "Späicheren …", en: "Saving …" },
  saved: { lb: "Gespäichert.", en: "Saved." },
  saveError: { lb: "Späicheren huet net geklappt. Probéier nach eng Kéier.", en: "Could not save. Please try again." },
  needMinutes: { lb: "Fëll d'Minutten aus (1 bis 1440).", en: "Fill in the minutes (1 to 1440)." },
  history: { lb: "Fréier Faarten", en: "Past trips" },
  noTrips: { lb: "Nach keng Faarten.", en: "No trips yet." },
  added: { lb: "Agedroen: {name}, {at}", en: "Added by {name}, {at}" },
  edited: { lb: "Geännert: {name}, {at}", en: "Changed by {name}, {at}" },
  edit: { lb: "Änneren", en: "Edit" },
  del: { lb: "Läschen", en: "Delete" },
  delAsk: { lb: "Faart läschen?", en: "Delete this trip?" },
  log: { lb: "All Ännerungen", en: "All changes" },
  log_add: { lb: "{name} huet bäigesat", en: "{name} added" },
  log_edit: { lb: "{name} huet geännert", en: "{name} changed" },
  log_delete: { lb: "{name} huet geläscht", en: "{name} deleted" },
  nobody: { lb: "keen", en: "nobody" },
  privacy: { lb: "Fir Plazen a Fuerzäit ze fannen, ginn d'Adressen u Google an OpenStreetMap geschéckt.", en: "To find places and driving times, addresses are sent to Google and OpenStreetMap." },
};
const tr = (key, vars) => window.SiteLang.t(TXT, key, vars);
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const when = (iso) => new Date(iso).toLocaleString(window.SiteLang.get() === "en" ? "en-GB" : "de-LU", { day: "numeric", month: "numeric", year: "2-digit", hour: "2-digit", minute: "2-digit" });

let sb = null;
let state = "loading";          // loading | out | no | ready | error
let people = [];                // [{user_id, seat, name}]
let trips = [];                 // oldest first, deleted included
let log = [];                   // newest first
let draft = emptyDraft();
let status = "";                // message under the save button (a TXT key)
let busy = false;

function emptyLeg() { return { min: "", a: true, b: true, adult: false, typed: false, routing: false, noRoute: false }; }
function emptyDraft() { return { id: null, places: [{ name: "" }, { name: "" }], legs: [emptyLeg()], fronts: [null] }; }

const nameOf = (seat) => people.find((p) => p.seat === seat)?.name ?? tr("nobody");
const homePlace = () => people.find((p) => p.home)?.home;
const nameByUser = (id) => people.find((p) => p.user_id === id)?.name ?? "?";
const live = () => trips.filter((t) => !t.deleted_at);
/* The trip being edited must not count towards the balance it is compared with. */
const others = () => live().filter((t) => t.id !== draft.id);

/* ---------- data ---------- */

async function load() {
  const [p, t, l] = await Promise.all([
    sb.from("front_seat_people").select("user_id,seat,name,home,places"),
    sb.from("front_seat_trips").select("*").order("created_at"),
    sb.from("front_seat_log").select("trip_id,action,by_user,at,legs").order("id", { ascending: false }).limit(100),
  ]);
  const error = p.error || t.error || l.error;
  if (error) throw error;
  people = p.data; trips = t.data; log = l.data;
}

let userId;   // token refreshes also fire onAuth: only reload when the account changed

async function boot() {
  try {
    sb = await auth.client();
    userId = auth.session()?.user?.id ?? null;
    if (!auth.session()) { state = "out"; people = []; trips = []; log = []; draft = emptyDraft(); }
    else {
      await load();
      state = people.length ? "ready" : "no";
    }
  } catch (error) {
    console.error("[vir] load", error);
    state = "error";
  }
  renderAll();
}

/* ---------- places and routes ---------- */

const plain = (text) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

async function photon(params, signal) {
  const response = await fetch(`${PHOTON}?limit=5&${params}`, { signal });
  if (!response.ok) throw new Error(`photon ${response.status}`);
  const { features = [] } = await response.json();
  return features.map(({ properties: p, geometry }) => {
    const street = [p.street, p.housenumber].filter(Boolean).join(" ");
    const name = [p.name || street, p.name && street, p.city || p.county, p.countrycode !== "LU" && p.country]
      .filter(Boolean).join(", ");
    return { name: name.slice(0, 200), lat: geometry.coordinates[1], lon: geometry.coordinates[0], words: plain(Object.values(p).join(" ")) };
  }).filter((place) => place.name);
}

/* Google Maps through our own function (it holds the key). It names the places; OpenStreetMap supplies the
 * coordinates for the address. A place without a match keeps its name, and the minutes are typed. */
async function googlePlaces(query, near, signal) {
  const { data, error } = await sb.functions.invoke("vir-places", { body: { q: query, lat: near.lat, lon: near.lon } });
  if (error) throw error;
  const places = await Promise.all((data?.places ?? []).map(async ({ name, address }) => {
    const q = `q=${encodeURIComponent(address)}&lat=${near.lat}&lon=${near.lon}`;
    const [hit] = await photon(q, signal).catch(() => []);
    return { name: `${name}, ${address}`.slice(0, 200), ...(hit ? { lat: hit.lat, lon: hit.lon } : {}) };
  }));
  if (signal.aborted) throw new DOMException("superseded", "AbortError");
  return { places, sources: data?.sources ?? [] };
}

/* Places containing every typed word come first, nearby before far: Photon otherwise fills the list with
 * loose matches. Only when none has them all, its nearby guesses are shown (typos). */
async function searchPlaces(query, near, signal) {
  const q = `q=${encodeURIComponent(query)}&lat=${near.lat}&lon=${near.lon}`;
  const bbox = `${near.lon - 1.5},${near.lat - 1},${near.lon + 1.5},${near.lat + 1}`;
  const words = plain(query).split(/\s+/);
  const complete = (places) => places.filter((place) => words.every((word) => place.words.includes(word)));
  const close = await photon(`${q}&bbox=${bbox}`, signal);
  let full = complete(close);
  if (!full.length) full = complete(await photon(q, signal));   // second request only when nearby has no real hit
  const unique = new Map((full.length ? full : close).map((place) => [place.name, place]));
  return { places: [...unique.values()].slice(0, 5).map(({ words: _, ...place }) => place), complete: full.length > 0 };
}

async function driveMinutes(from, to) {
  const response = await fetch(`${OSRM}${from.lon},${from.lat};${to.lon},${to.lat}?overview=false`);
  if (!response.ok) throw new Error(`osrm ${response.status}`);
  const seconds = (await response.json()).routes?.[0]?.duration;
  if (!Number.isFinite(seconds)) throw new Error("osrm: no route");
  return Math.max(1, Math.round(seconds / 60));
}

async function route(i) {
  const [from, to, leg] = [draft.places[i], draft.places[i + 1], draft.legs[i]];
  if (leg.typed || from.lat == null || to.lat == null) return;
  Object.assign(leg, { routing: true, noRoute: false });
  renderLegs();
  let min = "";
  try { min = await driveMinutes(from, to); } catch (error) { console.warn("[vir] route", error); }
  // the draft may have changed while we waited: only fill the leg if it still joins these two places
  if (draft.places[i] !== from || draft.places[i + 1] !== to || draft.legs[i] !== leg) return;
  leg.routing = false;
  if (!leg.typed) Object.assign(leg, { min, noRoute: min === "" });
  renderLegs();
}

/* A place changed: the minutes of the legs next to it are no longer true. */
function setPlace(i, place) {
  draft.places[i] = place;
  for (const k of [i - 1, i]) {
    if (!draft.legs[k]) continue;
    Object.assign(draft.legs[k], { min: "", typed: false, noRoute: false, routing: false });
    route(k);
  }
  status = "";
}

function recentPlaces() {
  const seen = new Map();
  for (const t of [...live()].reverse()) {
    for (const leg of t.legs) for (const place of [leg.from, leg.to]) if (!seen.has(place.name)) seen.set(place.name, place);
  }
  return [...seen.values()].slice(0, 6);
}

/* Places the map search does not know (people.places) and recent ones, matched by every typed word. */
function knownPlaces(query) {
  const words = plain(query).split(/\s+/);
  const all = [...people.flatMap((p) => p.places ?? []), ...recentPlaces()];
  const hits = all.filter((place) => words.every((word) => plain(place.name).includes(word)));
  return [...new Map(hits.map((place) => [place.name, place])).values()].slice(0, 3);
}

/* ---------- draft ---------- */

const draftLegs = () => draft.legs.map((leg, i) => ({
  from: draft.places[i], to: draft.places[i + 1], min: Number(leg.min) || 0, a: leg.a, b: leg.b, adult: leg.adult,
}));

/* Suggestion, with the seats the user set by hand on top. */
function plan() {
  const legs = draftLegs();
  const before = balance(others());
  const best = suggest(legs, before, lastFront(others()));
  const fronts = best.fronts.map((seat, i) => (counts(legs[i]) && draft.fronts[i]) || seat);
  const full = legs.map((leg, i) => ({ ...leg, front: fronts[i] }));
  return { legs: full, before, after: before + tripDelta(full), changed: full.some((l, i) => l.front !== best.fronts[i]) };
}

function draftFrom(legs, id = null) {
  return {
    id,
    places: [legs[0].from, ...legs.map((l) => l.to)],
    legs: legs.map((l) => ({ ...emptyLeg(), min: l.min, a: l.a, b: l.b, adult: l.adult, typed: true })),
    fronts: legs.map((l) => (id ? l.front : null)),
  };
}

async function save() {
  if (busy) return;
  const { legs } = plan();
  if (legs.some((l, i) => !Number.isInteger(l.min) || l.min > 1440 || (l.min < 1 && (counts(l) || draft.legs[i].min === "")))) {
    status = "needMinutes"; renderLegs(); return;
  }
  busy = true; status = "saving"; renderLegs();
  try {
    const table = sb.from("front_seat_trips");
    const { data, error } = draft.id
      ? await table.update({ legs }).eq("id", draft.id).select("id")
      : await table.insert({ legs }).select("id");
    if (error || !data?.length) throw error || new Error("nothing saved");
    draft = emptyDraft();
    status = "saved";
    await load().catch((e) => { console.error("[vir] reload", e); state = "error"; });
  } catch (error) {
    console.error("[vir] save", error);
    status = "saveError";
  }
  busy = false;
  renderAll();
}

async function remove(id) {
  if (!confirm(tr("delAsk"))) return;
  const { error } = await sb.from("front_seat_trips").update({ deleted_at: new Date().toISOString() }).eq("id", id);
  if (error) { console.error("[vir] delete", error); alert(tr("saveError")); }
  else if (draft.id === id) draft = emptyDraft();
  await boot();
}

/* ---------- render ---------- */

const balanceText = (value) => value === 0 ? tr("even") : tr("ahead", { name: nameOf(value > 0 ? "a" : "b"), min: Math.abs(value) });

function reason({ legs, before, after }) {
  if (!legs.some(counts)) return tr("nothing");
  const was = before === 0 ? tr("whyEven") : tr("whyBehind", { name: nameOf(before > 0 ? "b" : "a"), min: Math.abs(before) });
  const then = after === 0 ? tr("thenEven") : tr("thenAhead", { name: nameOf(after > 0 ? "a" : "b"), min: Math.abs(after) });
  return `${was} ${then}`;
}

function renderAll() {
  document.title = `${tr("title")} — ian.lu`;
  $("title").textContent = tr("title");
  $("back").textContent = tr("back");
  $("app").hidden = state !== "ready";
  const gate = $("gate");
  gate.hidden = state === "ready";
  if (state !== "ready") {
    const text = { loading: "…", out: tr("gateOut"), no: tr("gateNo"), error: tr("loadError") }[state];
    const button = state === "out" ? tr("signIn") : state === "error" ? tr("retry") : "";
    gate.innerHTML = `<p>${esc(text)}</p>${button ? `<button type="button" class="gt-btn" id="gateBtn">${esc(button)}</button>` : ""}`;
    if (button) $("gateBtn").onclick = state === "out" ? () => auth.openAuthModal() : () => boot();
    for (const id of ["balance", "form", "history"]) $(id).textContent = "";   // nothing private stays in the page
    return;
  }
  $("balance").innerHTML = `<p class="big">${esc(balanceText(balance(trips)))}</p>`;
  renderForm();
  renderHistory();
}

function renderForm() {
  const last = live().at(-1);
  const n = draft.places.length;
  const label = (i) => i === 0 ? tr("start") : i === n - 1 ? tr("dest") : tr("stop", { n: i });
  $("form").innerHTML = `
    <div class="row">
      <h2>${esc(tr(draft.id ? "editTrip" : "newTrip"))}</h2>
      <span style="flex:1"></span>
      ${draft.id ? `<button type="button" class="chip" id="cancel">${esc(tr("cancel"))}</button>`
    : last ? `<button type="button" class="chip" id="wayBack">↩ ${esc(tr("wayBack"))}</button>` : ""}
    </div>
    ${draft.places.map((place, i) => `
      <div class="place">
        <div class="row">
          <input class="gt-input" data-place="${i}" value="${esc(place.name)}" placeholder="${esc(label(i))}" aria-label="${esc(label(i))}" maxlength="200" autocomplete="off">
          ${homePlace() && !place.name ? `<button type="button" class="chip" data-home="${i}">⌂ ${esc(tr("home"))}</button>` : ""}
          ${n > 2 ? `<button type="button" class="icon" data-remove="${i}" aria-label="${esc(tr("remove"))}: ${esc(label(i))}">×</button>` : ""}
        </div>
        <div class="sugg" data-sugg="${i}"></div>
      </div>`).join("")}
    ${draft.legs.length < MAX_LEGS ? `<div class="row"><button type="button" class="chip" id="addStop">${esc(tr("addStop"))}</button></div>` : ""}
    <div id="legs" style="display:contents"></div>`;
  if ($("cancel")) $("cancel").onclick = () => { draft = emptyDraft(); status = ""; renderForm(); };
  if ($("wayBack")) $("wayBack").onclick = () => { draft = draftFrom(reversed(last.legs)); status = ""; renderForm(); };
  if ($("addStop")) $("addStop").onclick = () => {
    // the new stop goes before the destination
    draft.places.splice(n - 1, 0, { name: "" });
    draft.legs.splice(n - 1, 0, { ...draft.legs[n - 2], min: "", typed: false, routing: false, noRoute: false });
    draft.legs[n - 2] = { ...draft.legs[n - 2], min: "", typed: false, routing: false, noRoute: false };
    draft.fronts = draft.legs.map(() => null);
    renderForm();
    document.querySelector(`[data-place="${n - 1}"]`).focus();
  };
  $("form").querySelectorAll("[data-remove]").forEach((button) => {
    button.onclick = () => {
      const i = Number(button.dataset.remove);
      draft.places.splice(i, 1);
      draft.legs.splice(Math.min(i, draft.legs.length - 1), 1);
      draft.fronts = draft.legs.map(() => null);
      if (i > 0 && i < draft.places.length) setPlace(i, draft.places[i]);   // two legs became one
      renderForm();
    };
  });
  $("form").querySelectorAll("[data-home]").forEach((button) => {
    button.onclick = () => { setPlace(Number(button.dataset.home), { ...homePlace() }); renderForm(); };
  });
  $("form").querySelectorAll("[data-place]").forEach(wirePlace);
  renderLegs();
}

function wirePlace(input) {
  const i = Number(input.dataset.place);
  const box = $("form").querySelector(`[data-sugg="${i}"]`);
  let timer = null;
  let abort = null;
  const offer = (places, heading) => {
    box.innerHTML = places.length ? `${heading ? `<span class="small">${esc(heading)}</span>` : ""}${places.map((p, k) => `<button type="button" class="opt" data-k="${k}">${esc(p.name)}</button>`).join("")}` : "";
    box.querySelectorAll("[data-k]").forEach((button) => {
      button.onpointerdown = (event) => event.preventDefault();   // keep focus until the click lands
      button.onclick = () => {
        const place = places[Number(button.dataset.k)];
        input.value = place.name;
        box.textContent = "";
        setPlace(i, { ...place });
        renderLegs();
      };
    });
  };
  const showRecent = () => { if (!input.value.trim()) offer(recentPlaces(), tr("recent")); };
  input.onfocus = showRecent;
  input.onblur = () => setTimeout(() => { if (!box.contains(document.activeElement)) box.textContent = ""; }, 150);
  input.oninput = () => {
    // typed text is a place without coordinates until a suggestion is picked
    setPlace(i, { name: input.value.trim() });
    renderLegs();
    clearTimeout(timer);
    abort?.abort();
    const query = input.value.trim();
    if (query.length < 3) { box.textContent = ""; showRecent(); return; }
    const known = knownPlaces(query);
    offer(known);
    timer = setTimeout(async () => {
      abort = new AbortController();
      const { signal } = abort;
      const near = draft.places.find((p) => p.lat != null) || recentPlaces().find((p) => p.lat != null) || LUXEMBOURG;
      const note = (key) => box.insertAdjacentHTML("beforeend", `<span class="small" role="status">${esc(tr(key))}</span>`);
      const merged = (...lists) => [...new Map(lists.flat().map((p) => [p.name, p])).values()];
      let osm = { places: [], complete: false };
      try { osm = await searchPlaces(query, near, signal); }
      catch (error) { if (error.name === "AbortError") return; console.warn("[vir] search", error); }
      if (signal.aborted) return;
      const askGoogle = async () => {
        offer(merged(known, osm.places));
        note("searching");
        try {
          const found = await googlePlaces(query, near, signal);
          const places = merged(known, found.places, osm.places);
          offer(places);
          if (found.places.length) {
            box.insertAdjacentHTML("beforeend", found.sources.map((s) => `<a class="small" href="${esc(s.uri)}" target="_blank" rel="noopener" translate="no">${esc(s.title || "Google Maps")}</a>`).join(""));
          }
          if (!places.length) note("notFound");
        } catch (error) {
          if (error.name === "AbortError") return;
          console.warn("[vir] google maps", error);
          offer(merged(known, osm.places));
          note("notFound");
        }
      };
      // Google only when OpenStreetMap has no real hit, or on request: it is slower and has a monthly quota
      if (!osm.complete && !known.length) { await askGoogle(); return; }
      offer(merged(known, osm.places));
      box.insertAdjacentHTML("beforeend", `<button type="button" class="chip" data-google>${esc(tr("askGoogle"))}</button>`);
      const button = box.querySelector("[data-google]");
      button.onpointerdown = (event) => event.preventDefault();
      button.onclick = askGoogle;
    }, 600);
  };
}

function renderLegs() {
  const host = $("legs");
  if (!host) return;
  const focused = document.activeElement?.dataset?.min;
  const p = plan();
  const seats = people.map((x) => x.seat).sort();
  const named = draft.places.every((x) => x.name.trim());
  const ready = named && draft.legs.every((l) => l.min !== "");
  const short = (place) => place.name.split(",")[0] || "…";
  host.innerHTML = `
    ${p.legs.map((leg, i) => !(leg.from.name.trim() && leg.to.name.trim()) ? "" : `
      <div class="leg">
        <div class="route">${esc(short(leg.from))} → ${esc(short(leg.to))}</div>
        <div class="row">
          <label class="row"><input class="gt-input min" data-min="${i}" type="number" inputmode="numeric" min="0" max="1440" value="${esc(draft.legs[i].min)}" aria-label="${esc(tr("minutes"))}"> <span>${esc(tr("minutes"))}</span></label>
          <span class="small" role="status">${draft.legs[i].routing ? esc(tr("searching")) : draft.legs[i].noRoute ? esc(tr("noRoute")) : ""}</span>
        </div>
        <div class="row" role="group" aria-label="${esc(tr("inCar"))}">
          ${seats.map((s) => `<button type="button" class="chip" data-leg="${i}" data-flag="${s}" aria-pressed="${leg[s]}">${esc(nameOf(s))}</button>`).join("")}
          <button type="button" class="chip" data-leg="${i}" data-flag="adult" aria-pressed="${leg.adult}">${esc(tr("adult"))}</button>
        </div>
        ${counts(leg) ? `
          <div class="small">${esc(tr("frontSeat"))}</div>
          <div class="seats" role="group" aria-label="${esc(tr("frontSeat"))}">
            ${seats.map((s) => `<button type="button" data-leg="${i}" data-front="${s}" aria-pressed="${ready && leg.front === s}">${esc(nameOf(s))}</button>`).join("")}
          </div>` : `<div class="small">${esc(tr("noCount"))}</div>`}
      </div>`).join("")}
    ${ready ? `<p>${esc(reason(p))}</p>` : ""}
    ${p.changed ? `<div class="row"><span class="small">${esc(tr("changed"))}</span> <button type="button" class="chip" id="resug">${esc(tr("suggestAgain"))}</button></div>` : ""}
    ${named ? `<button type="button" class="gt-btn" id="save" ${busy ? "disabled" : ""}>${esc(tr("save"))}</button>` : ""}
    <p class="${status === "saved" || status === "saving" ? "small" : "err"}" role="status">${status ? esc(tr(status)) : ""}</p>
    <p class="small">${esc(tr("privacy"))}</p>`;
  host.querySelectorAll("[data-min]").forEach((input) => {
    input.onchange = () => {
      const leg = draft.legs[Number(input.dataset.min)];
      Object.assign(leg, { min: input.value === "" ? "" : Math.round(Number(input.value)), typed: input.value !== "", noRoute: false });
      status = "";
      // let a tap on a button below land before the list is rebuilt
      setTimeout(renderLegs, 200);
    };
  });
  host.querySelectorAll("[data-flag]").forEach((button) => {
    button.onclick = () => {
      const leg = draft.legs[Number(button.dataset.leg)];
      leg[button.dataset.flag] = !leg[button.dataset.flag];
      status = "";
      renderLegs();
    };
  });
  host.querySelectorAll("[data-front]").forEach((button) => {
    button.onclick = () => {
      // fix the other legs as shown, so one tap changes one seat only
      draft.fronts = plan().legs.map((l) => l.front);
      draft.fronts[Number(button.dataset.leg)] = button.dataset.front;
      renderLegs();
    };
  });
  if ($("resug")) $("resug").onclick = () => { draft.fronts = draft.legs.map(() => null); renderLegs(); };
  if ($("save")) $("save").onclick = save;
  if (focused !== undefined) host.querySelector(`[data-min="${focused}"]`)?.focus();
}

function renderHistory() {
  const frontText = (leg) => counts(leg) ? `${tr("frontSeat")}: ${nameOf(leg.front)}` : tr("noCount");
  const routeText = (legs) => [legs[0].from, ...legs.map((l) => l.to)].map((x) => x.name.split(",")[0]).join(" → ");
  $("history").innerHTML = `
    <h2>${esc(tr("history"))}</h2>
    ${live().length ? [...live()].reverse().map((t) => `
      <article class="trip">
        ${t.legs.map((leg) => `<div><b>${esc(routeText([leg]))}</b><br><span class="small">${esc(leg.min)} min · ${esc(frontText(leg))}</span></div>`).join("")}
        <div class="small">${esc(tr("added", { name: nameByUser(t.created_by), at: when(t.created_at) }))}
          ${t.updated_at ? `<br>${esc(tr("edited", { name: nameByUser(t.updated_by), at: when(t.updated_at) }))}` : ""}</div>
        <div class="row">
          <button type="button" class="chip" data-edit="${esc(t.id)}">${esc(tr("edit"))}</button>
          <button type="button" class="chip" data-del="${esc(t.id)}">${esc(tr("del"))}</button>
        </div>
      </article>`).join("") : `<p class="small">${esc(tr("noTrips"))}</p>`}
    ${log.length ? `<details><summary>${esc(tr("log"))}</summary>
      ${log.map((e) => `<div class="trip small">${esc(tr(`log_${e.action}`, { name: nameByUser(e.by_user) }))}, ${esc(when(e.at))}<br>
        ${e.legs.map((leg) => esc(`${routeText([leg])}, ${leg.min} min, ${frontText(leg)}`)).join("<br>")}</div>`).join("")}
    </details>` : ""}`;
  $("history").querySelectorAll("[data-edit]").forEach((button) => {
    button.onclick = () => {
      const t = trips.find((x) => x.id === button.dataset.edit);
      draft = draftFrom(t.legs, t.id);
      status = "";
      renderForm();
      $("form").scrollIntoView({ block: "start" });
    };
  });
  $("history").querySelectorAll("[data-del]").forEach((button) => { button.onclick = () => remove(button.dataset.del); });
}

/* The other phone may have added a trip: refresh when this one comes back to the page. */
document.addEventListener("visibilitychange", async () => {
  if (document.visibilityState !== "visible" || state !== "ready" || busy) return;
  try { await load(); } catch (error) { console.warn("[vir] refresh", error); return; }
  $("balance").innerHTML = `<p class="big">${esc(balanceText(balance(trips)))}</p>`;
  renderLegs();
  renderHistory();
});

window.SiteLang.onChange(renderAll);
auth.onAuth(() => {
  if ((auth.session()?.user?.id ?? null) === userId) return;
  draft = emptyDraft();
  boot();
});
boot();
