#!/usr/bin/env python3
"""PROTOTYPE - wipe me. What stands beside a Route, from OpenStreetMap, for the windscreen prototype.

  python3 tools/prototype_surroundings.py campolide-alverca --cache /tmp/around.json

Writes routes/<id>/prototype-surroundings.json. Building heights are the mapped height or
floor count where there is one; the rest copy their neighbours and are GUESSES.
"""
import argparse, json, math, urllib.parse, urllib.request
from pathlib import Path
import numpy as np

from survey_heights import Survey

ROOT = Path(__file__).resolve().parent.parent
ap = argparse.ArgumentParser(); ap.add_argument("route"); ap.add_argument("--cache", required=True, type=Path); ap.add_argument("--osm", required=True, type=Path); ap.add_argument("--survey", required=True, type=Path); a = ap.parse_args()
R = ROOT / ("prototype-lines" if a.route.startswith("line-") else "routes") / a.route
t = json.loads((R / "track.json").read_text()); o = t["origin"]
kx, ky = 111320 * math.cos(math.radians(o[0])), 111000
P = np.array(t["path"]).reshape(-1, 2); S = np.r_[0, np.cumsum(np.hypot(*np.diff(P, axis=0).T))]
if not a.cache.exists():
    at = np.arange(0, S[-1], 250)
    line = ",".join(f"{o[0] + np.interp(s, S, P[:, 1]) / ky:.5f},{o[1] + np.interp(s, S, P[:, 0]) / kx:.5f}" for s in at)
    near = lambda m: f"(around:{m},{line})"
    q = (f'[out:json][timeout:90];(way["building"]{near(320)};relation["building"]["type"="multipolygon"]{near(320)};node["natural"="tree"]{near(250)};'
         f'way["natural"~"^(tree_row|wood|scrub|water|wetland)$"]{near(400)};way["landuse"="forest"]{near(400)};node["railway"="signal"]{near(30)};'
         f'way["barrier"~"^(wall|retaining_wall|noise_barrier)$"]{near(80)};way["highway"~"^(motorway|trunk|primary|secondary|tertiary|residential|unclassified)(_link)?$"]{near(300)};'
         f'way["highway"~"^(footway|steps|path|pedestrian|cycleway)$"]["bridge"]{near(80)};);out geom qt;')
    r = urllib.request.Request("https://overpass-api.de/api/interpreter", data=urllib.parse.urlencode({"data": q}).encode(), headers={"User-Agent": "railway-geometry-script/1.0"})
    a.cache.write_bytes(urllib.request.urlopen(r, timeout=100).read())
E = json.loads(a.cache.read_text())["elements"]
xy = lambda g: np.array([[(p["lon"] - o[1]) * kx, (p["lat"] - o[0]) * ky] for p in g if p])
flat = lambda p: np.round(p, 1).ravel().tolist()
rails = np.concatenate([P[t["railed"][0]:t["railed"][1] + 1]] + [np.array(k["points"]).reshape(-1, 2) for k in t["tracks"]])

def along(q):
    d = np.hypot(*(P - q).T); i = int(d.argmin()); return float(S[i]), float(d[i])

def contains(poly, pts):
    x, y = pts.T; c = np.zeros(len(pts), bool)
    for (x1, y1), (x2, y2) in zip(poly, np.roll(poly, -1, 0)):
        if y1 != y2: c ^= ((y1 > y) != (y2 > y)) & (x < (x2 - x1) * (y - y1) / (y2 - y1) + x1)
    return c

def scatter(poly, every, rng):
    lo, hi = poly.min(0), poly.max(0); n = min(4000, int(np.prod(hi - lo) / every))
    p = lo + rng.random((n, 2)) * (hi - lo); return p[contains(poly, p)] if n else p

way_at = {}
for w in json.loads(a.osm.read_text())["elements"]:
    if w["type"] == "way" and w["tags"].get("railway") == "rail":
        q = xy(w["geometry"])
        for i, n in enumerate(w["nodes"]): way_at[n] = q[min(i + 1, len(q) - 1)] - q[max(i - 1, 0)]
rng = np.random.default_rng(7); num = lambda v: float(str(v).replace(",", ".").split()[0].rstrip("m"))
B, trees, signals, walls, roads, water = [], [], [], [], [], []
for e in E:
    g = e.get("tags", {})
    if e["type"] == "node":
        q = xy([e])[0]; s, d = along(q)
        if g.get("railway") == "signal":
            if e["id"] in way_at and not any(k.startswith(("railway:signal:electricity", "railway:signal:shunting", "railway:signal:speed", "railway:signal:wrong_road")) for k in g):
                w = way_at[e["id"]] * (-1 if g.get("railway:signal:direction") == "backward" else 1)
                signals.append([*np.round(q, 1).tolist(), round(s, 1), round(math.atan2(w[1], w[0]), 3)])
        elif d < 300: trees.append([*np.round(q, 1).tolist(), round(s, 1), round(5 + 5 * rng.random(), 1)])
        continue
    rings = [e["geometry"]] if e["type"] == "way" else [m["geometry"] for m in e["members"] if m.get("role") == "outer" and m.get("geometry")]
    for ring in rings:
        p = xy(ring)
        if len(p) < 2: continue
        closed = np.hypot(*(p[0] - p[-1])) < 0.5; mid = p[:-1].mean(0) if closed and len(p) > 3 else p.mean(0); s, d = along(mid)
        if "building" in g and closed and len(p) > 3 and d < 440:
            q = p[:-1]; area = abs(np.sum(q[:, 0] * np.roll(q[:, 1], -1) - np.roll(q[:, 0], -1) * q[:, 1])) / 2
            if area < 12: continue
            h = None
            try: h = num(g["height"]) if "height" in g else num(g["building:levels"]) * 3.1 + 1
            except (KeyError, ValueError): pass
            close = rails[np.hypot(*(rails - mid).T) < 250]
            over = 2 if len(close) and contains(q, close).any() else 1 if g["building"] == "roof" else 0
            B.append(dict(p=q, s=s, h=h, area=area, over=over, mid=mid))
        elif g.get("natural") == "tree_row":
            n = np.r_[0, np.cumsum(np.hypot(*np.diff(p, axis=0).T))]
            for m in np.arange(0, n[-1], 8):
                q = [np.interp(m, n, p[:, 0]), np.interp(m, n, p[:, 1])]; s, d = along(np.array(q))
                if d < 440: trees.append([round(q[0], 1), round(q[1], 1), round(s, 1), round(6 + 5 * rng.random(), 1)])
        elif g.get("natural") in ("wood", "scrub") or g.get("landuse") == "forest":
            if not closed: continue
            scrub = g.get("natural") == "scrub"
            for q in scatter(p[:-1], 90 if scrub else 60, rng):
                s, d = along(q)
                if 7 < d < 300 and np.hypot(*(rails - q).T).min() > 5: trees.append([*np.round(q, 1).tolist(), round(s, 1), round((1.5 if scrub else 6) + (2.5 if scrub else 6) * rng.random(), 1)])
        elif g.get("natural") in ("water", "wetland"):
            if closed and g.get("natural") == "water": water.append(dict(p=flat(p[:-1]), s=round(s, 1)))
        elif "barrier" in g:
            walls.append(dict(p=flat(p), h=3.5 if g["barrier"] == "noise_barrier" else 2.2))
        elif "highway" in g:
            if g.get("tunnel", "no") != "no": continue
            k = g["highway"].split("_")[0]; foot = k in ("footway", "steps", "path", "pedestrian", "cycleway")
            try: w = num(g["width"])
            except (KeyError, ValueError): w = 3 if foot else (float(g["lanes"]) if g.get("lanes", "").isdigit() else 2) * 3.2 + 1
            roads.append(dict(p=flat(p), w=round(w, 1), bridge=g.get("bridge", "no") != "no", ends=(e["nodes"][0], e["nodes"][-1]) if "nodes" in e else (None, None), kind=k))
# A long bridge is mapped in pieces; only its outer ends stand on the ground.
spans = [r for r in roads if r["bridge"]]; roads = [r for r in roads if not r["bridge"]]
while True:
    at = {}
    for r in spans:
        for n in r["ends"]: at.setdefault(n, []).append(r)
    pair = next(((n, *rs) for n, rs in at.items() if n and len(rs) == 2 and rs[0] is not rs[1] and rs[0]["kind"] == rs[1]["kind"]), None)
    if not pair: break
    n, one, two = pair; turned = lambda p: np.array(p).reshape(-1, 2)[::-1].ravel().tolist()
    p, q = (one["p"] if one["ends"][1] == n else turned(one["p"])), (two["p"] if two["ends"][0] == n else turned(two["p"]))
    far = lambda r: r["ends"][0] if r["ends"][1] == n else r["ends"][1]
    spans = [r for r in spans if r is not one and r is not two] + [dict(p=p + q[2:], w=max(one["w"], two["w"]), bridge=True, ends=(far(one), far(two)), kind=one["kind"])]
if spans:
    z = Survey(a.survey, o, kx, ky).at(np.array([r["p"][:2] for r in spans] + [r["p"][-2:] for r in spans]), 14)
    for r, z0, z1 in zip(spans, z, z[len(spans):]): r["z"] = [round(float(z0), 1), round(float(z1), 1)]
roads = [{k: r[k] for k in ("p", "w", "bridge", "z") if k in r} for r in roads + spans]
known = [(b["mid"], b["h"]) for b in B if b["h"]]; M, H = np.array([m for m, _ in known]), np.array([h for _, h in known])
for b in B:
    if b["h"] is None:
        r = np.hypot(*(M - b["mid"]).T); n = r < 150
        b["h"] = min(float(np.median(H[n])) if n.sum() > 2 else 6.5, 4 if b["area"] < 40 else 99) ; b["guess"] = 1
out = dict(credit="© OpenStreetMap contributors",
           buildings=[dict(p=flat(b["p"]), s=round(b["s"], 1), h=round(b["h"], 1), over=b["over"], area=round(b["area"])) for b in B],
           trees=trees, signals=signals, walls=walls, roads=roads, water=water)
f = R / "prototype-surroundings.json"; f.write_text(json.dumps(out, separators=(",", ":")))
print({k: len(v) for k, v in out.items() if k != "credit"}, "guessed heights", sum("guess" in b for b in B), "over the track", sum(b["over"] == 2 for b in B), "road bridges", sum(r["bridge"] for r in roads), f"{f.stat().st_size / 1024:.0f} KB")
