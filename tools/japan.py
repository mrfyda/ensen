#!/usr/bin/env python3
"""Japan's railway as the game takes it in: the Ōito Line of JR West from Minami-Otari to Itoigawa.

  uv run --group japan python tools/japan.py network --osm /tmp/oito.json --tiles /tmp/gsi      countries/japan/network/, a minute
  uv run --group japan python tools/japan.py signals --tiles /tmp/gsi                           its signals and signs alone, over the network as it is
  uv run --group japan python tools/japan.py ground --tiles /tmp/gsi --keep /tmp/keep           countries/japan/scenery/, the bare land
  uv run --group japan python tools/japan.py timetable                                          countries/japan/timetable/timetable.json

What it says of the country goes to the same build as Portugal's (network.py, signals.py, scenery.py), and the same kinds
of files come out. --osm is a cached Overpass reply and --tiles a folder of elevation tiles; what is missing is downloaded
there, one request at a time. What it imports is the group `japan` in pyproject.toml.

What the map does not have is in countries/japan/line.yaml. Before the build
  - galleries against snow and stones, which the map has as covered track, become tunnels: the game knows no others;
  - the speed limits of that file are put on the line's own track, cut at the stations where they change;
  - its platforms are added, and the way its trains take, as a route of the map each way;
  - the Shinkansen goes: at Itoigawa it passes over the line on viaducts, whose height neither the map nor the survey has.

The timetable is made from countries/japan/diagram.yaml, which was read off a train diagram by hand.

Map data (c) OpenStreetMap contributors, ODbL 1.0. Heights: elevation tiles of the Geospatial Information Authority of
Japan (GSI), Public Data License 1.0, worked on: https://maps.gsi.go.jp/development/ichiran.html
"""

import argparse, datetime, json, math, threading, time, urllib.error, urllib.request
from pathlib import Path

import numpy as np
import yaml
from PIL import Image

import network, signals
from network_heights import COARSE, Ground

HOME = network.ROOT / "countries/japan"
OPERATOR = "西日本旅客鉄道"
LINE = "JR大糸線"
MEET = "nechi"
BOX = "36.740,137.800,37.070,137.960"
QUERY = f"""[out:json][timeout:170][bbox:{BOX}];
way["railway"~"^(rail|narrow_gauge)$"]->.w;
.w out body geom qt;
node(w.w)[railway];out body qt;
node["railway"~"^(station|halt|stop)$"];out body qt;
(way["railway"~"^platform"];way["public_transport"="platform"]["train"="yes"];);out body geom qt;
relation["railway"="platform"];out body geom qt;"""
# In the words GSI asks for: https://www.gsi.go.jp/kikakuchousei/kikakuchousei40182.html
CREDIT = [{"credit": "Terrain: made by working on elevation tiles of the Geospatial Information Authority of Japan (地理院タイル（標高タイル（基盤地図情報数値標高モデル））を加工して作成)", "licence": "Public Data License 1.0"}]
KINDS = {17: ("dem1a_png",), 15: ("dem5a_png", "dem5b_png", "dem5c_png")}     # laser surveys of 1 m and 5 m; the rest is the 10 m model, off contour lines
LAND = (13,), (15, 14, 13)      # zoom levels for the land far off, of 15 m, and near the track
PAUSE = 0.05            # s between two requests
STRAIGHT = 0.5          # m from the track that a slope between two gradient posts may be. ASSUMED: no document has the line's own
EYE, LAMP, LEFT = 2.6, 4.2, 2.35        # m above the rail: the Driver's eye, and a signal's lowest lamp, a home signal's red; and from the middle of the track to its post (src/route/signal-posts.ts)
SIDE, SPRING, ROOF = 2.6, 2.2, 4.9      # m from the track to a tunnel's wall, and above the rail to where its arch begins and to its top (src/route/bores.ts)
LOOK = 5.0              # m between two places that a signal is looked for from
ASTRAY = 6.0            # m: in tunnels the map is a guess, with bends no train could take. 95% of the track stays within a metre of it


class Survey(Ground):
    """GSI's elevation tiles. A height is the colour's number in centimetres, below 0 from half of all numbers on, which itself stands for none."""
    size, levels, filled = 256, (17, 15, 14), False
    rank = staticmethod(lambda zoom: zoom if zoom > 14 else COARSE)
    one = threading.Lock()

    def tile(self, key):
        zoom, x, y = key
        f, none = (self.cache / ("%d_%d_%d.%s" % (*key, e)) for e in ("npy", "none"))
        with self.one:
            if none.exists():
                return None
            if not f.exists():
                z = None
                for kind in KINDS.get(zoom, ("dem_png",)):
                    if (got := self.fetch(kind, zoom, x, y)) is not None:
                        z = got if z is None else np.where(np.isnan(z), got, z)
                        if not np.isnan(z).any():
                            break
                if z is None:
                    none.touch()
                    return None
                np.save(f, z)
            return np.load(f)

    def fetch(self, kind, zoom, x, y):
        time.sleep(PAUSE)
        r = urllib.request.Request(f"https://cyberjapandata.gsi.go.jp/xyz/{kind}/{zoom}/{x}/{y}.png", headers={"User-Agent": "railway-geometry-script/1.0"})
        try:
            with urllib.request.urlopen(r, timeout=30) as reply:
                rgb = np.asarray(Image.open(reply).convert("RGB"), np.int64)
        except urllib.error.HTTPError as e:
            if e.code == 404:
                return None
            raise
        n = rgb[..., 0] << 16 | rgb[..., 1] << 8 | rgb[..., 2]
        return np.where(n == 1 << 23, np.nan, (n - (n > 1 << 23) * (1 << 24)) * 0.01).astype(np.float32)


# Japan Plane Rectangular CS VIII (JGD2011): Niigata, Nagano, Yamanashi and Shizuoka. Under 1 cm in 100 m out here.
project, unproject = network.grid(36.0, 138.5, 0.9999)
line = yaml.safe_load((HOME / "line.yaml").read_text())
JAPAN = network.Country(
    who="JR West", timetable="Nagano Prefecture, 大糸線の現状について, 28 April 2026, page 8, a train diagram", epsg="EPSG:6676", project=project, unproject=unproject, query=QUERY, operator=OPERATOR,
    tool="tools/japan.py", gauge="1067", ground=Survey, heights=CREDIT, above=line["platformM"], astray=ASTRAY, limits=line["limits"]["source"])
STATIONS = {s["id"]: s for s in line["stations"]}


def calls(first, last):
    """The stations of a run from one to another, in order."""
    ids = list(STATIONS); a, b = ids.index(first), ids.index(last)
    return ids[a:b + 1] if a < b else ids[b:a + 1][::-1]


def prepare(elements):
    """The map with what it lacks. Everything is found once, though the reply can have it twice."""
    seen, out = set(), []
    for e in elements:
        if (e["type"], e["id"]) not in seen and e.get("tags", {}).get("gauge") != "1435":
            seen.add((e["type"], e["id"])); out.append(e)
    nodes = {e["id"]: e for e in out if e["type"] == "node"}
    for s in STATIONS.values():
        nodes[s["at"]]["tags"] = {**nodes[s["at"]]["tags"], "railway": "station", "name": s["name"]}
    for e in out:                                               # a station has one name, the line's
        if e["type"] == "node" and e["tags"].get("railway") in ("station", "halt") and e["id"] not in {s["at"] for s in STATIONS.values()}:
            e["tags"] = {k: v for k, v in e["tags"].items() if k != "name"}

    ways = []
    for e in out:
        t = e.get("tags", {})
        if e["type"] != "way" or t.get("railway") != "rail":
            continue
        if t.get("covered") == "yes" and "tunnel" not in t:
            t["tunnel"] = "covered"
        if t.get("name") == LINE and "service" not in t and "electrified" in t and t["electrified"] == "no":
            ways.append(e)
    cuts = [STATIONS[v["to"]] for v in line["limits"]["kmh"][:-1]]
    new = max(e["id"] for e in out if e["type"] == "way")
    for s in cuts:
        w = next((w for w in ways if s["at"] in w["nodes"][1:-1]), None)
        if w:
            i, new = w["nodes"].index(s["at"]), new + 1
            rest = {**w, "id": new, "tags": dict(w["tags"]), "nodes": w["nodes"][i:], "geometry": w["geometry"][i:]}
            w["nodes"], w["geometry"] = w["nodes"][:i + 1], w["geometry"][:i + 1]
            out.append(rest); ways.append(rest)
    for w in ways:                                              # the line only ever goes north past the stations where its limit changes
        middle = w["geometry"][len(w["geometry"]) // 2]["lat"] if len(w["geometry"]) > 2 else (w["geometry"][0]["lat"] + w["geometry"][1]["lat"]) / 2
        w["tags"]["maxspeed"] = str(line["limits"]["kmh"][sum(middle > s["lat"] for s in cuts)]["kmh"])

    for e in out:                                               # at Itoigawa its trains run in over tracks of another railway, whose 110 km/h is not theirs
        if e["type"] == "way" and e["tags"].get("maxspeed") and e not in ways:
            e["tags"]["maxspeed"] = str(line["limits"]["kmh"][-1]["kmh"])

    # Both ways over the line's track, and the loop at the one station that has it: by where a train stops, `choose` knows which it takes.
    mine = [e["id"] for e in out if e["type"] == "way" and (t := e["tags"]).get("railway") == "rail" and (t.get("name") == LINE or t.get("electrified") == "no" and t.get("usage") == "main")]
    for n, up in enumerate((False, True)):
        stops = [s.get("up", s["at"]) if up else s["at"] for s in (reversed(STATIONS.values()) if up else STATIONS.values())]
        out.append({"type": "relation", "id": n + 1, "tags": {"route": "train", "operator": OPERATOR, "ref": "Local"},
                    "members": [{"type": "node", "ref": i, "role": "stop"} for i in stops] + [{"type": "way", "ref": i, "role": ""} for i in mine]})

    for k, p in enumerate(line["platforms"]):
        ring = p["outline"] + p["outline"][:1]
        out.append({"type": "way", "id": new + 1 + k, "nodes": [], "tags": {"railway": "platform", "area": "yes"}, "geometry": [{"lat": a, "lon": b} for a, b in ring]})
    return out


def feed():
    """What network.py reads of a timetable: stops, the lists of stations called at, and when each train runs, which only matters for loops."""
    stops = {i: (s["name"], s["lat"], s["lon"]) for i, s in STATIONS.items()}
    patterns = {}
    for first, last in line["runs"]:
        ids = calls(first, last)
        patterns[tuple(ids)] = [(f"{first} {last}", "Local", [1000 * abs(STATIONS[i]["km"] - STATIONS[ids[0]]["km"]) for i in ids])]
    return stops, patterns, {}


def slopes(at, z):
    """The places where a line's slope changes, and each slope up to the next (per thousand): as few as keep within STRAIGHT of the track."""
    cuts, out = [0, len(at) - 1], []
    for a in cuts:                                              # it grows as it goes: a piece is parted where the track is furthest from it
        while (b := min(c for c in [*cuts, math.inf] if c > a)) < math.inf:
            off = np.abs(z[a:b + 1] - np.interp(at[a:b + 1], [at[a], at[b]], [z[a], z[b]]))
            if off.max() <= STRAIGHT:
                break
            cuts.append(a + int(off.argmax()))
    cuts.sort()
    for a, b in zip(cuts, cuts[1:]):
        g = round(1000 * (z[b] - z[a]) / (at[b] - at[a])) + 0
        if not out or out[-1][1] != g:
            out.append((at[a], g))
    return out


def line_signs(t):
    """Posts of kilometres and of slopes, where the built line has them on the way to Itoigawa."""
    run = t.net.paths[f"{list(STATIONS)[0]}-{list(STATIONS)[-1]}"]["runs"][0]
    down, calls = Along(t, run["sections"]), [c["at"] for c in run["calls"]]
    km = [line["signs"]["fromKm"] + s["km"] for s in STATIONS.values()]
    out = [down.stand("half" if n % 2 else "km", np.interp(n / 2, km, calls), says=[n // 2]) for n in range(math.ceil(2 * km[0]), int(2 * km[-1]) + 1)]
    at = np.arange(0, down.length, 10.0)
    steps = slopes(at, np.interp(at, down.s, down.h))
    out += [down.stand("slope", m, says=[int(g), int(-before)]) for (_, before), (m, g) in zip(steps, steps[1:])]
    return out


class Along(signals.Chain):
    """Some track from end to end: its places, its heights, and where it is in tunnels."""

    def __init__(self, t, sections):
        super().__init__(t, sections, False)
        self.t = t
        way = lambda key: np.concatenate([t.s[abs(i)][key][::1 if i > 0 else -1] for i in sections])
        self.p, self.h = way("p"), way("h")
        self.s = np.concatenate([b + (t.s[i]["s"] if i > 0 else t.length(i) - t.s[-i]["s"][::-1]) for i, b in zip(sections, self.begins)])
        self.tunnels = [(b + v, b + w) if i > 0 else (b + t.length(i) - w, b + t.length(i) - v) for i, b in zip(sections, self.begins) for v, w in t.s[abs(i)].get("tunnels", ())]

    def at(self, m):
        """Places and rail heights m metres along."""
        return np.stack([np.interp(m, self.s, self.p[:, k]) for k in (0, 1)], -1), np.interp(m, self.s, self.h)

    def stand(self, kind, m, **more):
        return {"kind": kind, **self.spot(self.t, float(m)), **more}


def seen_from(way, m, ground):
    """How many metres before a signal the Driver has it in sight and keeps it until there. `ground(places)` is the height of the land, below which nothing is seen."""
    (behind, foot), rail = way.at(np.array([m - 1, m]))
    u = (foot - behind) / np.hypot(*(foot - behind))
    lamp, high = foot + LEFT * np.array([-u[1], u[0]]), rail[1] + LAMP

    def hidden(back):
        eye, z = way.at(m - back)
        far = np.hypot(*(lamp - eye)); v = (lamp - eye) / far
        f = np.arange(LOOK / 2, far, LOOK / 2) / far
        height = lambda f: z + EYE + f * (high - z - EYE)
        inside = [np.arange(max(a, m - back), min(b, m), LOOK / 2) for a, b in way.tunnels if a < m and b > m - back]
        p, rails = way.at(np.concatenate([[], *inside]))
        d = p - eye; up = height(d @ v / far) - rails
        room = SIDE * np.sqrt(np.clip(1 - np.maximum((up - SPRING) / (ROOF - SPRING), 0) ** 2, 0, None))
        return (np.abs(d[:, 0] * v[1] - d[:, 1] * v[0]) > room).any() or (ground(eye + f[:, None] * (lamp - eye)) > height(f)).any()

    return next((back - LOOK for back in np.arange(LOOK, m, LOOK) if hidden(back)), m)


def beside(t, survey):
    """The land beside the track as it is built from the survey (scenery_ground.py): level with the track's bed, and no steeper in a cutting than there. None over a tunnel's track."""
    import scenery_ground as G
    track = G.Track(t.net)

    def ground(q):
        p, rail, kind = track.within(q.min(0), q.max(0), G.REACH)
        d = np.hypot(*(q[:, None] - p).transpose(2, 0, 1)); by = d.argmin(1)
        bed = rail - G.BED
        most = np.where(kind < 2, bed + np.maximum(d - G.CLEAR, 0) * G.STEEP, np.inf).min(1)
        z = np.minimum(survey.at(q, LAND[1])[0], most)
        return np.select([kind[by] == 2, (kind[by] == 0) & (d.min(1) < G.FORMATION)], [-np.inf, bed[by]], z)
    return ground


def make_signals(out, tiles):
    t, told = signals.Track(out), []
    ground, brake = beside(t, Survey(tiles, unproject)), yaml.safe_load((network.ROOT / "trains" / line["train"]["train"] / "profile.yaml").read_text())["physics"]["maxBrake"]

    def sees(sections, m, kmh):
        way, v = Along(t, sections), kmh / 3.6
        seen, needs = seen_from(way, m, ground), v * line["signals"]["reactS"] + v ** 2 / (2 * brake)
        spot = way.spot(t, m); [stop] = signals.leads(t, spot)
        told.append(f"  {t.net.names[stop]:13} for trains to {'Itoigawa' if spot['facing'] > 0 else 'Minami-Otari':13} seen from {seen:3.0f} m, needed at {kmh:.0f} km/h {needs:.0f} m: {'no' if seen >= needs else 'a'} distant signal")
        return seen >= needs

    rules = {"halts": line["block"]["divided"], "home": line["signals"]["homeM"], "bays": line["signals"]["bays"], "sees": sees}
    ends = STATIONS["minami-otari"]["name"], STATIONS["itoigawa"]["name"]
    signals.build(out, out, [(*ends, signals.SPECIAL, signals.ATS_SW)], {}, rules, line_signs(t), line["block"]["source"], "tools/japan.py", "JR West")
    text = "\n".join(["", "home signals, and from how far the Driver sees them (docs/signalling-japan.md):", *told, ""])
    with (out / "signals.txt").open("a") as f:
        f.write(text)
    print(text)


def make_network(osm, tiles, out):
    if not osm.exists():
        network.download(osm, QUERY)
    got = json.loads(osm.read_text())
    network.build(JAPAN, prepare(got["elements"]), got["osm3s"]["timestamp_osm_base"], feed(), tiles, out)
    make_signals(out, tiles)


def make_ground(tiles, keep, folder, out):
    """The bare lie of the land around the network, by the same steps as Portugal's, with nothing on it: no water but the sea, no plants, no houses."""
    import shapely
    import scenery
    from scenery_pack import dump

    net = scenery.Network(folder); track = scenery.G.Track(net); cells = scenery.G.squares(track)
    laid = keep / "laid"
    for f in (laid, out / "ground"):
        f.mkdir(parents=True, exist_ok=True)
    scenery.W.update(survey=Survey(tiles, unproject), zooms=LAND, track=track, region=None, water=[], wet=shapely.STRtree([]), platforms=scenery.platforms(net), laid=laid)
    began, edges = time.time(), {}
    for n, cell in enumerate(cells):                            # one after the other: what is missing is downloaded on the way
        edges[cell] = scenery.lay(cell)
        print(f"{time.time() - began:4.0f} s  square {n + 1} of {len(cells)}", flush=True)
    scenery.W["edges"] = edges
    for old in (out / "ground").glob("*.json"):
        old.unlink()
    for cell in cells:
        scenery.write_ground(cell)
        name = "%d_%d.json" % cell
        (laid / name).replace(out / "ground" / name)
    dump(out / "index.json", {
        "source": {**{k: net.index["source"][k] for k in ("data", "licence", "url", "asOf")}, "tool": "tools/japan.py", "heights": CREDIT, "buildings": [], "cover": []},
        "grid": JAPAN.epsg, "cellM": scenery.CELL, "ground": {"cells": scenery.G.SIDE, "depth": scenery.G.DEPTH, "seaM": 0},
        "buildingKinds": scenery.T.KINDS, "coverKinds": scenery.COVERS, "roadKinds": scenery.ROADS, "wallKinds": scenery.WALLS, "leafKinds": scenery.LEAVES,
        "pieces": [{"id": "%d_%d" % c, "things": False} for c in cells]})
    print(f"{len(cells)} squares, {sum(f.stat().st_size for f in out.rglob('*.json')) / 1e6:.1f} MB")


def seconds(clock):
    h, m, s = map(int, (clock + ":0").split(":")[:3])
    return 60 * (60 * h + m) + s


def pace(legs, leaves, comes, stop):
    """How many times as long as its quickest a train takes that stops for so long at every station between."""
    return (comes - leaves - stop * (len(legs) - 1)) / sum(legs)


def run(legs, leaves, comes, stop):
    """When it comes to each station and leaves it, all at one pace."""
    slow, at, out = pace(legs, leaves, comes, stop), leaves, []
    for leg in legs:
        out.append((at + slow * leg, at + slow * leg + stop)); at = out[-1][1]
    return [*out[:-1], (comes, comes)]


def by_way_of(k, at, legs, leaves, comes, stop):
    """The same for one that is at its k-th station from here with another train, at a moment: there it waits, rather than creep before or after."""
    slow = pace(legs, leaves, comes, stop)
    here = min(at, leaves + slow * sum(legs[:k]) + stop * (k - 1)), max(at + stop, comes - slow * sum(legs[k:]) - stop * (len(legs) - k - 1))
    return [*run(legs[:k], leaves, here[0], stop)[:-1], here, *run(legs[k:], here[1], comes, stop)]


def meeting(ways, stop):
    """When two trains are at one station together, so that neither has to hurry more than it must. Each: how many legs it is from where it begins, its legs, and when it leaves and comes."""
    def hurry(at):
        return min(min(pace(legs[:k], leaves, at, stop), pace(legs[k:], at + stop, comes, stop)) for k, legs, leaves, comes in ways)
    at = max(range(max(w[2] for w in ways), min(w[3] for w in ways), 30), key=hurry)
    if hurry(at) < 1:
        raise SystemExit(f"two trains cannot pass each other: no moment is right for both, the best would be {at // 3600:02d}:{at // 60 % 60:02d}")
    return at


def make_timetable(folder):
    """The trains of diagram.yaml in the shape that src/content/timetable.ts reads, to the half minute; how the times between are made is written there."""
    read = yaml.safe_load((HOME / "diagram.yaml").read_text())
    ids, stop, ways = list(STATIONS), read["stopS"], []
    first, last = (datetime.date.fromisoformat(str(read[k])) for k in ("from", "to"))
    for t in read["trains"]:
        ends, before = [k for k in t if k in STATIONS], None
        for a, b in zip(ends, ends[1:]):
            stops, leaves, comes = calls(a, b), seconds(t[a].split()[-1]), seconds(t[b].split()[0])
            if before:
                leaves = max(leaves, before + stop)
            quickest = read["quickest"]["down"] if ids.index(a) < ids.index(b) else read["quickest"]["up"][::-1]
            i = min(ids.index(a), ids.index(b))
            legs = quickest[i:i + len(stops) - 1]
            ways.append((t["number"], stops, legs if ids.index(a) < ids.index(b) else legs[::-1], leaves, comes))
            before = comes
    trains = {}
    for number, stops, legs, leaves, comes in ways:
        other = next((w for w in ways if MEET in stops and w[1] == stops[::-1] and w[3] < comes and leaves < w[4]), None)
        if other:
            k = stops.index(MEET)
            at = meeting([(k, legs, leaves, comes), (len(legs) - k, *other[2:])], stop)
            times = by_way_of(k, at, legs, leaves, comes, stop)
        else:
            times = run(legs, leaves, comes, stop)
        way, before = trains.get(number, (stops[:1], [(leaves, leaves)]))
        trains[number] = way + stops[1:], [*before[:-1], (before[-1][0], leaves), *times]

    patterns, timings, trips = [], [], []
    for number, (way, times) in sorted(trains.items(), key=lambda it: it[1][1][0]):
        pattern = {"stations": [ids.index(i) for i in way], "m": [round(1000 * abs(STATIONS[i]["km"] - STATIONS[way[0]]["km"])) for i in way]}
        if pattern not in patterns:
            patterns.append(pattern)
        start = round(times[0][1] / 30)
        arr, dep = ([round(v / 30) - start for v in vs] for vs in zip(*times))
        timings.append({"pattern": patterns.index(pattern), "arr": arr, "dep": dep})
        trips.append({"number": number, "category": "Local", "start": start, "timing": len(timings) - 1, "calendar": 0, "assignment": 0})
    data = {
        "feed": {"date": str(read["read"]), "url": read["source"], "from": str(first), "to": str(last)}, "timeZone": "Asia/Tokyo", "credits": read["credits"],
        "stations": [{"id": i, "name": s["name"], "local": s["local"], "lat": s["lat"], "lon": s["lon"]} for i, s in STATIONS.items()],
        "patterns": patterns, "timings": timings, "calendars": ["1" * ((last - first).days + 1)],
        "assignments": [{"id": "oito", **line["train"], "assumed": False, "bus": False}], "trips": trips}
    folder.mkdir(exist_ok=True)
    (folder / "timetable.json").write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")) + "\n")
    print(f"{len(trips)} trains a day, {first} to {last}, over {len(patterns)} stopping patterns")


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    do = ap.add_subparsers(dest="do", required=True)
    n = do.add_parser("network"); n.add_argument("--osm", type=Path, required=True); n.add_argument("--tiles", type=Path, required=True); n.add_argument("--out", type=Path, default=HOME / "network")
    s = do.add_parser("signals"); s.add_argument("--tiles", type=Path, required=True); s.add_argument("--network", type=Path, default=HOME / "network")
    g = do.add_parser("ground"); g.add_argument("--tiles", type=Path, required=True); g.add_argument("--keep", type=Path, required=True); g.add_argument("--network", type=Path, default=HOME / "network"); g.add_argument("--out", type=Path, default=HOME / "scenery")
    t = do.add_parser("timetable"); t.add_argument("--dir", type=Path, default=HOME / "timetable")
    a = ap.parse_args()
    if a.do == "network":
        make_network(a.osm, a.tiles, a.out)
    elif a.do == "signals":
        make_signals(a.network, a.tiles)
    elif a.do == "ground":
        make_ground(a.tiles, a.keep, a.network, a.out)
    elif a.do == "timetable":
        make_timetable(a.dir)


if __name__ == "__main__":
    main()
