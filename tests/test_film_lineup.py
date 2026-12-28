"""The speed read off a film (tools/film_lineup.py), on likeness maps made up here.

  python3 -m unittest discover -s tests -p 'test_film_lineup.py'

Needs what the tool needs: numpy, scipy and opencv-python-headless.
"""
import sys, unittest
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "tools"))
try:
    import film_lineup as F
except ModuleNotFoundError as missing:
    raise unittest.SkipTest(f"needs {missing.name}")


def maps(rows):
    """Likeness maps of ground that slides by `rows` in each frame: one clear peak a gap, where the strip still shows it."""
    slid = np.asarray(rows, float)[:, None, None] * np.array(F.GAPS)[None, :, None]
    return dict(likeness=np.exp(-((np.arange(F.SHIFTS) - slid) / 1.5) ** 2 / 2).astype(np.float32))


class Speed(unittest.TestCase):
    def test_every_speed_the_strips_can_show_is_found(self):
        for rows in (0.5, 3.0, 9.0, 13.0, 17.0, 20.0):
            with self.subTest(rows=rows):
                self.assertAlmostEqual(float(np.median(F.ride(maps(np.full(600, rows))))), rows, delta=1.2 * F.FINE)

    def test_a_train_that_gets_faster_is_followed_past_fourteen_rows_a_frame(self):
        rows = np.linspace(10, 18, 9000)
        found = np.repeat(F.ride(maps(rows)), F.BLOCK)
        self.assertLess(np.abs(found - rows[:len(found)]).max(), 0.3)


if __name__ == "__main__":
    unittest.main()
