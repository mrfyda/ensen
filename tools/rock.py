"""What rock the railway runs through: network/rock.json, from the geological maps that Macrostrat serves.

  python3 tools/rock.py CACHE      asks once for each cell of 5 km with track in it, and keeps the answers in CACHE

A cell has one kind, that of the map at its track: "schist" (slate, phyllite, greywacke, quartzite), "granite"
(and gneiss, gabbro), "limestone" (and marl, marble), "basalt", or "earth" where it is sand, clay or gravel. Cells the maps leave out are not in the file.
"""

import json, os, sys, time, urllib.parse, urllib.request
from collections import Counter
from itertools import accumulate

HERE = os.path.dirname(os.path.abspath(__file__))
NETWORK = os.path.join(HERE, "..", "network")
AGENT = {"User-Agent": "railway-geometry-script/1.0"}
CELL_M = 5000
MAPS = {1056: "EuroGeoSurveys, EGDI 1:1 Million pan-European Surface Geology", 147: "Asch, IGME 5000 (2003)", 77: "IGME, Mapa Geológico de la Península Ibérica 1:1.000.000 (1995)"}
KINDS = [  # the first word found wins
    ("granite", ["granit", "granodior", "gneiss", "plutonic", "gabbro", "diorit", "migmatit", "syenit", "tonalit"]),
    ("basalt", ["basalt", "volcanic"]),
    ("schist", ["schist", "slate", "phyllit", "shale", "greywacke", "graywacke", "quartzit", "metamorph", "flysch", "turbidit", "xisto"]),
    ("limestone", ["limestone", "dolom", "marl", "marble", "carbonate", "calcar", "chalk"]),
    ("earth", ["sand", "clay", "gravel", "alluvi", "conglomer", "silt", "mud", "sediment", "fluvi", "unconsolidated"]),
]


def geographic(x, y):
    """Latitude and longitude of places in ETRS89 / PT-TM06: network.py's `project` undone, by Newton's steps."""
    import numpy as np
    sys.path.insert(0, HERE)
    from network import project
    p = np.array([39.66825833333333 + y / 111_000, -8.133108333333334 + x / 86_000])
    for _ in range(6):
        at = project(p[:1], p[1:])[0]; e = 1e-5
        j = np.stack([(project(p[:1] + e, p[1:])[0] - at) / e, (project(p[:1], p[1:] + e)[0] - at) / e], 1)
        p = p + np.linalg.solve(j, np.array([x, y]) - at)
    return float(p[0]), float(p[1])


def points(piece):
    """Where its track runs (m): lists are kept as a first value, a first step and what each step differs from the last."""
    for section in piece.get("sections", []):
        x, y = ([v[0]] + [v[0] + d for d in accumulate(accumulate(v[1:]))] for v in (section["x"], section["y"]))
        for a, b in list(zip(x, y))[::20]: yield a / 1000, b / 1000


def kind_of(units):
    """By the most detailed map that knows the place."""
    order = {"large": 0, "medium": 1, "small": 2, "tiny": 3}
    for u in sorted(units, key=lambda u: order.get(u["scale"], 9)):
        text = " ".join(str(u.get(k) or "") for k in ("lith", "name", "descrip")).lower()
        for kind, words in KINDS:
            if any(w in text for w in words): return kind, u["source_id"]
    return None, None


def main(cache):
    os.makedirs(cache, exist_ok=True)
    cells = {}
    for f in sorted(os.listdir(os.path.join(NETWORK, "pieces"))):
        piece = json.load(open(os.path.join(NETWORK, "pieces", f)))
        for x, y in points(piece): cells.setdefault((int(x // CELL_M), int(y // CELL_M)), []).append((x, y))
    out, sources = {}, Counter()
    for n, ((i, j), all_) in enumerate(sorted(cells.items())):
        path = os.path.join(cache, f"{i}_{j}.json")
        if not os.path.exists(path):
            middle = ((i + 0.5) * CELL_M, (j + 0.5) * CELL_M); x, y = min(all_, key=lambda p: (p[0] - middle[0]) ** 2 + (p[1] - middle[1]) ** 2)
            lat, lon = geographic(x, y); time.sleep(0.25)
            url = "https://macrostrat.org/api/v2/geologic_units/map?" + urllib.parse.urlencode({"lat": f"{lat:.5f}", "lng": f"{lon:.5f}"})
            answer = urllib.request.urlopen(urllib.request.Request(url, headers=AGENT), timeout=60).read()
            with open(path, "wb") as g: g.write(answer)
            if n % 50 == 0: print(n, "of", len(cells), flush=True)
        kind, source = kind_of(json.load(open(path))["success"]["data"])
        if kind: out[f"{i}_{j}"] = kind; sources[source] += 1
    with open(os.path.join(NETWORK, "rock.json"), "w") as g:
        json.dump({"source": "Macrostrat.org, CC BY 4.0", "maps": [MAPS.get(k, f"Macrostrat source {k}") for k, _ in sources.most_common()], "cellM": CELL_M, "cells": out}, g, indent=0, separators=(",", ":"), ensure_ascii=False); g.write("\n")
    print(len(out), "of", len(cells), "cells known;", Counter(out.values()), sources)


if __name__ == "__main__":
    if len(sys.argv) != 2: sys.exit(__doc__)
    main(sys.argv[1])
