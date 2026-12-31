"""The placing of signals, on a small made-up line. Run by signals.test.ts, or: python3 -m unittest tests/test_signals.py

  Alfa ── 6 km of single line ── Bravo, two tracks and one platform ── 6 km ── Charlie
"""

import json, sys, tempfile, unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "tools"))
import signals as S
from network_pack import pack


def section(n, joints, points, kind="running", kmh=100, **more):
    x, y = zip(*points)
    mm = lambda v: pack([round(1000 * c) for c in v])
    return {"id": n, "joints": joints, "x": mm(x), "y": mm(y), "z": mm([0] * len(x)), "kind": kind, "line": 0, "limits": [[0, kmh, kmh, None]], **more}


def straight(a, b):
    return [(a + (b - a) * i / 100, 0) for i in range(101)]


def platform(stop, on, a, b, x):
    return {"stop": stop, "x": [x, 1000], "y": [3000, 0], "z": [900, 0], "aboveRailM": 0.9, "edges": [{"section": on, "from": a, "to": b, "side": "left"}]}


BESIDE = [(6300, 0), (6360, 4), *[(6400 + 6 * i, 5) for i in range(101)], (7040, 4), (7100, 0)]
SECTIONS = [
    section(1, [1, 2], straight(0, 6300)), section(2, [2, 3], straight(6300, 7100)), section(3, [2, 3], BESIDE, "siding", 40), section(4, [3, 4], straight(7100, 13400)),
]
RUN = [1, 2, 4]


def build(signals=(), system=S.INTERPOSED, folder=None, platforms=(), **rules):
    """The files tools/network.py would write, and what tools/signals.py makes of them."""
    folder = Path(folder or tempfile.mkdtemp())
    (folder / "pieces").mkdir(exist_ok=True)
    piece = {"id": "0_0", "lines": ["Linha"], "sections": SECTIONS, "signals": list(signals),
             "platforms": [platform("a", 1, 100, 300, 200000), platform("b", 2, 300, 500, 6700000), platform("c", 4, 6000, 6200, 13200000), *platforms]}
    calls = lambda *at: [{"stop": s, "at": m} for s, m in at]
    paths = [{"id": "a-c", "train": "R", "cpM": 13000, "trips": ["1"], "runs": [{"sections": RUN, "lengthM": 13400, "calls": calls(("a", 200), ("b", 6700), ("c", 13200))}]},
             {"id": "c-a", "train": "R", "cpM": 13000, "trips": ["2"], "runs": [{"sections": [-i for i in reversed(RUN)], "lengthM": 13400, "calls": calls(("c", 200), ("b", 6700), ("a", 13200))}]}]
    (folder / "pieces" / "0_0.json").write_text(json.dumps(piece))
    (folder / "paths.json").write_text(json.dumps({"paths": paths}))
    (folder / "index.json").write_text(json.dumps({"source": {"asOf": "today"}, "cellM": 100000, "pieces": [{"id": "0_0", "first": 1, "sections": 4}],
                                                   "stops": [{"id": i, "name": n} for i, n in (("a", "Alfa"), ("b", "Bravo"), ("c", "Charlie"))]}))
    S.SYSTEMS = [("Alfa", "Charlie", system, S.CONVEL)]
    t = S.Track(folder)
    ways = S.ways_round(t)
    S.add_platforms(t, ways)
    chains, switches = S.chains(t, ways)
    got, missing = S.systems(t, ways)
    placed, dropped = S.place(t, chains, got, **rules)
    return t, ways, switches, placed, dropped


def facing(placed, section, way, kind=None):
    return [g for g in placed if g["section"] == section and g["facing"] == way and (kind is None or g["kind"] == kind)]


class Placing(unittest.TestCase):
    def test_the_loop_is_found_both_ways_and_so_is_the_booked_track_from_it(self):
        t, ways, switches, *_ = build()
        self.assertEqual(sorted(ways), sorted([(1, 2, 4), (1, 3, 4), (-4, -2, -1), (-4, -3, -1)]))
        self.assertEqual(switches, {2, 3})
        self.assertIn((3, "b"), t.guessed)                      # Bravo's second platform, which the map does not show

    def test_home_signals_stand_before_the_switch_and_starting_signals_past_the_platform(self):
        *_, placed, _ = build()
        self.assertEqual([g["at"] for g in facing(placed, 1, 1, "home")], [6300 - S.HOME])
        self.assertEqual([g["at"] for g in facing(placed, 2, 1, "starting")], [500 + S.PAST])
        self.assertEqual([g["at"] for g in facing(placed, 2, -1, "starting")], [300 - S.PAST])
        self.assertTrue(all(g["assumed"] for g in placed))
        self.assertEqual({g["system"] for g in placed}, {(S.INTERPOSED, S.CONVEL)})

    def test_one_block_from_station_to_station_has_a_distant_and_no_block_signals(self):
        *_, placed, _ = build()
        self.assertEqual(len([g for g in placed if g["kind"] == "block"]), 0)
        [distant] = facing(placed, 1, 1, "distant")
        self.assertAlmostEqual(distant["at"], 6300 - S.HOME - S.braking(100), delta=1)

    def test_automatic_block_divides_the_line_and_needs_no_distants(self):
        *_, placed, _ = build(system=S.AUTOMATIC)
        blocks = [0, *(g["at"] for g in facing(placed, 1, 1, "block")), 6300 - S.HOME]
        self.assertEqual(len(blocks), 11)
        self.assertTrue(all(500 < b - a < 700 for a, b in zip(blocks, blocks[1:])), blocks)
        self.assertEqual(len([g for g in placed if g["kind"] == "distant"]), 0)

    def test_a_country_says_how_far_off_home_signals_stand_and_which_lead_to_a_bay(self):
        *_, placed, _ = build(system=S.SPECIAL, home=100, bays=["b"])
        homes = [g for g in placed if g["kind"] == "home"]
        self.assertEqual([(g["section"], g["at"], g.get("bay")) for g in homes], [(1, 6200, True), (4, 100, True)])
        self.assertEqual([(g["section"], g["facing"], g["at"]) for g in placed if g["kind"] == "distant"], [(1, 1, round(6200 - S.braking(100), 1)), (4, -1, round(100 + S.braking(100), 1))])
        self.assertEqual([g for g in placed if g["kind"] == "block"], [])

    def test_a_home_signal_that_is_seen_soon_enough_has_no_distant(self):
        asked = []
        *_, placed, _ = build(system=S.SPECIAL, home=100, sees=lambda sections, m, kmh: asked.append((sections, m, kmh)) or sections == [1])
        self.assertEqual(asked, [([1], 6200, 100), ([-4], 6200, 100)])
        self.assertEqual([(g["section"], g["kind"]) for g in placed if g["kind"] in ("home", "distant")], [(1, "home"), (4, "home"), (4, "distant")])

    def test_a_line_worked_by_orders_has_nothing_between_its_stations(self):
        mapped = [{"section": 1, "at": 3000, "facing": 1, "ref": "X1"}, {"section": 1, "at": 340, "facing": 1}]
        for system in (S.SIMPLIFIED, S.TELEPHONE):
            *_, placed, dropped = build(mapped, system)
            self.assertEqual(facing(placed, 1, 1, "block"), [])
            self.assertEqual([g["at"] for g in facing(placed, 1, 1, "starting")], [340])        # just past Alfa's platform
            self.assertEqual(len(facing(placed, 1, 1, "distant")), 0 if system == S.SIMPLIFIED else 1)
            self.assertEqual(dropped["between stations, on a line with one block from each to the next"], 1)

    def test_a_platform_that_reaches_back_over_the_switch_leaves_the_signal_before_it_a_home_signal(self):
        *_, placed, _ = build(platforms=[platform("b", 1, 6280, 6300, 6290000)])
        self.assertEqual([(g["kind"], g["at"]) for g in facing(placed, 1, 1) if g["kind"] != "distant"], [("home", 6300 - S.HOME)])

    def test_the_maps_signals_are_used_where_they_can_be_and_counted_where_not(self):
        mapped = [
            {"section": 1, "at": 5900, "facing": 1, "ref": "S1"},              # guards the switch
            {"section": 2, "at": 400, "facing": 1, "ref": "S3"},               # beside the platform, where a train would stand past it
            {"section": 1, "at": 3000, "facing": 1, "shows": ["speed_limit"]}, # a sign
            {"section": 4, "at": 3000, "facing": 0},                           # which way?
        ]
        *_, placed, dropped = build(mapped)
        [home] = facing(placed, 1, 1, "home")
        self.assertEqual((home["at"], home["name"], "assumed" in home), (5900, "S1", False))
        self.assertTrue(facing(placed, 2, 1, "starting")[0]["assumed"])
        self.assertEqual({k: v for k, v in dropped.items() if v}, {
            "beside a platform, before the place where a train stops": 1, "not for a running train: a shunting signal or a sign": 1, "the map does not say which way it faces": 1})


if __name__ == "__main__":
    unittest.main()
