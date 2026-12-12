/* Hotel Atlas (ian.lu/hotels/). Plain script. Only the map loads Leaflet and geo.<v>.json.
 * Data: /hotels/data/index.<v>.json (one line per hotel: what the list and the filters need) and, when a card opens,
 * /hotels/data/<chunk>.<v>.json (the detail of one region). Written by scripts/hotels/export.py.
 * UI texts: Luxembourgish + English (SiteLang). The hotel texts are English and carry lang="en". */
(function () {
  "use strict";

  var TXT = {
    lead: { lb: "Hotellen op der ganzer Welt, gepréift op Iessen, Gréisst, Lag a Bewäertungen.", en: "Hotels worldwide, checked for food, size, location and guest ratings." },
    how: {
      lb: "Passt: e zerwéiert Owesiessen mat Auswiel, gutt Bewäertungen, roueg, modern oder gutt gefleegt. Grenzfall: passt bis op ee Punkt, deen op der Fiche steet. Hotellen an der Stad: roueg, zentral, super Moiesiessen.",
      en: "Fit: a served dinner with choices, strong reviews, calm, modern or well kept. Borderline: fits except for one point, named on the card. City hotels: quiet, central, great breakfast."
    },
    stats: { lb: "{n} Hotellen · {c} Länner · {f} passen", en: "{n} hotels · {c} countries · {f} fit" },
    search: { lb: "Hotel, Stad, Land…", en: "Hotel, city, country…" },
    filters: { lb: "Filter", en: "Filters" },
    region: { lb: "Regioun", en: "Region" }, country: { lb: "Land", en: "Country" }, status: { lb: "Status", en: "Fit" },
    size: { lb: "Gréisst", en: "Size" }, type: { lb: "Typ", en: "Type" }, sort: { lb: "Zortéieren", en: "Sort by" },
    allRegions: { lb: "All Regiounen", en: "All regions" }, allCountries: { lb: "All Länner", en: "All countries" },
    allStatus: { lb: "Passt + Grenzfall", en: "Fit + borderline" }, onlyFit: { lb: "Nëmmen: passt", en: "Fit only" }, onlyBorder: { lb: "Nëmmen: Grenzfall", en: "Borderline only" },
    anySize: { lb: "Egal", en: "Any size" }, s60: { lb: "Bis 60 Zëmmeren", en: "Up to 60 rooms" }, s150: { lb: "Bis 150 Zëmmeren", en: "Up to 150 rooms" },
    s300: { lb: "Bis 300 Zëmmeren", en: "Up to 300 rooms" }, s301: { lb: "Méi wéi 300 Zëmmeren", en: "Over 300 rooms" },
    typeAll: { lb: "Fräizäit + Stad", en: "Leisure + city" }, typeLeisure: { lb: "Nëmme Fräizäit", en: "Leisure only" }, typeCity: { lb: "Nëmme Stad", en: "City only" },
    sortMatch: { lb: "Beschte Match", en: "Best match" }, sortTa: { lb: "TripAdvisor", en: "TripAdvisor score" }, sortFood: { lb: "Iessen", en: "Food score" },
    sortName: { lb: "Numm (A–Z)", en: "Name (A–Z)" }, sortRooms: { lb: "Wéinegst Zëmmeren", en: "Fewest rooms" },
    chipDinner: { lb: "Zerwéiert Owesiessen", en: "Served dinner" }, chipHb: { lb: "Hallefpensioun-Menü", en: "Half-board menu" },
    chipPadel: { lb: "Padel", en: "Padel" }, chipTennis: { lb: "Tennis", en: "Tennis" }, chipForbes: { lb: "Forbes", en: "Forbes" },
    count: { lb: "{n} vun {t} Hotellen", en: "{n} of {t} hotels" }, reset: { lb: "Zerécksetzen", en: "Reset" },
    view: { lb: "Usiicht", en: "View" }, list: { lb: "Lëscht", en: "List" }, map: { lb: "Kaart", en: "Map" },
    mapLabel: { lb: "Kaart mat den Hotellen", en: "Hotel map" },
    mapCount: { lb: "{n} op der Kaart · {m} ouni Positioun", en: "{n} on the map · {m} without a position" },
    mapError: { lb: "D'Kaart konnt net geluede ginn.", en: "The map could not be loaded." },
    zoomIn: { lb: "Vergréisseren", en: "Zoom in" }, zoomOut: { lb: "Verklengeren", en: "Zoom out" },
    close: { lb: "Zoumaachen", en: "Close" },
    more: { lb: "Méi weisen ({n})", en: "Show more ({n})" },
    empty: { lb: "Keen Hotel fonnt. Probéier manner Filteren.", en: "No hotel found. Try fewer filters." },
    error: { lb: "D'Hotellen konnten net gelueden ginn. Probéier et méi spéit nach eng Kéier.", en: "The hotels could not be loaded. Please try again later." },
    loading: { lb: "Lued…", en: "Loading…" }, detailError: { lb: "D'Detailer sinn net ukomm.", en: "The details did not arrive." }, retry: { lb: "Nach eng Kéier", en: "Try again" },
    fit: { lb: "Passt", en: "Fit" }, border: { lb: "Grenzfall", en: "Borderline" },
    rooms: { lb: "{n} Zëmmeren", en: "{n} rooms" }, ownBeach: { lb: "Eegene Strand", en: "Own beach" }, city: { lb: "Stad", en: "City" },
    adultsOnly: { lb: "Nëmme fir Erwuessener", en: "Adults only" }, dinner: { lb: "Zerwéiert Owesiessen", en: "Served dinner" },
    hbMenu: { lb: "Hallefpensioun-Menü", en: "Half-board menu" }, padel: { lb: "Padel", en: "Padel" }, tennis: { lb: "Tennis", en: "Tennis" },
    food: { lb: "Iessen", en: "Food" }, foodLabel: { lb: "Iessen {n} vu 5", en: "Food {n} of 5" },
    why: { lb: "Firwat", en: "Why" }, note: { lb: "Notiz", en: "Note" }, dinnerH: { lb: "Owesiessen", en: "Dinner" }, foodH: { lb: "Iessen", en: "Food" },
    carte: { lb: "À la carte", en: "À la carte" }, review: { lb: "Bewäertung (Auszuch)", en: "Review excerpt" },
    facts: { lb: "Hotel", en: "Hotel" }, like: { lb: "Gelueft", en: "Guests like" }, bad: { lb: "Kritiséiert", en: "Guests mention" },
    scores: { lb: "Bewäertungen", en: "Ratings" }, sources: { lb: "Quellen", en: "Sources" }, checked: { lb: "Gepréift", en: "Checked" },
    fRooms: { lb: "Zëmmeren", en: "Rooms" }, fOpened: { lb: "Opgemaach", en: "Opened" }, fReno: { lb: "Renovéiert", en: "Renovated" }, fStyle: { lb: "Stil", en: "Style" },
    fBeach: { lb: "Strand", en: "Beach" }, fSea: { lb: "Bléck op d'Mier", en: "Sea view" }, fSports: { lb: "Sport", en: "Sport" }, fArea: { lb: "Lag", en: "Area" },
    fBreakfast: { lb: "Moiesiessen", en: "Breakfast" }, fAdults: { lb: "Nëmmen Erwuessener", en: "Adults only" }, fSeason: { lb: "Saison", en: "Season" },
    fPrice: { lb: "Präis", en: "Price" }, fExtras: { lb: "Extraen", en: "Extras" }, fRestaurants: { lb: "Restauranten", en: "Restaurants" }, fMichelin: { lb: "Michelin", en: "Michelin" },
    fVia: { lb: "Format vum Owesiessen", en: "Dinner plan" },
    note1: {
      lb: "Infoen aus ëffentleche Quellen, si kéinten net méi aktuell sinn: kuckt ëmmer beim Hotel no. D'Bewäertunge gehéieren TripAdvisor, Booking.com an den anere Plattformen; de Link féiert dohin. D'Hotel-Texter sinn op Englesch.",
      en: "Information from public sources; it may be out of date, so always check with the hotel. Ratings belong to TripAdvisor, Booking.com and the other platforms, and each link goes to the listing. Hotel texts are in English."
    },
    sea: { all: { lb: "all Zëmmeren", en: "all rooms" }, most: { lb: "déi meescht", en: "most rooms" }, some: { lb: "e puer", en: "some rooms" }, none: { lb: "keen", en: "none" } }
  };
  var REGIONS = {
    "Europe": { lb: "Europa", en: "Europe" }, "Alps": { lb: "Alpen", en: "Alps" }, "Indian Ocean": { lb: "Indeschen Ozean", en: "Indian Ocean" },
    "Caribbean": { lb: "Karibik", en: "Caribbean" }, "Asia": { lb: "Asien", en: "Asia" }, "Americas": { lb: "Amerika", en: "Americas" },
    "Africa": { lb: "Afrika", en: "Africa" }, "Middle East": { lb: "Mëttleren Osten", en: "Middle East" }, "Oceania": { lb: "Ozeanien", en: "Oceania" }
  };
  /* Country names in Luxembourgish (CLDR lb, checked on spellchecker.lu). The data keeps the English name as the key. */
  var COUNTRY_LB = {
    "Albania": "Albanien", "Antigua and Barbuda": "Antigua a Barbuda", "Argentina": "Argentinien", "Australia": "Australien", "Austria": "Éisträich",
    "Belgium": "Belsch", "Botswana": "Botsuana", "Brazil": "Brasilien", "British Virgin Islands": "Brittesch Joffereninselen", "Bulgaria": "Bulgarien",
    "Cambodia": "Kambodscha", "Canada": "Kanada", "Cape Verde": "Kap Verde", "Cayman Islands": "Kaimaninselen", "Croatia": "Kroatien",
    "Czech Republic": "Tschechien", "Denmark": "Dänemark", "Dominican Republic": "Dominikanesch Republik", "Egypt": "Ägypten", "Fiji": "Fidschi",
    "Finland": "Finnland", "France": "Frankräich", "French Polynesia": "Franséisch-Polynesien", "Germany": "Däitschland", "Greece": "Griicheland",
    "Hungary": "Ungarn", "Indonesia": "Indonesien", "Ireland": "Irland", "Italy": "Italien", "Jamaica": "Jamaika", "Kenya": "Kenia",
    "Maldives": "Malediven", "Mexico": "Mexiko", "Morocco": "Marokko", "Netherlands": "Holland", "New Zealand": "Neiséiland", "Norway": "Norwegen",
    "Philippines": "Philippinnen", "Poland": "Polen", "Qatar": "Katar", "Rwanda": "Ruanda", "Saint Barthélemy": "Saint-Barthélemy",
    "Saint Kitts and Nevis": "St. Kitts an Nevis", "Saint Lucia": "St. Lucia", "Saint Martin": "Saint-Martin",
    "Saint Vincent and the Grenadines": "St. Vincent an d’Grenadinnen", "Saudi Arabia": "Saudi-Arabien", "Seychelles": "Seychellen",
    "Singapore": "Singapur", "South Africa": "Südafrika", "South Korea": "Südkorea", "Spain": "Spuenien", "Sweden": "Schweden",
    "Switzerland": "Schwäiz", "Tanzania": "Tansania", "Tunisia": "Tunesien", "Turkey": "Tierkei", "Turks and Caicos Islands": "Turks- a Caicosinselen",
    "United Arab Emirates": "Vereenegt Arabesch Emirater", "United Kingdom": "Groussbritannien", "United States": "Vereenegt Staaten"
  };
  var SORTS = ["match", "ta", "food", "name", "rooms"];
  var CHIPS = [["d", "chipDinner", "sd"], ["h", "chipHb", "hb"], ["p", "chipPadel", "pd"], ["n", "chipTennis", "tn"], ["fb", "chipForbes", "fb"]];
  var PAGE = 30;

  var lang = function () { return window.SiteLang && SiteLang.get() === "en" ? "en" : "lb"; };
  var t = function (key, vars) {
    var entry = TXT[key] || {};
    var s = entry[lang()] || entry.lb || key;
    return vars ? s.replace(/\{(\w+)\}/g, function (_, k) { return vars[k] == null ? "" : vars[k]; }) : s;
  };
  var countryName = function (k) { return (lang() === "lb" && COUNTRY_LB[k]) || k; };
  var $ = function (id) { return document.getElementById(id); };
  var esc = function (s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); };
  var num = function (n) { return new Intl.NumberFormat(lang() === "en" ? "en-GB" : "de-LU").format(n); };
  var safeUrl = function (u) { return typeof u === "string" && /^https?:\/\//.test(u) ? u : ""; };

  var meta = document.querySelector('meta[name="hotels-data"]');
  var VERSION = meta ? meta.content : "";
  var state = { hotels: [], chunks: [], geo: "", map: false, q: "", region: "", country: "", status: "", size: "", type: "", sort: "match", flags: {}, limit: PAGE, open: "" };
  var shown = [];
  var chunkCache = {};

  function readUrl() {
    var p = new URLSearchParams(location.search);
    state.map = p.get("view") === "map";
    state.q = p.get("q") || "";
    state.region = p.get("r") || "";
    state.country = p.get("c") || "";
    state.status = ["f", "b"].indexOf(p.get("s")) >= 0 ? p.get("s") : "";
    state.size = ["60", "150", "300", "301"].indexOf(p.get("z")) >= 0 ? p.get("z") : "";
    state.type = ["l", "c"].indexOf(p.get("t")) >= 0 ? p.get("t") : "";
    state.sort = SORTS.indexOf(p.get("o")) >= 0 ? p.get("o") : "match";
    CHIPS.forEach(function (c) { state.flags[c[0]] = p.get(c[0]) === "1"; });
    state.open = state.map ? "" : decodeURIComponent((location.hash || "").replace(/^#h-?/, ""));
  }
  function writeUrl() {
    var p = new URLSearchParams();
    if (state.map) p.set("view", "map");
    if (state.q) p.set("q", state.q);
    if (state.region) p.set("r", state.region);
    if (state.country) p.set("c", state.country);
    if (state.status) p.set("s", state.status);
    if (state.size) p.set("z", state.size);
    if (state.type) p.set("t", state.type);
    if (state.sort !== "match") p.set("o", state.sort);
    CHIPS.forEach(function (c) { if (state.flags[c[0]]) p.set(c[0], "1"); });
    var qs = p.toString();
    var hash = state.open ? "#h-" + encodeURIComponent(state.open) : "";
    try { history.replaceState(null, "", location.pathname + (qs ? "?" + qs : "") + hash); } catch (e) { /* sandboxed frame */ }
  }

  /* ---------- filtering ---------- */
  function matches(h, skip) {
    if (skip !== "region" && state.region && h.r !== state.region) return false;
    if (skip !== "country" && state.country && h.k !== state.country) return false;
    if (state.status === "f" && !h.f) return false;
    if (state.status === "b" && h.f) return false;
    if (state.size) {
      var z = +state.size;
      if (!h.m) return false;
      if (z === 301 ? h.m <= 300 : h.m > z) return false;
    }
    if (state.type === "l" && h.cy) return false;
    if (state.type === "c" && !h.cy) return false;
    for (var i = 0; i < CHIPS.length; i++) if (state.flags[CHIPS[i][0]] && !h[CHIPS[i][2]]) return false;
    if (state.q) {
      var hay = (h.n + " " + h.p + " " + h.k + " " + (COUNTRY_LB[h.k] || "") + " " + h.r + " " + (REGIONS[h.r] ? REGIONS[h.r].lb : "")).toLowerCase();
      var words = state.q.toLowerCase().split(/\s+/).filter(Boolean);
      for (var j = 0; j < words.length; j++) if (hay.indexOf(words[j]) < 0) return false;
    }
    return true;
  }
  var cmp = {
    match: function (a, b) { return (b.f - a.f) || ((b.fs || 0) - (a.fs || 0)) || (taOf(b) - taOf(a)) || a.n.localeCompare(b.n); },
    ta: function (a, b) { return (taOf(b) - taOf(a)) || (((b.ta || [])[1] || 0) - ((a.ta || [])[1] || 0)) || a.n.localeCompare(b.n); },
    food: function (a, b) { return ((b.fs || 0) - (a.fs || 0)) || (taOf(b) - taOf(a)) || a.n.localeCompare(b.n); },
    name: function (a, b) { return a.n.localeCompare(b.n); },
    rooms: function (a, b) { return ((a.m || 1e9) - (b.m || 1e9)) || a.n.localeCompare(b.n); }
  };
  function taOf(h) { return h.ta ? h.ta[0] : (h.bk ? h.bk[0] / 2 : 0); }

  /* ---------- rendering ---------- */
  function foodBars(score) {
    var n = Math.round(score), out = "";
    for (var i = 1; i <= 5; i++) out += '<i class="' + (i <= n ? "on" : "") + '"></i>';
    return '<span class="hx-food" role="img" aria-label="' + esc(t("foodLabel", { n: n })) + '">' + out + "</span>";
  }
  function rowHtml(h) {
    var tags = [];
    if (h.m) tags.push(["", t("rooms", { n: h.m })]);
    if (h.cy) tags.push(["", t("city")]); else if (h.bt === "own") tags.push(["on", t("ownBeach")]);
    if (h.sd) tags.push(["on", h.hb ? t("hbMenu") : t("dinner")]);
    if (h.pd) tags.push(["on", t("padel")]);
    if (h.tn) tags.push(["on", t("tennis")]);
    if (h.fb) tags.push(["", "Forbes " + h.fb + "★"]);
    if (h.ao) tags.push(["", t("adultsOnly")]);
    var scores = [];
    if (h.ta) scores.push("TripAdvisor <b>" + h.ta[0].toFixed(1) + "</b>");
    if (h.bk) scores.push("Booking.com <b>" + h.bk[0].toFixed(1) + "</b>");
    if (h.fs) scores.push(esc(t("food")) + foodBars(h.fs));
    var place = [h.p, countryName(h.k)].filter(Boolean).join(", ");
    var action = state.map ? '<span class="hx-close">' + esc(t("close")) + ' ×</span>' : '<span class="hx-chev" aria-hidden="true"></span>';
    return '<article class="hx-row" id="h-' + esc(h.i) + '" data-id="' + esc(h.i) + '">' +
      '<button type="button" class="hx-head" aria-expanded="false" aria-controls="d-' + esc(h.i) + '">' +
      '<span><span class="hx-name" lang="en">' + esc(h.n) + '</span><span class="hx-place">' + esc(place) + "</span></span>" +
      '<span class="hx-side"><span class="gt-tag ' + (h.f ? "green" : "") + '">' + esc(h.f ? t("fit") : t("border")) + '</span>' + action + '</span>' +
      (scores.length ? '<span class="hx-scores">' + scores.map(function (s) { return "<span>" + s + "</span>"; }).join("") + "</span>" : "") +
      '<span class="hx-tags">' + tags.map(function (g) { return '<span class="gt-tag ' + g[0] + '">' + esc(g[1]) + "</span>"; }).join("") + "</span>" +
      '</button><div class="hx-detail" id="d-' + esc(h.i) + '" lang="en" hidden></div></article>';
  }

  function renderList() {
    var list = $("hxList");
    var openId = state.open;
    if (openId) {
      var at = shown.findIndex(function (h) { return h.i === openId; });
      if (at >= state.limit) state.limit = at + 1;
    }
    var slice = shown.slice(0, state.limit);
    list.innerHTML = slice.map(rowHtml).join("");
    updateMore();
    if (openId && slice.some(function (h) { return h.i === openId; })) openCard(openId, false);
  }

  function render(relabel) {
    shown = state.hotels.filter(function (h) { return matches(h); }).sort(cmp[state.sort]);
    $("hxCount").textContent = t("count", { n: num(shown.length), t: num(state.hotels.length) });
    $("hxEmpty").hidden = shown.length > 0;
    $("hxEmpty").textContent = t("empty");
    var filtering = !!(state.q || state.region || state.country || state.status || state.size || state.type || CHIPS.some(function (c) { return state.flags[c[0]]; }));
    $("hxReset").hidden = !filtering;
    var active = [state.region, state.country, state.status, state.size, state.type].filter(Boolean).length + CHIPS.filter(function (c) { return state.flags[c[0]]; }).length;
    $("hxToggle").textContent = t("filters") + (active ? " (" + active + ")" : "");
    syncSelects();
    $("hxListView").setAttribute("aria-pressed", String(!state.map));
    $("hxMapView").setAttribute("aria-pressed", String(state.map));
    $("hxMapBox").hidden = !state.map;
    $("hxList").hidden = $("hxMoreBox").hidden = state.map;
    if (state.map) renderMap(relabel);
    else renderList();
  }

  function updateMore() {
    var more = $("hxMore");
    more.hidden = shown.length <= state.limit;
    more.textContent = t("more", { n: num(Math.max(0, shown.length - state.limit)) });
  }

  function optionList(items, current) {
    return items.map(function (o) { return '<option value="' + esc(o[0]) + '"' + (o[0] === current ? " selected" : "") + ">" + esc(o[1]) + "</option>"; }).join("");
  }
  function syncSelects() {
    var regionCounts = {}, countryCounts = {};
    state.hotels.forEach(function (h) {
      if (matches(h, "region")) regionCounts[h.r] = (regionCounts[h.r] || 0) + 1;
      if (matches(h, "country")) countryCounts[h.k] = (countryCounts[h.k] || 0) + 1;
    });
    var regions = Object.keys(REGIONS).filter(function (r) { return regionCounts[r] || r === state.region; });
    $("hxRegion").innerHTML = optionList([["", t("allRegions")]].concat(regions.map(function (r) { return [r, REGIONS[r][lang()] + " (" + (regionCounts[r] || 0) + ")"]; })), state.region);
    var countries = Object.keys(countryCounts).sort(function (a, b) { return countryName(a).localeCompare(countryName(b), lang()); });
    $("hxCountry").innerHTML = optionList([["", t("allCountries")]].concat(countries.map(function (c) { return [c, countryName(c) + " (" + countryCounts[c] + ")"]; })), state.country);
  }
  function fillStatic() {
    document.documentElement.lang = lang();
    $("hxLead").textContent = t("lead");
    $("hxHow").textContent = t("how");
    $("hxQ").placeholder = t("search");
    $("hxQ").setAttribute("aria-label", t("search"));
    [["Region", "region"], ["Country", "country"], ["Status", "status"], ["Size", "size"], ["Type", "type"], ["Sort", "sort"]].forEach(function (p) { $("hxLbl" + p[0]).textContent = t(p[1]); });
    $("hxStatus").innerHTML = optionList([["", t("allStatus")], ["f", t("onlyFit")], ["b", t("onlyBorder")]], state.status);
    $("hxSize").innerHTML = optionList([["", t("anySize")], ["60", t("s60")], ["150", t("s150")], ["300", t("s300")], ["301", t("s301")]], state.size);
    $("hxType").innerHTML = optionList([["", t("typeAll")], ["l", t("typeLeisure")], ["c", t("typeCity")]], state.type);
    $("hxSort").innerHTML = optionList([["match", t("sortMatch")], ["ta", t("sortTa")], ["food", t("sortFood")], ["name", t("sortName")], ["rooms", t("sortRooms")]], state.sort);
    $("hxChips").innerHTML = CHIPS.map(function (c) { return '<button type="button" class="hx-chip" data-k="' + c[0] + '" aria-pressed="' + !!state.flags[c[0]] + '">' + esc(t(c[1])) + "</button>"; }).join("");
    $("hxReset").textContent = t("reset");
    $("hxViews").setAttribute("aria-label", t("view"));
    $("hxListView").textContent = t("list");
    $("hxMapView").textContent = t("map");
    $("hxMap").setAttribute("aria-label", t("mapLabel"));
    $("hxMapRetry").textContent = t("retry");
    $("hxNote").textContent = t("note1");
    $("hxBack").textContent = lang() === "en" ? "‹ Home" : "‹ Heem";
    if (state.hotels.length) {
      var countries = {}, fits = 0;
      state.hotels.forEach(function (h) { countries[h.k] = 1; if (h.f) fits++; });
      $("hxStats").textContent = t("stats", { n: num(state.hotels.length), c: Object.keys(countries).length, f: num(fits) });
    }
  }

  /* ---------- detail (lazy) ---------- */
  function loadChunk(name) {
    if (!chunkCache[name]) {
      chunkCache[name] = fetch("/hotels/data/" + name + "." + VERSION + ".json").then(function (r) {
        if (!r.ok) throw new Error("HTTP " + r.status);
        return r.json();
      }).then(function (data) {
        if (!data || typeof data !== "object" || Array.isArray(data)) throw new Error("Invalid hotel data: " + name);
        return data;
      }).catch(function (e) { delete chunkCache[name]; throw e; });
    }
    return chunkCache[name];
  }
  function dl(rows) {
    rows = rows.filter(function (r) { return r[1]; });
    return rows.length ? '<dl class="hx-dl">' + rows.map(function (r) { return "<dt>" + esc(r[0]) + "</dt><dd>" + esc(r[1]) + "</dd>"; }).join("") + "</dl>" : "";
  }
  function ul(items) { return items && items.length ? "<ul>" + items.map(function (i) { return "<li>" + esc(i) + "</li>"; }).join("") + "</ul>" : ""; }
  function block(title, body, wide) { return body ? '<div class="hx-blk' + (wide ? " wide" : "") + '">' + (title ? "<h3>" + esc(title) + "</h3>" : "") + body + "</div>" : ""; }

  function detailHtml(h, d) {
    var parts = [];
    var why = (d.why ? "<p>" + '<span class="fit-label ' + (h.f ? "" : "b") + '">' + esc(h.f ? t("fit") : t("border")) + ".</span> " + esc(d.why) + "</p>" : "") + (d.note ? "<p>" + esc(d.note) + "</p>" : "");
    parts.push(block(t("why"), why, true));
    if (d.q) {
      var cite = esc(d.q[1]) + ", " + esc(d.q[2]);
      var link = safeUrl(d.q[3]);
      parts.push(block(t("review"), '<blockquote class="hx-quote"' + (d.q[1] === "HolidayCheck" ? ' lang="de"' : "") + ">“" + esc(d.q[0]) + "”<cite>" + (link ? '<a href="' + esc(link) + '" target="_blank" rel="noopener nofollow">' + cite + " ↗</a>" : cite) + "</cite></blockquote>", true));
    }
    var dinner = dl([[t("fVia"), d.dinner], ["", d.via && d.via !== d.dinner ? d.via : ""], [t("fRestaurants"), d.n ? String(d.n) : ""]]) + (d.carte && d.carte.length ? "<h3>" + esc(t("carte")) + "</h3>" + ul(d.carte) : "");
    parts.push(block(t("dinnerH"), dinner));
    parts.push(block(t("foodH"), d.food ? "<p>" + esc(d.food) + "</p>" : ""));
    var seaText = d.sea && TXT.sea[d.sea] ? TXT.sea[d.sea][lang()] : "";
    var facts = dl([
      [t("fRooms"), h.m ? String(h.m) : ""], [t("fOpened"), d.opened ? String(d.opened) : ""], [t("fReno"), d.reno ? String(d.reno) : ""],
      [t("fStyle"), d.style], [t("fBeach"), d.beach], [t("fSea"), seaText], [t("fArea"), d.area], [t("fBreakfast"), d.brk],
      [t("fSports"), (d.sports || []).join(", ")], [t("fExtras"), (d.ext || []).join(", ")], [t("fAdults"), d.ao], [t("fMichelin"), d.mk],
      [t("fSeason"), d.season], [t("fPrice"), d.price]
    ]);
    parts.push(block(t("facts"), facts));
    parts.push(block(t("like"), ul(d.like)));
    parts.push(block(t("bad"), ul(d.bad)));
    var scoreLines = [];
    var tau = safeUrl(d.tau), bku = safeUrl(d.bku);
    if (h.ta) scoreLines.push((tau ? '<a href="' + esc(tau) + '" target="_blank" rel="noopener nofollow">TripAdvisor</a>' : "TripAdvisor") + " " + h.ta[0].toFixed(1) + (h.ta[1] ? " (" + esc(num(h.ta[1])) + ")" : ""));
    if (h.bk) scoreLines.push((bku ? '<a href="' + esc(bku) + '" target="_blank" rel="noopener nofollow">Booking.com</a>' : "Booking.com") + " " + h.bk[0].toFixed(1) + (h.bk[1] ? " (" + esc(num(h.bk[1])) + ")" : ""));
    if (d.fb) scoreLines.push(esc(d.fb));
    parts.push(block(t("scores"), scoreLines.length ? "<ul>" + scoreLines.map(function (s) { return "<li>" + s + "</li>"; }).join("") + "</ul>" : ""));
    var src = (d.src || []).map(function (s) { var u = safeUrl(s[1]); return u ? '<a href="' + esc(u) + '" target="_blank" rel="noopener nofollow">' + esc(s[0]) + "</a>" : ""; }).filter(Boolean);
    parts.push(block(t("sources") + (d.chk ? " · " + t("checked") + " " + d.chk : ""), src.length ? '<div class="hx-src">' + src.join("") + "</div>" : "", true));
    return parts.join("");
  }

  function openCard(id, scroll) {
    var row = $("h-" + id);
    var h = state.hotels.find(function (x) { return x.i === id; });
    if (!row || !h) return;
    var head = row.querySelector(".hx-head"), panel = row.querySelector(".hx-detail");
    head.setAttribute("aria-expanded", "true");
    panel.hidden = false;
    if (panel.dataset.ready === "1") return;
    panel.innerHTML = '<p class="hx-msg" lang="' + lang() + '">' + esc(t("loading")) + "</p>";
    loadChunk(state.chunks[h.x]).then(function (chunk) {
      var d = chunk[id];
      if (!d) throw new Error("missing detail");
      panel.innerHTML = detailHtml(h, d);
      panel.dataset.ready = "1";
      if (scroll) row.scrollIntoView({ block: "nearest" });
    }).catch(function (error) {
      console.error("Hotel details", error);
      panel.innerHTML = '<p class="hx-msg" lang="' + lang() + '">' + esc(t("detailError")) + ' <button type="button" class="gt-link" data-retry="' + esc(id) + '">' + esc(t("retry")) + "</button></p>";
    });
  }
  function closeCard(id) {
    var row = $("h-" + id);
    if (!row) return;
    row.querySelector(".hx-head").setAttribute("aria-expanded", "false");
    row.querySelector(".hx-detail").hidden = true;
  }

  /* ---------- map (lazy) ---------- */
  var LEAFLET = "https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/";
  var CLUSTER = "https://cdnjs.cloudflare.com/ajax/libs/leaflet.markercluster/1.5.3/";
  var MAX_PIN_ZOOM = 15;
  var CLUSTER_RADIUS = 64;
  var WORLD_CLUSTER_RADIUS = 42;
  var ICON_SIZE = 36;
  var assets = {}, mapLoading, positions, map, clusters, selectedHotel;
  var mapFailed = false;

  function mapAsset(url, hash) {
    if (assets[url]) return assets[url];
    assets[url] = new Promise(function (resolve, reject) {
      var css = /\.css$/.test(url);
      var tag = document.createElement(css ? "link" : "script");
      tag.integrity = "sha384-" + hash;
      tag.crossOrigin = "anonymous";
      tag.referrerPolicy = "no-referrer";
      if (css) { tag.rel = "stylesheet"; tag.href = url; }
      else tag.src = url;
      tag.onload = resolve;
      tag.onerror = function () {
        tag.remove();
        delete assets[url];
        reject(new Error("Could not load " + url));
      };
      document.head.appendChild(tag);
    });
    return assets[url];
  }

  function loadMap() {
    if (mapLoading) return;
    mapLoading = Promise.all([
      loadChunk(state.geo),
      mapAsset(LEAFLET + "leaflet.min.css", "c6Rcwz4e4CITMbu/NBmnNS8yN2sC3cUElMEMfP3vqqKFp7GOYaaBBCqmaWBjmkjb"),
      mapAsset(CLUSTER + "MarkerCluster.min.css", "uIZNAcoEHVWMk8LrCSX95DJk6FQzH6zG00LQC9BykRY1UKKpkDzDhbDLYQ1Ho3mI"),
      mapAsset(LEAFLET + "leaflet.min.js", "NElt3Op+9NBMCYaef5HxeJmU4Xeard/Lku8ek6hoPTvYkQPh3zLIrJP7KiRocsxO").then(function () {
        return mapAsset(CLUSTER + "leaflet.markercluster.min.js", "SIh+qcEBNMda8tT+rx66aCBuWtVYMVzRABqhK4eeQh4pjDHoRdVx8nYU4LQ5eGzI");
      })
    ]).then(function (results) {
      positions = results[0];
      if (state.map) renderMap();
    }).catch(mapError);
  }

  function clearMap() {
    if (map) map.remove();
    map = clusters = selectedHotel = null;
    $("hxMapCard").innerHTML = "";
    $("hxMapCount").hidden = $("hxMap").hidden = true;
    $("hxMap").removeAttribute("data-pins");
  }

  function mapError(error) {
    console.error("Hotel map", error);
    mapLoading = null;
    mapFailed = true;
    clearMap();
    if (state.map) renderMap();
  }

  function createMap() {
    var animate = !matchMedia("(prefers-reduced-motion: reduce)").matches;
    map = L.map("hxMap", {
      zoomAnimation: animate, fadeAnimation: animate, markerZoomAnimation: animate,
      zoomSnap: 0.1, scrollWheelZoom: false, maxZoom: 19, minZoom: 0,
      maxBounds: [[-90, -180], [90, 180]]
    });
    var tiles = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19, noWrap: true,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
    });
    var loaded = false;
    tiles.on("tileload", function () { loaded = true; });
    tiles.on("load", function () {
      if (!loaded && map && map.hasLayer(tiles)) mapError(new Error("No map tiles loaded"));
    });
    tiles.addTo(map);
    clusters = L.markerClusterGroup({
      animate: animate, showCoverageOnHover: false,
      maxClusterRadius: function (zoom) { return zoom < 2 ? WORLD_CLUSTER_RADIUS : CLUSTER_RADIUS; },
      iconCreateFunction: function (group) {
        return L.divIcon({ className: "hx-cluster", iconSize: [ICON_SIZE, ICON_SIZE], html: String(group.getChildCount()) });
      }
    });
  }

  function hotelMarker(h) {
    var icon = L.divIcon({ className: "hx-pin" + (h.f ? " fit" : ""), iconSize: [ICON_SIZE, ICON_SIZE] });
    return L.marker(positions[h.i], { icon: icon, title: h.n }).on("click", function () {
      showMapCard(h, true);
    });
  }

  function updatePins() {
    selectedHotel = null;
    $("hxMapCard").innerHTML = "";
    var pinned = shown.filter(function (h) { return positions[h.i]; });
    $("hxMap").dataset.pins = pinned.length;
    clusters.clearLayers();
    var bounds = L.latLngBounds(pinned.map(function (h) { return positions[h.i]; }));
    if (bounds.isValid()) map.fitBounds(bounds, { padding: [24, 24], maxZoom: MAX_PIN_ZOOM, animate: false });
    else map.fitWorld({ animate: false });
    if (!map.hasLayer(clusters)) clusters.addTo(map);
    clusters.addLayers(pinned.map(hotelMarker));
  }

  function showMapCard(h, focus) {
    selectedHotel = h;
    var card = $("hxMapCard");
    card.innerHTML = rowHtml(h);
    openCard(h.i, false);
    var close = card.querySelector(".hx-head");
    close.setAttribute("aria-label", t("close") + " · " + h.n);
    if (focus) {
      close.focus({ preventScroll: true });
      card.scrollIntoView({ block: "nearest" });
    }
  }

  function renderMap(relabel) {
    $("hxMapMsg").hidden = !!positions && !mapFailed;
    $("hxMapStatus").textContent = t(mapFailed ? "mapError" : "loading");
    $("hxMapRetry").hidden = !mapFailed;
    if (mapFailed) return;
    if (!positions) { loadMap(); return; }
    $("hxMap").hidden = false;
    if (!map) createMap();
    if (!relabel) updatePins();
    else if (selectedHotel) showMapCard(selectedHotel, false);
    var n = Number($("hxMap").dataset.pins);
    $("hxMapCount").hidden = false;
    $("hxMapCount").textContent = t("mapCount", { n: num(n), m: num(shown.length - n) });
    ["in", "out"].forEach(function (dir) {
      var button = $("hxMap").querySelector(".leaflet-control-zoom-" + dir);
      button.title = t(dir === "in" ? "zoomIn" : "zoomOut");
      button.setAttribute("aria-label", button.title);
    });
  }

  function switchView(useMap) {
    if (state.map === useMap) return;
    state.map = useMap;
    if (useMap) $("hxList").innerHTML = "";
    else clearMap();
    changed(false);
  }

  /* ---------- events ---------- */
  function changed(resetLimit) {
    if (resetLimit !== false) state.limit = PAGE;
    state.open = "";
    writeUrl();
    render();
  }
  function bind() {
    var timer;
    $("hxListView").addEventListener("click", function () { switchView(false); });
    $("hxMapView").addEventListener("click", function () { switchView(true); });
    $("hxMapRetry").addEventListener("click", function () {
      mapFailed = false;
      renderMap();
    });
    $("hxQ").addEventListener("input", function (e) {
      clearTimeout(timer);
      var v = e.target.value.trim();
      timer = setTimeout(function () { state.q = v; changed(); }, 120);
    });
    [["hxRegion", "region"], ["hxCountry", "country"], ["hxStatus", "status"], ["hxSize", "size"], ["hxType", "type"], ["hxSort", "sort"]].forEach(function (p) {
      $(p[0]).addEventListener("change", function (e) {
        state[p[1]] = e.target.value;
        if (p[1] === "region") state.country = "";
        changed();
      });
    });
    $("hxChips").addEventListener("click", function (e) {
      var b = e.target.closest(".hx-chip");
      if (!b) return;
      state.flags[b.dataset.k] = !state.flags[b.dataset.k];
      b.setAttribute("aria-pressed", String(!!state.flags[b.dataset.k]));
      changed();
    });
    $("hxReset").addEventListener("click", function () {
      clearTimeout(timer);
      state.q = state.region = state.country = state.status = state.size = state.type = "";
      state.sort = "match";
      CHIPS.forEach(function (c) { state.flags[c[0]] = false; });
      $("hxQ").value = "";
      fillStatic();
      changed();
    });
    $("hxMore").addEventListener("click", function () {
      var from = state.limit;
      state.limit += PAGE;
      $("hxList").insertAdjacentHTML("beforeend", shown.slice(from, state.limit).map(rowHtml).join(""));
      updateMore();
    });
    $("hxToggle").addEventListener("click", function () {
      var panel = $("hxPanel"), collapsed = panel.classList.toggle("is-collapsed");
      $("hxToggle").setAttribute("aria-expanded", String(!collapsed));
    });
    function cardClick(e) {
      var retry = e.target.closest("[data-retry]");
      if (retry) { openCard(retry.dataset.retry, false); return; }
      var head = e.target.closest(".hx-head");
      if (!head) return;
      if (state.map) {
        selectedHotel = null;
        $("hxMapCard").innerHTML = "";
        $("hxMap").focus();
        return;
      }
      var id = head.parentNode.dataset.id;
      if (head.getAttribute("aria-expanded") === "true") { closeCard(id); state.open = ""; }
      else { openCard(id, true); state.open = id; }
      writeUrl();
    }
    $("hxList").addEventListener("click", cardClick);
    $("hxMapCard").addEventListener("click", cardClick);
    if (window.SiteLang && SiteLang.onChange) SiteLang.onChange(function () { fillStatic(); if (state.hotels.length) render(true); });
  }

  /* ---------- start ---------- */
  function start() {
    readUrl();
    $("hxQ").value = state.q;
    var narrow = window.matchMedia && matchMedia("(max-width: 700px)").matches;
    if (narrow) $("hxPanel").classList.add("is-collapsed");
    fillStatic();
    bind();
    fetch("/hotels/data/index." + VERSION + ".json").then(function (r) {
      if (!r.ok) throw new Error("HTTP " + r.status);
      return r.json();
    }).then(function (idx) {
      state.hotels = idx.hotels;
      state.chunks = idx.chunks;
      state.geo = idx.geo;
      $("hxViews").hidden = !state.geo;
      if (!state.geo) state.map = false;
      var openId = state.open;
      if (openId && !state.hotels.some(function (h) { return h.i === openId; })) state.open = "";
      if (state.open) {
        // a shared link to one hotel: show it even when the other filters in the link would hide it
        var h0 = state.hotels.find(function (h) { return h.i === state.open; });
        if (!matches(h0)) { state.q = state.region = state.country = state.status = state.size = state.type = ""; CHIPS.forEach(function (c) { state.flags[c[0]] = false; }); $("hxQ").value = ""; }
      }
      fillStatic();
      render();
      if (state.open) { var el = $("h-" + state.open); if (el) el.scrollIntoView({ block: "start" }); }
    }).catch(function (error) {
      console.error("Hotel index", error);
      $("hxError").hidden = false;
      $("hxError").textContent = t("error");
    });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
})();
