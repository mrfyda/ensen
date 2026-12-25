"""The national network's builder, on small made-up track. Run by network.test.ts, or: python3 -m unittest tests/test_network.py"""

import math, sys, unittest
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "tools"))
import network as N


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


if __name__ == "__main__":
    unittest.main()
