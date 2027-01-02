"""The national network's builder, on small made-up track. Run by network.test.ts, or: python3 -m unittest tests/test_network.py"""

import math, sys, tempfile, unittest
from pathlib import Path

import numpy as np
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "tools"))
import network as N
import network_heights as H
import network_line as L
import network_pack as K
import network_parts as R
import network_shape as G
import network_tunnels as T
import track_osm as O


class Map:
    """Overpass-like elements from coordinates in metres. Points at the same place are the same node."""

    def __init__(self):
        self.elements, self.nodes = [], {}

    def geo(self, p):
        lat, lon = N.unproject(np.array(p, float))
        return {"lat": float(lat), "lon": float(lon)}

    def node(self, p, **tags):
        i = self.nodes.setdefault(tuple(p), len(self.nodes) + 1)
        if tags:
            self.elements.append({"type": "node", "id": i, **self.geo(p), "tags": tags})
        return i

    def way(self, points, **tags):
        e = {"type": "way", "id": 1000 + len(self.elements), "nodes": [self.node(p) for p in points],
             "geometry": [self.geo(p) for p in points], "tags": {"railway": "rail", **tags}}
        self.elements.append(e)
        return e["id"]

    def platform(self, x0, x1, y):
        self.way([(x0, y), (x1, y)], railway="platform")


def paths(m, stops, patterns, routes=False):
    net = N.Network(m.elements)
    ids = list(stops)
    at = N.project(*np.array([[*m.geo(stops[i]).values()] for i in ids]).T)
    names = {i: (i, *m.geo(stops[i]).values()) for i in ids}
    place, bare = N.places(net, m.elements, names, ids, at)
    known = N.routes(net, m.elements, ids, at) if routes else []
    out, failed = N.choose(net, place, patterns, known)
    return net, out, failed, known


def side(net, o, x):
    """How far north the path is where it passes x."""
    for l in o["legs"]:
        for d in l["run"]:
            p = net.p[net.nodes[d >> 1]]
            if p[:, 0].min() <= x <= p[:, 0].max():
                p = p[np.argsort(p[:, 0])]
                return float(np.interp(x, p[:, 0], p[:, 1]))


def pair(length=6000):
    """Two tracks 4 m apart with a crossover near either end, and a platform outside each at both ends."""
    m = Map()
    m.way([(0, 0), (900, 0), (980, 0), (length - 980, 0), (length - 900, 0), (length, 0)])
    m.way([(0, 4), (900, 4), (980, 4), (length - 980, 4), (length - 900, 4), (length, 4)])
    m.way([(900, 0), (980, 4)], service="crossover")
    m.way([(length - 980, 4), (length - 900, 0)], service="crossover")
    for x in (300, length - 500):
        m.platform(x, x + 200, -2); m.platform(x, x + 200, 6)
    return m, {"a": (400, 2), "b": (length - 400, 2)}


def single():
    """A single line with a passing loop to its north at c, platforms on both tracks there, and a mapped route that takes the loop eastbound."""
    m = Map()
    west, east = m.way([(0, 0), (400, 0), (2600, 0)]), m.way([(3400, 0), (5600, 0), (6000, 0)])
    m.way([(2600, 0), (2700, 0), (3300, 0), (3400, 0)])
    loop = m.way([(2600, 0), (2700, 5), (3000, 5), (3300, 5), (3400, 0)], service="siding")
    for x, y in ((300, -2), (5500, -2), (2900, -2), (2900, 7)):
        m.platform(x, x + 200, y)
    for p in ((400, 0), (3000, 5), (5600, 0)):
        m.node(p, railway="stop")
    m.elements.append({"type": "relation", "id": 7, "tags": {"route": "train", "operator": N.OPERATOR, "ref": "R A-B"},
                       "members": [*({"type": "node", "role": "stop", "ref": m.node(p)} for p in ((400, 0), (3000, 5), (5600, 0))), *({"type": "way", "role": "", "ref": w} for w in (west, loop, east))]})
    return m, {"a": (400, 0), "c": (3000, 0), "b": (5600, 0)}


class Paths(unittest.TestCase):
    def test_projection_is_true_to_scale(self):
        a, b = N.project(np.array([38.7, 38.7]), np.array([-9.2, -9.19]))
        self.assertAlmostEqual(float(np.hypot(*(b - a))), 869.9, delta=0.2)      # the ellipsoid's own arc at this latitude

    def test_unproject_undoes_project(self):
        p = np.array([[-108788.7, -95727.9], [120000.0, 270000.0], [0.0, 0.0]])
        self.assertLess(np.abs(N.project(*N.unproject(p)) - p).max(), 0.001)

    def test_trains_keep_left(self):
        m, stops = pair()
        net, out, failed, _ = paths(m, stops, {("a", "b"): [("t", "U", [0, 5200])], ("b", "a"): [("u", "U", [0, 5200])]})
        self.assertEqual(failed, [])
        self.assertAlmostEqual(side(net, out[0], 3000), 4, delta=0.1)            # eastbound: the northern track
        self.assertAlmostEqual(side(net, out[1], 3000), 0, delta=0.1)

    def test_a_mapped_train_route_overrules_the_left_hand_rule(self):
        m, stops = pair()
        south = next(e for e in m.elements if e["type"] == "way")
        for x in (400, 5600):
            m.node((x, 0), railway="stop")
        south["nodes"][1:1] = [m.node((400, 0))]; south["geometry"][1:1] = [m.geo((400, 0))]
        south["nodes"][-1:-1] = [m.node((5600, 0))]; south["geometry"][-1:-1] = [m.geo((5600, 0))]
        m.elements.append({"type": "relation", "id": 7, "tags": {"route": "train", "operator": N.OPERATOR, "ref": "U A-B"},
                           "members": [{"type": "node", "role": "stop", "ref": m.node((400, 0))}, {"type": "way", "role": "", "ref": south["id"]},
                                       {"type": "node", "role": "stop", "ref": m.node((5600, 0))}]})
        pattern = {("a", "b"): [("t", "U", [0, 5200])], ("b", "a"): [("u", "U", [0, 5200])]}
        net, out, _, known = paths(m, stops, pattern, routes=True)
        self.assertAlmostEqual(side(net, out[0], 3000), 0, delta=0.1)
        self.assertEqual([l["route"] for l in out[0]["legs"]], [7])
        self.assertEqual([l["route"] for l in out[1]["legs"]], [None])           # the route runs one way only
        self.assertEqual(N.agreement(net, out, known, {"a": ("a",), "b": ("b",)})[:2], (1.0, 1.0))

    def test_a_train_that_does_not_call_goes_past_the_loop(self):
        m, stops = single()
        net, out, failed, known = paths(m, stops, {("a", "b"): [("t", "R", [0, 5200])]}, routes=True)
        self.assertEqual(failed, [])
        self.assertTrue(known[0]["on"][net.loop].all())                         # though the route has it
        self.assertAlmostEqual(side(net, out[0], 3000), 0, delta=0.1)
        self.assertAlmostEqual(out[0]["m"], 5200, delta=3)
        way, _, past, *_ = N.agreement(net, out, known, {i: (i,) for i in stops})
        self.assertAlmostEqual(past, 800 / 5200, delta=0.001); self.assertAlmostEqual(way + past, 1)

    def test_a_call_leaves_the_loop_unless_another_train_is_met_there(self):
        both = {("a", "c", "b"): [("t", "R", [0, 2600, 5200])], ("b", "c", "a"): [("u", "R", [0, 2600, 5200])]}
        for other, y in ((30, 5), (300, 0)):
            m, stops = single()
            net, out, _, _ = paths(m, stops, both, routes=True)
            self.assertAlmostEqual(side(net, out[0], 3000), 5, delta=0.1)       # as the route has it
            place = N.places(net, m.elements, {i: (i,) for i in stops}, list(stops), N.project(*np.array([[*m.geo(p).values()] for p in stops.values()]).T))[0]
            N.unloop(net, place, out, {"t": ({1, 2, 3, 4}, [0, 0, 3, 5, 8, 8]), "u": ({1, 2, 3, 4}, [v + other - 30 for v in (0, 0, 3, 5, 8, 8)])})
            self.assertAlmostEqual(side(net, out[0], 3000), y, delta=0.1)
            self.assertAlmostEqual(out[0]["m"], 5200, delta=3)
            self.assertEqual(N.flaws(net, {**out[0], "cp": 5200}, []), [])

    def test_a_train_changes_ends_rather_than_turn_sharply(self):
        m = Map()                       # two branches that meet head on at c: from a to b means going into c and back out
        m.way([(0, 0), (3000, 0), (3400, 0)])
        m.way([(0, 300), (2000, 200), (2900, 20), (3000, 0)])
        m.platform(100, 300, -2); m.platform(3150, 3350, -2)
        m.way([(100, 297), (300, 287)], railway="platform")
        net, out, failed, _ = paths(m, {"a": (200, 0), "c": (3250, 0), "b": (200, 292)}, {("a", "c", "b"): [("t", "R", [0, 3050, 6100])]})
        self.assertEqual(failed, [])
        self.assertEqual([l["turned"] for l in out[0]["legs"]], [False, True])
        self.assertEqual(N.flaws(net, out[0], []), [])
        self.assertEqual(len(paths(m, {"a": (200, 0), "b": (200, 292)}, {("a", "b"): [("t", "R", [0, 5000])]})[2]), 1)

    def test_a_balloon_loop_has_a_heading(self):
        m = Map()
        m.way([(3 * math.cos(a), 3 * math.sin(a)) for a in np.linspace(0, 2 * math.pi, 9)[:-1]] + [(3, 0)])
        net = N.Network(m.elements)
        self.assertTrue(all(np.isfinite(v).all() for v in net.out.values()))


def shaped(m):
    net = N.Network(m.elements)
    shape = G.Shape(net, G.near(net, set(range(len(net.nodes))), N.Grid))
    return net, shape, [shape.sample(i) for i in range(len(shape.runs))]


def heading(p, end):
    d = p[1] - p[0] if end == 0 else p[-1] - p[-2]
    return math.degrees(math.atan2(d[1], d[0]))


class Shapes(unittest.TestCase):
    def test_the_solver_agrees_with_a_plain_one(self):
        rng = np.random.default_rng(1)
        n = 12
        a = np.zeros((n, n))
        for k in range(4):
            v = rng.uniform(-1, 1, n - k)
            a += np.diag(v, k) + (np.diag(v, -k) if k else 0)
        a = a @ np.eye(n) + 12 * np.eye(n)
        r = rng.uniform(-5, 5, (n, 2))
        got = G.solve([np.concatenate([np.diag(a, k), np.zeros(k)]) for k in range(4)], r)
        self.assertLess(np.abs(got - np.linalg.solve(a, r)).max(), 1e-9)

    def test_a_sparsely_mapped_curve_is_round(self):
        m = Map()                                               # 600 m radius, a point every 80 m: a polygon with 8 degree corners
        m.way([(600 * math.sin(t), 600 - 600 * math.cos(t)) for t in np.arange(0, 1.6, 80 / 600)], maxspeed="80")
        _, shape, samples = shaped(m)
        p = samples[0][1]
        inner = np.hypot(p[:, 0], p[:, 1] - 600)[20:-20]
        self.assertLess(np.abs(inner - 600).max(), 0.5)
        turn = np.diff(np.unwrap(np.arctan2(*np.diff(p, axis=0).T[::-1])))[20:-20] / 5
        self.assertLess((1 / turn).max(), 700); self.assertGreater((1 / turn).min(), 520)

    def test_track_leaves_the_map_no_further_than_the_shapes_allow(self):
        self.assertEqual(N.PORTUGAL.astray, G.ASTRAY)

    def test_a_kink_in_the_map_is_not_a_bend_in_the_track(self):
        m = Map()
        m.way([(x, 1.2 if x == 500 else 0) for x in range(0, 1001, 20)], maxspeed="160")
        _, shape, samples = shaped(m)
        self.assertLess(np.abs(samples[0][1][:, 1]).max(), 1.0)
        turn = np.diff(np.unwrap(np.arctan2(*np.diff(samples[0][1], axis=0).T[::-1]))) / 5
        self.assertGreater(1 / np.abs(np.convolve(turn, np.ones(4) / 4, "valid")).max(), 600)

    def test_a_branch_leaves_in_the_direction_of_the_track_it_leaves(self):
        m, _ = pair()
        net, shape, samples = shaped(m)
        ends = {}
        for r, (_, p) in zip(shape.runs, samples):
            for e, n in ((0, r.nodes[0]), (-1, r.nodes[-1])):
                ends.setdefault(n, []).append((p[e], heading(p, e)))
        joints = [v for v in ends.values() if len(v) == 3]
        self.assertEqual(len(joints), 4)
        for v in joints:
            self.assertTrue(all((q == v[0][0]).all() for q, _ in v))                # one place, exactly
            turns = [abs((h - v[0][1] + 90) % 180 - 90) for _, h in v]
            self.assertLess(max(turns), 1.2)                                        # and one direction, but for 5 m of curve


class Heights(unittest.TestCase):
    def lay(self, m, ground, levels=16):
        net, shape, samples = shaped(m)
        p = np.concatenate([q for _, q in samples])
        z, masks = H.level(net, shape, samples, ground(p), np.full(len(p), levels) if np.isscalar(levels) else levels(p))
        return p, z, masks

    def test_a_bridge_is_carried_across_the_valley(self):
        m = Map()
        m.way([(0, 0), (900, 0)]); m.way([(900, 0), (1100, 0)], bridge="yes", layer="1"); m.way([(1100, 0), (2000, 0)])
        valley = lambda p: 100 + 0.01 * p[:, 0] - 30 * ((p[:, 0] > 900) & (p[:, 0] < 1100)) - H.RAIL
        p, z, masks = self.lay(m, valley)
        self.assertLess(np.abs(z - 100 - 0.01 * p[:, 0]).max(), 0.05)
        self.assertGreater(masks["bridge"].sum(), 35)

    def test_a_bridge_the_map_missed_is_let_go(self):
        m = Map(); m.way([(0, 0), (2000, 0)])
        p, z, _ = self.lay(m, lambda p: 50.0 - 6 * ((p[:, 0] > 1000) & (p[:, 0] < 1040)))
        self.assertLess(np.abs(z - 50 - H.RAIL).max(), 0.1)

    def test_a_long_tunnel_climbs_evenly(self):
        m = Map()
        m.way([(0, 0), (1000, 0)]); m.way([(1000, 0), (3000, 0)], tunnel="yes", layer="-1"); m.way([(3000, 0), (4000, 0)])
        hill = lambda p: np.where(p[:, 0] < 1000, 100, np.where(p[:, 0] > 3000, 120, 250.0))
        p, z, _ = self.lay(m, hill)
        o = np.argsort(p[:, 0]); g = np.diff(z[o]) / np.diff(p[o, 0]).clip(1e-6)
        self.assertLess(np.nanmax(np.abs(g[np.diff(p[o, 0]) > 1])), 0.0125)           # 10 per thousand on average

    def test_tracks_side_by_side_are_level(self):
        rng = np.random.default_rng(2)
        m, _ = pair()
        p, z, _ = self.lay(m, lambda p: 20 + 0.005 * p[:, 0] + rng.normal(0, 0.1, len(p)))
        a, b = p[:, 1] < 0.5, p[:, 1] > 3.5
        at = np.arange(100, 5900, 10)
        h = [np.interp(at, p[k][np.argsort(p[k, 0]), 0], z[k][np.argsort(p[k, 0])]) for k in (a, b)]
        self.assertLess(np.abs(h[0] - h[1]).max(), 0.06)

    def test_filled_in_tiles_are_told_from_surveyed_ones(self):
        rng = np.random.default_rng(3)
        with tempfile.TemporaryDirectory() as d:
            lat, lon = N.unproject(np.array([0.0, 0.0]))
            u, v = (lon + 180) / 360 * 2 ** 16, (1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * 2 ** 16
            slope = np.add.outer(np.arange(512) * 0.02, np.arange(512) * 0.03)
            for noise, want in ((0.0, 0), (0.2, 16)):
                z = np.round((100 + slope + rng.normal(0, 1, (512, 512)) * noise) * 32) / 32 + 32768
                rgb = np.stack([z // 256, z % 256, (z % 1) * 256], -1).astype(np.uint8)
                Image.fromarray(rgb).save(f"{d}/16_{int(u)}_{int(v)}.webp", lossless=True)
                got, level = H.Ground(d, N.unproject).at(np.array([[0.0, 0.0]]))
                self.assertEqual(level.tolist(), [want]); self.assertAlmostEqual(got[0], 100 + slope[int(v % 1 * 512), int(u % 1 * 512)], delta=1)


class Files(unittest.TestCase):
    def build(self, folder, m, stops, patterns, corrections=()):
        net, out, failed, known = paths(m, stops, patterns)
        self.assertEqual(failed, [])
        shape = G.Shape(net, G.near(net, {d >> 1 for o in out for _, d, *_ in N.followed(net, o)}, N.Grid))
        samples = [shape.sample(i) for i in range(len(shape.runs))]
        p = np.concatenate([q for _, q in samples])
        z, _ = H.level(net, shape, samples, 10 + 0.004 * p[:, 0], np.full(len(p), 16))
        ids = list(stops)
        at = N.project(*np.array([[*m.geo(stops[i]).values()] for i in ids]).T)
        s = R.Sections(net, shape, samples, z, out)
        K.Pack(s, np.zeros(len(p), bool), ids, {i: (i,) for i in ids}, at, m.elements, N.project, corrections).write(folder, out, {})
        return K.Network(folder), s

    def test_whole_numbers_survive_packing(self):
        for v in ([5, 5], [-108788733, -108783741, -108778750, -108773760], [7, 0, -9, 100000, 3]):
            self.assertEqual(K.unpack(K.pack(v)).tolist(), v)

    def test_a_wrong_limit_is_corrected_and_nothing_else(self):
        m = Map()
        m.way([(x, 0) for x in range(0, 3001, 500)], maxspeed="60")
        m.way([(x, 0) for x in range(6000, 2999, -500)], maxspeed="60")     # drawn the other way round
        for x in (300, 5500):
            m.platform(x, x + 200, -2)
        stops, patterns = {"a": (400, 2), "b": (5600, 2)}, {("a", "b"): [("t", "U", [0, 5200])]}
        right = {"line": "l", "where": "w", "ways": [{"id": 1000, "fromM": 1000}, {"id": 1001, "fromM": 1000, "toM": 2000}], "lengthM": 3000, "mapKmh": 60, "kmh": 80}

        def built(corrections):
            with tempfile.TemporaryDirectory() as d:
                files, _ = self.build(d, m, stops, patterns, corrections)
                (run,) = files.paths["a-b"]["runs"]
                return [files.section(i) for i in run["sections"]]

        def limit(sections, x):
            s = next(s for s in sections if min(s["p"][:, 0]) <= x < max(s["p"][:, 0]))
            return [v[1:3] for v in s["limits"] if v[0] <= abs(x - s["p"][0, 0])][-1]

        plain, corrected = built(()), built([right])
        for x, kmh in ((990, 60), (1010, 80), (2990, 80), (3010, 60), (3990, 60), (4010, 80), (4990, 80), (5010, 60)):
            self.assertEqual((limit(plain, x), limit(corrected, x)), ([60, 60], [kmh, kmh]), x)
        for a, b in zip(plain, corrected):
            self.assertEqual([a[k] for k in ("id", "joints", "x", "y", "z")], [b[k] for k in ("id", "joints", "x", "y", "z")])
        for wrong in ({"ways": right["ways"][:1]}, {"ways": [{"id": 7}]}, {"mapKmh": 70}):
            with self.assertRaises(SystemExit):
                built([{**right, **wrong}])

    def test_a_path_can_be_driven_from_the_files(self):
        m, stops = pair()
        with tempfile.TemporaryDirectory() as d:
            files, _ = self.build(d, m, stops, {("a", "b"): [("t", "U", [0, 5200])], ("b", "a"): [("u", "U", [0, 5200])]})
            for name in ("a-b", "b-a"):
                run = files.paths[name]["runs"][0]
                faults, tight, steep, _ = N.ride(files, files.paths[name])
                self.assertEqual(faults, {})
                self.assertAlmostEqual(steep, 0.004, delta=0.0005)
                self.assertAlmostEqual(run["calls"][1]["at"] - run["calls"][0]["at"], 5200, delta=5)
                self.assertEqual([round(c["platform"][1] - c["platform"][0], -1) for c in run["calls"]], [200, 200])
            self.assertLess(files.paths["b-a"]["runs"][0]["sections"][0], 0)          # mapped west to east, run east to west

    def test_a_train_that_changes_ends_has_two_runs(self):
        m = Map()
        m.way([(0, 0), (3000, 0), (3400, 0)]); m.way([(0, 300), (2000, 200), (2900, 20), (3000, 0)])
        m.platform(100, 300, -2); m.platform(3150, 3350, -2); m.way([(100, 297), (300, 287)], railway="platform")
        with tempfile.TemporaryDirectory() as d:
            files, _ = self.build(d, m, {"a": (200, 0), "c": (3250, 0), "b": (200, 292)}, {("a", "c", "b"): [("t", "R", [0, 3050, 6100])]})
            runs = files.paths["a-b"]["runs"]
            self.assertEqual([[c["stop"] for c in r["calls"]] for r in runs], [["a", "c"], ["c", "b"]])
            self.assertEqual(runs[0]["sections"][-1], -runs[1]["sections"][0])        # back out over the track it came in on
            self.assertEqual(N.ride(files, files.paths["a-b"])[0], {})

    def test_a_slip_joins_two_tracks_that_cross(self):
        m = Map()
        k = math.tan(math.radians(7))
        m.way([(0, 0), (900, 0), (1000, 0), (1100, 0), (2000, 0)])
        m.way([(100, -900 * k), (900, -100 * k), (1000, 0), (1100, 100 * k), (1900, 900 * k)])
        m.platform(100, 300, -2); m.way([(1600, 600 * k + 2), (1800, 800 * k + 2)], railway="platform")
        with tempfile.TemporaryDirectory() as d:
            files, s = self.build(d, m, {"a": (200, 0), "b": (1700, 700 * k)}, {("a", "b"): [("t", "R", [0, 1505])]})
            path = files.paths["a-b"]
            self.assertEqual([files.section(i)["kind"] for i in path["runs"][0]["sections"]], ["running", "slip", "running"])
            faults, tight, *_ = N.ride(files, path)
            self.assertEqual(faults, {}); self.assertGreater(tight, 180)

    def test_the_last_drive_finds_what_is_wrong(self):
        x = np.arange(0, 2001, 5.0)

        class Fake:
            def __init__(self, p, h):
                self.s = {1: {"p": p[:201], "h": h[:201]}, 2: {"p": p[200:].copy(), "h": h[200:].copy()}}

            def section(self, i):
                return self.s[abs(i)]

        path = {"runs": [{"sections": [1, 2], "calls": [{"platform": [0, 1]}]}]}
        flat, line = np.zeros(len(x)), np.stack([x, 0 * x], 1)
        self.assertEqual(N.ride(Fake(line, flat), path)[0], {})
        broken = Fake(line, flat); broken.s[2]["p"] += (0, 0.5)
        self.assertIn("a break", N.ride(broken, path)[0])
        self.assertIn("too steep", N.ride(Fake(line, x * 0.03), path)[0])
        self.assertTrue(any("curve" in k for k in N.ride(Fake(np.stack([100 * np.sin(x / 100), 100 * np.cos(x / 100)], 1), flat), path)[0]))
        self.assertTrue(any("kink" in k for k in N.ride(Fake(np.stack([x, np.maximum(0, x - 1000) * 0.04], 1), flat), path)[0]))
        self.assertTrue(any("vertical" in k for k in N.ride(Fake(line, np.maximum(0, x - 1000) * 0.024), path)[0]))
        self.assertIn("a call with no platform", N.ride(Fake(line, flat), {"runs": [{"sections": [1, 2], "calls": [{}]}]})[0])

    def test_a_line_carries_its_wires(self):
        s = np.arange(0, 31, 5.0)
        self.assertEqual(L.hold([(0, 12, 25000), (12, 20, 0)], s), [[0, 2, 25000], [2, 4, 0]])
        self.assertEqual(L.hold([], s), [])

        class Fake:
            of = {1: {"kind": "running", "joints": [1, 2], "s": s, "wires": [[0, 25000], [20, -1]]}, 2: {"kind": "slip", "joints": [2, 3], "s": s},
                  3: {"kind": "siding", "joints": [3, 4], "s": s}}

            def section(self, i):
                return self.of[abs(i)]

        ends = {1: [1], 2: [-1, 2], 3: [-2, 3], 4: [-3]}
        self.assertEqual([L.wiring(Fake(), i, ends) for i in (1, 2, 3)], [[(0, 20, 25000)], [(0, 30.0, 25000)], []])


class Tunnels(unittest.TestCase):
    """Made-up track along x; a track is (metres right, from, to, tunnel from, tunnel to, height)."""

    def bores(self, *tracks, over=30.0, end=600):
        x = np.arange(0, end + 1, 5.0)
        line = O.Line(np.stack([x, 0 * x], 1))
        given = []
        for off, a, b, u, v, z in tracks:
            q = np.arange(a, b + 1, 5.0)
            right = off(q) if callable(off) else np.full(len(q), float(off))
            middle = (q[1:] + q[:-1]) / 2
            given.append((np.stack([q, -right], 1), np.full(len(q), float(z)), (middle > u) & (middle < v), np.ones(len(q) - 1, bool)))
        return T.bores(line, given, lambda s, off: over)

    def test_tracks_side_by_side_share_a_bore_and_far_ones_do_not(self):
        found = self.bores((0, 0, 600, 100, 400, 0), (4, 0, 600, 100, 400, 0), (18, 0, 600, 100, 400, 0))
        self.assertEqual([(b["kind"], b["left"][0], b["right"][0]) for b in found], [("arch", 0, 4), ("arch", 18, 18)])
        self.assertTrue(all(abs(b["from"] - 100) <= 2.5 and abs(b["to"] - 400) <= 2.5 for b in found))
        self.assertGreater(found[0]["roof"][0], found[1]["roof"][0])

    def test_a_side_mouth_runs_into_the_main_bore(self):
        found = self.bores((0, 0, 600, 100, 400, 0), (lambda q: np.maximum(4, 24 - (q - 100) * 0.1), 0, 600, 100, 400, 0))
        main, side = sorted(found, key=lambda b: b["from"] - b["to"])
        self.assertEqual((main["from"], main["left"][0]), (97.5, 0)); self.assertLess(side["to"], 270)
        self.assertGreater(max(main["right"]), 7)
        self.assertEqual((main["opens"], side["opens"]), ([True, True], [True, False]))

    def test_a_wider_bore_begins_where_another_track_goes_under(self):
        found = self.bores((0, 0, 600, 100, 400, 0), (5.5, 0, 600, 200, 400, 0))
        self.assertEqual([(b["right"][0], b["opens"]) for b in found], [(0, [True, False]), (5.5, [True, True])])
        self.assertLess(abs(found[1]["from"] - 200), 3)

    def test_track_on_another_level_has_a_bore_of_its_own_under_the_other(self):
        found = self.bores((0, 0, 600, 100, 400, 0), (3, 0, 600, 100, 400, -7))
        self.assertEqual(len(found), 2)
        deep = min(found, key=lambda b: b["z"][0])
        self.assertLess(max(deep["roof"]), 7 - 0.86)

    def test_a_short_or_shallow_cover_is_a_slab_and_a_street_over_a_trench_a_box(self):
        kinds = lambda **k: [b["kind"] for b in self.bores((0, 0, 600, 100, k.pop("to", 400), 0), **k)]
        self.assertEqual([kinds(to=110), kinds(over=1.0), kinds(over=8.0), kinds(over=12.0)], [["slab"], ["slab"], ["box"], ["arch"]])

    def test_the_ground_over_a_tunnel_is_as_surveyed_and_either_side_it_is_dug(self):
        x = np.arange(0, 601, 5.0); p = np.stack([x, 0 * x], 1)

        class Hill:
            def at(self, q, zoom=16):
                return np.full(len(q), 30.0)

        tunnels = self.bores((0, 0, 600, 200, 400, 10), over=40.0)
        open_ = (x < 200) | (x > 400)
        across, z = O.lay_ground(Hill(), p, [(p[open_], np.full(open_.sum(), 10.0))], [], tunnels, T.across)
        middle = list(across).index(0)
        self.assertTrue((z[21:40] == 30).all())
        self.assertTrue(np.allclose(z[5:19, middle], 10 - O.BED) and np.allclose(z[42:55, middle], 10 - O.BED))


if __name__ == "__main__":
    unittest.main()
