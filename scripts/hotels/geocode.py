#!/usr/bin/env python3
"""Hotel Atlas: coordinates for the map view, geocoded once with OpenStreetMap Nominatim.

    python3 scripts/hotels/geocode.py [--src PATH] [--offline]

Reads the published index (hotels/data/index.<v>.json: id, name, place, country) and writes, in the private atlas folder
(never in this public repo):

  <src>/geo/geocode-cache.json   every Nominatim answer, keyed by query, so a re-run sends no request it already sent
  <src>/geo/coords.json          {hotel id: [lat, lon, "luxair" | "osm", osm ref like "W123"]}, read by export.py
  <src>/geo/review.md            hotels without a pin (no hit, or a doubtful one) for a human to check

Hotels of the Luxair set take the coordinates of the Luxair data (data/hotels.json). The rest are searched by name + place,
then by name alone, inside their country. A hit counts only when it is not a town or a road, shares the name of the hotel and
lies near the geocoded place; anything else goes to the review list and gets no pin (no guessing).

Nominatim policy: at most 1 request per second, a User-Agent that names the tool (no personal data), results cached.
--offline uses the cache only (no network): handy to re-run the decision rules.
"""
from __future__ import annotations

import argparse
import glob
import json
import math
import os
import re
import sys
import time
import unicodedata
import urllib.parse
import urllib.request

REPO = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
DEFAULT_SRC = os.path.expanduser("~/Library/CloudStorage/OneDrive-Mulheims/hotel-atlas")
ENDPOINT = "https://nominatim.openstreetmap.org/search"
USER_AGENT = "hotel-atlas-map-geocoder/1.0 (static site build, one-off)"
MIN_INTERVAL_S = 1.1
NEAR_KM = 30.0               # a hit this close to the place is fine; a large place (an atoll, a park) widens it
SAVE_EVERY = 20

COUNTRY_CODE = {
    "Albania": "al", "Anguilla": "ai", "Antigua and Barbuda": "ag", "Argentina": "ar", "Australia": "au", "Austria": "at",
    "Bahamas": "bs", "Barbados": "bb", "Belgium": "be", "Belize": "bz", "Bhutan": "bt", "Botswana": "bw", "Brazil": "br",
    "British Virgin Islands": "vg", "Bulgaria": "bg", "Cambodia": "kh", "Canada": "ca", "Cape Verde": "cv", "Cayman Islands": "ky",
    "Chile": "cl", "China": "cn", "Costa Rica": "cr", "Croatia": "hr", "Cyprus": "cy", "Czech Republic": "cz", "Denmark": "dk",
    "Dominican Republic": "do", "Egypt": "eg", "Fiji": "fj", "Finland": "fi", "France": "fr", "French Polynesia": "pf",
    "Germany": "de", "Greece": "gr", "Grenada": "gd", "Guadeloupe": "gp", "Hong Kong": "hk", "Hungary": "hu", "Iceland": "is",
    "Indonesia": "id", "Ireland": "ie", "Italy": "it", "Jamaica": "jm", "Japan": "jp", "Kenya": "ke", "Laos": "la",
    "Luxembourg": "lu", "Malaysia": "my", "Maldives": "mv", "Malta": "mt", "Mauritius": "mu", "Mexico": "mx", "Montenegro": "me",
    "Morocco": "ma", "Namibia": "na", "Netherlands": "nl", "New Zealand": "nz", "Norway": "no", "Oman": "om", "Philippines": "ph",
    "Poland": "pl", "Portugal": "pt", "Puerto Rico": "pr", "Qatar": "qa", "Rwanda": "rw", "Réunion": "re",
    "Saint Barthélemy": "bl", "Saint Kitts and Nevis": "kn", "Saint Lucia": "lc", "Saint Martin": "mf",
    "Saint Vincent and the Grenadines": "vc", "Saudi Arabia": "sa", "Senegal": "sn", "Seychelles": "sc", "Singapore": "sg",
    "Slovenia": "si", "South Africa": "za", "South Korea": "kr", "Spain": "es", "Sri Lanka": "lk", "Sweden": "se",
    "Switzerland": "ch", "Tanzania": "tz", "Thailand": "th", "Tunisia": "tn", "Turkey": "tr", "Turks and Caicos Islands": "tc",
    "United Arab Emirates": "ae", "United Kingdom": "gb", "United States": "us", "Vietnam": "vn",
}
# Nominatim files some territories under the parent state
COUNTRY_ALSO = {"gp": {"fr"}, "re": {"fr"}, "bl": {"fr"}, "mf": {"fr"}, "pf": {"fr"}, "pr": {"us"}, "hk": {"cn"}}
PLACE_SKIP_CLASS = {"highway", "railway", "tourism", "amenity", "shop", "aeroway", "building", "office"}   # a street or a hotel is not "the place"
# private-island resorts: OSM often maps the resort as the island itself (Baros, Kothaifaru ...)
ISLAND_RESORT_COUNTRIES = {"Maldives", "Seychelles", "Fiji", "French Polynesia", "Belize"}
ISLAND_TYPES = {"island", "islet"}
EXACT_HOTEL_KM = 150.0      # an exact hotel-name match in the right country may sit this far from a badly geocoded place
# chain names: a match on these words alone says nothing about WHICH hotel of the chain it is
BRAND = set("""four seasons ritz carlton st regis anantara jumeirah hilton marriott jw bvlgari bulgari reserve six senses waldorf
astoria mandarin oriental aman belmond rosewood peninsula hyatt shangri sofitel legend conrad kempinski one only lux constance
heritage auberge intercontinental raffles fairmont oetker rocco forte sandals capella como alila soneva cheval blanc banyan tree
curio autograph edition kimpton nobu taj oberoi""".split())
HOTELISH = {("building", "hotel"), ("leisure", "resort"), ("leisure", "golf_course")}
# a shop, an office, a café or a park only counts when it carries the hotel's whole (short) name: 'Pestana Palace Lisboa ...'
STRICT_CLASS = {"shop", "craft", "office", "amenity", "aerialway", "emergency"}
REJECT_CLASS = {"place", "boundary", "highway", "railway", "waterway", "landuse", "route", "public_transport"}
GENERIC = set("""
hotel hotels resort resorts spa the and by a an of at on in de del della delle dei di da la le les el lo los las das der die den
il al au aux du des y e et und und & lodge lodges villa villas suite suites collection luxury boutique retreat retreats house
beach island islands camp camps palace grand gran residence residences hideaway sea mountain view golf club wellness
private apartments apartment sanctuary estate gardens garden park desert bay lake river valley alpine cove safari plains
hills forest sands bush""".split())


def fold(text):
    text = unicodedata.normalize("NFKD", text or "")
    return "".join(c for c in text if not unicodedata.combining(c)).lower()


def tokens(text):
    return [t for t in re.split(r"[^a-z0-9]+", re.sub(r"['\u2019\u02bc]", "", fold(text))) if t]     # O'ahu -> oahu


def significant(text, place_tokens=()):
    return {t for t in tokens(text) if t not in GENERIC and len(t) > 1 and t not in place_tokens}


def strip_parens(text):
    return re.sub(r"\s*\([^()]*\)", "", text or "").strip()


def short_name(name):
    """'Hotel Lungarno - Lungarno Collection' -> 'Hotel Lungarno'; 'The Ritz-Carlton Naples, Tiburón' -> 'The Ritz-Carlton Naples'."""
    base = strip_parens(name)
    base = re.split(r"\s+[-–|]\s+|,\s+", base)[0]
    base = re.sub(r",?\s+(?:a|an)\s+[\w\s]+(?:Collection|Resort|Hotel)s?$", "", base, flags=re.I)
    return base.strip()


LEAD_NOISE = re.compile(r"^(?:Relais\s*&\s*Ch[aâ]teaux|Hotel|H[oô]tel|The)\s+", re.I)
TRAIL_NOISE = set("""hotel hôtel resort spa & and luxury retreat hideaway villas suites appartements apartments marina club thalasso
wellness gourmet relax und wellnesshotel design- collection autograph curio beachcomber cultural""".split())
CORE_WORDS = 3


def core_name(name):
    """The words OSM usually stores: 'Schloss Elmau Luxury Spa Retreat & Cultural Hideaway' -> 'Schloss Elmau',
    'Qasr Al Sarab Desert Resort by Anantara' -> 'Qasr Al Sarab', 'Relais & Châteaux Villa Crespi' -> 'Villa Crespi'."""
    base = re.split(r"\s+by\s+", short_name(name), flags=re.I)[0]
    base = LEAD_NOISE.sub("", LEAD_NOISE.sub("", base))
    words = base.split()
    kept = []
    for word in words:
        if fold(word) in TRAIL_NOISE:
            break
        kept.append(word)
    return " ".join(kept[:CORE_WORDS]).strip(" &,-")


def place_variants(place):
    """'Seiser Alm (Kastelruth)' -> ['Seiser Alm', 'Kastelruth']; 'Seba / Okavango' -> ['Seba / Okavango', 'Seba', 'Okavango']."""
    out = []
    main = strip_parens(place)
    if main:
        out.append(main)
    out += re.findall(r"\(([^()]+)\)", place or "")
    for piece in re.split(r"\s*[/,]\s*", main):
        out.append(piece)
    seen, unique = set(), []
    for item in out:
        item = item.strip()
        if item and item.lower() not in seen:
            seen.add(item.lower())
            unique.append(item)
    return unique


def haversine_km(a, b):
    lat1, lon1, lat2, lon2 = map(math.radians, (a[0], a[1], b[0], b[1]))
    h = math.sin((lat2 - lat1) / 2) ** 2 + math.cos(lat1) * math.cos(lat2) * math.sin((lon2 - lon1) / 2) ** 2
    return 2 * 6371 * math.asin(math.sqrt(h))


class Nominatim:
    def __init__(self, cache_path, offline):
        self.path = cache_path
        self.offline = offline
        self.cache = json.load(open(cache_path, encoding="utf-8")) if os.path.exists(cache_path) else {}
        self.last = 0.0
        self.sent = 0

    def save(self):
        if self.offline:          # a cache-only run never writes the cache (a live run may be adding to it)
            return
        tmp = self.path + ".tmp"
        with open(tmp, "w", encoding="utf-8") as handle:
            json.dump(self.cache, handle, ensure_ascii=False)
        os.replace(tmp, self.path)

    def search(self, query, cc):
        params = {"q": query, "format": "jsonv2", "limit": "5", "addressdetails": "1", "namedetails": "1"}
        if cc:
            codes = [cc] + sorted(COUNTRY_ALSO.get(cc, ()))
            params["countrycodes"] = ",".join(codes)
        key = urllib.parse.urlencode(sorted(params.items()))
        if key in self.cache:
            return self.cache[key]
        if self.offline:
            return []
        wait = MIN_INTERVAL_S - (time.monotonic() - self.last)
        if wait > 0:
            time.sleep(wait)
        request = urllib.request.Request(f"{ENDPOINT}?{key}", headers={"User-Agent": USER_AGENT, "Accept-Language": "en"})
        for attempt in range(4):
            try:
                with urllib.request.urlopen(request, timeout=30) as response:
                    result = json.load(response)
                break
            except Exception as error:          # 429 / 5xx / network: back off, then give up on this query
                print(f"  ! {query!r}: {error} (attempt {attempt + 1})", file=sys.stderr)
                time.sleep(10 * (attempt + 1))
        else:
            self.last = time.monotonic()
            return None
        self.last = time.monotonic()
        self.cache[key] = result
        self.sent += 1
        if self.sent % SAVE_EVERY == 0:
            self.save()
        return result


def result_name(r):
    nd = r.get("namedetails") or {}
    names = [r.get("name") or "", nd.get("name") or "", nd.get("name:en") or "", nd.get("official_name") or "", nd.get("alt_name") or ""]
    return " ".join(n for n in names if n) or (r.get("display_name") or "").split(",")[0]


def contains_name(name, r):
    """The whole name, word for word, appears in the result's name ('Conrad Algarve' in 'Conrad Algarve')."""
    return f" {' '.join(tokens(name))} " in f" {' '.join(tokens(result_name(r)))} "


def _score(name, r, got, place_tokens, country_tokens):
    want = significant(name, place_tokens)
    if not want:
        # every distinctive word is the place's own name ('Huvafen Fushi Maldives' on Huvafen Fushi): all of them must match
        own = significant(name) - country_tokens
        if own:
            return (1.0, len(own)) if own <= got else (0.0, 0)
        return (1.0, 1) if contains_name(name, r) else (0.0, 0)      # 'C Mauritius' in 'Hôtel C Mauritius
    common = want & got
    return len(common) / len(want), len(common)


def name_score(hotel_name, r, place_tokens, country_tokens=frozenset()):
    """Share of the hotel's significant words found in the result's name: the better of the full and the short name."""
    got = set(tokens(result_name(r)))
    return max(_score(strip_parens(hotel_name), r, got, place_tokens, country_tokens),
               _score(short_name(hotel_name), r, got, place_tokens, country_tokens))


def geocode_place(nom, place, cc):
    """(lat, lon, radius_km) of the place, or None."""
    for variant in place_variants(place):
        results = nom.search(variant, cc)
        areas = [r for r in results or [] if r.get("category", r.get("class")) not in PLACE_SKIP_CLASS]
        if not areas:
            continue
        best = areas[0]
        lat, lon = float(best["lat"]), float(best["lon"])
        radius = NEAR_KM
        bbox = best.get("boundingbox")
        if bbox:
            s, n, w, e = map(float, bbox)
            half_diagonal = haversine_km((s, w), (n, e)) / 2
            radius = max(NEAR_KM, min(half_diagonal + 15, 250))
        return lat, lon, radius
    return None


BRAND_NEAR_KM = 10.0     # a match on the chain name alone must lie this close to the place
BRAND_PLACES = {}       # (brand words, place) -> number of atlas hotels; filled by main()


def brand_key(hotel):
    return frozenset(significant(strip_parens(hotel["n"])) & BRAND), fold(hotel.get("p", ""))


def brand_unique(hotel):
    key = brand_key(hotel)
    return bool(key[0]) and BRAND_PLACES.get(key, 0) == 1


def judge(hotel, results, cc, place_geo, place_tokens):
    """Best acceptable candidate (lat, lon, note) and the best rejected one for the review list."""
    accepted, doubtful = None, None
    for r in results or []:
        code = ((r.get("address") or {}).get("country_code") or "").lower()
        if code and code != cc and code not in COUNTRY_ALSO.get(cc, ()):
            doubtful = doubtful or (r, f"wrong country ({code})")
            continue
        category = r.get("category", r.get("class"))
        island_resort = category == "place" and r.get("type") in ISLAND_TYPES and hotel["k"] in ISLAND_RESORT_COUNTRIES
        if category in REJECT_CLASS and not island_resort:
            continue
        if category == "natural" and not (contains_name(short_name(hotel["n"]), r) or contains_name(strip_parens(hotel["n"]), r)):
            continue          # a bay or a hill counts only when it carries the hotel's whole name (Oil Nut Bay, Kata Rocks)
        share, common = name_score(hotel["n"], r, place_tokens, set(tokens(hotel["k"])))
        if share < 0.5 and common < 2:
            continue
        whole = contains_name(short_name(hotel["n"]), r) or contains_name(strip_parens(hotel["n"]), r)
        if (category in STRICT_CLASS or (category, r.get("type")) == ("leisure", "park")) and not whole:
            continue
        distinct = significant(strip_parens(hotel["n"]), place_tokens) - BRAND
        got = set(tokens(result_name(r)))
        if distinct and not (distinct & got):
            # 'Four Seasons Hotel Istanbul at Sultanahmet' matched only by 'Four Seasons': fine when it is the only hotel of the
            # brand in that place and the result names no other part of town ('... Tokyo at Otemachi' is another hotel)
            hotel_words = set(tokens(hotel["n"])) | place_tokens
            extra = significant(result_name(r)) - BRAND - hotel_words
            hotelish = category == "tourism" or (category, r.get("type")) in HOTELISH
            near = place_geo is not None and haversine_km((float(r["lat"]), float(r["lon"])), place_geo[:2]) <= BRAND_NEAR_KM
            if not (brand_unique(hotel) and hotelish and not extra and near):
                continue
        if not distinct and significant(strip_parens(hotel["n"]), place_tokens) & BRAND and category != "tourism" \
                and (category, r.get("type")) not in HOTELISH and not whole:
            continue          # brand + place only ('Four Seasons Hotel Seoul'): it must be a hotel
        lat, lon = float(r["lat"]), float(r["lon"])
        if place_geo:
            km = haversine_km((lat, lon), place_geo[:2])
            short = short_name(hotel["n"])
            exact_hotel = (category == "tourism" and km <= EXACT_HOTEL_KM and len(significant(short)) >= 2
                           and contains_name(short, r))
            if km > place_geo[2] and not exact_hotel:
                doubtful = doubtful or (r, f"{km:.0f} km from the place")
                continue
        elif not (r.get("category", r.get("class")) == "tourism" and (share >= 0.99 or common >= 2)):
            doubtful = doubtful or (r, "place not found, so the hit cannot be checked")
            continue
        accepted = (lat, lon, r)
        break
    return accepted, doubtful


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--src", default=DEFAULT_SRC)
    parser.add_argument("--offline", action="store_true")
    parser.add_argument("--limit", type=int, default=0, help="only the first N hotels that need a search (a trial run)")
    args = parser.parse_args()
    index_files = glob.glob(os.path.join(REPO, "hotels", "data", "index.*.json"))
    if len(index_files) != 1:
        sys.exit(f"expected one index file, found {index_files}")
    hotels = json.load(open(index_files[0], encoding="utf-8"))["hotels"]
    geo_dir = os.path.join(args.src, "geo")
    os.makedirs(geo_dir, exist_ok=True)
    nom = Nominatim(os.path.join(geo_dir, "geocode-cache.json"), args.offline)

    luxair = {}
    for h in json.load(open(os.path.join(args.src, "data", "hotels.json"), encoding="utf-8")):
        c = h.get("coords") or {}
        if isinstance(c.get("latitude"), (int, float)) and isinstance(c.get("longitude"), (int, float)) and (c["latitude"], c["longitude"]) != (0, 0):
            luxair[h["code"].lower()] = (c["latitude"], c["longitude"])

    for hotel in hotels:
        key = brand_key(hotel)
        BRAND_PLACES[key] = BRAND_PLACES.get(key, 0) + 1
    coords, review, searched = {}, [], 0
    started = time.monotonic()
    for number, hotel in enumerate(hotels, 1):
        hid = hotel["i"]
        if hotel["g"] == "l" and hid in luxair:
            lat, lon = luxair[hid]
            coords[hid] = [round(lat, 4), round(lon, 4), "luxair"]
            continue
        cc = COUNTRY_CODE.get(hotel["k"])
        if not cc:
            review.append((hotel, f"no country code for {hotel['k']!r}", None))
            continue
        if args.limit and searched >= args.limit:
            break
        searched += 1
        place_geo = geocode_place(nom, hotel["p"], cc) if hotel.get("p") else None
        place_tokens = {t for v in place_variants(hotel.get("p", "")) for t in tokens(v)} | set(tokens(hotel["k"]))
        names = [strip_parens(hotel["n"])]
        core = re.sub(rf"\b{re.escape(hotel['k'])}\b", "", core_name(hotel["n"]), flags=re.I).strip(" ,-")
        for variant in (short_name(hotel["n"]), core):
            if variant and variant not in names and significant(variant):
                names.append(variant)
        place_main = (place_variants(hotel["p"]) or [""])[0] if hotel.get("p") else ""
        queries = []
        for name in names:
            if place_main:
                queries.append(f"{name}, {place_main}")
            queries.append(name)
        found, first_doubt = None, None
        for query in queries:
            accepted, doubtful = judge(hotel, nom.search(query, cc), cc, place_geo, place_tokens)
            first_doubt = first_doubt or doubtful
            if accepted:
                found = accepted
                break
        if found:
            hit = found[2]
            osm_ref = f"{(hit.get('osm_type') or ' ')[0].upper()}{hit.get('osm_id')}" if hit.get("osm_id") else None
            coords[hid] = [round(found[0], 4), round(found[1], 4), "osm"] + ([osm_ref] if osm_ref else [])
        elif first_doubt:
            review.append((hotel, "doubtful hit: " + first_doubt[1], first_doubt[0]))
        else:
            review.append((hotel, "no hit" + ("" if place_geo else " (place not found either)"), None))
        if searched % 25 == 0:
            rate = (time.monotonic() - started) / searched
            print(f"{number}/{len(hotels)} searched {searched}, pins {len(coords)}, review {len(review)}, sent {nom.sent}, {rate:.1f}s/hotel", flush=True)
    nom.save()

    with open(os.path.join(geo_dir, "coords.json"), "w", encoding="utf-8") as handle:
        json.dump(coords, handle, ensure_ascii=False, indent=0, sort_keys=True)
    manual_path = os.path.join(geo_dir, "manual.json")
    manual = json.load(open(manual_path, encoding="utf-8")) if os.path.exists(manual_path) else {}
    review = [item for item in review if item[0]["i"] not in manual]       # placed by hand: not missing any more
    pinned = len(set(coords) | set(manual))
    lines = [
        "# Hotel Atlas map: hotels without a pin", "",
        f"{pinned} of {len(hotels)} hotels have a pin ({sum(1 for c in coords.values() if c[2] == 'luxair')} from the Luxair data, "
        f"{sum(1 for c in coords.values() if c[2] == 'osm')} from OpenStreetMap, {len(set(manual) - set(coords))} by hand). "
        f"The {len(review)} below have none: no hit, or a hit that looked wrong. To add one by hand, put "
        "`\"<id>\": [lat, lon, \"manual\"]` into geo/manual.json and run export.py again.", "",
        "| Region | Country | Hotel | Place | Why | Best candidate | id |", "|---|---|---|---|---|---|---|",
    ]
    for hotel, why, candidate in sorted(review, key=lambda x: (x[0]["r"], x[0]["k"], x[0]["n"])):
        cand = ""
        if candidate:
            cand = f"[{(candidate.get('display_name') or '')[:70]}](https://www.openstreetmap.org/?mlat={candidate['lat']}&mlon={candidate['lon']}#map=15/{candidate['lat']}/{candidate['lon']})"
        cell = lambda s: str(s).replace("|", "/")
        lines.append(f"| {hotel['r']} | {cell(hotel['k'])} | {cell(hotel['n'])} | {cell(hotel.get('p', ''))} | {cell(why)} | {cand} | `{hotel['i']}` |")
    with open(os.path.join(geo_dir, "review.md"), "w", encoding="utf-8") as handle:
        handle.write("\n".join(lines) + "\n")
    print(f"done: {pinned} pins with {len(manual)} by hand ({len(hotels)} hotels), {len(review)} for review, {nom.sent} requests sent")


if __name__ == "__main__":
    main()
