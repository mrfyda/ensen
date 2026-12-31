"""tools/japan.py: how it reads the survey's tiles, what it does to the map, and the times it works out. Run by tests/network.test.ts."""

import io, sys, tempfile, unittest, urllib.error
from pathlib import Path
from unittest import mock

import numpy as np
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "tools"))
import japan as J


class Survey(unittest.TestCase):
    def test_a_colour_is_a_height_in_centimetres(self):
        rgb = np.zeros((256, 256, 3), np.uint8)
        rgb[0, 0], rgb[0, 1], rgb[0, 2], rgb[0, 3] = (0, 0, 1), (0, 1, 0), (128, 0, 0), (255, 255, 255)
        png = io.BytesIO(); Image.fromarray(rgb).save(png, "PNG")

        def answer(request, timeout):
            if "/dem5a_png/" not in request.full_url:
                raise urllib.error.HTTPError(request.full_url, 404, "", {}, None)
            return io.BytesIO(png.getvalue())

        with tempfile.TemporaryDirectory() as d, mock.patch("urllib.request.urlopen", answer):
            s = J.Survey(d, J.unproject)
            z = s.tile((15, 1, 2))
            np.testing.assert_allclose(z[0, :5], [0.01, 2.56, np.nan, -0.01, 0.0], atol=1e-4)
            self.assertIsNone(s.tile((17, 1, 2)))


class Map(unittest.TestCase):
    def test_a_limit_changes_at_the_station_and_a_gallery_is_a_tunnel(self):
        ids = list(J.STATIONS); a, b, c = (J.STATIONS[i] for i in ids[:3])
        nodes = [{"type": "node", "id": s["at"], "lat": s["lat"], "lon": s["lon"], "tags": {"railway": "station", "name": "?"}} for s in J.STATIONS.values()]
        place = lambda s: {"lat": s["lat"], "lon": s["lon"]}
        way = {"type": "way", "id": 1, "tags": {"railway": "rail", "name": J.LINE, "electrified": "no", "covered": "yes"}, "nodes": [a["at"], b["at"], c["at"]], "geometry": [place(a), place(b), place(c)]}
        out = J.prepare([*nodes, way, way])
        ways = [e for e in out if e["type"] == "way" and e["tags"].get("railway") == "rail"]
        self.assertEqual([(w["nodes"], w["tags"]["maxspeed"], w["tags"]["tunnel"]) for w in ways], [([a["at"], b["at"]], "65", "covered"), ([b["at"], c["at"]], "85", "covered")])


class Slopes(unittest.TestCase):
    def test_a_gradient_post_stands_where_the_slope_changes_and_not_at_every_bump(self):
        at = np.arange(0, 1000, 10.0)
        z = np.where(at < 400, 0.02 * at, 8.0) + 0.05 * np.sin(at)
        self.assertEqual([g for _, g in J.slopes(at, z)], [20, 0])
        self.assertAlmostEqual(J.slopes(at, z)[1][0], 400, delta=40)


class Times(unittest.TestCase):
    def test_a_train_goes_at_one_pace_and_stops_on_the_way(self):
        self.assertEqual(J.run([60, 120], 1000, 1390, 30), [(1120, 1150), (1390, 1390)])

    def test_two_trains_pass_where_there_are_two_tracks_and_the_first_there_waits(self):
        a, b = ([100, 200], 0, 900), ([200, 100], 300, 1000)       # from either end; the station is one leg from where both begin
        at = J.meeting([(1, *a), (1, *b)], 30)
        one, other = (J.by_way_of(1, at, *way, 30) for way in (a, b))
        self.assertTrue(max(one[0][0], other[0][0]) <= at and min(one[0][1], other[0][1]) >= at + 30, (one, at, other))
        self.assertGreater(one[0][1] - one[0][0], 100)
        for times, (legs, leaves, comes) in ((one, a), (other, b)):
            self.assertGreaterEqual(times[0][0] - leaves, legs[0]); self.assertEqual(times[-1], (comes, comes)); self.assertGreaterEqual(comes - times[0][1], legs[1])

    def test_no_train_is_made_to_go_faster_than_it_can(self):
        with self.assertRaises(SystemExit):
            J.meeting([(1, [100, 100], 0, 240), (1, [100, 100], 200, 440)], 30)


if __name__ == "__main__":
    unittest.main()
