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
    typeAll: { lb: "Fräizäit + Stad", en: "Leisure + city" }, typeLeisure: { lb: "Fräizäit", en: "Leisure" }, typeCity: { lb: "Stad", en: "City" },
    selected: { lb: "{n} vun {total} gewielt", en: "{n} of {total} selected" },
    clearChoices: { lb: "Alles läschen", en: "Clear all" },
    countrySearch: { lb: "Land sichen", en: "Search countries" },
    countryEmpty: { lb: "Keng Länner fonnt.", en: "No countries found." },
    sortMatch: { lb: "Beschte Match", en: "Best match" }, sortTa: { lb: "TripAdvisor", en: "TripAdvisor score" }, sortFood: { lb: "Iessen", en: "Food score" },
    sortName: { lb: "Numm (A–Z)", en: "Name (A–Z)" }, sortRooms: { lb: "Wéinegst Zëmmeren", en: "Fewest rooms" },
    chipDinner: { lb: "Zerwéiert Owesiessen", en: "Served dinner" }, chipHb: { lb: "Hallefpensioun-Menü", en: "Half-board menu" },
    chipPadel: { lb: "Padel", en: "Padel" }, chipTennis: { lb: "Tennis", en: "Tennis" }, chipForbes: { lb: "Forbes", en: "Forbes" },
    rating: { lb: "Bewäertung", en: "Minimum rating" },
    anyRating: { lb: "All Bewäertungen", en: "Any rating" },
    beachDistance: { lb: "Distanz zum Strand", en: "Distance to the beach" },
    anyDistance: { lb: "Egal", en: "Any distance" },
    beachfront: { lb: "Direkt um Strand (≤ 100 m)", en: "Beachfront (≤ 100 m)" },
    beachHint: { lb: "D'Distanz a Loftlinn gëtt mat Date vun OpenStreetMap geschat.", en: "Approximate straight-line distance based on OpenStreetMap data." },
    beachMetres: { lb: "Strand ca. {n} m (OpenStreetMap)", en: "Beach approx. {n} m (OpenStreetMap)" },
    beachLoading: { lb: "D'Distanze gi gelueden…", en: "Loading beach distances…" },
    beachError: { lb: "D'Distanze konnten net geluede ginn.", en: "Beach distances could not be loaded." },
    beachEmpty: { lb: "Keen Hotel fonnt. Änner d'Distanz zum Strand oder probéier manner Filteren.", en: "No hotels found. Try changing the distance to the beach or using fewer filters." },
    minRating: { lb: "TripAdvisor {n}+ (soss Booking.com 9+)", en: "TripAdvisor {n}+ (otherwise Booking.com 9+)" },
    foodMin: { lb: "Iessen 4+", en: "Food 4+" }, modern: { lb: "Moderne Stil", en: "Modern style" },
    trip: { lb: "Rees", en: "Trip" }, tripAdd: { lb: "Rees aginn", en: "Add trip" }, tripEdit: { lb: "Änneren", en: "Edit" },
    tripSave: { lb: "Späicheren", en: "Save" }, tripCancel: { lb: "Ofbriechen", en: "Cancel" }, tripForget: { lb: "Vergiessen", en: "Forget" },
    tripNote: { lb: "Dës Donnéeë bleiwen op dësem Apparat.", en: "Your trip stays on this device." },
    tripStorage: { lb: "D'Rees konnt net op dësem Apparat gespäichert ginn.", en: "The trip could not be saved on this device." },
    tripRemoveError: { lb: "D'Rees konnt net um Apparat geläscht ginn.", en: "The trip could not be removed from this device." },
    arrival: { lb: "Arrivée", en: "Arrival" }, departure: { lb: "Depart", en: "Departure" },
    adults: { lb: "Erwuessener", en: "Adults" }, children: { lb: "Kanner", en: "Children" }, tripRooms: { lb: "Zëmmeren", en: "Rooms" },
    age: { lb: "Alter vum Kand {n}", en: "Age of child {n}" },
    oneAdult: { lb: "1 Erw.", en: "1 adult" }, manyAdults: { lb: "{n} Erw.", en: "{n} adults" },
    oneChild: { lb: "1 Kand ({ages})", en: "1 child ({ages})" }, manyChildren: { lb: "{n} Kanner ({ages})", en: "{n} children ({ages})" },
    tripDates: { lb: "Gëff d'Arrivée an den Depart an.", en: "Enter the arrival and departure dates." },
    tripPast: { lb: "D'Arrivée däerf net an der Vergaangenheet leien.", en: "Arrival must be today or later." },
    tripOrder: { lb: "Den Depart muss no der Arrivée leien.", en: "Departure must be after arrival." },
    tripLength: { lb: "D'Rees däerf héchstens 30 Nuechten daueren.", en: "The trip can be at most 30 nights." },
    tripParty: { lb: "Wiel d'Zuel vun den Erwuessenen, de Kanner an den Zëmmeren.", en: "Choose the number of adults, children and rooms." },
    tripAges: { lb: "Wiel den Alter vun all Kand.", en: "Choose an age for each child." },
    tripPrices: { lb: "Präisser fir är Rees", en: "Prices for your trip" },
    tripPrompt: { lb: "Datumer uewen aginn, da kommen hei d'Präisser", en: "Enter your dates at the top to see prices here" },
    hotelWebsite: { lb: "Websäit vum Hotel", en: "Hotel website" },
    repeatDates: { lb: "Datumer do nach eng Kéier aginn", en: "Enter the dates again there" },
    openDates: { lb: "Op an deem Zäitraum", en: "Open on your dates" },
    fitsParty: { lb: "Passt fir {n} Persounen", en: "Fits {n} people" },
    seasonUnknown: { lb: "Saison onbekannt", en: "Season unknown" },
    roomUnknown: { lb: "Zëmmer fir {n}: net bestätegt", en: "Room for {n}: not confirmed" },
    tripHidden: { lb: "{n} fir dës Rees verstoppt", en: "{n} hidden for this trip" },
    tripLoading: { lb: "D'Donnéeë fir d'Rees gi gelueden…", en: "Loading trip filters…" },
    tripLoadError: { lb: "D'Filter fir d'Rees konnten net geluede ginn.", en: "The trip filters could not be loaded." },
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
    fPrice: { lb: "Präis (fréier Quell)", en: "Price (earlier source)" },
    fExtras: { lb: "Extraen", en: "Extras" }, fRestaurants: { lb: "Restauranten", en: "Restaurants" }, fMichelin: { lb: "Michelin", en: "Michelin" },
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
  var SIZES = { "60": "s60", "150": "s150", "300": "s300", "301": "s301" };
  var TYPES = { l: "typeLeisure", c: "typeCity" };
  var FACETS = {
    region: { id: "Region", param: "r", all: "allRegions", values: Object.keys(REGIONS) },
    country: { id: "Country", param: "c", all: "allCountries", values: [] },
    size: { id: "Size", param: "z", all: "anySize", values: Object.keys(SIZES) },
    type: { id: "Type", param: "t", all: "typeAll", values: Object.keys(TYPES) }
  };
  var FACET_KEYS = Object.keys(FACETS);
  var SORTS = ["match", "ta", "food", "name", "rooms"];
  var CHIPS = [["d", "chipDinner", "sd"], ["h", "chipHb", "hb"], ["p", "chipPadel", "pd"], ["n", "chipTennis", "tn"], ["fb", "chipForbes", "fb"],
    ["food", "foodMin"], ["beach", "ownBeach"], ["modern", "modern"]];
  var RATINGS = ["45", "40"];
  var BEACH_RADII = ["100", "500", "1000", "2000", "5000", "10000"];
  var TRIP_KEY = "hotelAtlasTrip";
  var TRIP_VERSION = 1;
  var DAY_MS = 86400000;
  var MAX_NIGHTS = 30;
  var ALL_MONTHS = (1 << 12) - 1;
  var TRIP_FIELDS = [["Arrival", "arrival"], ["Departure", "departure"], ["Adults", "adults"], ["Children", "children"], ["Rooms", "tripRooms"]];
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
  var state = { hotels: [], chunks: [], geo: "", tripFile: "", trip: null, months: 0, seasonOff: false, partyOff: false,
    beachFile: "", radius: "",
    map: false, q: "", region: [], country: [], status: "", size: [], type: [], rating: "", sort: "match", flags: {}, limit: PAGE, open: "" };
  var shown = [];
  var chunkCache = {};

  function readUrl() {
    var p = new URLSearchParams(location.search);
    state.map = p.get("view") === "map";
    state.q = p.get("q") || "";
    FACET_KEYS.forEach(function (key) {
      var facet = FACETS[key];
      state[key] = Array.from(new Set((p.get(facet.param) || "").split(",").filter(function (value) {
        // The hotel index validates countries once it has loaded.
        return value && (key === "country" || facet.values.includes(value));
      })));
    });
    state.status = ["f", "b"].indexOf(p.get("s")) >= 0 ? p.get("s") : "";
    state.rating = RATINGS.indexOf(p.get("rating")) >= 0 ? p.get("rating") : "";
    state.radius = BEACH_RADII.includes(p.get("b")) ? p.get("b") : "";
    state.seasonOff = p.get("season") === "0";
    state.partyOff = p.get("party") === "0";
    state.sort = SORTS.indexOf(p.get("o")) >= 0 ? p.get("o") : "match";
    CHIPS.forEach(function (c) { state.flags[c[0]] = p.get(c[0]) === "1"; });
    state.open = state.map ? "" : decodeURIComponent((location.hash || "").replace(/^#h-?/, ""));
  }
  function writeUrl() {
    var p = new URLSearchParams();
    var language = new URLSearchParams(location.search).get("lang");
    if (language === "lb" || language === "en") p.set("lang", lang());
    if (state.map) p.set("view", "map");
    if (state.q) p.set("q", state.q);
    FACET_KEYS.forEach(function (key) {
      if (state[key].length) p.set(FACETS[key].param, state[key].join(","));
    });
    if (state.status) p.set("s", state.status);
    if (state.rating) p.set("rating", state.rating);
    if (state.radius) p.set("b", state.radius);
    if (state.trip && state.seasonOff) p.set("season", "0");
    if (state.trip && partySize() && state.partyOff) p.set("party", "0");
    if (state.sort !== "match") p.set("o", state.sort);
    CHIPS.forEach(function (c) { if (state.flags[c[0]]) p.set(c[0], "1"); });
    var qs = p.toString();
    var hash = state.open ? "#h-" + encodeURIComponent(state.open) : "";
    try { history.replaceState(null, "", location.pathname + (qs ? "?" + qs : "") + hash); } catch (e) { /* sandboxed frame */ }
  }

  /* ---------- trip ---------- */
  var tripFacts, tripLoading, tripFailed, tripError, storageMessage;

  function today() {
    var now = new Date();
    return now.getFullYear() + "-" + ("0" + (now.getMonth() + 1)).slice(-2) + "-" + ("0" + now.getDate()).slice(-2);
  }
  function dateValue(value) {
    if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return NaN;
    var time = Date.parse(value + "T00:00:00Z");
    return isFinite(time) && new Date(time).toISOString().slice(0, 10) === value ? time : NaN;
  }
  function integerBetween(value, min, max) {
    return Number.isInteger(value) && value >= min && value <= max;
  }
  function validateTrip(trip) {
    var arrival = dateValue(trip.arrival), departure = dateValue(trip.departure);
    if (!isFinite(arrival) || !isFinite(departure)) return ["tripDates", !isFinite(arrival) ? "hxArrival" : "hxDeparture"];
    if (trip.arrival < today()) return ["tripPast", "hxArrival"];
    if (departure <= arrival) return ["tripOrder", "hxDeparture"];
    if (departure - arrival > MAX_NIGHTS * DAY_MS) return ["tripLength", "hxDeparture"];
    if (!integerBetween(trip.adults, 1, 4)) return ["tripParty", "hxAdults"];
    if (!integerBetween(trip.children, 0, 3)) return ["tripParty", "hxChildren"];
    if (!integerBetween(trip.rooms, 1, 2)) return ["tripParty", "hxRooms"];
    if (!Array.isArray(trip.ages) || trip.ages.length !== trip.children) return ["tripAges", "hxChildren"];
    var missing = trip.ages.findIndex(function (age) { return !integerBetween(age, 0, 17); });
    return missing >= 0 ? ["tripAges", "hxAge" + missing] : null;
  }
  function storeTrip(trip) {
    try {
      if (trip) localStorage.setItem(TRIP_KEY, JSON.stringify(trip));
      else localStorage.removeItem(TRIP_KEY);
      return true;
    } catch (error) {
      console.warn("Hotel trip storage", error);
      return false;
    }
  }
  function readTrip() {
    var raw;
    try { raw = localStorage.getItem(TRIP_KEY); }
    catch (error) { console.warn("Hotel trip storage", error); return null; }
    if (raw === null) return null;
    try {
      var trip = JSON.parse(raw);
      if (trip && trip.v === TRIP_VERSION && !validateTrip(trip)) return trip;
    } catch (error) { console.warn("Invalid saved hotel trip"); }
    storeTrip(null);
    return null;
  }
  function stayMonths(trip) {
    var mask = 0, end = dateValue(trip.departure);
    for (var day = dateValue(trip.arrival); day < end; day += DAY_MS) mask |= 1 << new Date(day).getUTCMonth();
    return mask;
  }
  function partySize() {
    var trip = state.trip;
    if (!trip || trip.rooms !== 1) return 0;
    var people = trip.adults + trip.children;
    return people >= 3 ? people : 0;
  }
  function tripFactsFor(h) { return (tripFacts && tripFacts[h.i]) || []; }
  function roomFact(facts, people) { return people === 3 ? facts[1] : people === 4 ? facts[2] : null; }
  function matchesTrip(h) {
    if (!state.trip) return true;
    if (state.trip.children && h.ao) return false;
    var facts = tripFactsFor(h);
    if (!state.seasonOff && facts[0] != null && (facts[0] & state.months) !== state.months) return false;
    return state.partyOff || roomFact(facts, partySize()) !== 0;
  }
  function validTripFacts(data) {
    return state.hotels.every(function (h) {
      var row = data[h.i];
      return Array.isArray(row) && row.length === 3 && row.every(function (value, i) {
        return value === null || integerBetween(value, 0, i === 0 ? ALL_MONTHS : 1);
      });
    });
  }
  function loadTripFacts() {
    if (!state.trip || !state.tripFile || tripFacts || tripLoading || tripFailed) return;
    tripLoading = loadChunk(state.tripFile).then(function (data) {
      if (!validTripFacts(data)) throw new Error("Invalid trip facts");
      tripFacts = data;
    }).catch(function (error) {
      delete chunkCache[state.tripFile];
      console.error("Hotel trip filters", error);
      tripFailed = true;
    }).then(function () {
      tripLoading = null;
      syncTripMessage();
      if (state.trip) render();
    });
    syncTripMessage();
  }
  function syncTripMessage() {
    $("hxTripMsg").hidden = !state.trip || !(tripLoading || tripFailed);
    $("hxTripStatus").textContent = t(tripFailed ? "tripLoadError" : "tripLoading");
    $("hxTripRetry").hidden = !tripFailed;
  }
  function setTrip(trip) {
    state.trip = trip;
    state.months = trip ? stayMonths(trip) : 0;
  }
  function tripSummary(trip) {
    var first = new Date(dateValue(trip.arrival)), last = new Date(dateValue(trip.departure));
    var locale = lang() === "lb" ? "lb-LU" : "en-GB";
    var month = new Intl.DateTimeFormat(locale, { month: "short", timeZone: "UTC" });
    var sameYear = first.getUTCFullYear() === last.getUTCFullYear();
    var sameMonth = sameYear && first.getUTCMonth() === last.getUTCMonth();
    var dot = lang() === "lb" ? "." : "";
    var firstLabel = first.getUTCDate() + dot + (sameMonth ? "" : " " + month.format(first));
    if (!sameYear) firstLabel += " " + first.getUTCFullYear();
    var dates = firstLabel + "–" + last.getUTCDate() + dot + " " + month.format(last);
    if (!sameYear || last.getUTCFullYear() !== new Date().getFullYear()) dates += " " + last.getUTCFullYear();
    var parts = [dates, t(trip.adults === 1 ? "oneAdult" : "manyAdults", { n: trip.adults })];
    if (trip.children) parts.push(t(trip.children === 1 ? "oneChild" : "manyChildren", { n: trip.children, ages: trip.ages.join(", ") }));
    if (trip.rooms > 1) parts.push(t("rooms", { n: trip.rooms }));
    return parts.join(" · ");
  }
  function numberOptions(min, max, current) {
    var options = [["", "–"]];
    for (var i = min; i <= max; i++) options.push([String(i), String(i)]);
    return optionList(options, String(current));
  }
  function readAges() {
    return Array.prototype.map.call($("hxAges").querySelectorAll("select"), function (field) { return field.value; });
  }
  function renderAges(count, ages) {
    var parent = $("hxAges"), fields = [];
    for (var i = 0; i < count; i++) {
      fields.push('<label class="hx-field"><span>' + esc(t("age", { n: i + 1 })) +
        '</span><select id="hxAge' + i + '" class="gt-input" required>' + numberOptions(0, 17, ages[i]) + "</select></label>");
    }
    parent.innerHTML = fields.join("");
    parent.hidden = !fields.length;
  }
  function syncTripForm() {
    var trip = state.trip || {};
    $("hxArrival").min = today();
    $("hxArrival").value = trip.arrival || "";
    $("hxDeparture").value = trip.departure || "";
    $("hxAdults").innerHTML = numberOptions(1, 4, trip.adults);
    $("hxChildren").innerHTML = numberOptions(0, 3, trip.children);
    $("hxRooms").innerHTML = numberOptions(1, 2, trip.rooms);
    renderAges(trip.children || 0, trip.ages || []);
    tripError = null;
  }
  function syncTripText() {
    TRIP_FIELDS.forEach(function (field) { $("hxLbl" + field[0]).textContent = t(field[1]); });
    $("hxTripTitle").textContent = t("trip");
    $("hxTripEdit").textContent = t(state.trip ? "tripEdit" : "tripAdd");
    var summary = $("hxTripSummary");
    summary.textContent = summary.title = state.trip ? tripSummary(state.trip) : "";
    $("hxTrip").dataset.set = String(!!state.trip);
    $("hxTripForget").hidden = !state.trip;
    $("hxTripForget").textContent = t("tripForget");
    $("hxTripSave").textContent = t("tripSave");
    $("hxTripCancel").textContent = t("tripCancel");
    $("hxTripNote").textContent = t("tripNote");
    $("hxTripStorage").hidden = !storageMessage;
    $("hxTripStorage").textContent = storageMessage ? t(storageMessage) : "";
    $("hxTripError").hidden = !tripError;
    $("hxTripError").textContent = tripError ? t(tripError[0]) : "";
    syncTripMessage();
  }
  function showTripForm(show, focus) {
    if (show && $("hxTripForm").hidden) syncTripForm();
    $("hxTripForm").hidden = !show;
    $("hxTripEdit").setAttribute("aria-expanded", String(show));
    syncTripText();
    if (focus) $(show ? "hxArrival" : "hxTripEdit").focus();
  }
  function updateTrip(trip) {
    if (!state.trip || !trip) state.seasonOff = state.partyOff = false;
    setTrip(trip);
    storageMessage = storeTrip(trip) ? "" : trip ? "tripStorage" : "tripRemoveError";
    showTripForm(false, true);
    syncTripForm();
    loadTripFacts();
    state.limit = PAGE;
    writeUrl();
    if (state.hotels.length) render();
  }
  function saveTrip(event) {
    event.preventDefault();
    var trip = { v: TRIP_VERSION, arrival: $("hxArrival").value, departure: $("hxDeparture").value,
      adults: parseInt($("hxAdults").value, 10), children: parseInt($("hxChildren").value, 10),
      rooms: parseInt($("hxRooms").value, 10), ages: readAges().map(function (value) { return parseInt(value, 10); }) };
    tripError = validateTrip(trip);
    if (tripError) { syncTripText(); $(tripError[1]).focus(); return; }
    updateTrip(trip);
  }

  /* ---------- filtering ---------- */
  var beachDistances, beachLoading, beachFailed;
  function loadBeachDistances() {
    if (beachLoading || beachFailed) return;
    if (!state.beachFile) { beachFailed = !!state.hotels.length; return; }
    beachLoading = loadChunk(state.beachFile).then(function (data) {
      var ids = new Set(state.hotels.map(function (h) { return h.i; }));
      if (!Object.keys(data).every(function (id) { return ids.has(id) && integerBetween(data[id], 0, 10000); })) {
        throw new Error("Invalid beach distances");
      }
      beachDistances = data;
    }).catch(function () {
      delete chunkCache[state.beachFile];
      beachFailed = true;
    }).then(function () {
      beachLoading = null;
      if (state.radius && state.open) showResults();
      else if (state.radius) render();
      // Reset during the fetch: add the new estimates without moving the map.
      else if (beachDistances) render(true);
    });
  }
  function matchChip(h, chip) {
    if (chip[0] === "food") return h.fs >= 4;
    if (chip[0] === "beach") return h.bt === "own";
    if (chip[0] === "modern") return h.st === "modern";
    return !!h[chip[2]];
  }
  function includesChoice(values, value) {
    return !values.length || values.includes(value);
  }
  function matchesSize(h, size) {
    return h.m && (size === "301" ? h.m > 300 : h.m <= Number(size));
  }
  function syncCountries() {
    var countries = new Set();
    state.hotels.forEach(function (h) {
      if (includesChoice(state.region, h.r)) countries.add(h.k);
    });
    FACETS.country.values = Array.from(countries);
    state.country = state.country.filter(function (c) { return countries.has(c); });
  }
  function clearHotelFilters() {
    FACET_KEYS.forEach(function (key) { state[key] = []; });
    state.q = state.status = state.rating = state.radius = "";
    CHIPS.forEach(function (c) { state.flags[c[0]] = false; });
    $("hxQ").value = "";
    syncCountries();
  }
  function matches(h, skip) {
    if (skip !== "region" && !includesChoice(state.region, h.r)) return false;
    if (skip !== "country" && !includesChoice(state.country, h.k)) return false;
    if (state.status === "f" && !h.f) return false;
    if (state.status === "b" && h.f) return false;
    if (skip !== "size" && state.size.length && !state.size.some(function (size) { return matchesSize(h, size); })) return false;
    if (skip !== "type" && !includesChoice(state.type, h.cy ? "c" : "l")) return false;
    if (state.rating && !(h.ta ? h.ta[0] >= Number(state.rating) / 10 : h.bk && h.bk[0] >= 9)) return false;
    if (state.radius && beachDistances && h.bt !== "own") {
      var metres = beachDistances[h.i];
      if (metres == null || metres > Number(state.radius)) return false;
    }
    for (var i = 0; i < CHIPS.length; i++) if (state.flags[CHIPS[i][0]] && !matchChip(h, CHIPS[i])) return false;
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
    if (beachDistances && beachDistances[h.i] != null) tags.push(["", t("beachMetres", { n: num(beachDistances[h.i]) })]);
    if (h.sd) tags.push(["on", h.hb ? t("hbMenu") : t("dinner")]);
    if (h.pd) tags.push(["on", t("padel")]);
    if (h.tn) tags.push(["on", t("tennis")]);
    if (h.fb) tags.push(["", "Forbes " + h.fb + "★"]);
    if (h.ao) tags.push(["", t("adultsOnly")]);
    if (state.trip && tripFacts) {
      var facts = tripFactsFor(h), people = partySize();
      if (!state.seasonOff && facts[0] == null) tags.push(["", t("seasonUnknown")]);
      if (!state.partyOff && people && roomFact(facts, people) == null) tags.push(["", t("roomUnknown", { n: people })]);
    }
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
    var pending = !!state.radius && !beachDistances;
    if (pending) loadBeachDistances();
    var candidates = pending ? [] : state.hotels.filter(function (h) { return matches(h); });
    shown = candidates.filter(matchesTrip).sort(cmp[state.sort]);
    var count = t("count", { n: num(shown.length), t: num(state.hotels.length) });
    if (state.trip) count += " · " + t("tripHidden", { n: num(candidates.length - shown.length) });
    $("hxCount").textContent = pending ? t(beachFailed ? "beachError" : "beachLoading") : count;
    $("hxBeachRetry").hidden = !pending || !beachFailed;
    $("hxEmpty").hidden = pending || shown.length > 0;
    $("hxEmpty").textContent = t(state.radius ? "beachEmpty" : "empty");
    var active = FACET_KEYS.filter(function (key) { return state[key].length; }).length +
      [state.status, state.rating, state.radius].filter(Boolean).length + CHIPS.filter(function (c) { return state.flags[c[0]]; }).length;
    $("hxReset").hidden = !(active || state.q || state.seasonOff && state.trip || state.partyOff && partySize());
    if (state.trip) active += Number(!state.seasonOff) + Number(!!partySize() && !state.partyOff);
    $("hxToggle").textContent = t("filters") + (active ? " (" + active + ")" : "");
    syncTripChips();
    syncFacets();
    $("hxListView").setAttribute("aria-pressed", String(!state.map));
    $("hxMapView").setAttribute("aria-pressed", String(state.map));
    $("hxMapBox").hidden = !state.map || pending;
    $("hxList").hidden = $("hxMoreBox").hidden = state.map;
    if (state.map && pending) $("hxMapCount").hidden = true;
    else if (state.map) renderMap(relabel);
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
  function syncTripChips() {
    var people = partySize();
    $("hxTripChips").hidden = !state.trip;
    $("hxSeasonFilter").textContent = t("openDates");
    $("hxSeasonFilter").setAttribute("aria-pressed", String(!state.seasonOff));
    $("hxPartyFilter").hidden = !people;
    $("hxPartyFilter").textContent = t("fitsParty", { n: people });
    $("hxPartyFilter").setAttribute("aria-pressed", String(!state.partyOff));
  }
  function countrySearchText(value) {
    return value.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  }
  function filterCountryChoices() {
    var query = countrySearchText($("hxCountrySearch").value.trim()), found = false;
    $("hxCountryChoices").querySelectorAll(".hx-options label").forEach(function (label) {
      var value = label.firstChild.value;
      label.hidden = ![value, countryName(value)].some(function (name) { return countrySearchText(name).includes(query); });
      if (!label.hidden) found = true;
    });
    $("hxCountryEmpty").hidden = found;
  }
  function syncFacet(key, counts, name) {
    var facet = FACETS[key], selected = state[key], values = facet.values;
    var button = $("hx" + facet.id), list = $("hx" + facet.id + "Choices").querySelector(".hx-options");
    if (key === "country") values = values.slice().sort(function (a, b) { return name(a).localeCompare(name(b), lang()); });
    button.disabled = !state.hotels.length;
    button.textContent = selected.length ? t("selected", { n: num(selected.length), total: num(values.length) }) : t(facet.all);
    // Keep the focused checkbox and the list's scroll position when only counts or selections change.
    if (list.children.length !== values.length || values.some(function (value, i) { return value !== list.children[i].firstChild.value; })) {
      list.innerHTML = values.map(function (value) {
        return '<label><input type="checkbox" value="' + esc(value) + '"><span></span></label>';
      }).join("");
    }
    values.forEach(function (value, i) {
      var label = list.children[i];
      label.firstChild.checked = selected.includes(value);
      label.lastChild.textContent = name(value) + " (" + num(counts[value] || 0) + ")";
    });
  }
  function syncFacets() {
    var region = Object.create(null), country = Object.create(null), size = {}, type = {};
    state.hotels.forEach(function (h) {
      if (!matchesTrip(h)) return;
      if (matches(h, "region")) region[h.r] = (region[h.r] || 0) + 1;
      if (matches(h, "country")) country[h.k] = (country[h.k] || 0) + 1;
      if (matches(h, "size")) FACETS.size.values.forEach(function (value) {
        if (matchesSize(h, value)) size[value] = (size[value] || 0) + 1;
      });
      if (matches(h, "type")) {
        var value = h.cy ? "c" : "l";
        type[value] = (type[value] || 0) + 1;
      }
    });
    syncFacet("region", region, function (value) { return REGIONS[value][lang()]; });
    syncFacet("country", country, countryName);
    syncFacet("size", size, function (value) { return t(SIZES[value]); });
    syncFacet("type", type, function (value) { return t(TYPES[value]); });
    filterCountryChoices();
  }
  function fillStatic() {
    document.documentElement.lang = lang();
    $("hxLead").textContent = t("lead");
    $("hxHow").textContent = t("how");
    $("hxQ").placeholder = t("search");
    $("hxQ").setAttribute("aria-label", t("search"));
    [["Region", "region"], ["Country", "country"], ["Status", "status"], ["Size", "size"], ["Type", "type"], ["Sort", "sort"], ["Rating", "rating"]].forEach(function (p) { $("hxLbl" + p[0]).textContent = t(p[1]); });
    $("hxStatus").innerHTML = optionList([["", t("allStatus")], ["f", t("onlyFit")], ["b", t("onlyBorder")]], state.status);
    FACET_KEYS.forEach(function (key) {
      var facet = FACETS[key];
      if (!state.hotels.length) $("hx" + facet.id).textContent = t(facet.all);
      $("hx" + facet.id + "Choices").querySelector(".hx-clear").textContent = t("clearChoices");
    });
    $("hxCountrySearch").placeholder = t("countrySearch");
    $("hxCountrySearch").setAttribute("aria-label", t("countrySearch"));
    $("hxCountryEmpty").textContent = t("countryEmpty");
    $("hxFiltersBox").setAttribute("aria-label", t("filters"));
    $("hxRating").innerHTML = optionList([["", t("anyRating")], ["45", t("minRating", { n: "4.5" })], ["40", t("minRating", { n: "4.0" })]], state.rating);
    $("hxLblBeach").textContent = t("beachDistance");
    $("hxBeachHint").textContent = t("beachHint");
    $("hxBeachRetry").textContent = t("retry");
    $("hxBeach").innerHTML = optionList([["", t("anyDistance")]].concat(BEACH_RADII.map(function (r) {
      return [r, r === "100" ? t("beachfront") : "≤ " + (r < 1000 ? r + " m" : r / 1000 + " km")];
    })), state.radius);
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
    syncTripText();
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

  var BOOKING_ORIGIN = "https://www.booking.com";
  function httpUrl(value) {
    try {
      var url = new URL(safeUrl(value));
      return !url.username && !url.password ? url : null;
    } catch (error) { return null; }
  }
  function bookingUrl(h, d, trip) {
    var url = httpUrl(d.bku), params = new URLSearchParams(), path;
    if (url && /(^|\.)booking\.com$/.test(url.hostname)) {
      var reviewPath = /^\/reviews\/([a-z]{2})\/hotel\/([^/]+\.html)$/i.exec(url.pathname);
      if (reviewPath) path = "/hotel/" + reviewPath[1] + "/" + reviewPath[2];
      else if (/^\/hotel\/[a-z]{2}\/[^/]+\.html$/i.test(url.pathname)) path = url.pathname;
    }
    if (!path) {
      path = "/searchresults.html";
      params.set("ss", [h.n, h.p, h.k].filter(Boolean).join(", "));
    }
    params.set("checkin", trip.arrival);
    params.set("checkout", trip.departure);
    params.set("group_adults", trip.adults);
    params.set("group_children", trip.children);
    trip.ages.forEach(function (age) { params.append("age", age); });
    params.set("no_rooms", trip.rooms);
    params.set("selected_currency", "EUR");
    return BOOKING_ORIGIN + path + "?" + params.toString();
  }
  function priceLink(key, label, url) {
    return '<a data-price="' + key + '" class="gt-btn ghost" href="' + esc(url) +
      '" target="_blank" rel="noopener nofollow" referrerpolicy="no-referrer">' + esc(label) + "</a>";
  }
  function pricesHtml(h, d) {
    var start = '<div class="hx-blk wide hx-prices" lang="' + lang() + '">';
    if (!state.trip) {
      return start + '<button type="button" class="gt-link" data-trip-edit>' + esc(t("tripPrompt")) + "</button></div>";
    }
    var website = httpUrl(d.web);
    return start + "<h3>" + esc(t("tripPrices")) + '</h3><div class="hx-trip-actions">' +
      priceLink("booking", "Booking.com", bookingUrl(h, d, state.trip)) +
      (website ? priceLink("website", t("hotelWebsite"), website.href) + "<small>" + esc(t("repeatDates")) + "</small>" : "") +
      "</div></div>";
  }
  function detailHtml(h, d) {
    var parts = [pricesHtml(h, d)];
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
    if (state.radius && !beachDistances) return;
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
  var openFacet = null;
  function closeFacet(restoreFocus) {
    if (!openFacet) return;
    var button = openFacet;
    openFacet = null;
    $(button.getAttribute("aria-controls")).hidden = true;
    button.setAttribute("aria-expanded", "false");
    if (button.id === "hxCountry") {
      $("hxCountrySearch").value = "";
      filterCountryChoices();
    }
    if (restoreFocus) button.focus();
  }
  function bindFacets() {
    FACET_KEYS.forEach(function (key) {
      var id = "hx" + FACETS[key].id, button = $(id), panel = $(id + "Choices");
      button.addEventListener("click", function () {
        var opening = panel.hidden;
        closeFacet(false);
        if (!opening) return;
        openFacet = button;
        panel.hidden = false;
        button.setAttribute("aria-expanded", "true");
        button.focus({ preventScroll: true });
      });
      panel.addEventListener("change", function (e) {
        var input = e.target;
        if (input.type !== "checkbox") return;
        if (input.checked) state[key].push(input.value);
        else state[key] = state[key].filter(function (value) { return value !== input.value; });
        if (key === "region") syncCountries();
        changed();
      });
      panel.querySelector(".hx-clear").addEventListener("click", function () {
        if (!state[key].length) return;
        state[key] = [];
        if (key === "region") syncCountries();
        changed();
      });
    });
    $("hxCountrySearch").addEventListener("input", filterCountryChoices);
    ["click", "focusin"].forEach(function (type) {
      document.addEventListener(type, function (e) {
        if (openFacet && !openFacet.parentElement.contains(e.target)) closeFacet(false);
      });
    });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && openFacet) {
        e.preventDefault();
        closeFacet(true);
      }
    });
  }
  function changed(resetLimit) {
    if (resetLimit !== false) state.limit = PAGE;
    state.open = "";
    writeUrl();
    render();
  }
  function bind() {
    var timer;
    bindFacets();
    $("hxTripEdit").addEventListener("click", function () { showTripForm($("hxTripForm").hidden, true); });
    $("hxTripCancel").addEventListener("click", function () { showTripForm(false, true); });
    $("hxTripForget").addEventListener("click", function () { updateTrip(null); });
    $("hxTripForm").addEventListener("submit", saveTrip);
    $("hxChildren").addEventListener("change", function () { renderAges(Number(this.value), readAges()); });
    $("hxTripRetry").addEventListener("click", function () { tripFailed = false; loadTripFacts(); });
    $("hxSeasonFilter").addEventListener("click", function () { state.seasonOff = !state.seasonOff; changed(); });
    $("hxPartyFilter").addEventListener("click", function () { state.partyOff = !state.partyOff; changed(); });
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
    $("hxBeachRetry").addEventListener("click", function () { beachFailed = false; render(); });
    [["hxStatus", "status"], ["hxRating", "rating"], ["hxBeach", "radius"], ["hxSort", "sort"]].forEach(function (p) {
      $(p[0]).addEventListener("change", function (e) {
        if (p[1] === "radius") beachFailed = false;
        state[p[1]] = e.target.value;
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
      closeFacet(false);
      clearHotelFilters();
      state.seasonOff = state.partyOff = false;
      state.sort = "match";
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
      if (collapsed) closeFacet(false);
      $("hxToggle").setAttribute("aria-expanded", String(!collapsed));
    });
    function cardClick(e) {
      if (e.target.closest("[data-trip-edit]")) { showTripForm(true, true); return; }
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
    if (window.SiteLang && SiteLang.onChange) SiteLang.onChange(function () {
      renderAges(Number($("hxChildren").value), readAges());
      fillStatic();
      if (state.hotels.length) render(true);
    });
  }

  /* ---------- start ---------- */
  function showResults() {
    // A shared hotel link takes precedence over conflicting filters once their data is ready.
    if (state.open && (!state.radius || beachDistances)) {
      var hotel = state.hotels.find(function (h) { return h.i === state.open; });
      if (!hotel) state.open = "";
      else if (!matches(hotel)) {
        clearHotelFilters();
        writeUrl();
      }
    }
    fillStatic();
    render();
    if (state.open) { var el = $("h-" + state.open); if (el) el.scrollIntoView({ block: "start" }); }
  }
  function start() {
    readUrl();
    setTrip(readTrip());
    syncTripForm();
    $("hxQ").value = state.q;
    var narrow = window.matchMedia && matchMedia("(max-width: 700px)").matches;
    if (narrow) $("hxPanel").classList.add("is-collapsed");
    $("hxToggle").setAttribute("aria-expanded", String(!narrow));
    fillStatic();
    bind();
    fetch("/hotels/data/index." + VERSION + ".json").then(function (r) {
      if (!r.ok) throw new Error("HTTP " + r.status);
      return r.json();
    }).then(function (idx) {
      state.hotels = idx.hotels;
      state.chunks = idx.chunks;
      state.geo = idx.geo;
      state.tripFile = idx.trip;
      state.beachFile = idx.beach;
      syncCountries();
      loadTripFacts();
      $("hxViews").hidden = !state.geo;
      if (!state.geo) state.map = false;
      showResults();
    }).catch(function (error) {
      console.error("Hotel index", error);
      $("hxError").hidden = false;
      $("hxError").textContent = t("error");
    });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
})();
