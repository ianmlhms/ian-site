#!/usr/bin/env python3
"""Hotel Atlas -> public data for ian.lu/hotels/.

Reads the research folders (out, out_wide, out_world, out_city and data/hotels.json) of the atlas working copy,
keeps hotels that fit or are borderline, cleans every text for a public page and writes compact, lazy-loadable files:

  hotels/data/index.<v>.json     what the list and the filters need (~327 KB)
  hotels/data/d-<region>-<n>.<v>.json   the detail of one region, loaded when a card opens
  hotels/data/geo.<v>.json       coordinates, loaded when the map opens
  hotels/data/trip.<v>.json      opening months and room capacities, loaded when a trip is set
  hotels/data/beach.<v>.json     metres to a mapped beach, loaded when a radius is set
  hotels/index.html              its <meta name="hotels-data"> tag is rewritten with the data version <v>

Public rules (the page is on the open web):
  * nothing about who looked at the hotels or how, no private notes, no stay / trip information;
  * no names, ages or relations of private people: texts are rewritten or dropped by privacy_clean();
  * other people's reviews: at most ONE short excerpt (<= 15 words) per hotel, with source, date and a link;
  * scores come with a link to the TripAdvisor / Booking.com listing where one is known.

    python3 scripts/hotels/export.py [--src PATH] [--report]
"""
from __future__ import annotations

import argparse
import collections
import hashlib
import json
import os
import re
import sys
from urllib.parse import urlparse

from websites import NOT_OWN_SITE, URL

REPO = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
OUT = os.path.join(REPO, "hotels", "data")
PAGE = os.path.join(REPO, "hotels", "index.html")
DEFAULT_SRC = os.path.expanduser("~/Library/CloudStorage/OneDrive-Mulheims/hotel-atlas")
CHUNK_BYTES = 310 * 1024
INDEX_BYTES = 335_070 + 2_000   # map release index plus room for trip and chunk names
BEACH_BYTES = 64 * 1024
ALL_MONTHS = (1 << 12) - 1
MAX_QUOTE_WORDS = 15

# ---------------------------------------------------------------- places
COUNTRY_FIX = {
    "USA": "United States", "Great Britain": "United Kingdom", "Türkiye": "Turkey", "Albanien": "Albania",
    "Ungarn": "Hungary", "Norwegen": "Norway", "Slowenien": "Slovenia",
    "Saint-Barthelemy (France)": "Saint Barthélemy", "Saint Barthelemy": "Saint Barthélemy", "St. Barts": "Saint Barthélemy",
    "St Vincent and the Grenadines": "Saint Vincent and the Grenadines", "Turks and Caicos": "Turks and Caicos Islands",
    "Saint-Martin (France)": "Saint Martin", "Saint Martin (French)": "Saint Martin", "Reunion": "Réunion",
    "St Kitts and Nevis": "Saint Kitts and Nevis", "Guadeloupe (France)": "Guadeloupe",
}
AFRICA = {"Morocco", "Egypt", "Tunisia", "Cape Verde", "Senegal"}
MIDDLE_EAST = {"United Arab Emirates"}
CITY_GROUP_REGION = {
    "Southern Europe": "Europe", "Western Europe": "Europe", "Northern & Eastern Europe": "Europe",
    "Americas": "Americas", "Asia": "Asia", "Middle East": "Middle East", "Africa": "Africa", "Oceania": "Oceania",
}
GROUPS = ("l", "w", "o", "c")        # LuxairTours hotels, other Luxair nonstop destinations, worldwide, city hotels


def fix_country(name):
    return COUNTRY_FIX.get(name, name) if name else name


def region_of(country):
    if country in AFRICA:
        return "Africa"
    if country in MIDDLE_EAST:
        return "Middle East"
    return "Europe"


# ---------------------------------------------------------------- privacy: text cleaning
# Pass 1: wording that is fine for strangers once rephrased (hotel facts, not people).
REWRITES = [
    (re.compile(r",?\s*chef Ian Webber", re.I), ""),
    (re.compile(r"\s*\((?:per |via |from |according to )?Luxair(?:Tours)?\)", re.I), ""),
    (re.compile(r",?\s*(?:per|according to|says|says that)\s+Luxair(?:Tours)?\b", re.I), ""),
    (re.compile(r"\bkids?(?:'s|s')\b|\bkids'", re.I), "children's"),
    (re.compile(r"\bkid-friendly\b", re.I), "child-friendly"),
    (re.compile(r"\bkids?\b", re.I), "children"),
    (re.compile(r"\bteens?(?:'s?)?(?=[ -](?:club|programme|program|lounge|area|areas|facilities|activities|disco|setup|set-up|offer|room|space|zone))", re.I), "youth"),
    (re.compile(r"\bbooked\b", re.I), "reserved"),
]
# Pass 2: clauses about the age of the guests (a stranger does not need them) are removed.
TEEN_CLAUSES = [
    re.compile(r"(?:,\s*|\s+and\s+|\s*;\s*|\s+with\s+|\s+plus\s+)?\b(?:the (?:hotel|resort|lodge|property) is )?(?:modern and )?teen(?:ager)?s?(?:\s*\(?(?:aged\s+)?\d{1,2}\s*(?:\+|-\s*\d{1,2})\)?|\s+\d{1,2}\+|\s+aged\s+\d{1,2}(?:-\d{1,2})?|\s+under\s+\d+)?[ -](?:\w+ ){0,2}?(?:accepted|welcome[d]?|allowed|ok|okay|friendly|admitted|fine)\b(?:\s+with (?:a |an )?(?:parent|adult|guardian))?(?:\s*\([^()]*\bage\b[^()]*\))?(?:\s+(?:per|by|in|according to)\s+[A-Za-z.\s]*?(?:Q&A|FAQ|listing|policy|source|sources|reviews?|site|website))?", re.I),
    re.compile(r"(?:,\s*|\s+and\s+|\s*;\s*)(?:so )?(?:children|guests)(?: aged| of)?\s*\d{1,2}\s*[-+]\s*\d{0,2}\s*(?:are |is )?(?:accepted|welcome[d]?|allowed)", re.I),
    re.compile(r"\bso teens?(?: under \d+)? (?:are|is) not (?:accepted|welcome|allowed)", re.I),
]
TEEN_NOT_ACCEPTED = (re.compile(r"\bso teens?(?: under \d+)? (?:are|is) not (?:accepted|welcome|allowed)", re.I), "so younger guests are not accepted")

LONG_QUOTE = (
    r"[\"\u201c](?:[^\"\u201d\s]+\s+){2,}[^\"\u201d\s]+[\"\u201d]"
    r"|(?<![\w])'(?:[\w,.!?\u0001-\u0003-]+ ){3,}[\w,.!?\u0001-\u0003-]+'(?![\w])"
)
MASK = {",": "\u0001", ";": "\u0002", ".": "\u0003"}


def _mask_quotes(text):
    """Punctuation inside a long quote must not split the text; it is restored afterwards."""
    return re.sub(LONG_QUOTE, lambda m: "".join(MASK.get(c, c) for c in m.group(0)), text)


def _unmask(text):
    return text.replace("\u0001", ",").replace("\u0002", ";").replace("\u0003", ".")


# Pass 3: anything that still names a person, a stay or the way the data was found is cut out, clause by clause.
BLOCK = re.compile(
    r"teen|\bkids?\b|\b(?:ian|quinn|maureen|raoul|papa|mama|mummy|mum|mom)\b|mulheim"
    r"|\b(?:we|our|ours|ourselves|my|mine)\b|(?-i:\bus\b)|\b12\s*[-+]\s*\d{0,2}|\b1[2-7]\s*-year|\bage[sd]?\s+1[2-7]\b|\bunder\s+1[2-7]\b"
    r"|\bparents?\b|\bstayed\b|\bbooked\b|ownstay|\bour (?:stay|trip)\b|\b(?:the|this|our|your) famil(?:y|ies)\b(?![- ]?(?:run|owned|friendly|managed|operated|business|hotel|estate|resort|section|suite|room|area|villa|pool|cottage|style))"
    r"|\bfamilies with\b|\bfor (?:a )?famil(?:y|ies) (?:trip|holiday)\b|\b(?:his|her|their|the) son\b|(?-i:\bdad\b)|youngsters?"
    r"|connector|snippet|\b40[0-9]\b|existing record|\bour file\b|\bthis file\b|\bagents?\b|hotels\.json|\bbatch\b|\bLuxair(?:Tours)?\b"
    r"|" + LONG_QUOTE +
    r"|\breference\b|famil(?:y|ies)['\u2019]s?\b|\bown (?:stay|visit)\b|\bpassed? all rules\b|\bpasses all\b|\bbenchmark\b|quellenhof-style|\bkept as the\b|(?-i:\bScore [0-9](?:\.\d)?\b)|\bscore left\b|\bshares research\b|\bnot rated\b"
    r"|\bresearch(?:ed)?\b|existing (?:file|record)|earlier atlas|\bper the \w+ record\b|(?-i:\bI (?:could|can|would|did|found|have|am|was|think|checked|couldn)|\bI')"
    r"|\bAPI\b|claude|\bLLM\b|\bscrap(?:ed|ing)\b|\bbrief\b|\bpass [123]\b|\bsearch results?\b|\bwebfetch\b|\bresearch(?:ed)? (?:by|file)\b",
    re.I,
)
SENTENCE_SPLIT = re.compile(r"(?<=[.!?])\s+(?=[A-Z0-9\"'(])")


def _canon(text):
    return re.sub(r"[\s.]+$", "", (text or "").strip()).lower()


def _normalise(text):
    for pattern, repl in REWRITES:
        text = pattern.sub(repl, text)
    text = TEEN_NOT_ACCEPTED[0].sub(TEEN_NOT_ACCEPTED[1], text)
    for pattern in TEEN_CLAUSES:
        text = pattern.sub("", text)
    return re.sub(r"\s+([,;.])", r"\1", re.sub(r"\s{2,}", " ", text)).strip()


def _drop_blocked_parentheses(text):
    return re.sub(r"\s*\([^()]*\)", lambda m: "" if BLOCK.search(m.group(0)) else m.group(0), text)


def _split_commas(text):
    """Split at ', ' outside parentheses."""
    pieces, depth, start = [], 0, 0
    for i, ch in enumerate(text):
        if ch == "(":
            depth += 1
        elif ch == ")":
            depth = max(0, depth - 1)
        elif ch == "," and depth == 0 and text[i + 1:i + 2] == " ":
            pieces.append(text[start:i])
            start = i + 2
    pieces.append(text[start:])
    return pieces


def _clean_part(part):
    """A sentence piece: the comma clauses that trip BLOCK are cut; if the opening clause trips it the piece goes."""
    if not BLOCK.search(part):
        return part
    pieces = _split_commas(part)
    if BLOCK.search(pieces[0]):
        return ""
    kept = [piece for piece in pieces if not BLOCK.search(piece)]
    if kept and re.match(r"(?:and|but|so|while|though)\s", kept[0], re.I):
        kept[0] = re.sub(r"^(?:and|but|so|while|though)\s+", "", kept[0], flags=re.I)
    return ", ".join(kept)


SENTENCE_FIELDS = {"fitReason", "fitNotes", "food.summary", "styleNotes"}


def privacy_clean(text, stats=None, field="text", short=None):
    """Public-safe version of a free-text field, or None when nothing safe is left. stats counts what was touched."""
    if not isinstance(text, str):
        return None
    original = text
    short = (field not in SENTENCE_FIELDS) if short is None else short
    text = _drop_blocked_parentheses(_mask_quotes(_normalise(text)))
    sentences = []
    for sentence in SENTENCE_SPLIT.split(text):
        parts = [_clean_part(part) for part in re.split(r";\s+", sentence)]
        sentence = "; ".join(part for part in parts if part.strip())
        sentence = sentence.strip(" ,;")
        if sentence:
            sentence = sentence[0].upper() + sentence[1:]
            sentences.append(sentence if short or sentence[-1] in ".!?)\"'" else sentence + ".")
    result = _unmask(" ".join(sentences)).strip()
    result = re.sub(r"\s+([,;.])", r"\1", result)
    result = re.sub(r"\(\s*\)", "", result)
    if len(result) < (3 if short else 18):
        result = None
    if result:
        result = result[0].upper() + result[1:]
        if BLOCK.search(result):      # a rare leftover (quote cut in half): better no text than a risky one
            result = None
    if stats is not None and _canon(result) != _canon(original):
        stats[(field, "dropped" if result is None else "rewritten")] += 1
        if len(stats["examples"][field]) < 3:
            stats["examples"][field].append((original[:140], (result or "")[:140]))
    return result


def clean_list(items, stats, field, limit=4):
    out = []
    for item in items or []:
        cleaned = privacy_clean(item, stats, field, short=True) if isinstance(item, str) else None
        if cleaned and cleaned.rstrip(".") not in (o.rstrip(".") for o in out):
            out.append(cleaned.rstrip("."))
        if len(out) >= limit:
            break
    return out


# ---------------------------------------------------------------- one review excerpt per hotel
SOURCE_WORDS = (
    ("tripadvisor", "TripAdvisor"), ("booking", "Booking.com"), ("holidaycheck", "HolidayCheck"),
    ("google", "Google"), ("expedia", "Expedia"), ("hotels.com", "Hotels.com"),
)
MONTHS = {m: i + 1 for i, m in enumerate("jan feb mar apr may jun jul aug sep oct nov dec".split())}
QUOTE = re.compile(r"[\"\u201c]([^\"\u201d]{8,400})[\"\u201d]|(?<![\w])'([^']{12,300})'(?![\w])")
NEGATIVE = re.compile(r"disappoint|average|poor|bad|terrible|dated|bland|cold|rude|awful|worst|overpriced|mediocre|tasteless|unimpressed|\bnot\b|\bnever\b|\bno\b|n't|slow|dirty|noisy", re.I)
FOOD_WORDS = re.compile(r"food|dinner|restaurant|breakfast|meal|menu|chef|cuisine|dining|buffet|service|staff", re.I)
ISO = re.compile(r"\b(20\d\d)-(\d\d)(?:-\d\d)?\b")
MON_YEAR = re.compile(r"\b(?:\d{1,2}\s+)?(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.?(?:\s+\d{1,2},)?\s+(20\d\d)\b", re.I)


def _entry_date(entry):
    m = ISO.search(entry)
    if m and 1 <= int(m.group(2)) <= 12:
        return int(m.group(1)), int(m.group(2))
    m = MON_YEAR.search(entry)
    if m:
        return int(m.group(2)), MONTHS[m.group(1).lower()[:3]]
    return None


def _entry_source(entry):
    low = entry.lower()
    if re.search(r"\bta\b", low):
        return "tripadvisor", "TripAdvisor"
    for key, label in SOURCE_WORDS:
        if key in low:
            return key, label
    return None


def _source_url(key, label, record):
    if key == "tripadvisor":
        ta = record.get("tripadvisor") or {}
        if ta.get("locationId"):
            return f"https://www.tripadvisor.com/Hotel_Review-d{ta['locationId']}"
    for url in map(clean_url, record.get("sources") or []):
        if url and key in urlparse(url).netloc.lower():
            return url
    return None


def pick_quote(record, stats):
    """One short, positive-neutral excerpt: (text, source label, 'Mon YYYY', url) or None."""
    evidence = record.get("reviewEvidence") or []
    if isinstance(evidence, str):
        evidence = [evidence]
    candidates = []
    for entry in evidence:
        if not isinstance(entry, str):
            continue
        source, date = _entry_source(entry), _entry_date(entry)
        if not source or not date:
            continue
        url = _source_url(*source, record)
        if not url:
            continue
        for match in QUOTE.finditer(entry):
            text = re.sub(r"\s*\.\.\.\s*", " ... ", match.group(1) or match.group(2)).strip(" .,;")
            parts = [p.strip(" .,;") for p in text.split(" ... ") if len(p.split()) >= 4]
            if not parts:
                continue
            text = parts[0]
            words = len(text.split())
            if words < 4 or words > MAX_QUOTE_WORDS or BLOCK.search(text) or re.search(r"[0-9]{3,}|https?:|www\.", text):
                continue
            if not text[0].isalpha() and text[0] not in "'\u2018":
                continue
            candidates.append((bool(FOOD_WORDS.search(text)) and not NEGATIVE.search(text), date, text, source[1], url))
    if not candidates:
        stats["noQuote"] += 1
        return None
    candidates.sort(key=lambda c: (c[0], c[1]), reverse=True)
    _, (year, month), text, label, url = candidates[0]
    return text, label, f"{list(MONTHS)[month - 1].capitalize()} {year}", url


# ---------------------------------------------------------------- record building
def clean_url(value):
    """First token of a source string, when it is a plain http(s) address (notes like '(via ...)' are cut off)."""
    if not isinstance(value, str) or not value.strip():
        return None
    url = value.strip().split()[0].rstrip(",;)")
    if not re.match(r"^https?://[^\s\"'<>]+$", url) or "luxairtours" in url.lower():
        return None
    return url


def num(value):
    return value if isinstance(value, (int, float)) and not isinstance(value, bool) else None


def forbes_of(value):
    if not isinstance(value, str):
        return None
    m = re.match(r"(Five|Four)-Star (2025|2026)\b", value)
    return (5 if m.group(1) == "Five" else 4, m.group(2)) if m else None


def beach_kind(beach):
    kind = ((beach or {}).get("type") or "").lower() if isinstance(beach, dict) else ""
    if kind.startswith("own"):
        return "own"
    if kind == "city":
        return "city"
    if kind.startswith(("public", "shuttle", "rocky")):
        return "near"
    if kind.startswith(("mountain", "lake", "countryside")) or kind.startswith("none"):
        return "none"
    return "other" if kind else ""


STAY_DATES = re.compile(
    r",?\s*(?:for\s+)?(?:\d{1,2}\s*[-\u2013]\s*\d{1,2}\s+(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.?\s+20\d\d"
    r"|\d{1,2}\s+(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s*[-\u2013]\s*\d{1,2}\s+(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+20\d\d)",
    re.I,
)


def strip_stay_dates(text):
    """A price quoted for exact check-in dates says when somebody wanted to travel; keep the amount, drop the dates."""
    return STAY_DATES.sub("", text) if isinstance(text, str) else None


def usable_price(text):
    text = strip_stay_dates(text)
    if not text or not re.search(r"\d", text) or re.match(r"\s*(?:not checked|no (?:current )?(?:rate|price)|not found|unknown)", text, re.I):
        return None
    return text


def adult_areas(text):
    """Only adults-only areas are worth a line; policies about children are not."""
    if isinstance(text, str) and re.search(r"adult|\b1[5-8]\+", text, re.I) and not re.match(r"children", text, re.I):
        return text
    return None


def served_dinner(r):
    venue = (r.get("halfBoardVenue") or "").lower()
    return bool(r.get("hbMenu") is True or r.get("alaCarte") or re.match(r"(?:à|a) la carte|choice|set menu", venue))


def build(record, group, base, rid, stats):
    country = fix_country(record.get("country") or (base or {}).get("country"))
    city = record.get("city") or (base or {}).get("city") or record.get("destination") or (base or {}).get("destination")
    if group == "c":
        region = CITY_GROUP_REGION.get(record.get("cityGroup"), "Europe")
    elif group == "o":
        region = record.get("region") or region_of(country)
    else:
        region = region_of(country)
    ta = record.get("tripadvisor") if isinstance(record.get("tripadvisor"), dict) and record["tripadvisor"].get("score") else (base or {}).get("tripadvisor")
    ta = ta if isinstance(ta, dict) and num(ta.get("score")) else None
    bk = record.get("booking") if isinstance(record.get("booking"), dict) and num(record["booking"].get("score")) else None
    food = record.get("food") if isinstance(record.get("food"), dict) else {}
    forbes = forbes_of(record.get("forbes"))
    beach = beach_kind(record.get("beach"))
    is_city = group == "c" or beach == "city"
    rooms = record.get("rooms") if isinstance(record.get("rooms"), int) and record["rooms"] > 0 else None
    padel, tennis = record.get("padel") is True, record.get("tennis") is True
    flags = {
        "i": rid, "n": record["name"].strip(), "p": (city or "").strip(), "k": country, "r": region, "g": group,
        "f": 1 if record.get("fitStatus") == "fit" else 0,
    }
    for key, value in (
        ("m", rooms), ("fs", num(food.get("score"))), ("fb", forbes[0] if forbes else None),
        ("ta", [ta["score"], ta.get("count")] if ta else None), ("bk", [bk["score"], bk.get("count")] if bk else None),
        ("bt", beach or None), ("st", (record.get("style") or "").split("-")[0] or None),
    ):
        if value is not None:
            flags[key] = value
    if padel:
        flags["pd"] = 1
    if tennis:
        flags["tn"] = 1
    if is_city:
        flags["cy"] = 1
    if served_dinner(record):
        flags["sd"] = 1
    if record.get("hbMenu") is True:
        flags["hb"] = 1
    if record.get("adultsOnly") is True:
        flags["ao"] = 1

    quote = pick_quote(record, stats)
    sources = []
    seen = set()
    for url in map(clean_url, record.get("sources") or []):
        if not url:
            continue
        host = urlparse(url).netloc.lower().removeprefix("www.")
        if not host or "luxairtours" in host or host in seen:
            continue
        seen.add(host)
        sources.append([host, url])
    detail = {
        "why": privacy_clean(record.get("fitReason"), stats, "fitReason"),
        "note": privacy_clean(record.get("fitNotes"), stats, "fitNotes"),
        "food": privacy_clean(food.get("summary"), stats, "food.summary"),
        "dinner": privacy_clean(record.get("dinnerFormat"), stats, "dinnerFormat"),
        "via": privacy_clean(record.get("servedDinnerVia"), stats, "servedDinnerVia"),
        "carte": clean_list(record.get("alaCarte"), stats, "alaCarte", 8),
        "style": privacy_clean(record.get("styleNotes"), stats, "styleNotes"),
        "beach": privacy_clean((record.get("beach") or {}).get("notes") if isinstance(record.get("beach"), dict) else None, stats, "beach.notes"),
        "like": clean_list(record.get("praise"), stats, "praise"),
        "bad": clean_list(record.get("complaints"), stats, "complaints"),
        "season": privacy_clean(record.get("season"), stats, "season", short=True),
        "price": privacy_clean(usable_price(record.get("priceHint")), stats, "priceHint"),
        "area": privacy_clean(record.get("location"), stats, "location"),
        "brk": privacy_clean(record.get("breakfast"), stats, "breakfast"),
        "sea": record.get("seaViewRooms") if record.get("seaViewRooms") in ("all", "most", "some", "none") else None,
        "ao": privacy_clean(adult_areas(record.get("ageLimitedAreas")), stats, "ageLimitedAreas"),
        "ext": clean_list(record.get("extras"), stats, "extras", 8),
        "mk": privacy_clean(record.get("michelinKeys"), stats, "michelinKeys", short=True),
        "opened": record.get("opened") if isinstance(record.get("opened"), int) else None,
        "reno": record.get("lastRenovated") if isinstance(record.get("lastRenovated"), int) else None,
        "n": num(record.get("restaurants")),
        "sports": clean_list(record.get("otherSports"), stats, "otherSports", 6),
        "fb": f"Forbes Travel Guide {'Five' if forbes[0] == 5 else 'Four'}-Star {forbes[1]}" if forbes else None,
        "tau": f"https://www.tripadvisor.com/Hotel_Review-d{ta['locationId']}" if ta and ta.get("locationId") else None,
        "bku": next((u for u in map(clean_url, record.get("sources") or []) if u and "booking.com" in urlparse(u).netloc), None),
        "q": list(quote) if quote else None,
        "src": sources[:8],
        "chk": record.get("checked") if isinstance(record.get("checked"), str) else None,
    }
    detail = {k: v for k, v in detail.items() if v not in (None, [], "")}
    return flags, detail


# ---------------------------------------------------------------- reading the atlas
def read_json(path):
    try:
        with open(path, encoding="utf-8") as handle:
            return json.load(handle)
    except (OSError, json.JSONDecodeError) as error:
        print(f"skip {path}: {error}", file=sys.stderr)
        return None


def folder(src, name):
    root = os.path.join(src, name)
    for entry in sorted(os.listdir(root)):
        if entry.endswith(".json") and not entry.startswith("_"):
            data = read_json(os.path.join(root, entry))
            if isinstance(data, dict) and data.get("name"):
                yield entry[:-5], data


def normalise_name(name):
    return re.sub(r"[^a-z0-9]+", "", name.lower())


def research_entries(src, skipped):
    base_hotels = {h["code"]: h for h in read_json(os.path.join(src, "data", "hotels.json")) or []}
    for group, name in (("l", "out"), ("w", "out_wide"), ("o", "out_world"), ("c", "out_city")):
        for stem, record in folder(src, name):
            if record.get("fitStatus") not in ("fit", "borderline"):
                skipped[(group, record.get("fitStatus"))] += 1
                continue
            base = base_hotels.get(record.get("code") or stem) if group == "l" else None
            if group == "l" and not base:
                print(f"no base data for {stem}", file=sys.stderr)
                continue
            yield record, group, base, stem.lower()


def valid_fact(value, maximum):
    return value is None or type(value) is int and 0 <= value <= maximum


def valid_beach(data, ids):
    return isinstance(data, dict) and all(
        rid in ids and type(metres) is int and 0 <= metres <= 10_000 for rid, metres in data.items()
    )


def size_limit(name):
    return {"index": INDEX_BYTES, "beach": BEACH_BYTES}.get(name, CHUNK_BYTES)


def trip_facts(src, ids):
    data = read_json(os.path.join(src, "derived", "trip-facts.json"))
    if not isinstance(data, dict) or set(data) != ids:
        raise ValueError("trip-facts.json must cover exactly the published hotel ids")
    result = {}
    for rid, row in sorted(data.items()):
        if not isinstance(row, dict) or set(row) != {"monthMask", "r3", "r4", "why"}:
            raise ValueError(f"invalid trip fact fields for {rid}")
        values = [row["monthMask"], row["r3"], row["r4"]]
        if not all(valid_fact(value, limit) for value, limit in zip(values, (ALL_MONTHS, 1, 1))):
            raise ValueError(f"invalid trip fact values for {rid}")
        if not isinstance(row["why"], str) or not row["why"].strip():
            raise ValueError(f"missing trip fact rationale for {rid}")
        result[rid] = values
    return result


OTHER_PLATFORMS = re.compile(
    r"(?:^|\.)(?:kayak|trivago|hotelscombined|hotelsclick|priceline|travelocity|orbitz|"
    r"trip|vrbo|hostelworld|holidaycheck|lastminute|traveloka|makemytrip|halalbooking)\.", re.I
)


def valid_website(value):
    if not isinstance(value, str) or not URL.fullmatch(value) or "\\" in value:
        return False
    try:
        parsed = urlparse(value)
        host = parsed.hostname
        return bool(host and "." in host and not parsed.username and not parsed.password
                    and not NOT_OWN_SITE.search(host) and not OTHER_PLATFORMS.search(host)
                    and parsed.port in (None, 80, 443))
    except ValueError:
        return False


def hotel_websites(src, ids):
    data = read_json(os.path.join(src, "geo", "websites.json"))
    if not isinstance(data, dict):
        raise ValueError("expected a website dictionary in websites.json")
    result = {}
    for rid, url in data.items():
        if rid not in ids or not valid_website(url) or urlparse(url).hostname == "simec.conanp.gob.mx":
            print(f"skip websites.json: invalid website or unpublished hotel {rid}", file=sys.stderr)
            continue
        result[rid] = urlparse(url)._replace(query="", fragment="").geturl()
    return result


def coordinates(src, ids):
    pins = {}
    for name in ("coords.json", "manual.json"):
        path = os.path.join(src, "geo", name)
        if name == "manual.json" and not os.path.exists(path):
            continue
        data = read_json(path)
        if not isinstance(data, dict):
            raise ValueError(f"expected a coordinate dictionary in {name}")
        for rid, point in data.items():
            if rid not in ids:
                continue
            lat, lon = map(num, point[:2]) if isinstance(point, list) and len(point) >= 2 else (None, None)
            if lat is None or lon is None or not (-90 <= lat <= 90 and -180 <= lon <= 180):
                print(f"skip {name}: invalid coordinates for {rid}", file=sys.stderr)
                continue
            pins[rid] = [round(lat, 4), round(lon, 4)]
    return dict(sorted(pins.items()))


def compact(data):
    return json.dumps(data, ensure_ascii=False, separators=(",", ":")).encode("utf-8")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--src", default=DEFAULT_SRC)
    parser.add_argument("--report", action="store_true")
    args = parser.parse_args()
    stats = collections.Counter()
    stats["examples"] = collections.defaultdict(list)
    skipped = collections.Counter()
    entries = [build(record, group, base, rid, stats)
               for record, group, base, rid in research_entries(args.src, skipped)]

    # the same hotel in two sets: keep the first (Luxair data before the wider passes)
    seen, unique = {}, []
    for flags, detail in entries:
        key = (normalise_name(flags["n"]), flags["k"])
        if key in seen:
            stats["duplicates"] += 1
            continue
        seen[key] = flags["i"]
        unique.append((flags, detail))
    ids = [f["i"] for f, _ in unique]
    assert len(ids) == len(set(ids)), "duplicate ids"
    pins = coordinates(args.src, set(ids))
    beach = read_json(os.path.join(args.src, "geo", "beach.json"))
    if not valid_beach(beach, set(ids)):
        raise ValueError("beach.json must map published hotel ids to integer distances in 0..10000 metres")
    beach = dict(sorted(beach.items()))
    trip = trip_facts(args.src, set(ids))
    websites = hotel_websites(args.src, set(ids))

    # detail chunks by region, split by country so each file stays small
    chunks = []          # [(name, [ids])]
    by_region = collections.defaultdict(list)
    for flags, detail in unique:
        if flags["i"] in websites:
            detail = {**detail, "web": websites[flags["i"]]}
        by_region[flags["r"]].append((flags, detail))
    chunk_files = {}
    for region in sorted(by_region):
        members = sorted(by_region[region], key=lambda e: (e[0]["k"] or "", e[0]["n"]))
        slug = re.sub(r"[^a-z]+", "-", region.lower()).strip("-")
        part, size = [], 1  # closing brace, each country contributes its entries and one separator
        groups_by_country = collections.OrderedDict()
        for entry in members:
            groups_by_country.setdefault(entry[0]["k"], []).append(entry)
        batches = []
        for country_entries in groups_by_country.values():
            weight = len(compact({f["i"]: d for f, d in country_entries})) - 1
            if part and size + weight > CHUNK_BYTES:
                batches.append(part)
                part, size = [], 1
            part.extend(country_entries)
            size += weight
        if part:
            batches.append(part)
        for number, batch in enumerate(batches, 1):
            chunk_files[f"d-{slug}-{number}"] = {flags["i"]: detail for flags, detail in batch}
            for flags, _ in batch:
                flags["x"] = f"d-{slug}-{number}"

    # versioned file names: the content hash is in the name, so a cache never serves an old file
    digest = hashlib.sha256()
    for name in sorted(chunk_files):
        digest.update(json.dumps(chunk_files[name], sort_keys=True, ensure_ascii=False).encode())
    digest.update(json.dumps([f for f, _ in unique], sort_keys=True, ensure_ascii=False).encode())
    digest.update(compact(pins))
    digest.update(compact(trip))
    digest.update(compact(beach))
    version = digest.hexdigest()[:8]
    chunk_names = sorted(chunk_files)
    for flags, _ in unique:
        flags["x"] = chunk_names.index(flags["x"])
    index = {
        "v": version,
        "geo": "geo",
        "trip": "trip",
        "beach": "beach",
        "chunks": chunk_names,
        "n": collections.Counter(f["g"] for f, _ in unique),
        "hotels": sorted((f for f, _ in unique), key=lambda f: (f["r"], f["k"] or "", f["n"])),
    }
    datasets = {"index": index, "geo": pins, "trip": trip, "beach": beach, **chunk_files}
    files = {name: compact(data) for name, data in datasets.items()}
    sizes = {name: len(data) for name, data in files.items()}
    for name, size in sizes.items():
        limit = size_limit(name)
        if size > limit:
            raise ValueError(f"{name} is {size} bytes, over the {limit} byte limit")

    os.makedirs(OUT, exist_ok=True)
    for old in os.listdir(OUT):
        if old.endswith(".json"):
            os.remove(os.path.join(OUT, old))
    for name, data in files.items():
        path = os.path.join(OUT, f"{name}.{version}.json")
        with open(path, "wb") as handle:
            handle.write(data)
    if os.path.exists(PAGE):
        html = open(PAGE, encoding="utf-8").read()
        html = re.sub(r'(<meta name="hotels-data" content=")[^"]*(")', rf"\g<1>{version}\g<2>", html)
        open(PAGE, "w", encoding="utf-8").write(html)

    counts = collections.Counter((f["g"], "fit" if f["f"] else "borderline") for f, _ in unique)
    print(f"version {version}: {len(unique)} hotels, {len(chunk_files)} detail files")
    print(f"  {len(pins)} pins, geo file: {sizes['geo']} bytes")
    print(f"  {len(beach)} beach distances, beach file: {sizes['beach']} bytes")
    print(f"  {len(websites)} hotel websites, trip file: {sizes['trip']} bytes")
    for g in GROUPS:
        print(f"  group {g}: fit {counts[(g, 'fit')]}  borderline {counts[(g, 'borderline')]}")
    print("  skipped:", dict(skipped), "duplicates:", stats["duplicates"], "without a usable review excerpt:", stats["noQuote"])
    print("  sizes (KB):", {k: round(v / 1024) for k, v in sizes.items()})
    if args.report:
        print("privacy rewrites:")
        for (field, how), n in sorted((k, v) for k, v in stats.items() if isinstance(k, tuple)):
            print(f"  {field:16} {how:10} {n}")
            for before, after in stats["examples"][field][:2] if how == "rewritten" else []:
                print(f"      {before!r}\n   -> {after!r}")


if __name__ == "__main__":
    main()
