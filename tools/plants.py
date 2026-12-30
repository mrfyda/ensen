"""What grows beside the railway: network/plants/, from the land-use map of the Direção-Geral do Território (COS 2023, CC BY 4.0).

  python3 tools/plants.py CACHE      CACHE holds COS2023v1-S2.gpkg, or it is downloaded there (900 MB, 1.6 GB unpacked)

One file for each square of 10 km with track in it, and an index beside them with what the letters mean. A square is rows of
cells from south to north, "/" between them; in a row a letter stands for a cell and a number before it for so many, west to east.
A number with a comma after it is cells that are too far from the track, or that nothing is said of here. "wide" is the same
further out, as far as hills are seen from a train, in larger cells. Needs numpy and pillow.
"""

import json, os, re, sqlite3, struct, sys, urllib.request, zipfile
from collections import Counter

import numpy as np
from PIL import Image, ImageDraw

HERE = os.path.dirname(os.path.abspath(__file__))
NETWORK = os.path.join(HERE, "..", "network")
sys.path.insert(0, HERE)
from rock import AGENT, points

MAP = "https://geo2.dgterritorio.gov.pt/cos/S2/COS2023/COS2023v1-S2-gpkg.zip"
SQUARE_M, CELL_M, REACH_M, WIDE_CELL_M, WIDE_REACH_M = 10_000, 25, 650, 50, 2200
# Each kind: its letter, its name, and which classes of the map it is.
KINDS = [
    ("c", "crops", r"2\.1\.1\.1"), ("r", "rice", r"2\.1\.1\.2"), ("v", "vineyard", r"2\.2\.1\.1|2\.3\.1\.1"), ("f", "orchard", r"2\.2\.2\.1|2\.3\.1\.2|5\.1\.1\.5"),
    ("o", "olives", r"2\.2\.3\.1|2\.3\.1\.3"), ("m", "smallholdings", r"2\.3\.[23]\.1"), ("p", "pasture", r"3\."),
    ("S", "open cork oak", r"4\.[12]\.1\.1"), ("H", "open holm oak", r"4\.[12]\.1\.2"), ("Q", "open deciduous trees", r"4\.[12]\.1\.[34]"), ("U", "open stone pine", r"4\.[12]\.2\."),
    ("s", "cork oak", r"5\.1\.1\.1"), ("h", "holm oak", r"5\.1\.1\.2"), ("q", "deciduous oak", r"5\.1\.1\.3"), ("k", "chestnut", r"5\.1\.1\.4"), ("e", "eucalyptus", r"5\.1\.1\.6"),
    ("a", "acacia", r"5\.1\.1\.7"), ("l", "other broadleaves", r"5\.1\.1\.8"), ("b", "maritime pine", r"5\.1\.2\.1"), ("u", "stone pine", r"5\.1\.2\.2"), ("x", "other conifers", r"5\.1\.2\.3"),
    ("t", "scrub", r"6\.|7\.1\.3"), ("d", "dunes", r"7\.1\.1"), ("g", "marsh", r"8\.1\.[12]"), ("y", "park", r"1\.8\.|1\.3\.2\.3"),
]


def the_map(cache):
    path = os.path.join(cache, "COS2023v1-S2.gpkg")
    if not os.path.exists(path):
        os.makedirs(cache, exist_ok=True)
        packed = path + ".zip"
        with urllib.request.urlopen(urllib.request.Request(MAP, headers=AGENT), timeout=120) as answer, open(packed, "wb") as f:
            while (part := answer.read(1 << 20)): f.write(part)
        with zipfile.ZipFile(packed) as z: z.extractall(cache)
        os.remove(packed)
    return sqlite3.connect(path)


def polygons(blob):
    """Of a GeoPackage's geometry: for each polygon its rings as arrays of x, y."""
    at = 8 + [0, 32, 48, 48, 64][(blob[3] >> 1) & 7]
    def head():
        nonlocal at
        kind = struct.unpack_from("<I", blob, at + 1)[0] % 1000; at += 5
        return kind
    def number():
        nonlocal at
        at += 4
        return struct.unpack_from("<I", blob, at - 4)[0]
    for _ in range(number() if head() == 6 else 1):
        if blob[at] == 1 and struct.unpack_from("<I", blob, at + 1)[0] % 1000 == 3: head()
        rings = []
        for _ in range(number()):
            n = number(); rings.append(np.frombuffer(blob, "<f8", 2 * n, at).reshape(n, 2)); at += 16 * n
        yield rings


def square(db, i, j, near, cell, reach):
    """The kinds in a square as rows of numbers, 0 for none."""
    x0, y0, N = i * SQUARE_M, j * SQUARE_M, SQUARE_M // cell
    out = Image.new("L", (N, N)); draw = ImageDraw.Draw(out)
    found = db.execute('select f.COS23_n4_C, f.geom from rtree_COS2023v1_geom r join COS2023v1 f on f.fid = r.id where r.maxx > ? and r.minx < ? and r.maxy > ? and r.miny < ? order by f.fid', (x0, x0 + SQUARE_M, y0, y0 + SQUARE_M))
    for code, blob in found:
        kind = next((k for k, (_, _, which) in enumerate(KINDS, 1) if re.match(which, code)), 0)
        if not kind: continue
        for outer, *holes in polygons(blob):
            place = lambda ring: [tuple(p) for p in ((ring - (x0, y0)) / cell - 0.5).tolist()]
            if not holes: draw.polygon(place(outer), fill=kind); continue
            mask = Image.new("1", (N, N)); on = ImageDraw.Draw(mask); on.polygon(place(outer), fill=1)
            for ring in holes: on.polygon(place(ring), fill=0)
            out.paste(kind, mask=mask)
    beside = Image.new("1", (N, N)); on, r = ImageDraw.Draw(beside), reach / cell
    for x, y in near:
        u, v = (x - x0) / cell, (y - y0) / cell
        on.ellipse((u - r, v - r, u + r, v + r), fill=1)
    return np.where(np.asarray(beside), np.asarray(out), 0)


def written(row):
    ends = np.flatnonzero(np.diff(row, append=-1)); starts = np.concatenate([[0], ends[:-1] + 1])
    runs = [(int(row[a]), int(b - a + 1)) for a, b in zip(starts, ends)]
    if runs[-1][0] == 0: runs.pop()
    # A comma keeps a gap's number from the next one's.
    text = "".join((f"{n}," if not k else (str(n) if n > 1 else "") + KINDS[k - 1][0]) for k, n in runs)
    return text


def rows(kinds):
    """Rows at the end with nothing in them are left out."""
    return "/".join(written(row) for row in kinds).rstrip("/")


def main(cache):
    db, near = the_map(cache), {}
    for f in sorted(os.listdir(os.path.join(NETWORK, "pieces"))):
        with open(os.path.join(NETWORK, "pieces", f)) as g:
            for x, y in points(json.load(g)):
                for i in {int((x + d) // SQUARE_M) for d in (-WIDE_REACH_M, WIDE_REACH_M)}:
                    for j in {int((y + d) // SQUARE_M) for d in (-WIDE_REACH_M, WIDE_REACH_M)}: near.setdefault((i, j), []).append((x, y))
    folder = os.path.join(NETWORK, "plants"); os.makedirs(folder, exist_ok=True)
    for f in os.listdir(folder): os.remove(os.path.join(folder, f))
    count, ids, size = Counter(), [], 0
    for (i, j), track in sorted(near.items()):
        kinds, wide = square(db, i, j, track, CELL_M, REACH_M), square(db, i, j, track, WIDE_CELL_M, WIDE_REACH_M)
        if not wide.any(): continue
        count.update({KINDS[k - 1][1]: int(n) for k, n in zip(*np.unique(kinds, return_counts=True)) if k})
        ids.append(f"{i}_{j}"); text = json.dumps({"id": ids[-1], "rows": rows(kinds), "wide": rows(wide)}, separators=(",", ":")) + "\n"; size += len(text)
        with open(os.path.join(folder, ids[-1] + ".json"), "w") as g: g.write(text)
    with open(os.path.join(NETWORK, "plants.json"), "w") as g:
        json.dump({"source": "Carta de Uso e Ocupação do Solo 2023, Direção-Geral do Território", "licence": "CC BY 4.0", "url": "https://www.dgterritorio.gov.pt/dados-abertos", "squareM": SQUARE_M, "cellM": CELL_M, "wideCellM": WIDE_CELL_M,
                   "kinds": {letter: name for letter, name, _ in KINDS}, "squares": ids}, g, indent=0, separators=(",", ":"), ensure_ascii=False); g.write("\n")
    print(len(ids), "squares,", size // 1024, "kB;", "; ".join(f"{k} {n * CELL_M ** 2 / 1e6:.0f} km2" for k, n in count.most_common()))


if __name__ == "__main__":
    if len(sys.argv) != 2: sys.exit(__doc__)
    main(sys.argv[1])
