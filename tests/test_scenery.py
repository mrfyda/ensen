"""The scenery's builder, on small made-up land. Run by scenery.test.ts, or: python -m unittest tests/test_scenery.py"""

import sys, unittest
from collections import Counter
from pathlib import Path

import numpy as np
import shapely

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "tools"))
import scenery_ground as G
import scenery_line as L
import scenery_pack as K
import scenery_sources as Q
import scenery_things as T
import scenery_water as A

HILL = lambda p: 60 + 25 * np.sin(p[:, 0] / 700) + 18 * np.cos(p[:, 1] / 420) + 0.01 * p[:, 0]


class Survey:
    """Land made up from a formula, as fine everywhere as asked."""

    def __init__(self, z):
        self.z = z

    def at(self, p, levels=()):
        return np.asarray(self.z(np.asarray(p, float)), float), np.full(len(p), 16)


class Net:
    """Straight track, as network_pack.Network gives it: [(from, to, height, {marks})]."""

    def __init__(self, *runs):
        self.sections = []
        for a, b, h, more in runs:
            a, b = np.array(a, float), np.array(b, float)
            s = np.linspace(0, np.hypot(*(b - a)), max(2, int(np.hypot(*(b - a)) / 5)))
            self.sections.append({"p": a + (b - a) * (s / s[-1])[:, None], "h": np.full(len(s), float(h)), "s": s, **more})
        self.index = {"pieces": [{"id": "0_0"}]}

    def piece(self, _):
        return {"sections": self.sections}


def track(*runs):
    return G.Track(Net(*runs))


def lay(tr, survey, cells, water=(), slabs=()):
    """The ground of some squares, as the build lays it."""
    done = {}
    for c in cells:
        z, close, vague = G.read(survey, tr, c, water)
        z, keep = G.bed(z, c, tr, slabs)
        done[c] = z, G.split(z, tr, c, close, keep)[1], vague
    out, plain = {}, np.full(G.UNITS, G.DEPTH, np.int8)
    for c, (z, level, vague) in done.items():
        side = lambda dx, dy, pick: pick(done[c[0] + dx, c[1] + dy][1]) if (c[0] + dx, c[1] + dy) in done else plain
        z = G.join(z, level, (side(0, -1, lambda v: v[-1]), side(0, 1, lambda v: v[0]), side(-1, 0, lambda v: v[:, -1]), side(1, 0, lambda v: v[:, 0])))
        out[c] = G.store(z, level, vague)
    return G.Land(lambda c: out[c][:2] if c in out else None), out


class Ground(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.track = track(((8000, 5000), (12000, 5100), 70.0, {}))
        cls.land, cls.out = lay(cls.track, Survey(HILL), [(0, 0), (1, 0)])

    def test_heights_are_near_the_survey_and_nearer_by_the_track(self):
        rng = np.random.default_rng(1); p = rng.uniform((100, 100), (19900, 9900), (4000, 2))
        d = self.track.distance(p); p, d = p[d > 60], d[d > 60]
        off = np.abs(self.land.at(p) - HILL(p))
        self.assertTrue((off < G.allowed(d) + 0.2).all(), float((off - G.allowed(d)).max()))

    def test_blocks_are_finer_by_the_track(self):
        depth = G.leaves(self.out[0, 0][0])[:, 0]
        self.assertEqual(depth.max(), G.DEPTH); self.assertLess(depth.min(), 5)

    def test_every_place_is_in_one_block(self):
        for tree, z, _ in self.out.values():
            leaves = G.leaves(tree)
            self.assertEqual((0.25 ** leaves[:, 0]).sum(), 1.0)
            self.assertEqual(len(z), len(leaves) * (G.SIDE + 1) ** 2)

    def test_no_gaps_where_blocks_and_squares_meet(self):
        for x in (*np.arange(1, 256) * 78.125, 10000.0):        # every line that blocks can meet along
            y = np.linspace(1, 9999, 700)
            a, b = (self.land.at(np.column_stack([np.full(len(y), x + e), y])) for e in (-1e-6, 1e-6))
            self.assertLess(np.abs(a - b).max(), 0.101)         # heights are kept in decimetres, and an edge between two of them is rounded
            a, b = (self.land.at(np.column_stack([y + 5000, np.full(len(y), min(x, 9999) + e)])) for e in (-1e-6, 1e-6))
            self.assertLess(np.abs(a - b).max(), 0.101)

    def test_ground_by_the_track_is_the_track_bed(self):
        x = np.linspace(8100, 11900, 300)
        for off in (-3, 0, 3):
            z = self.land.at(np.column_stack([x, 5000 + (x - 8000) * 0.025 + off]))
            self.assertLess(z.max(), 70 - G.BED + 0.25)

    def test_bed_in_a_tunnel_and_under_a_bridge(self):
        p = np.array([[4000.0, 5000.0]])
        for marks, high in (({"tunnels": [[0, 4000]]}, 100.0), ({"bridges": [[0, 4000]]}, 70 - G.BED), ({}, 70 - G.BED)):
            tr = track(((2000, 5000), (6000, 5000), 70.0, marks))
            z, _ = G.bed(np.full((G.N + 1, G.N + 1), 100.0, np.float32), (0, 0), tr)
            r, c = (np.round(p[0, ::-1] / G.FINE)).astype(int)
            self.assertAlmostEqual(float(z[r, c]), high, places=3)
        low, _ = G.bed(np.full((G.N + 1, G.N + 1), 40.0, np.float32), (0, 0), track(((2000, 5000), (6000, 5000), 70.0, {"bridges": [[0, 4000]]})))
        self.assertAlmostEqual(float(low[r, c]), 40.0)          # a valley under a bridge stays one

    def test_a_tunnel_in_two_sections_is_one(self):
        tr = track(((0, 0), (100.04, 0), 50.0, {"tunnels": [[0, 100.0]]}), ((100.04, 0), (200, 0), 50.0, {"tunnels": [[0, 100.0]]}))
        self.assertEqual(set(tr.kind.tolist()), {2})

    def test_water_lies_over_its_ground_and_land_above_the_sea(self):
        p = np.array([[10.0, 10], [500, 500], [900, 900]])
        z = G.sink(p, np.array([30.2, 5.0, -0.5]), np.array([0.0, 100, 0]), [(shapely.box(0, 0, 100, 100), 30.0)], shapely.box(0, 0, 1000, 1000))
        self.assertEqual(z.tolist(), [30 - G.SUNK, 5.0, G.DRY])
        z = G.sink(p[2:], np.array([-0.5]), np.zeros(1), [], shapely.box(0, 0, 100, 100))
        self.assertLess(z[0], -1)                               # off the map's edge, the survey says it is sea


class Water(unittest.TestCase):
    def ask(self, body, z):
        p, bank, narrow = A.probe(body)
        return A.surface(body, p, z(p), bank, z(bank), narrow)

    def test_a_reservoir_has_one_height(self):
        rng = np.random.default_rng(2)
        got = self.ask(shapely.box(0, 0, 3000, 400), lambda p: 73.5 + rng.normal(0, 0.15, len(p)))
        self.assertEqual(len(got), 1); self.assertAlmostEqual(got[0][1], 73.5, delta=0.05)

    def test_a_falling_river_falls_and_stays_within_its_banks(self):
        fall = lambda p: 100 - p[:, 0] / 200
        got = self.ask(shapely.box(0, 0, 6000, 60), fall)
        self.assertGreater(len(got), 10)
        self.assertAlmostEqual(shapely.union_all([g for g, _ in got]).area, 6000 * 60, delta=5)
        for g, h in got:
            self.assertLess(abs(h - fall(shapely.get_coordinates(shapely.centroid(g)))[0]), 1.0)

    def test_lower_water_runs_on_under_higher(self):
        got = sorted(self.ask(shapely.box(0, 0, 6000, 60), lambda p: 100 - p[:, 0] / 200), key=lambda v: -v[1])
        for (upper, _), (lower, _) in zip(got, got[1:]):
            self.assertAlmostEqual(upper.intersection(lower).area, A.LAP * 60, delta=A.LAP * 30)

    def test_a_dam_parts_two_levels(self):
        step = lambda p: np.where(p[:, 0] < 5000, 73.6, 45.6)
        got = self.ask(shapely.box(0, 0, 10000, 300), step)
        self.assertEqual({round(h, 1) for _, h in got}, {73.6, 45.6})

    def test_the_sea_is_right_of_the_coast(self):
        coast = [shapely.linestrings([(500, -10), (520, 500), (500, 1010)])]    # northwards: sea to the east
        sea = shapely.union_all(A.sea(coast, shapely.box(0, 0, 1000, 1000)))
        self.assertTrue(sea.contains(shapely.points(800, 500))); self.assertFalse(sea.contains(shapely.points(200, 500)))


def town(*shapes, tags=None, mapped=True):
    n = len(shapes)
    return {"shape": np.array(shapes, object), "kind": np.array([T.KINDS.index(T.KIND.get((t or {}).get("building"), "other")) for t in (tags or [None] * n)]), "h": np.full(n, 8.0),
            "from": np.full(n, 2), "tags": [t or {} for t in (tags or [None] * n)], "mapped": np.full(n, mapped)}


class Things(unittest.TestCase):
    def setUp(self):
        self.rail = T.Railway(track(((0, 0), (1000, 0), 50.0, {})), [(np.array([(200, 2), (300, 2), (300, 8), (200, 8), (200, 2)], float), 50.9)])

    def clear(self, b, stops=((np.array([250.0, 0.0]), "Vila"),)):
        said = Counter()
        return (*T.clear_buildings(b, self.rail, list(stops), said), said)

    def test_nothing_is_left_on_the_track(self):
        b = town(shapely.box(400, -5, 420, 5), shapely.box(500, 1, 520, 30), shapely.box(600, 4, 620, 14))
        base, keep, _, said = self.clear(b)
        self.assertEqual(keep.tolist(), [False, True, True])
        self.assertGreaterEqual(shapely.distance(b["shape"][1], shapely.linestrings([(0, 0), (1000, 0)])), T.GAUGE)
        self.assertEqual(b["shape"][2].area, 200)
        self.assertEqual(said["buildings standing on a track"], 1); self.assertEqual(said["buildings trimmed at a track"], 1)

    def test_roofs_over_the_railway_are_lifted(self):
        base, keep, _, _ = self.clear(town(shapely.box(400, -9, 420, 9), tags=[{"building": "roof"}]))
        self.assertTrue(keep[0]); self.assertAlmostEqual(base[0], 50 + T.OVER)

    def test_a_station_over_its_tracks_is_a_hall_and_one_beside_them_a_house(self):
        b = town(shapely.box(210, -20, 260, 20), shapely.box(190, 7, 320, 40), tags=[{"building": "train_station"}] * 2)
        base, keep, _, _ = self.clear(b)
        self.assertAlmostEqual(base[0], 50 + T.OVER); self.assertEqual(b["shape"][0].area, 2000); self.assertEqual(b["h"][0], T.THICK)
        self.assertTrue(np.isnan(base[1])); self.assertEqual(shapely.intersection(b["shape"][1], shapely.box(200, 2, 300, 8)).area, 0); self.assertEqual(b["h"][1], 8.0)

    def test_a_house_over_a_tunnels_mouth_is_lifted(self):
        rail = T.Railway(track(((0, 0), (500, 0), 50.0, {}), ((900, 0), (2000, 0), 50.0, {"tunnels": [[0, 1100]]})), [])
        b = town(shapely.box(480, -20, 520, 20), shapely.box(1000, -20, 1040, 20), tags=[{"building": "yes"}] * 2)
        base, keep, _ = T.clear_buildings(b, rail, [(np.zeros(2), "Vila")], Counter())
        self.assertTrue(keep.all()); self.assertTrue(np.isnan(base[1])); self.assertEqual(b["shape"][1].area, 1600)
        b = town(shapely.box(470, -20, 520, 20), tags=[{"building": "yes"}]); b["shape"][0] = shapely.box(480, -20, 520, 20).union(shapely.box(420, -20, 480, 20))
        rail = T.Railway(track(((450, 0), (480, 0), 50.0, {})), [])
        base, keep, _ = T.clear_buildings(b, rail, [(np.zeros(2), "Vila")], Counter())
        self.assertAlmostEqual(base[0], 50 + T.OVER)

    def test_water_does_not_flow_over_the_rails(self):
        said = Counter()
        high, low = T.let_under([{"shape": shapely.box(400, -100, 410, 100), "level": h} for h in (55.0, 40.0)], self.rail, said)
        self.assertGreater(shapely.distance(high["shape"], shapely.linestrings([(0, 0), (1000, 0)])), 14); self.assertEqual(low["shape"].area, 2000)

    def test_platforms_keep_their_roofs_and_nothing_else(self):
        b = town(shapely.box(210, 3, 260, 7), shapely.box(270, 3, 280, 7), tags=[{"building": "roof"}, {"building": "kiosk"}])
        base, keep, _, _ = self.clear(b)
        self.assertEqual(keep.tolist(), [True, False]); self.assertEqual(T.KINDS[b["kind"][0]], "canopy"); self.assertAlmostEqual(base[0], 50 + T.CANOPY)

    def test_a_bridges_tower_is_two_legs_and_its_piers_are_left_out(self):
        rail = T.Railway(track(((0, 0), (1000, 0), 60.0, {"bridges": [[0, 1000]]})), [])
        b = town(shapely.box(400, -15, 408, 15), shapely.box(600, -10, 640, 10), shapely.box(800, -10, 830, 10), tags=[{"building": "service"}, {"building": "yes"}, {"building": "yes"}])
        b["h"], b["from"] = np.array([190.0, 8.0, 80.0]), np.array([0, 2, 2])
        base, keep, _ = T.clear_buildings(b, rail, [(np.zeros(2), "Vila")], Counter(), np.zeros(3), np.array([True, True, False]))
        self.assertEqual(keep.tolist(), [False, False, True, True, True]); self.assertTrue(np.isnan(base).all())
        for g in b["shape"][3:]:
            self.assertAlmostEqual(g.distance(shapely.linestrings([(0, 0), (1000, 0)])), T.LEGS, places=3)
        self.assertEqual(b["h"].tolist(), [190.0, 8.0, 60 - T.UNDER, 190.0, 190.0])        # and a house on land under the bridge ends below it

    def test_a_house_on_a_slope_is_measured_from_its_highest_corner(self):
        land = G.Land(lambda c: None); land.at = lambda p: p[:, 0] / 10
        self.assertEqual(T.highest(np.array([shapely.box(0, 0, 100, 10), shapely.box(0, 0, 20, 10)], object), land).tolist(), [10, 2])

    def test_a_station_gets_its_stops_name(self):
        b = town(shapely.box(210, 12, 260, 30), shapely.box(800, 12, 860, 30), tags=[{"building": "train_station"}] * 2)
        _, _, name, _ = self.clear(b)
        self.assertEqual(name.tolist(), ["Vila", None])

    def test_heights_come_from_neighbours_of_the_same_kind(self):
        at = np.array([(x, y) for x in range(0, 100, 10) for y in range(0, 50, 10)], float)
        kind = np.tile([0, 1], 25); known = np.where(kind == 0, 7.0, 22.0); known[:2] = np.nan
        h = T.Heights(at, kind, np.full(50, 100.0), np.full(50, 5000.0), known).guess(np.array([0, 1]))
        self.assertEqual(h.tolist(), [7.0, 22.0])

    def test_a_road_bridge_clears_the_wires(self):
        land = G.Land(lambda c: None); land.at = lambda p: np.full(len(np.atleast_2d(p)), 51.0)
        p, z, over = T.deck(np.array([(500.0, -80.0), (500.0, 80.0)]), False, self.rail, land)
        self.assertTrue(over); self.assertGreaterEqual(float(np.interp(0, p[:, 1], z)), 50 + T.DECK - 0.5)
        self.assertLess(np.abs(np.diff(z) / np.hypot(*np.diff(p, axis=0).T)).max(), T.RAMP + 1e-6)

        p, z, _ = T.deck(np.array([(505.0, -80.0), (505.0, 80.0), (515.0, 80.0), (515.0, -80.0)]), False, self.rail, land)     # there and back
        self.assertGreaterEqual(z[np.abs(p[:, 1]) < 6].min(), 50 + T.DECK - 0.5)

        self.assertIsNone(T.deck(np.array([(100.0, 1.0), (300.0, 1.0)]), False, self.rail, land))     # a road on the railway's own bridge

    def test_bridges_mapped_in_pieces_are_one(self):
        tag = lambda a, b, k="primary": {"highway": k, "ends": (a, b)}
        got = T.chain([(np.array([(0, 0), (10, 0)]), tag(1, 2)), (np.array([(20, 0), (10, 0)]), tag(3, 2)), (np.array([(20, 0), (30, 0)]), tag(3, 4)), (np.array([(20, 0), (20, 9)]), tag(3, 5, "path"))])
        self.assertEqual(sorted(len(p) for p, _ in got), [2, 4])

    def test_a_hill_hides_what_is_behind_it(self):
        land = G.Land(lambda c: None)
        land.at = lambda p: np.where(np.abs(p[:, 1] - 400) < 60, 90.0, 50.0)
        sight = T.Sight((0, 0), track(((0, 0), (1000, 0), 50.0, {})), land, np.empty(0, object), np.empty(0), 1000.0)
        self.assertEqual(sight.seen(np.array([(500.0, 200.0), (500.0, 800.0), (500.0, 805.0)]), np.array([55.0, 55.0, 160.0]), 1500).tolist(), [True, False, True])


class Files(unittest.TestCase):
    def test_outlines_come_back_as_they_went(self):
        ring = shapely.Polygon([(-39990, 60010), (-39950, 60010), (-39950, 60050), (-39990, 60050)], [[(-39980, 60020), (-39970, 60020), (-39970, 60030)]])
        d, kept = K.outlines([ring, shapely.box(-39900, 60000, -39890.04, 60010), shapely.box(-39900, 60000, -39899.99, 60010)], (-4, 6))
        self.assertEqual(kept.tolist(), [0, 1]); self.assertEqual(d["rings"], [2, 1])
        back = K.rings(d, (-4, 6))
        self.assertAlmostEqual(shapely.Polygon(back[0][0], back[0][1:]).area, ring.area); self.assertAlmostEqual(back[1][0][:, 0].max(), -39890.0)
        self.assertTrue(all(isinstance(v, int) for v in d["x"]))

    def test_europes_grid(self):
        lat, lon = Q.from_laea(np.array([[4321000.0, 3210000.0], [2734286.0, 1945746.0]]))
        self.assertAlmostEqual(lat[0], 52, places=8); self.assertAlmostEqual(lon[0], 10, places=8)
        self.assertAlmostEqual(lat[1], 38.7, delta=0.2); self.assertAlmostEqual(lon[1], -8.5, delta=1.0)

    def test_a_stray_patch_goes_with_those_around_it(self):
        v = np.ones((6, 6), np.uint8); v[2, 2] = 3; v[:, 5] = 2; v[:, 4] = 2
        self.assertEqual(Q.common(v, 4)[2].tolist(), [1, 1, 1, 1, 2, 2])

    def test_what_the_map_calls_things(self):
        for t, area, sort in (({"building": "yes"}, True, "building"), ({"building": "no", "landuse": "vineyard"}, True, "cover"), ({"natural": "water"}, True, "water"), ({"highway": "primary_link"}, False, "road"),
                              ({"highway": "primary", "tunnel": "yes"}, False, None), ({"highway": "footway"}, False, None), ({"highway": "footway", "bridge": "yes"}, False, "path"), ({"landuse": "residential"}, True, None)):
            self.assertEqual(Q.sort_of(t, area), sort, t)


class Line(unittest.TestCase):
    """One exported line, as the app of today draws it."""

    def setUp(self):
        # A straight line along x at 10 m, and a river 60 to 160 m to the right whose bed falls away from the banks.
        self.path = np.column_stack([np.arange(0, 1000, 5.0), np.zeros(200)])
        across = [-200, 0, 50, 60, 80, 110, 140, 160, 170, 300]
        self.app = L.Drawn(self.path, {"rowM": 10, "across": across, "z": [10, 10, 9, 4.85, 4.2, 4.0, 4.2, 4.85, 9, 12] * 100})

    def level(self, p, s):
        return min(self.app.at(q, s) for q in p) + 0.15

    def test_ground_is_read_as_the_app_reads_it(self):
        self.assertAlmostEqual(self.app.at(np.array([500.0, -55.0]), 500), (9 + 4.85) / 2)
        self.assertAlmostEqual(self.app.at(np.array([500.0, 200.0]), 500), 10)

    def test_water_ends_up_at_its_level(self):
        across = np.array([(400, -60), (600, -60), (600, -160), (400, -160)], float)
        self.assertAlmostEqual(self.level(self.app.settle(across, 500, 5.0), 500), 5.0)
        stream = np.insert(across, 2, (600, -110), 0)                   # a corner out in the stream would pull it down
        self.assertAlmostEqual(self.level(self.app.settle(stream, 500, 5.0), 500), 5.0)
        dry = np.array([(400, -45), (600, -45), (600, -172), (400, -172)], float)      # and none in it would leave it up on the bank
        self.assertAlmostEqual(self.level(self.app.settle(dry, 500, 5.0), 500), 5.0, delta=0.6)
        self.assertIsNone(self.app.settle(across + (0, 200), 500, 5.0))      # nowhere near the water

    def test_the_bed_of_a_river_is_a_number(self):
        land = G.Land(lambda c: None); land.at = lambda p: np.full(len(p), 3.0)
        pinched = shapely.Polygon([(0, 0), (50, 0), (50, 50), (50, 90), (50, 50), (0, 50)])        # with a spur that repairs to a line
        z = L.Ground(land, np.zeros(2), [(g, 5.0) for g in A.parts(shapely.make_valid(pinched))]).at(np.array([(25.0, 25.0), (1.0, 25.0), (80.0, 25.0)]))
        self.assertTrue(np.isfinite(z).all()); self.assertAlmostEqual(z[0], 5 - 0.15 - L.DEEP); self.assertAlmostEqual(z[1], 5 - 0.15 - L.SHELF); self.assertEqual(z[2], 3)

    def test_islands_are_cut_out(self):
        lake = shapely.box(0, 0, 100, 100).difference(shapely.box(40, 40, 60, 60)).difference(shapely.box(10, 10, 20, 20))
        got = L.solid(lake)
        self.assertTrue(all(not g.interiors for g in got)); self.assertAlmostEqual(sum(g.area for g in got), lake.area)


if __name__ == "__main__":
    unittest.main()
