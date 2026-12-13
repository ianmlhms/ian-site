#!/usr/bin/env python3
"""Derive private opening-month and room-capacity facts for the Hotel Atlas.

Run before export.py after updating the research. Hand overrides live beside the
facts in the private derived directory. The report stays there with the evidence.
"""
from __future__ import annotations

import argparse
import collections
import json
import random
import re
from pathlib import Path

from export import ALL_MONTHS, DEFAULT_SRC, fix_country, normalise_name, research_entries, valid_fact

MONTHS = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split()
MONTH = r"jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?"
BOUNDARY = rf"(?:(?:early|mid|late|end of|start of)[ -])?(?:\d{{1,2}} )?(?:{MONTH})\.?(?: \d{{1,2}}\b)?(?: 20\d\d)?"
RANGE = rf"(?P<start>{BOUNDARY})(?:/{BOUNDARY})?\s*(?:-|\bto\b|\bthrough\b)\s*(?:{BOUNDARY}/)?(?P<end>{BOUNDARY})"
SPAN = re.compile(RANGE, re.I)
MONTH_TOKEN = re.compile(rf"\b({MONTH})\b", re.I)
YEAR_ROUND = r"(?:all year|year[ -]round)"
FULL_YEAR = re.compile(rf"^(?:(?:the )?hotel\s+|open\s+)?{YEAR_ROUND}\b|\b(?:hotel|open)\s+{YEAR_ROUND}\b", re.I)
DOUBT = re.compile(r"\b(?:unconfirmed|unknown|unverified|outdated|not (?:verified|confirmed|stated)|unclear|likely|sources disagree)\b", re.I)
SEASONAL = re.compile(r"\b(?:seasonal|clos\w*|open\w*|(?:summer|winter|ski) season|(?:summer and winter|winter and summer))\b", re.I)
TWO_SEASONS = re.compile(rf"^(?:ski season|winter) (?:about |\()?{RANGE}", re.I)
BARE_SPANS = re.compile(rf"{RANGE}(?:\s*\([^()]*\))?\.?$", re.I)
CAPACITY_NUMBERS = {
    **{str(n): n for n in range(1, 21)},
    **dict(zip("one two three four five six seven eight nine ten".split(), range(1, 11))),
}
N = r"(?:[1-9]|1\d|20|one|two|three|four|five|six|seven|eight|nine|ten)"
CAPACITY = re.compile(
    rf"(?:\b(?:sleeps?|sleeping|holds?|accommodates?|fit(?:s|ting)?|take(?:s)?|allows?|lists?|occupancy(?: of)?|"
    rf"max(?:imum)?(?: occupancy)?|up to|listed for|suitable for)\s+(?:up to |a maximum of )?|"
    rf"\b(?:for|list(?:ed)?|listed as)\s+)"
    rf"(?P<min>{N})(?:\s*[-–]\s*(?P<max>{N}))?\b(?P<unit>\s+\w+)?", re.I
)
ADULT_CHILD = re.compile(r"\b([1-4])\s*adults?\s*(?:\+|and|plus)\s*([1-4])(?:\s*[-–]\s*([1-4]))?\s*child", re.I)
DISALLOWED_UNIT = re.compile(r"^\s*(?:beds?|bunk|bedrooms?|nights?|rooms?|units?|suites?|villas?|euros?|EUR|GBP|USD|sqm|m2|years?|years?-old)", re.I)
CONNECTING = re.compile(r"\b(?:inter[ -]?)?connect(?:ing|ed)|\btwo rooms\b|\bjoining\b|\bjoined\b", re.I)
OCCUPANCY = re.compile(r"\b(?:rooms?|suites?|villas?|apartments?|cottages?|bungalows?|tents?|duplex|lodges?|penthouse|studio|residences?|chalet|units?|riads?|house|family|pavilions?|kings?|twins?|doubles?)\b", re.I)
NO_ROOMS = re.compile(r"^no\.?$|^no\s*\(max 2 guests per room\b|^no:\s*(?:listed )?rooms max 2 guests\b|rooms and suites max 2\b", re.I)
YES = re.compile(r"^yes\b", re.I)


def month_of(text):
    return MONTHS.index(MONTH_TOKEN.search(text).group(1)[:3].title())


def month_mask(start, end):
    return sum(1 << (start + n) % 12 for n in range((end - start) % 12 + 1))


def span_mask(match):
    return month_mask(month_of(match["start"]), month_of(match["end"]))


def closed_mask(match):
    start, end = match["start"].lower(), match["end"].lower()
    first, last = month_of(start), month_of(end)
    # Count only fully closed months. A reopening on the first leaves that month open.
    start_day, end_day = [re.search(r"\b\d{1,2}\b", boundary) for boundary in (start, end)]
    last_days = (31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31)
    partial_start = (bool(start_day and int(start_day[0]) > 1)
                     or bool(re.match(r"^(?:early|mid|late|end of)\b", start)))
    partial_end = (bool(end_day and int(end_day[0]) < last_days[last])
                   or bool(re.match(r"^(?:early|mid|late|start of)\b", end)))
    count = (last - first) % 12 + 1 - partial_start - partial_end
    return sum(1 << (first + partial_start + n) % 12 for n in range(max(0, count)))


def opening_months(season, closure):
    if closure:
        return None, "A temporary closure has no recurring month mask."
    if not season:
        return None, "No opening-season statement."
    text = re.sub(r"[–—]", "-", season.strip())
    if FULL_YEAR.search(text) and not re.search(r"\b(?:except|until|nearly|not verified)\b", text, re.I):
        return ALL_MONTHS, "Explicitly year-round."
    if DOUBT.search(text):
        return None, "The operating season is unconfirmed."
    if TWO_SEASONS.match(text):
        parts = list(SPAN.finditer(text))
        if len(parts) == 2 and re.search(r"\bsummer\b", text[parts[0].end():parts[1].start()], re.I):
            return span_mask(parts[0]) | span_mask(parts[1]), "Separate winter and summer windows."
    closed = re.match(r"^closed (?:about |~\s*)?" + RANGE, text, re.I)
    if closed and not re.search(r"\b20\d\d\b", text):
        return ALL_MONTHS ^ closed_mask(closed), "Complement of the fully closed months."
    first = re.split(r";(?![^()]*\))|(?<!approx)\.\s+(?!\d)", text, maxsplit=1, flags=re.I)[0].strip()
    first = re.sub(r"^(?:open |season(?:al)?[ ,]+|\d{4} season\s+)?(?:about |roughly |approx\.?\s+)?\(?(?:about )?", "", first, flags=re.I)
    if re.match(r"^seasonal?\s*\(", text, re.I):
        first = first.removesuffix(".").rstrip(")").split(";", 1)[0]
    ranges = re.split(r"\s*(?:,|\band\b)\s*(?=" + BOUNDARY + r")", first, flags=re.I)
    if not BARE_SPANS.fullmatch(ranges[0]):
        ranges = [first]
    separate = text.split(";")
    if len(separate) > 1 and all(BARE_SPANS.fullmatch(part.strip()) for part in separate):
        ranges = separate
    spans = [BARE_SPANS.fullmatch(part.strip()) for part in ranges]
    if all(spans):
        mask = 0
        for match in spans:
            mask |= span_mask(match)
        return mask, "Months touched by the stated opening window."
    explicit = re.search(r"\bopen (?:about )?" + RANGE, text, re.I)
    if explicit and not re.search(r"\b(?:pool|beach club|restaurant|spa)\b[^;.!]*$", text[:explicit.start()], re.I):
        return span_mask(explicit), "Months touched by the stated opening window."
    return None, "No specific hotel opening months established."


def capacity_range(match):
    first = CAPACITY_NUMBERS[match["min"].lower()]
    last = CAPACITY_NUMBERS[match["max"].lower()] if match["max"] else first
    return min(last, 4) if last >= first else 0


def room_capacity(text):
    if not text:
        return (None, None), "No capacity statement."
    if re.match(r"^connecting only\s*\.?$", text, re.I):
        return (0, 0), "The only stated option is separate connecting rooms."
    if NO_ROOMS.search(text):
        return ((0, None) if re.fullmatch(r"no\.?", text, re.I) else (0, 0)), "Explicit absence of a triple or a property-wide maximum of two."
    text = re.split(r"\bBooking\s+[234]-?adult|\b\d adults \d", text, maxsplit=1, flags=re.I)[0]
    # Multiple rooms in a search result or attached by a corridor do not establish single-unit occupancy.
    clauses = re.split(r";|,|\.(?=\s)|\bbut\b", text)
    capacity = 0
    for clause in clauses:
        if DOUBT.search(clause) and not re.search(r"\b(?:per|listed|sleeps?)\b", clause, re.I):
            continue
        if CONNECTING.search(clause) and not re.search(r"\bno (?:inter)?connecting\b", clause, re.I):
            continue
        if not (OCCUPANCY.search(clause) or OCCUPANCY.search(clauses[0])):
            continue
        for match in CAPACITY.finditer(clause):
            context = clause[:match.start()]
            if DISALLOWED_UNIT.match(match["unit"] or "") or re.search(r"\b(?:no|not|likely|ages?|child(?:ren)?)\b[^()]{0,20}$", context, re.I):
                continue
            suffix = clause[match.end("max") if match["max"] else match.end("min"):]
            if re.match(r"^\s*(?:\+|and|plus)\s*\d", suffix):
                continue
            if suffix.startswith("+") and not re.match(r"sleep|occupancy", match[0], re.I):
                continue
            capacity = max(capacity, capacity_range(match))
        if re.search(r"\bquadruple\b", clause, re.I) and not DOUBT.search(clause):
            capacity = max(capacity, 4)
        if re.search(r"\btriple (?:rooms?|suites?|use|occupancy)\b|\b(?:for|offers?) (?:a )?(?:third|3rd) (?:guest|person)\b", clause, re.I) and not re.search(r"\b(?:no|not|unconfirmed)\b", clause, re.I):
            capacity = max(capacity, 3)
        for adults, children, upper in ADULT_CHILD.findall(clause):
            capacity = max(capacity, int(adults) + int(upper or children))
    if capacity >= 3:
        return (1, 1 if capacity >= 4 else None), "Explicit occupancy or triple/quadruple room type."
    if YES.match(text) and not DOUBT.search(text) and not CONNECTING.search(text):
        return (1, None), "Affirmative answer in the three-person room field."
    return (None, None), "The text does not establish a single unit for three or four."


def source_records(src):
    seen = set()
    for record, _, base, rid in research_entries(src, collections.Counter()):
        country = fix_country(record.get("country") or (base or {}).get("country"))
        key = (normalise_name(record["name"]), country)
        if key not in seen:
            seen.add(key)
            yield rid, {field: record.get(field) for field in ("season", "closureNote", "roomFor3")}


def format_report(facts, records, overrides):
    lines = ["# Hotel Atlas trip facts", "", "Months use Jan = bit 0. Room values are yes (1), no (0), or unknown.", ""]
    for key in ("monthMask", "r3", "r4"):
        counts = collections.Counter(row[key] for row in facts.values())
        unknown = counts.pop(None, 0)
        known = sum(counts.values())
        positive_negative = "" if key == "monthMask" else f" ({counts[1]} yes, {counts[0]} no)"
        lines.append(f"- {key}: {known} known{positive_negative}, {unknown} unknown")
    lines.extend(["", "## 15 random samples", "", "Eight with a known month mask and seven with an unknown mask.", ""])
    eligible = [rid for rid, evidence in sorted(records.items()) if any(evidence.values())]
    rng = random.Random(12)
    sample = []
    for known, size in ((True, 8), (False, 7)):
        group = [rid for rid in eligible if (facts[rid]["monthMask"] is not None) == known]
        sample.extend(rng.sample(group, min(size, len(group))))
    for rid in sample:
        lines.extend([f"- **{rid}** {json.dumps(records[rid], ensure_ascii=False)}",
                      f"  → `{json.dumps([facts[rid][key] for key in ('monthMask', 'r3', 'r4')])}`"])
    lines.extend(["", "## Every hand override", ""])
    for rid, override in sorted(overrides.items()):
        lines.extend([f"- **{rid}** {json.dumps(override, ensure_ascii=False)}",
                      f"  {json.dumps(records[rid], ensure_ascii=False)}"])
    return "\n".join(lines) + "\n"


def derive(records, overrides):
    unknown_ids = overrides.keys() - records.keys()
    if unknown_ids:
        raise ValueError(f"unknown trip override ids: {sorted(unknown_ids)}")
    facts = {}
    for rid, evidence in sorted(records.items()):
        mask, season_why = opening_months(evidence["season"], evidence["closureNote"])
        (r3, r4), room_why = room_capacity(evidence["roomFor3"])
        row = {"monthMask": mask, "r3": r3, "r4": r4, "why": f"{season_why} {room_why}"}
        if rid in overrides:
            override = overrides[rid]
            limits = {"monthMask": ALL_MONTHS, "r3": 1, "r4": 1}
            if not override.get("why") or set(override) - (limits.keys() | {"why"}):
                raise ValueError(f"invalid override for {rid}")
            for key, limit in limits.items():
                if key in override and not valid_fact(override[key], limit):
                    raise ValueError(f"invalid override {key} for {rid}")
            row = {**row, **override, "why": f"{row['why']} Review: {override['why']}"}
        facts[rid] = row
    return facts


RESEARCH_KEYS = (("season", "monthMask", ALL_MONTHS, "mask"), ("r3", "r3", 1, "value"), ("r4", "r4", 1, "value"))


def load_research(derived):
    """Web research results (derived/research/results/*.json): {id: {season|r3|r4: {mask|value, text, source}}}."""
    found = {}
    for path in sorted((derived / "research" / "results").glob("*.json")):
        data = json.loads(path.read_text(encoding="utf-8"))
        if not isinstance(data, dict):
            raise ValueError(f"research file {path.name} is not an object")
        for rid, row in data.items():
            if isinstance(row, dict):
                found.setdefault(rid, {}).update({k: v for k, v in row.items() if v})
    return found


def widen_season(mask):
    """Researched seasons get one month of margin on each side: a hotel that reopens on 12 Feb must not be hidden for
    February (a review found such edge months wrong more often than anything else). Hidden = surely closed."""
    left = ((mask << 1) | (mask >> 11)) & ALL_MONTHS
    right = ((mask >> 1) | (mask << 11)) & ALL_MONTHS
    return mask | left | right


def fill_gaps(facts, research):
    """Research fills only facts that are still unknown; every value needs a source and a valid number."""
    filled = {key: 0 for _, key, _, _ in RESEARCH_KEYS}
    out = {}
    for rid, row in facts.items():
        row = dict(row)
        for name, key, limit, field in RESEARCH_KEYS:
            item = research.get(rid, {}).get(name)
            if row[key] is not None or not isinstance(item, dict):
                continue
            value, source = item.get(field), item.get("source")
            if not valid_fact(value, limit) or not value and key == "monthMask" or value is None or not (isinstance(source, str) and source.startswith(("http://", "https://"))):
                continue
            if key == "monthMask":
                value = widen_season(value)
            row[key] = value
            row["why"] = f"{row['why']} Research {name}: {item.get('text', '')} ({source})"
            filled[key] += 1
        if row["r3"] == 0 and row["r4"] is None:
            row["r4"] = 0          # no room for 3 means no room for 4
        if row["r4"] == 1 and row["r3"] is None:
            row["r3"] = 1          # a room for 4 also takes 3
        out[rid] = row
    return out, filled


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--src", default=DEFAULT_SRC)
    args = parser.parse_args()
    derived = Path(args.src) / "derived"
    records = dict(source_records(args.src))
    overrides = json.loads((derived / "trip-overrides.json").read_text(encoding="utf-8"))
    facts, filled = fill_gaps(derive(records, overrides), load_research(derived))
    print(f"research filled: {filled}")
    (derived / "trip-facts.json").write_text(json.dumps(facts, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    (derived / "trip-report.md").write_text(format_report(facts, records, overrides), encoding="utf-8")
    print(f"{len(facts)} hotels, {len(overrides)} hand overrides")


if __name__ == "__main__":
    main()
