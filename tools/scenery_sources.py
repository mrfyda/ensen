"""What stands beside the national network, read from its sources. Used by scenery.py.

The map is one extract of OpenStreetMap, cut to the squares near the track by OSM US's
SliceOSM service. EUBUCCO 0.2 adds the buildings the map lacks (Microsoft's footprints,
from aerial pictures). What the map leaves blank between the houses is filled in from ESA's
WorldCover, a satellite map of woods, scrub, fields and grass at 10 m.
Needs numpy, pillow, shapely, osmium and pyarrow.
"""

import hashlib, json, math, pickle, time, urllib.request
from pathlib import Path

import numpy as np
import shapely

from network import project, unproject
from network_pack import CELL

AGENT = {"User-Agent": "railway-geometry-script/1.0"}
SLICE = "https://slice.openstreetmap.us"
EUBUCCO = "https://s3.eubucco.com/eubucco/v0.2/buildings/parquet/nuts_id=%s/%s.parquet"
REGIONS = ("PT11", "PT15", "PT16", "PT17", "PT18")      # the mainland
WORLDCOVER = "https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/ESA_WorldCover_10m_2021_v200_%s_Map.tif"
SHEETS = {"N36W012": (36, -12), "N36W009": (36, -9), "N39W012": (39, -12), "N39W009": (39, -9), "N42W009": (42, -9)}      # south-west corner of each, 3 degrees a side
PLAIN = {10: "wood", 20: "scrub", 30: "grass", 40: "farmland"}      # what its classes are here; built-up, bare and wet ground are left as they are
PATCH = 25.0            # m: the squares its cover is gathered into
COVER_CREDITS = [{"credit": "Ground cover the map lacks: © ESA WorldCover project 2021, contains modified Copernicus Sentinel data (2021) processed by the ESA WorldCover consortium", "licence": "CC BY 4.0", "url": "https://esa-worldcover.org"}]
CREDITS = [
    {"credit": "Buildings the map lacks: EUBUCCO v0.2, with footprints from Microsoft's Global ML Building Footprints", "licence": "ODbL 1.0", "url": "https://eubucco.com"},
]
MAPPED = 5000.0         # m from the track that the map extract reaches at least

ROADS = {"motorway", "trunk", "primary", "secondary", "tertiary", "unclassified", "residential", "living_street"}
PATHS = {"footway", "steps", "path", "pedestrian", "cycleway"}
COVER = {("natural", "wood"): "wood", ("landuse", "forest"): "wood", ("natural", "scrub"): "scrub", ("natural", "heath"): "scrub", ("landuse", "vineyard"): "vineyard",
         ("landuse", "orchard"): "orchard", ("landuse", "farmland"): "farmland", ("landuse", "meadow"): "grass", ("natural", "grassland"): "grass", ("landuse", "grass"): "grass",
         ("natural", "sand"): "sand", ("natural", "beach"): "sand", ("natural", "bare_rock"): "rock", ("natural", "scree"): "rock"}
KEYS = ("building", "height", "building:levels", "name", "railway", "public_transport", "layer", "location", "natural", "landuse", "water", "waterway", "leaf_type", "genus", "species", "intermittent",
        "barrier", "wall", "highway", "bridge", "tunnel", "width", "lanes", "amenity", "man_made", "covered", "shelter_type", "oneway", "indoor", "surface")
FAR = {"building": 1600.0, "cover": 2100.0, "water": MAPPED, "coast": 1e9, "river": 1100.0, "dam": MAPPED, "row": 450.0, "tree": 300.0, "wall": 120.0, "road": 2100.0, "path": 150.0}


def fetch(url, path, data=None, timeout=1800):
    part = Path(str(path) + ".part")
    with urllib.request.urlopen(urllib.request.Request(url, data=data, headers=AGENT), timeout=timeout) as r, part.open("wb") as f:
        while (b := r.read(1 << 20)):
            f.write(b)
    part.rename(path)


def download_map(path, track):
    """One extract of the map: every square of the grid that comes within MAPPED of track in use."""
    from scenery_ground import squares
    area = shapely.simplify(shapely.union_all([shapely.box(x * CELL, y * CELL, (x + 1) * CELL, (y + 1) * CELL) for x, y in squares(track, MAPPED)]), 0)
    ring = lambda r: [[round(float(o), 6), round(float(a), 6)] for a, o in zip(*unproject(np.array(r.coords)))]
    region = {"type": "MultiPolygon", "coordinates": [[ring(p.exterior), *(ring(h) for h in p.interiors)] for p in getattr(area, "geoms", [area])]}
    ask = json.dumps({"Name": "none", "RegionType": "geojson", "RegionData": region}).encode()
    with urllib.request.urlopen(urllib.request.Request(SLICE + "/api/", data=ask, headers={**AGENT, "Content-Type": "application/json"}), timeout=60) as r:
        job = r.read().decode().strip()
    for _ in range(360):
        with urllib.request.urlopen(urllib.request.Request(f"{SLICE}/api/{job}", headers=AGENT), timeout=60) as r:
            if json.loads(r.read())["Complete"]:
                break
        time.sleep(10)
    else:
        raise SystemExit("scenery: the map extract was not ready within an hour")
    fetch(f"{SLICE}/files/{job}.osm.pbf", path)


def digest(*paths, more=""):
    h = hashlib.sha256(more.encode())
    for p in paths:
        with Path(p).open("rb") as f:
            while (b := f.read(1 << 22)):
                h.update(b)
    return h.hexdigest()[:16]


def sort_of(t, area):
    """Which list a thing of the map belongs to, or None."""
    if area:
        if t.get("building", "no") != "no":
            return "building"
        if t.get("amenity") == "shelter" or t.get("man_made") in ("storage_tank", "silo"):
            return "building"
        if t.get("natural") == "water" or t.get("landuse") in ("reservoir", "basin", "salt_pond") or t.get("waterway") in ("riverbank", "dock"):
            return "water"
        if t.get("waterway") == "dam":
            return "dam"
        return "cover" if any((k, t.get(k)) in COVER for k in ("natural", "landuse")) else None
    if t.get("natural") == "coastline":
        return "coast"
    if t.get("natural") == "tree_row":
        return "row"
    if t.get("waterway") in ("dam", "weir"):
        return "dam"
    if t.get("waterway") in ("river", "canal") and t.get("tunnel", "no") == "no":
        return "river"
    if t.get("barrier") in ("wall", "retaining_wall", "noise_barrier", "city_wall"):
        return "wall"
    road = t.get("highway", "").removesuffix("_link")
    if road in ROADS and t.get("tunnel", "no") in ("no", "building_passage"):
        return "road"
    if road in PATHS and t.get("bridge", "no") != "no" and t.get("indoor") != "yes":
        return "path"
    return None


def read_map(path, track, keep):
    """Everything in the extract that could be seen from the track: {sort: (shapes on the grid, tags, map ids)}, and the date of the map."""
    import osmium
    kept = Path(keep) / f"map-{digest(path, __file__, more=track.id)}.pickle"
    if kept.exists():
        return pickle.loads(kept.read_bytes())
    wkb = osmium.geom.WKBFactory()
    found = {k: ([], [], []) for k in FAR}
    reader = osmium.FileProcessor(str(path)).with_areas().with_filter(osmium.filter.KeyFilter("building", "natural", "landuse", "waterway", "barrier", "highway", "man_made", "amenity"))
    for o in reader:
        if o.is_relation():
            continue
        t = {k: o.tags[k] for k in KEYS if k in o.tags}
        if o.is_node():
            if t.get("natural") != "tree":
                continue
            sort, make = "tree", wkb.create_point
        else:
            sort = sort_of(t, o.is_area())
            if sort is None or o.is_way() and len(o.nodes) < 2:
                continue
            make = wkb.create_multipolygon if o.is_area() else wkb.create_linestring
        try:
            shape = bytes.fromhex(make(o))
        except (RuntimeError, osmium.InvalidLocationError):
            continue                                    # a way or an area that the edge of the extract cut open
        a, b, c = found[sort]
        a.append(shape); b.append(t if not o.is_way() else {**t, "ends": (o.nodes[0].ref, o.nodes[-1].ref)}); c.append(("n%d" if o.is_node() else "w%d" if o.is_way() or o.from_way() else "r%d") % (o.orig_id() if o.is_area() else o.id))
    out = {}
    for sort, (a, b, c) in found.items():
        g = shapely.transform(shapely.from_wkb(a), lambda v: project(v[:, 1], v[:, 0])) if a else np.empty(0, object)
        near = np.unique(track.line.query(g, "dwithin", FAR[sort])[0]) if len(g) and FAR[sort] < 1e8 else np.arange(len(g))
        out[sort] = g[near], [b[i] for i in near], [c[i] for i in near]
    header = osmium.io.Reader(str(path)).header()
    got = out, header.get("osmosis_replication_timestamp") or header.get("timestamp")
    kept.write_bytes(pickle.dumps(got))
    return got


def common(v, kinds):
    """What most of the nine around each place are, where a grid says one of 0 to `kinds`."""
    wide = np.pad(v, 1, mode="edge")
    votes = np.stack([sum((wide[1 + a:wide.shape[0] - 1 + a, 1 + b:wide.shape[1] - 1 + b] == k).astype(np.int8) for a in (-1, 0, 1) for b in (-1, 0, 1)) for k in range(kinds + 1)])
    return votes.argmax(0).astype(np.uint8)


def read_cover(folder, cells, keep):
    """What the satellite saw in every patch of each square: {square: grid of 0, or 1 + which of PLAIN}."""
    from PIL import Image
    from scenery_ground import lattice, spread
    Image.MAX_IMAGE_PIXELS = None
    files = {name: Path(folder) / f"{name}.tif" for name in SHEETS}
    for name, f in files.items():
        if not f.exists():
            fetch(WORLDCOVER % name, f)
    kept = Path(keep) / f"cover-{digest(*files.values(), __file__, more=str(cells))}.pickle"
    if kept.exists():
        return pickle.loads(kept.read_bytes())
    n = int(CELL / PATCH)
    code = np.zeros(256, np.uint8); code[list(PLAIN)] = np.arange(1, len(PLAIN) + 1)
    where, out = {}, {c: np.zeros((n, n), np.uint8) for c in cells}
    for c in cells:                                             # places are worked out every 400 m: in between they are straight to a centimetre
        lat, lon = unproject(lattice(np.array(c) * float(CELL), (np.array(c) + 1) * float(CELL), CELL / 25).reshape(-1, 2))
        where[c] = [((v[:-1, :-1] + v[1:, 1:]) / 2) for v in (spread(v.reshape(26, 26), n // 25) for v in (lat, lon))]
    for name, (south, west) in SHEETS.items():
        mine = [c for c, (lat, lon) in where.items() if lat.max() > south and lat.min() < south + 3 and lon.max() > west and lon.min() < west + 3]
        if not mine:
            continue
        sheet = np.asarray(Image.open(files[name])); size = sheet.shape[0]
        for c in mine:
            lat, lon = where[c]
            r, k = np.floor((south + 3 - lat) / 3 * size).astype(int), np.floor((lon - west) / 3 * size).astype(int)
            ok = (r >= 0) & (r < size) & (k >= 0) & (k < size)
            out[c][ok] = code[sheet[r[ok], k[ok]]]
        del sheet
    out = {c: common(v, len(PLAIN)) for c, v in out.items()}
    kept.write_bytes(pickle.dumps(out))
    return out


def from_laea(p):
    """Points on Europe's equal-area grid (EPSG:3035) as latitude and longitude."""
    a, f = 6378137.0, 1 / 298.257222101
    e2 = f * (2 - f); e = math.sqrt(e2)
    q = lambda s: (1 - e2) * (s / (1 - e2 * s * s) - np.log((1 - e * s) / (1 + e * s)) / (2 * e))
    qp, lat0, lon0 = q(1.0), math.radians(52), math.radians(10)
    b0, rq = math.asin(q(math.sin(lat0)) / qp), a * math.sqrt(qp / 2)
    d = a * math.cos(lat0) / math.sqrt(1 - e2 * math.sin(lat0) ** 2) / (rq * math.cos(b0))
    x, y = (p[:, 0] - 4321000) / d, (p[:, 1] - 3210000) * d
    r = np.maximum(np.hypot(x, y), 1e-9); c = 2 * np.arcsin(r / (2 * rq))
    b = np.arcsin(np.cos(c) * math.sin(b0) + y * np.sin(c) * math.cos(b0) / r)
    lon = lon0 + np.arctan2(x * np.sin(c), r * math.cos(b0) * np.cos(c) - y * math.sin(b0) * np.sin(c))
    lat = b + (e2 / 3 + 31 * e2 ** 2 / 180 + 517 * e2 ** 3 / 5040) * np.sin(2 * b) + (23 * e2 ** 2 / 360 + 251 * e2 ** 3 / 3780) * np.sin(4 * b) + 761 * e2 ** 3 / 45360 * np.sin(6 * b)
    return np.degrees(lat), np.degrees(lon)


def read_buildings(folder, track, keep):
    """EUBUCCO's buildings near the track: {shape, height, floors, where each came from, kind}."""
    import pyarrow.compute as pc
    import pyarrow.parquet as pq
    files = []
    for r in REGIONS:
        f = Path(folder) / f"{r}.parquet"
        if not f.exists():
            fetch(EUBUCCO % (r, r), f)
        files.append(f)
    kept = Path(keep) / f"eubucco-{digest(*files, __file__, more=track.id)}.pickle"
    if kept.exists():
        return pickle.loads(kept.read_bytes())
    parts = []
    for f in files:
        t = pq.read_table(f, columns=["geometry", "height", "floors", "geometry_source", "height_source", "floors_source", "subtype", "bbox"])
        box = [t["bbox"].combine_chunks().field(k).to_numpy() for k in ("xmin", "ymin", "xmax", "ymax")]
        mid = project(*from_laea(np.stack([(box[0] + box[2]) / 2, (box[1] + box[3]) / 2], 1)))
        i = np.flatnonzero(track.distance(mid) < FAR["building"])
        t = t.take(i)
        g = shapely.transform(shapely.from_wkb(t["geometry"].to_numpy(zero_copy_only=False)), lambda v: project(*from_laea(v)))
        text = lambda k: np.array(t[k].cast("string").to_pylist(), object)
        number = lambda k: t[k].cast("float64").to_numpy()
        parts.append({"shape": g, "h": number("height"), "floors": number("floors"), **{k: text(c) for k, c in (("from", "geometry_source"), ("hFrom", "height_source"), ("fFrom", "floors_source"), ("kind", "subtype"))}})
    got = {k: np.concatenate([p[k] for p in parts]) for k in parts[0]}
    kept.write_bytes(pickle.dumps(got))
    return got
