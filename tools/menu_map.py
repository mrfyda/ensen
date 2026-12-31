"""What the menu's map is drawn from: assets/map/.

  python3 tools/menu_map.py DIR [track] [films] [globe] [near] [near-…] [name of a land …]

DIR keeps what is fetched, so that it is fetched once. With no names it makes everything, and
always assets/map/lands.json and credits.json; near-oito is what is near of that land alone. A land is a piece of country in degrees: its colours,
its slopes, its heights and, for the larger ones, its lights at night. The colours are those of
2016 and have no shade of their own; the game shades them by the slopes and the hour.
Needs numpy, Pillow and the network.
"""

import heapq, importlib, json, math, os, sys, time, urllib.error, urllib.parse, urllib.request
from concurrent.futures import ThreadPoolExecutor

import numpy as np
from PIL import Image, ImageFilter

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.join(HERE, "..")
sys.path.insert(0, HERE)
from network import unproject

OUT = os.path.join(ROOT, "assets", "map")
AGENT = {"User-Agent": "railway-geometry-script/1.0"}
TILE = 512
CREDITS = [
    dict(title="Sentinel-2 cloudless 2016", by=["EOX IT Services GmbH"], site="s2maps.eu", licence="CC BY 4.0", link="https://s2maps.eu", used="the land from above; contains modified Copernicus Sentinel data 2016 and 2017"),
    dict(title="Blue Marble: Next Generation", by=["NASA Earth Observatory"], site="GIBS", licence="public domain", link="https://visibleearth.nasa.gov/collection/1484/blue-marble", used="the globe by day"),
    dict(title="Black Marble 2016", by=["NASA Earth Observatory"], site="GIBS", licence="public domain", link="https://earthobservatory.nasa.gov/features/NightLights", used="the lights at night"),
    dict(title="Mapterhorn", by=["the surveys it is made from"], site="mapterhorn.com", licence="CC BY 4.0 and others", link="https://mapterhorn.com/attribution", used="heights"),
    dict(title="OpenStreetMap", by=["OpenStreetMap contributors"], site="openstreetmap.org", licence="ODbL", link="https://www.openstreetmap.org/copyright", used="the lines of the railway"),
]
# box: west, south, east, north. size: of the colours. zoom: of the heights it is made from. snow: much of it is white.
LANDS = {
    "iberia": dict(box=(-17, 32.5, 5, 47.5), size=(2200, 1950), zoom=7, quality=52, night=True),
    "portugal": dict(box=(-9.9, 36.7, -6.1, 42.3), size=(2880, 4200), zoom=9, quality=58, night=True),
    # Round about a filmed line, and the country about that.
    "alps": dict(box=(4.5, 42.7, 15.5, 50), size=(1300, 1230), zoom=8, quality=50, night=True),
    "bernina": dict(box=(9.55, 46.05, 10.47, 46.69), size=(1200, 1200), zoom=11, quality=54),
    "japan": dict(box=(131.5, 32, 144, 42), size=(900, 900), zoom=7, quality=50, night=True),
    "oito": dict(box=(137.5, 36.6, 138.27, 37.22), size=(1200, 1200), zoom=11, quality=54, snow=True),
}
# The same along the railway as it is from close by: a land in squares, so many across and up and of so many pixels with a margin
# that they share, and each in cells, of which only those are kept that come so near to a line.
NEAR = {"portugal": dict(across=16, up=30, cells=8, px=768, margin=3), "oito": dict(across=4, up=4, cells=8, px=768, margin=3)}
NEAR_KM, NEAR_QUALITY, NEAR_ASKED_PX = 9, 28, 1024
# Heights are kept for squares of so many pixels of the colours, and slopes for so many.
HEIGHTS_PX, SLOPES_PX = 5, 2

cache = lambda name: os.path.join(DIR, name)


def get(url, name, asked=None):
    """The file, or None where there is none. `asked`: what is sent with it."""
    path = cache(name)
    for wait in (3, 8, 20, 40, 0):
        if os.path.exists(path): return path
        try:
            with urllib.request.urlopen(urllib.request.Request(url, asked, AGENT), timeout=180) as r: body = r.read()
            if b"ServiceException" in body[:400]: raise OSError(body[:300])
            with open(path + ".part", "wb") as f: f.write(body)
            os.rename(path + ".part", path)
        except urllib.error.HTTPError as err:
            if err.code == 404: return None
            print(name, err, flush=True); time.sleep(wait)
        except OSError as err:
            print(name, err, flush=True); time.sleep(wait)
    raise SystemExit(f"{url} does not come")


def fetched(at_once, jobs):
    """jobs: (key, url, name). Yields each key with its picture."""
    with ThreadPoolExecutor(at_once) as pool:
        for (key, *_), path in zip(jobs, pool.map(lambda j: get(*j[1:]), jobs)):
            if path: yield key, Image.open(path)


def mapped(base, layer, box, size, name, more="", step=1024):
    """A picture of a box, asked of a map service in pieces."""
    (west, south, east, north), (w, h) = box, size
    lon, lat = lambda x: west + (east - west) * x / w, lambda y: north - (north - south) * y / h
    jobs = []
    for y in range(0, h, step):
        for x in range(0, w, step):
            x1, y1 = min(w, x + step), min(h, y + step)
            jobs.append(((x, y), f"{base}?SERVICE=WMS&REQUEST=GetMap&VERSION=1.1.1&LAYERS={layer}&STYLES=&FORMAT=image/jpeg&SRS=EPSG:4326"
                         f"&BBOX={lon(x)},{lat(y1)},{lon(x1)},{lat(y)}&WIDTH={x1 - x}&HEIGHT={y1 - y}{more}", f"{name}-{x}-{y}.jpeg"))
    out = Image.new("RGB", size)
    for at, im in fetched(2, jobs): out.paste(im.convert("RGB"), at)
    return out


def lights(box, size, zoom):
    """The lights at night, from tiles 288 / 2 ** zoom degrees wide."""
    d, (west, south, east, north) = 288 / 2 ** zoom, box
    x0, x1, y0, y1 = int((west + 180) // d), int((east + 180 - 1e-9) // d), int((90 - north) // d), int((90 - south - 1e-9) // d)
    big = Image.new("L", ((x1 - x0 + 1) * TILE, (y1 - y0 + 1) * TILE))
    jobs = [((x, y), f"https://gibs.earthdata.nasa.gov/wmts/epsg4326/best/VIIRS_Black_Marble/default/2016-01-01/500m/{zoom}/{y}/{x}.png", f"n{zoom}-{x}-{y}.png")
            for x in range(x0, x1 + 1) for y in range(y0, y1 + 1)]
    for (x, y), im in fetched(4, jobs): big.paste(im.convert("L"), ((x - x0) * TILE, (y - y0) * TILE))
    at = lambda lon, lat: ((lon + 180 - x0 * d) / d * TILE, (90 - lat - y0 * d) / d * TILE)
    return big.resize(size, Image.LANCZOS, box=(*at(west, north), *at(east, south)))


def heights(box, size, zoom):
    """Metres over the sea, each the mean of what its pixel covers."""
    (west, south, east, north), (w, h) = box, size
    lon, lat = west + (east - west) * (np.arange(w) + 0.5) / w, north - (north - south) * (np.arange(h) + 0.5) / h
    n = 2 ** zoom * TILE
    u, v = (lon + 180) / 360 * n - 0.5, (1 - np.arcsinh(np.tan(np.radians(lat))) / math.pi) / 2 * n - 0.5
    x0, x1, y0, y1 = int(u.min() // TILE), int((u.max() + 1) // TILE), int(v.min() // TILE), int((v.max() + 1) // TILE)
    big = np.zeros(((y1 - y0 + 1) * TILE, (x1 - x0 + 1) * TILE), np.float32)
    jobs = [((x, y), f"https://tiles.mapterhorn.com/{zoom}/{x}/{y}.webp", f"h{zoom}-{x}-{y}.webp") for x in range(x0, x1 + 1) for y in range(y0, y1 + 1)]
    for (x, y), im in fetched(6, jobs):
        a = np.asarray(im.convert("RGB"), np.float32)
        big[(y - y0) * TILE:(y - y0 + 1) * TILE, (x - x0) * TILE:(x - x0 + 1) * TILE] = a[..., 0] * 256 + a[..., 1] + a[..., 2] / 256 - 32768
    total = np.cumsum(np.cumsum(np.pad(big, ((1, 0), (1, 0))).astype(np.float64), 0), 1)

    def span(at, most):
        half = max(1, abs(at[1] - at[0])) / 2
        a = np.clip(np.round(at - half + 0.5).astype(int), 0, most - 1)
        return a, np.maximum(np.clip(np.round(at + half + 0.5).astype(int), 1, most), a + 1)

    (a0, a1), (b0, b1) = span(u - x0 * TILE, big.shape[1]), span(v - y0 * TILE, big.shape[0])
    mean = (total[np.ix_(b1, a1)] - total[np.ix_(b0, a1)] - total[np.ix_(b1, a0)] + total[np.ix_(b0, a0)]) / ((a1 - a0)[None] * (b1 - b0)[:, None])
    return np.maximum(mean, 0).astype(np.float32)


def coarser(z, px):
    h, w = (n // px * px for n in z.shape)
    return z[:h, :w].reshape(h // px, px, w // px, px).mean((1, 3))


def save(im, name, **how):
    path = os.path.join(OUT, f"{name}.webp")
    im.save(path, method=6, **how)
    print(f"{name}.webp {im.size[0]} x {im.size[1]}, {os.path.getsize(path) // 1000} kB", flush=True)


def land(name, box, size, zoom, quality, night=False, snow=False):
    west, south, east, north = box
    save(mapped("https://tiles.maps.eox.at/wms", "s2cloudless", box, size, f"{name}{size[0]}"), name, quality=quality)
    z = heights(box, size, zoom)
    # Rise per metre to the east and to the north, one picture over the other: in two colours of one it would lose half its sharpness.
    s = coarser(z, SLOPES_PX)
    dx, dy = (east - west) / s.shape[1] * 111320 * math.cos(math.radians((south + north) / 2)), (north - south) / s.shape[0] * 111132
    rise = np.concatenate([np.gradient(s, axis=1) / dx, -np.gradient(s, axis=0) / dy])
    save(Image.fromarray(np.clip(128 + 127 * np.sign(rise) * np.sqrt(np.minimum(np.abs(rise), 1)), 0, 255).astype(np.uint8)), f"{name}-slope", quality=quality)
    # Whole metres in two bytes.
    e = np.round(coarser(z, HEIGHTS_PX)).astype(np.uint16)
    save(Image.fromarray(np.stack([e >> 8, e & 255, np.zeros_like(e)], -1).astype(np.uint8)), f"{name}-height", lossless=True)
    if night: save(lights(box, (size[0] // 2, size[1] // 2), 7), f"{name}-night", quality=66)


def globe():
    world, size = (-180, -90, 180, 90), (4096, 2048)
    save(mapped("https://gibs.earthdata.nasa.gov/wms/epsg4326/best/wms.cgi", "BlueMarble_NextGeneration", world, size, "globe", more="&TIME=2004-12-01"), "globe", quality=64)
    save(lights(world, (size[0] // 2, size[1] // 2), 3), "globe-night", quality=66)


def thin(p, off_m):
    """The points that keep a line within so many metres of itself."""
    keep, todo = np.zeros(len(p), bool), [(0, len(p) - 1)]
    keep[[0, -1]] = True
    while todo:
        a, b = todo.pop()
        if b - a < 2: continue
        way, rest = p[b, :2] - p[a, :2], p[a + 1:b, :2] - p[a, :2]
        long = np.hypot(*way)
        off = np.abs(rest[:, 0] * way[1] - rest[:, 1] * way[0]) / long if long > 1e-6 else np.hypot(*rest.T)
        k = int(off.argmax())
        if off[k] > off_m: k += a + 1; keep[k] = True; todo += [(a, k), (k, b)]
    return p[keep]


steps = lambda v: [int(v[0]), *(int(d) for d in np.diff(v))]


def tracks():
    """Portugal's, and that of every other country by the grid of its own tool."""
    track(ROOT, unproject, "track")
    for name in sorted(os.listdir(os.path.join(ROOT, "countries"))): track(os.path.join(ROOT, "countries", name), importlib.import_module(name).unproject, f"track-{name}")


def track(folder, unproject, name):
    """Every section of the network that a train of the timetable runs over: by its id, degrees east and north in 1e-5 and metres along it, each but the first as a step."""
    with open(os.path.join(folder, "network", "paths.json")) as f: paths = json.load(f)["paths"]
    used, out, pieces, to = {abs(i) for p in paths for r in p["runs"] for i in r["sections"]}, {}, os.path.join(folder, "network", "pieces"), f"{name}.json"
    for name in sorted(os.listdir(pieces)):
        with open(os.path.join(pieces, name)) as f: sections = json.load(f).get("sections") or []
        for s in sections:
            if s["id"] not in used: continue
            x, y = (np.cumsum(np.concatenate([v[:1], np.cumsum(v[1:])])) / 1000 for v in (s["x"], s["y"]))
            p = thin(np.stack([x, y, np.concatenate([[0], np.cumsum(np.hypot(np.diff(x), np.diff(y)))])], -1), 8)
            lat, lon = unproject(p[:, :2])
            out[s["id"]] = [steps(np.round(np.asarray(lon) * 1e5).astype(int)), steps(np.round(np.asarray(lat) * 1e5).astype(int)), steps(np.round(p[:, 2]).astype(int))]
    path = os.path.join(OUT, to)
    with open(path, "w") as f: json.dump(out, f, separators=(",", ":"))
    print(f"{to} {len(out)} sections, {sum(len(s[0]) for s in out.values())} points, {os.path.getsize(path) // 1000} kB")


def beside(land, km):
    """For every cell of the squares of a land, from the south-west on, whether it comes so near to a line."""
    (west, south, east, north), w, h, lines = LANDS[land]["box"], NEAR[land]["across"] * NEAR[land]["cells"], NEAR[land]["up"] * NEAR[land]["cells"], []
    for name in os.listdir(OUT):
        if name.startswith("track"):
            with open(os.path.join(OUT, name)) as f: lines += [np.cumsum(line[:2], 1) * 1e-5 for line in json.load(f).values()]
    x, y = np.meshgrid((west + (np.arange(w) + 0.5) * (east - west) / w) * 85, (south + (np.arange(h) + 0.5) * (north - south) / h) * 111)
    off = np.full(x.shape, np.inf)
    for lon, lat in lines:
        ax, ay, bx, by = lon[:-1] * 85, lat[:-1] * 111, lon[1:] * 85, lat[1:] * 111
        for a, b, c, d in zip(ax, ay, bx - ax, by - ay):
            t = np.clip(((x - a) * c + (y - b) * d) / max(c * c + d * d, 1e-9), 0, 1)
            off = np.minimum(off, np.hypot(x - a - c * t, y - b - d * t))
    return off < km


def near(land):
    """The squares of a land, each a picture; and near.json, which says how they lie and which cells of each are kept. Portugal's have no name of a land."""
    how, own = NEAR[land], land != "portugal"
    (west, south, east, north), n, px, margin = LANDS[land]["box"], how["cells"], how["px"], how["margin"]
    keep, wide, high, asked, squares = beside(land, NEAR_KM), (east - west) / how["across"], (north - south) / how["up"], NEAR_ASKED_PX, {}
    folder, more = os.path.join(OUT, "near", *[land] * own), margin / (px - 2 * margin)
    os.makedirs(folder, exist_ok=True)
    pictures = lambda: [os.path.join(folder, name) for name in os.listdir(folder) if name.endswith(".webp")]
    for path in pictures(): os.remove(path)
    jobs = []
    for j in range(how["up"]):
        for i in range(how["across"]):
            kept = keep[j * n:(j + 1) * n, i * n:(i + 1) * n]
            if not kept.any(): continue
            w, s = west + wide * i, south + high * j
            box = f"{w - wide * more},{s - high * more},{w + wide * (1 + more)},{s + high * (1 + more)}"
            jobs.append(((i, j, kept), f"https://tiles.maps.eox.at/wms?SERVICE=WMS&REQUEST=GetMap&VERSION=1.1.1&LAYERS=s2cloudless&STYLES=&FORMAT=image/jpeg&SRS=EPSG:4326&BBOX={box}&WIDTH={asked}&HEIGHT={asked}", f"near{f'-{land}-' * own}{asked}-{i}-{how['up'] - 1 - j}.jpeg"))
    for (i, j, kept), im in fetched(2, jobs):
        im = im.convert("RGB").resize((px, px), Image.LANCZOS)
        # What is not kept is a blur, which costs next to nothing.
        mask = Image.fromarray(np.flipud(kept).astype(np.uint8) * 255).resize((px, px), Image.NEAREST).filter(ImageFilter.MaxFilter(2 * margin + 3))
        im = Image.composite(im, im.resize((n, n), Image.BOX).resize((px, px), Image.BICUBIC), mask)
        im.save(os.path.join(folder, f"{i}-{j}.webp"), method=6, quality=NEAR_QUALITY)
        squares[f"{i}-{j}"] = "".join(f"{sum(1 << x for x in range(n) if row[x]):02x}" for row in kept)
    with open(os.path.join(OUT, f"near{f'-{land}' * own}.json"), "w") as f: json.dump({"of": land, **how, "squares": squares}, f, separators=(",", ":")); f.write("\n")
    print(f"near {land}: {len(squares)} squares, {sum(map(os.path.getsize, pictures())) // 1000} kB")


def filmed(route):
    """The line of a filmed Route: the shortest way over the rails of OpenStreetMap that goes by its stations in their order."""
    with open(os.path.join(ROOT, "routes", route, "meta.json")) as f: stations = [(s["lat"], s["lon"]) for s in json.load(f)["stations"] if s.get("lat") is not None]
    (south, west), (north, east) = np.min(stations, 0) - 0.03, np.max(stations, 0) + 0.03
    query = f'[out:json][timeout:120];way["railway"~"^(rail|narrow_gauge)$"]({south},{west},{north},{east});out geom;'
    with open(get("https://overpass-api.de/api/interpreter", f"rails-{route}.json", urllib.parse.urlencode({"data": query}).encode())) as f: ways = json.load(f)["elements"]
    wide = 111320 * math.cos(math.radians((south + north) / 2))
    at, near = {}, {}
    for way in ways:
        for node, p in zip(way["nodes"], way["geometry"]): at[node] = (p["lon"] * wide, p["lat"] * 111132)
        for a, b in zip(way["nodes"], way["nodes"][1:]):
            far = math.dist(at[a], at[b])
            near.setdefault(a, []).append((b, far)); near.setdefault(b, []).append((a, far))
    nodes, places = list(at), np.array(list(at.values()))
    beside = []
    for lat, lon in stations:
        off = np.hypot(*(places - (lon * wide, lat * 111132)).T)
        beside.append({nodes[i] for i in np.flatnonzero(off < max(90, off.min() + 40))})
    # Where one is on the way is a node, and how many of the stations one has been by.
    came, todo = {}, [(0, node, 1, None) for node in beside[0]]
    while todo:
        far, node, by, before = heapq.heappop(todo)
        if (node, by) in came: continue
        came[node, by] = before
        if by < len(stations) and node in beside[by]: heapq.heappush(todo, (far, node, by + 1, (node, by))); continue
        if by == len(stations): break
        for to, more in near[node]: heapq.heappush(todo, (far + more, to, by, (node, by)))
    else: raise SystemExit(f"{route}: no way by its stations")
    line, here = [], (node, by)
    while here:
        if not line or line[-1] != here[0]: line.append(here[0])
        here = came[here]
    p = thin(np.array([at[n] for n in line[::-1]]), 8)
    print(f"{route}: {far / 1000:.1f} km, {len(p)} points")
    return [steps(np.round(p[:, 0] / wide * 1e5).astype(int)), steps(np.round(p[:, 1] / 111132 * 1e5).astype(int))]


def films():
    """The lines of the filmed Routes: degrees east and north in 1e-5, each but the first as a step."""
    routes = sorted(d for d in os.listdir(os.path.join(ROOT, "routes")) if os.path.exists(os.path.join(ROOT, "routes", d, "meta.json")))
    with open(os.path.join(OUT, "films.json"), "w") as f: json.dump({r: filmed(r) for r in routes}, f, separators=(",", ":"))


if __name__ == "__main__":
    if len(sys.argv) < 2: raise SystemExit(__doc__)
    DIR, names = sys.argv[1], set(sys.argv[2:]) or {"track", "films", "globe", "near", *LANDS}
    os.makedirs(DIR, exist_ok=True); os.makedirs(OUT, exist_ok=True)
    if "track" in names: tracks()
    for name in NEAR:
        if names & {"near", f"near-{name}"}: near(name)
    if "films" in names: films()
    if "globe" in names: globe()
    for name, how in LANDS.items():
        if name in names: land(name, **how)
    with open(os.path.join(OUT, "lands.json"), "w") as f: json.dump({k: dict(box=v["box"], night=v.get("night", False), **({"snow": True} if v.get("snow") else {})) for k, v in LANDS.items()}, f, indent=2); f.write("\n")
    with open(os.path.join(OUT, "credits.json"), "w") as f: json.dump(CREDITS, f, indent=2, ensure_ascii=False); f.write("\n")
