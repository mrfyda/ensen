#!/usr/bin/env python3
"""CP's timetable feed -> timetable/timetable.json, which src/content/timetable.ts reads.

  python3 tools/cp_timetable.py [~/Downloads/gtfs.zip]          (pnpm timetable)

Download the feed in a browser, from https://publico.cp.pt/gtfs/gtfs.zip, and name it
here to replace the copy in use: that server's robots.txt asks programs to stay away.

Everything it keeps is in timetable/, which is not committed:
  gtfs.zip            the copy of CP's feed in use
  osm-stations.json   OpenStreetMap's station names; delete it to fetch them again
  timetable.json      the output

What it does:
  1. applies the feed's calendar and its exceptions, down to one list of days per trip;
  2. stores each list of stations, of times and of days once, however many trips share it;
  3. gives station names the accents the feed leaves out, from the map;
  4. finds the train that runs each trip, from trains/assignments.yaml.

Needs pyyaml and jsonschema. Station names (c) OpenStreetMap contributors, ODbL 1.0.
"""

import argparse, collections, csv, datetime as dt, io, json, math, re, sys, unicodedata
import urllib.error, urllib.parse, urllib.request, zipfile
from pathlib import Path

import jsonschema
import yaml

ROOT = Path(__file__).resolve().parent.parent
FEED = "https://publico.cp.pt/gtfs/gtfs.zip"
OVERPASS = "https://overpass-api.de/api/interpreter"
CREDITS = "Timetable: CP - Comboios de Portugal. Accents in station names (c) OpenStreetMap contributors, ODbL 1.0."
WEEK = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"]
NEAR = 300.0        # m: a station on the map this close to CP's position may name it


def download(url, path, data=None):
    request = urllib.request.Request(url, data=data, headers={"User-Agent": "railway-geometry-script/1.0"})
    with urllib.request.urlopen(request, timeout=120) as reply:
        body = reply.read()
    path.write_bytes(body)


def take_feed(path, given):
    if given:
        if not zipfile.is_zipfile(given) or "stop_times.txt" not in zipfile.ZipFile(given).namelist():
            raise SystemExit(f"{given} is not a timetable feed, so it was not taken")
        path.write_bytes(given.read_bytes())
    elif not path.exists():
        raise SystemExit(f"no feed yet: download {FEED} in a browser, then run this with the file's path")


def fetch_names(path):
    if not path.exists():
        query = ('[out:json][timeout:90];area["ISO3166-1"="PT"][admin_level=2]->.pt;'
                 'nwr["railway"~"^(station|halt)$"]["name"](area.pt);out center tags;')
        try:
            download(OVERPASS, path, urllib.parse.urlencode({"data": query}).encode())
        except (urllib.error.URLError, TimeoutError) as e:
            print(f"{OVERPASS}: {e}\nstation names stay as CP writes them, without accents")
            return []
    return json.loads(path.read_text())["elements"]


def read_feed(path):
    with zipfile.ZipFile(path) as z:
        made = max(i.date_time for i in z.infolist())
        def rows(name):
            return list(csv.DictReader(io.TextIOWrapper(z.open(f"{name}.txt"), "utf-8-sig")))
        return dt.date(*made[:3]), {n: rows(n) for n in ("stops", "routes", "trips", "stop_times", "calendar", "calendar_dates")}


def plain(s):
    return unicodedata.normalize("NFD", s).encode("ascii", "ignore").decode().lower()


def words(s):
    return tuple(re.findall(r"\w+", plain(s)))


def day(s):
    return dt.date(int(s[:4]), int(s[4:6]), int(s[6:]))


def half_minutes(s):
    h, m, sec = map(int, s.split(":"))
    if sec % 30:
        raise SystemExit(f"{s}: the format holds half minutes, and this is not one")
    return h * 120 + m * 2 + sec // 30


def days_run(feed):
    runs = collections.defaultdict(set)
    for c in feed["calendar"]:
        d, end = day(c["start_date"]), day(c["end_date"])
        while d <= end:
            if c[WEEK[d.weekday()]] == "1":
                runs[c["service_id"]].add(d)
            d += dt.timedelta(1)
    for x in feed["calendar_dates"]:
        (runs[x["service_id"]].add if x["exception_type"] == "1" else runs[x["service_id"]].discard)(day(x["date"]))
    return runs


def accented(stop, elements):
    """CP's name with the accents of the stations next to it on the map, and the words the map does not have."""
    lat, lon = float(stop["stop_lat"]), float(stop["stop_lon"])
    near = []
    for e in elements:
        at = e.get("center", e)
        d = 111320 * math.hypot(at["lat"] - lat, (at["lon"] - lon) * math.cos(math.radians(lat)))
        if d < NEAR:
            near.append((d, " ".join(e["tags"].get(k, "") for k in ("name", "official_name", "alt_name"))))
    spelling = {}
    for _, names in sorted(near):
        for w in re.findall(r"\w+", names):
            spelling.setdefault(plain(w), w)
    name = re.sub(r"\w+", lambda m: spelling.get(plain(m[0]), m[0]), " ".join(stop["stop_name"].split()))
    return name, [w for w in re.findall(r"\w+", name) if plain(w) not in spelling]


def fits(rule, category, number, called):
    return (category in rule.get("category", [category])
            and any(a <= number <= b for a, b in rule.get("numbers", [(number, number)]))
            and ("calls" not in rule or any(words(s) in called for s in rule["calls"])))


class Table:
    """A list that holds each distinct entry once."""
    def __init__(self):
        self.entries, self.at = [], {}

    def index(self, entry):
        key = json.dumps(entry)
        if key not in self.at:
            self.at[key] = len(self.entries)
            self.entries.append(entry)
        return self.at[key]


def build(made, feed, rules, elements, url):
    runs = days_run(feed)
    first, last = min(min(d) for d in runs.values() if d), max(max(d) for d in runs.values() if d)
    span = [first + dt.timedelta(i) for i in range((last - first).days + 1)]
    category = {r["route_id"]: r["route_short_name"] for r in feed["routes"]}
    where = {s["stop_id"]: i for i, s in enumerate(feed["stops"])}
    called_as = [words(s["stop_name"]) for s in feed["stops"]]
    stops = collections.defaultdict(list)
    for r in feed["stop_times"]:
        stops[r["trip_id"]].append(r)

    patterns, timings, calendars = Table(), Table(), Table()
    metres = {}     # CP rounds to 100 m, not always the same way for the same stations: the first list stands for all
    trips, left_out = [], []
    for t in feed["trips"]:
        rows = sorted(stops[t["trip_id"]], key=lambda r: int(r["stop_sequence"]))
        at = [where[r["stop_id"]] for r in rows]
        number, kind, days = int(t["trip_short_name"]), category[t["route_id"]], runs[t["service_id"]]
        called = {called_as[i] for i in at}
        rule = next((i for i, r in enumerate(rules) if fits(r, kind, number, called)), None)
        if rule is None or not days:
            why = "it never runs" if not days else "no rule in trains/assignments.yaml fits it"
            left_out.append(f"{kind} {number} {rows[0]['departure_time']} {feed['stops'][at[0]]['stop_name']} - {feed['stops'][at[-1]]['stop_name']}: {why}")
            continue
        start = half_minutes(rows[0]["departure_time"])
        m = metres.setdefault(tuple(at), [round(float(r["shape_dist_traveled"])) for r in rows])
        trips.append({
            "number": number, "category": kind, "start": start,
            "timing": timings.index({
                "pattern": patterns.index({"stations": at, "m": m}),
                "arr": [0] + [half_minutes(r["arrival_time"]) - start for r in rows[1:]],
                "dep": [half_minutes(r["departure_time"]) - start for r in rows],
            }),
            "calendar": calendars.index("".join("01"[d in days] for d in span)),
            "assignment": rule,
        })

    names = [accented(s, elements) for s in feed["stops"]]
    return {
        "feed": {"date": str(made), "url": url, "from": str(first), "to": str(last)},
        "credits": CREDITS,
        "stations": [{"id": s["stop_id"], "name": n, "lat": round(float(s["stop_lat"]), 5), "lon": round(float(s["stop_lon"]), 5)}
                     for s, (n, _) in zip(feed["stops"], names)],
        "patterns": patterns.entries, "timings": timings.entries, "calendars": calendars.entries,
        "assignments": [{"id": r["id"], "train": r["train"], **({"units": r["units"]} if "units" in r else {}),
                         "assumed": r.get("assumed", False), "bus": r.get("bus", False)} for r in rules],
        "trips": trips,
    }, left_out, [(n, w) for n, w in names if w]


def schema(name):
    return json.loads((ROOT / "schemas" / f"{name}.schema.json").read_text())


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("feed", type=Path, nargs="?", help="a feed downloaded in a browser, to use from now on")
    p.add_argument("--dir", type=Path, default=ROOT / "timetable", help="where the copies and the output are kept")
    a = p.parse_args()
    a.dir.mkdir(parents=True, exist_ok=True)

    take_feed(a.dir / "gtfs.zip", a.feed)
    assignments = yaml.safe_load((ROOT / "trains/assignments.yaml").read_text())
    jsonschema.validate(assignments, schema("assignments"))
    made, feed = read_feed(a.dir / "gtfs.zip")
    data, left_out, unmatched = build(made, feed, assignments["rules"], fetch_names(a.dir / "osm-stations.json"), FEED)
    jsonschema.validate(data, schema("timetable"))
    out = a.dir / "timetable.json"
    out.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")))

    count = collections.Counter(t["assignment"] for t in data["trips"])
    print(f"feed of {made}, days {data['feed']['from']} to {data['feed']['to']}: "
          f"{len(data['trips'])} trips, {len(data['stations'])} stations, {len(data['patterns'])} stopping patterns")
    for i, r in enumerate(data["assignments"]):
        print(f"  {count[i]:5} {r['id']:24} {r['train']:12}{' assumed' if r['assumed'] else ''}{' bus' if r['bus'] else ''}")
    for name, missing in unmatched:
        print(f"not on the map, so without accents: {', '.join(missing)} in {name}")
    print(f"wrote {out}, {out.stat().st_size / 1000:.0f} kB")
    if left_out:
        print("left out:", *left_out, sep="\n  ")
        sys.exit(1)


if __name__ == "__main__":
    main()
