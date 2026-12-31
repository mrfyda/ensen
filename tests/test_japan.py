"""tools/japan.py: how it reads the survey's tiles, and what it does to the map. Run by tests/network.test.ts."""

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


if __name__ == "__main__":
    unittest.main()
