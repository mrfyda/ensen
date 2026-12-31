#!/usr/bin/env python3
"""Japan's railway as the game takes it in: the Ōito Line of JR West from Minami-Otari to Itoigawa.

  python3 tools/japan.py network --osm /tmp/oito.json --tiles /tmp/gsi      countries/japan/network/, a minute
  python3 tools/japan.py ground --tiles /tmp/gsi --keep /tmp/keep           countries/japan/scenery/, the bare land
  python3 tools/japan.py timetable                                          countries/japan/timetable/timetable.json

What it says of the country goes to the same build as Portugal's (network.py, signals.py, scenery.py), and the same kinds
of files come out. --osm is a cached Overpass reply and --tiles a folder of elevation tiles; what is missing is downloaded
there, one request at a time. Needs numpy, pillow and pyyaml, and for the ground shapely.

What the map does not have is in countries/japan/line.yaml. Before the build
  - galleries against snow and stones, which the map has as covered track, become tunnels: the game knows no others;
  - the speed limits of that file are put on the line's own track, cut at the stations where they change;
  - its platforms are added, and the way its trains take, as a route of the map each way;
  - the Shinkansen goes: at Itoigawa it passes over the line on viaducts, whose height neither the map nor the survey has.

The timetable is made from countries/japan/timetable/times.yaml, which is kept by hand and not committed (README.md).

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
    who="JR West", timetable="JR West, line timetable at timetable.jr-odekake.net, from the JR Timetable (Kotsu Shimbunsha)", epsg="EPSG:6676", project=project, unproject=unproject, query=QUERY, operator=OPERATOR,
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


def make_network(osm, tiles, out):
    if not osm.exists():
        network.download(osm, QUERY)
    got = json.loads(osm.read_text())
    network.build(JAPAN, prepare(got["elements"]), got["osm3s"]["timestamp_osm_base"], feed(), tiles, out)
    signals.build(out, out, [(STATIONS["minami-otari"]["name"], STATIONS["itoigawa"]["name"], signals.UNSIGNED, None)], {}, line["block"]["divided"], line["block"]["source"], "tools/japan.py", "JR West")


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


def half_minutes(clock):
    h, m = map(int, clock.split(":"))
    return 120 * h + 2 * m


def make_timetable(folder):
    """The hand-kept times in the shape that src/content/timetable.ts reads. Only departures are published: a train is taken to arrive half a minute before."""
    kept = yaml.safe_load((folder / "times.yaml").read_text())
    ids = list(STATIONS)
    first, last = (datetime.date.fromisoformat(str(kept[k])) for k in ("from", "to"))
    patterns, timings, trips = [], [], []
    for t in sorted(kept["trains"], key=lambda t: t["times"][0]):
        way = calls(t["from"], t["to"])
        if len(way) != len(t["times"]):
            raise SystemExit(f"train {t['number']}: {len(t['times'])} times for {len(way)} stations")
        pattern = {"stations": [ids.index(i) for i in way], "m": [round(1000 * abs(STATIONS[i]["km"] - STATIONS[way[0]]["km"])) for i in way]}
        if pattern not in patterns:
            patterns.append(pattern)
        at = [half_minutes(v) for v in t["times"]]; at = [v - at[0] for v in at]
        timings.append({"pattern": patterns.index(pattern), "arr": [0, *(v - 1 for v in at[1:-1]), at[-1]], "dep": at})
        trips.append({"number": t["number"], "category": "Local", "start": half_minutes(t["times"][0]), "timing": len(timings) - 1, "calendar": 0, "assignment": 0})
    data = {
        "feed": {"date": str(kept["read"]), "url": kept["source"][0], "from": str(first), "to": str(last)}, "timeZone": "Asia/Tokyo", "credits": kept["credits"],
        "stations": [{"id": i, "name": STATIONS[i]["name"], "lat": STATIONS[i]["lat"], "lon": STATIONS[i]["lon"]} for i in ids],
        "patterns": patterns, "timings": timings, "calendars": ["1" * ((last - first).days + 1)],
        "assignments": [{"id": "oito", **line["train"], "assumed": False, "bus": False}], "trips": trips}
    (folder / "timetable.json").write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")) + "\n")
    print(f"{len(trips)} trains a day, {first} to {last}, over {len(patterns)} stopping patterns")


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    do = ap.add_subparsers(dest="do", required=True)
    n = do.add_parser("network"); n.add_argument("--osm", type=Path, required=True); n.add_argument("--tiles", type=Path, required=True); n.add_argument("--out", type=Path, default=HOME / "network")
    g = do.add_parser("ground"); g.add_argument("--tiles", type=Path, required=True); g.add_argument("--keep", type=Path, required=True); g.add_argument("--network", type=Path, default=HOME / "network"); g.add_argument("--out", type=Path, default=HOME / "scenery")
    t = do.add_parser("timetable"); t.add_argument("--dir", type=Path, default=HOME / "timetable")
    a = ap.parse_args()
    if a.do == "network":
        make_network(a.osm, a.tiles, a.out)
    elif a.do == "ground":
        make_ground(a.tiles, a.keep, a.network, a.out)
    elif a.do == "timetable":
        make_timetable(a.dir)


if __name__ == "__main__":
    main()
