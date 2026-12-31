"""The national network as files a browser can load piece by piece, and back again. Used by network.py and network_line.py.

  index.json          the pieces and where they are, the stops, the credits
  pieces/<x>_<y>.json the sections whose middle lies in one square of the grid, and what stands beside them
  paths.json          for every stopping pattern: the sections it runs over, and where along them it calls

Shapes are in schemas/network*.schema.json. Places are whole millimetres on Portugal's
national grid (EPSG:3763), or another country's on its own, each list stored as its first value, its first step, and
then how much every step differs from the one before: small numbers, and exact.
"""

import collections, json, math, unicodedata
from pathlib import Path

import numpy as np

from network_parts import SCALE
from network_shape import speed

CELL = 10000        # m: the side of a square
ABOVE = 0.9         # m from rail to platform where the map does not say. ASSUMED: CP's suburban platforms
BESIDE, LOOSE = 5.0, 9.0    # as in network.py: how close a platform's edge, or its middle line, is to the track it serves
MOVED = 10.0        # m: a limit correction that covers more or less than it was made for, by this much, no longer fits the map
REACH = 450.0       # m: a platform further than this from a stop is not that stop's


def pack(v):
    v = np.asarray(v, np.int64)
    d = np.diff(v)
    return [int(v[0]), *d[:1].tolist(), *np.diff(d).tolist()]


def unpack(v):
    v = np.array(v, np.int64)
    return v if len(v) < 2 else np.concatenate([v[:1], v[0] + np.cumsum(np.cumsum(v[1:]))])


def steps(values, s):
    """Values that hold from one place to the next, as [[from, value], ...] where they change."""
    out = []
    for v, at in zip(values, s):
        if not out or out[-1][1] != v:
            out.append([round(float(at), 1), v])
    return out


def spans(on, s):
    """Where a list of steps is true, as [[from, to], ...]."""
    e = np.flatnonzero(np.diff(np.concatenate([[False], np.asarray(on, bool), [False]]).astype(int)))
    return [[round(float(s[a]), 1), round(float(s[b]), 1)] for a, b in zip(e[::2], e[1::2])]


def plain(name):
    return "".join(c for c in unicodedata.normalize("NFD", name.lower()) if c.isalnum())


def number(v):
    try:
        return float(str(v).replace(",", "."))
    except ValueError:
        return None


class Pack:
    """Sections numbered square by square, and everything the map has beside them."""

    def __init__(self, sections, vague, ids, stops, at, elements, project, corrections=(), epsg="EPSG:3763", gauge="1668", above=ABOVE):
        self.s, self.net, self.vague = sections, sections.net, vague
        self.ids, self.at = ids, at
        self.epsg, self.gauge, self.above = epsg, gauge, above
        parts = sections.parts
        middle = [tuple((p.p[len(p.p) // 2] // (CELL * SCALE)).tolist()) for p in parts]
        order = sorted(range(len(parts)), key=lambda k: (middle[k], k))
        joints = {}
        for n, k in enumerate(order):
            parts[k].id, parts[k].cell = n + 1, middle[k]
            for j in (parts[k].a, parts[k].b):
                joints.setdefault(j, len(joints) + 1)
        self.order, self.joints = order, joints
        self.names = self.called(stops, elements, project)
        self.pieces = collections.defaultdict(lambda: collections.defaultdict(list))
        self.corrections, self.mended = corrections, [0.0] * len(corrections)
        for k in order:
            self.pieces[parts[k].cell]["sections"].append(self.section(parts[k]))
        for c, m in zip(corrections, self.mended):
            if abs(m - c["lengthM"]) > MOVED:
                raise SystemExit(f"limit correction {c['line']}, {c['where']}: the map has {c['mapKmh']} km/h on {m:.0f} m of its ways, not on {c['lengthM']} m. Look at the map again")
        self.points(elements)
        self.platforms(elements, project)

    def called(self, stops, elements, project):
        """The map's name for each stop, with its accents; CP's own where the map has no station there."""
        here = [(e["tags"]["name"], project(e["lat"], e["lon"])) for e in elements
                if e["type"] == "node" and e["tags"].get("railway") in ("station", "halt") and e["tags"].get("name") and e["tags"].get("subway") != "yes"]
        q, out = np.array([p for _, p in here]).reshape(-1, 2), {}
        for i, p in zip(self.ids, self.at):
            d = np.hypot(*(q - p).T)
            by = [j for j in np.argsort(d)[:6] if d[j] < REACH]
            same = [j for j in by if plain(here[j][0]) == plain(stops[i][0])]
            out[i] = here[(same or by)[0]][0] if by else stops[i][0]
        return out

    def section(self, part):
        out = {"id": part.id, "joints": [self.joints[part.a], self.joints[part.b]], "x": pack(part.p[:, 0]), "y": pack(part.p[:, 1]), "z": pack(part.z)}
        ways = self.s.tags(part)
        if ways is None:
            return {**out, "kind": "slip"}
        tags = [t for t, *_ in ways]
        out["kind"] = max(set(kinds := [t.get("service", "running") for t in tags]), key=lambda v: (kinds.count(v), v))
        if not part.used:
            out["unused"] = True
        if (named := [t["name"] for t in tags if t.get("name")]):
            out["line"] = max(set(named), key=lambda v: (named.count(v), v))
        gauge = tags[0].get("gauge") or ("1000" if tags[0]["railway"] == "narrow_gauge" else self.gauge)
        if gauge != "1668":
            out["gaugeMm"] = int(number(gauge.split(";")[0]) or 1668)
        limits = []
        for (t, way, i, at), m in zip(ways, np.diff(part.s).tolist()):
            a, b, slow = self.corrected(speed(t), i, at, m)
            limits.append((a, b, slow) if way > 0 else (b, a, slow))
        if any(v != (None, None, None) for v in limits):
            out["limits"] = [[m, *v] for m, v in steps(limits, part.s)]
        wires = [int(number(t.get("voltage")) or 0) if t.get("electrified") in ("contact_line", "yes") else -1 for t in tags]     # 0: the map does not give the voltage
        if any(v >= 0 for v in wires):
            out["wires"] = [[m, v] for m, v in steps(wires, part.s)]
        for name, kind in (("bridges", "bridge"), ("tunnels", "tunnel")):
            if (on := spans([t.get(kind, "no") not in ("no", "building_passage") for t in tags], part.s)):
                out[name] = on
        i = self.s.start[part.run]
        if (on := spans(self.vague[i + part.i:i + part.j], part.s)):
            out["coarse"] = on
        return out

    def corrected(self, limits, way, at, m):
        """The map's limits of a step of m metres, at a place along a mapped way, or what a correction has there.
        Not corrected in the tags, because the track is shaped by the map's limits and would move."""
        for n, c in enumerate(self.corrections):
            if limits == (c["mapKmh"], c["mapKmh"], None) and any(w["id"] == way and w.get("fromM", 0) <= at < w.get("toM", math.inf) for w in c["ways"]):
                self.mended[n] += m
                return float(c["kmh"]), float(c["kmh"]), None
        return limits

    def spot(self, i, place):
        """The section and metre of a place on the chain of run i."""
        r, n = self.s.shape.runs[i], len(self.s.samples[i][0]) - 1
        x = min(max((place - r.a) / (r.b - r.a), 0.0), 1.0) * n
        k = next(k for k in self.s.within[i] if self.s.parts[k].i <= x <= self.s.parts[k].j)
        part = self.s.parts[k]
        return part, float(np.interp(x - part.i, np.arange(len(part.s)), part.s))

    def points(self, elements):
        """Switches, signals, level crossings and km posts: nodes of the mapped track."""
        runs, where = self.s.shape.runs, {}
        for i, r in enumerate(runs):
            for j, n in enumerate(r.nodes):
                where.setdefault(n, (i, j))
        for e in sorted((e for e in elements if e["type"] == "node" and e["id"] in self.net.ids), key=lambda e: e["id"]):
            n, t = self.net.ids[e["id"]], e["tags"]
            if n not in where:
                continue
            i, j = where[n]
            what = t.get("railway")
            if what in ("switch", "railway_crossing", "buffer_stop"):
                if ("n", n) in self.joints:
                    part, _ = self.spot(i, runs[i].a if j == 0 else runs[i].b)
                    self.pieces[part.cell][{"switch": "switches", "railway_crossing": "diamonds", "buffer_stop": "buffers"}[what]].append(self.joints["n", n])
                continue
            if what not in ("signal", "level_crossing", "crossing", "milestone"):
                continue
            part, m = self.spot(i, runs[i].marks[j])
            at = {"section": part.id, "at": round(m, 1)}
            if what == "signal":
                a = min(j, len(runs[i].nodes) - 2)
                way = self.net.of[runs[i].nodes[a], runs[i].nodes[a + 1]][1]
                facing = {"forward": way, "backward": -way}.get(t.get("railway:signal:direction"), 0)
                shows = sorted({k.split(":")[2] for k in t if k.startswith("railway:signal:")} - {"direction", "position", "form", "function", "catenary_mast", "caption"})
                self.pieces[part.cell]["signals"].append({**at, "facing": facing, **({"shows": shows} if shows else {}), **({"ref": t["ref"]} if t.get("ref") else {})})
            elif what == "milestone":
                km = number(t.get("railway:position:exact") or t.get("railway:position"))
                if km is not None:
                    self.pieces[part.cell]["posts"].append({**at, "km": km})
            else:
                has = [k for k in ("barrier", "light", "bell") if t.get("crossing:" + k, "no") != "no"]
                self.pieces[part.cell]["crossings"].append({**at, "for": "road" if what == "level_crossing" else "foot", **({"has": has} if has else {})})

    def platforms(self, elements, project):
        parts = self.s.parts
        q, own = np.concatenate([p.p for p in parts]) / SCALE, np.repeat(np.arange(len(parts)), [len(p.p) for p in parts])
        m = np.concatenate([p.s for p in parts])
        z = np.concatenate([p.z for p in parts]) / SCALE
        first = np.concatenate([[0], np.cumsum([len(p.p) for p in parts])])
        cells = collections.defaultdict(list)
        for i, (x, y) in enumerate((q // 25).astype(int).tolist()):
            cells[x, y].append(i)
        self.edges = collections.defaultdict(list)              # stop -> [(part, from, to, platform's own number)]
        for e in sorted(elements, key=lambda e: (e["type"], e["id"])):
            t = e.get("tags", {})
            if t.get("subway") == "yes" or t.get("tram") == "yes" or not (str(t.get("railway", "")).startswith("platform") or t.get("public_transport") == "platform"):
                continue
            for g in [e["geometry"]] if e["type"] == "way" else [v["geometry"] for v in e.get("members", []) if v.get("geometry")]:
                p = project(*np.array([(v["lat"], v["lon"]) for v in g]).T)
                d = np.hypot(*(self.at - p.mean(0)).T); stop = int(d.argmin())
                s = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(p, axis=0).T))])
                if d[stop] > REACH or s[-1] < 5:
                    continue
                along = np.linspace(0, s[-1], int(s[-1] // 3) + 2)
                near = collections.defaultdict(list)
                for v in np.stack([np.interp(along, s, p[:, c]) for c in (0, 1)], 1):
                    x, y = (v // 25).astype(int).tolist()
                    i = np.array([i for a in (-1, 0, 1) for b in (-1, 0, 1) for i in cells.get((x + a, y + b), ())], int)
                    off = np.hypot(*(q[i] - v).T) if len(i) else np.empty(0)
                    for k in set(own[i[off < LOOSE]].tolist()):
                        a = i[own[i] == k]; b = int(a[np.hypot(*(q[a] - v).T).argmin()])
                        near[k].append((m[b], float(np.hypot(*(q[b] - v))), b, v))
                best = min((np.percentile([x[1] for x in v], 20) for v in near.values()), default=99)
                edges = []
                for k, v in sorted(near.items()):
                    lo, hi, off = min(x[0] for x in v), max(x[0] for x in v), np.percentile([x[1] for x in v], 20)
                    if hi - lo < 10 or off > BESIDE and off > best + 1.5:
                        continue
                    b = v[len(v) // 2][2]; a = max(b - 1, first[k]); c = min(b + 1, first[k + 1] - 1)
                    u, w = q[c] - q[a], np.mean([x[3] for x in v], 0) - q[a]
                    edges.append({"section": parts[k].id, "from": round(float(lo), 1), "to": round(float(hi), 1), "side": "left" if u[0] * w[1] - u[1] * w[0] > 0 else "right"})
                    self.edges[self.ids[stop]].append((k, float(lo), float(hi), t.get("ref") or t.get("local_ref") or ""))
                if not edges:
                    continue
                rail = np.concatenate([[x[2] for x in v] for k, v in near.items()]).astype(int)
                high = number(t.get("height", "")) or 0
                known = 0.2 <= high <= 1.3
                top = [z[rail[np.hypot(*(q[rail] - v).T).argmin()]] + (high if known else self.above) for v in p]
                x, y = np.round(p * SCALE).astype(np.int64).T
                self.pieces[tuple((p.mean(0) // CELL).astype(int).tolist())]["platforms"].append({
                    "stop": self.ids[stop], **({"ref": r} if (r := t.get("ref") or t.get("local_ref")) else {}), "x": pack(x), "y": pack(y), "z": pack(np.round(np.array(top) * SCALE)),
                    "aboveRailM": high if known else self.above, **({} if known else {"heightAssumed": True}), "edges": edges})

    def path(self, name, o):
        """One stopping pattern, with every platform it stops at as far as it reaches along the run."""
        runs = []
        for w in self.s.follow(o):
            along = np.concatenate([[0], np.cumsum([self.s.parts[k].s[-1] for k, _ in w["parts"]])])
            calls = []
            for n, at in w["calls"]:
                stop, by = o["calls"][n], {}
                for x, (k, back) in enumerate(w["parts"]):
                    if along[x + 1] < at - 700 or along[x] > at + 700:
                        continue
                    for e, lo, hi, ref in self.edges.get(stop, ()):
                        if e == k:
                            a, b = (along[x + 1] - hi, along[x + 1] - lo) if back else (along[x] + lo, along[x] + hi)
                            by.setdefault(ref, []).append((float(a), float(b)))
                call = {"stop": stop, "at": round(at, 1)}
                best = None
                for ref, v in sorted(by.items()):
                    a, b = 0.0, -1.0
                    for lo, hi in sorted(v):                    # one platform, over as many sections as it is long
                        a, b = (a, max(b, hi)) if lo < b + 25 and b > 0 else (lo, hi)
                        if a - 5 <= at <= b + 5 and (best is None or b - a > best[1] - best[0]):
                            best = a, b, ref
                if best:
                    call["platform"] = [round(best[0], 1), round(best[1], 1)]
                    if best[2]:
                        call["ref"] = best[2]
                if o["legs"][max(0, n - 1)]["route"] is None:
                    call["trackAssumed"] = True
                calls.append(call)
            runs.append({"sections": [-self.s.parts[k].id if back else self.s.parts[k].id for k, back in w["parts"]], "lengthM": round(w["length"], 1), "calls": calls})
        return {"id": name, "train": o["kind"], "cpM": round(o["cp"]), "trips": sorted(o["trips"]), "runs": runs}

    def write(self, folder, out, source):
        folder = Path(folder); (folder / "pieces").mkdir(parents=True, exist_ok=True)
        for old in (folder / "pieces").glob("*.json"):
            old.unlink()
        index, dump = [], lambda f, v: f.write_text(json.dumps(v, ensure_ascii=False, separators=(",", ":")) + "\n")
        for cell in sorted(self.pieces):
            piece = self.pieces[cell]
            name = "%d_%d" % cell
            lines = sorted({s["line"] for s in piece["sections"] if "line" in s})
            for s in piece["sections"]:
                if "line" in s:
                    s["line"] = lines.index(s["line"])
            dump(folder / "pieces" / f"{name}.json", {"id": name, "lines": lines, **{k: piece[k] for k in ("sections", "switches", "diamonds", "buffers", "signals", "crossings", "posts", "platforms") if piece[k]}})
            ids = [s["id"] for s in piece["sections"]]
            index.append({"id": name, "first": min(ids, default=0), "sections": len(ids)})
        names, paths = collections.Counter(), []
        for o in out:
            slug = "-".join("".join(c if c.isalnum() else "-" for c in unicodedata.normalize("NFD", self.names[o["calls"][e]].lower()) if not unicodedata.combining(c)) for e in (0, -1))
            slug = "-".join(v for v in slug.split("-") if v)
            names[slug] += 1
            paths.append(self.path(slug if names[slug] == 1 else f"{slug}-{names[slug]}", o))
        dump(folder / "paths.json", {"paths": paths})
        used = sorted({c for o in out for c in o["calls"]})
        dump(folder / "index.json", {"source": source, "grid": self.epsg, "cellM": CELL, "pieces": index, "stops": [{"id": i, "name": self.names[i]} for i in used]})
        return paths


class Network:
    """The files, read back."""

    def __init__(self, folder):
        self.folder = Path(folder)
        self.index = json.loads((self.folder / "index.json").read_text())
        self.paths = {p["id"]: p for p in json.loads((self.folder / "paths.json").read_text())["paths"]}
        self.names = {s["id"]: s["name"] for s in self.index["stops"]}
        self.starts = [(p["first"], p["first"] + p["sections"], p["id"]) for p in self.index["pieces"] if p["sections"]]
        self.loaded = {}

    def piece(self, name):
        if name not in self.loaded:
            p = json.loads((self.folder / "pieces" / f"{name}.json").read_text())
            for s in p.get("sections", ()):
                s["p"] = np.stack([unpack(s["x"]), unpack(s["y"])], 1) / SCALE
                s["h"] = unpack(s["z"]) / SCALE
                s["s"] = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(s["p"], axis=0).T))])
                s["name"] = p["lines"][s["line"]] if "line" in s else None
            self.loaded[name] = p
        return self.loaded[name]

    def section(self, i):
        name = next(n for a, b, n in self.starts if a <= abs(i) < b)
        p = self.piece(name)
        return p["sections"][abs(i) - p["sections"][0]["id"]]
