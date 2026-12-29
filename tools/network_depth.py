"""Land over the tunnels: sinks track in network/pieces/ that the map has in a long tunnel, but whose height came out near the surface.

  python3 tools/network_depth.py [check]      run it after network_pack.py and tools/scenery.py, and before network_clearance.py;
                                           `check` changes nothing, and fails if a long tunnel lies too shallow

Inside a tunnel the survey has no rail, and its height is carried over from the ways in. Where these are open
trenches too narrow for the survey, as at Espinho, that is the height of the streets. GUESSED: how deep such a
tunnel lies: as little as its roof and a metre of earth need. Reads scenery/ground.
"""

import json, os, sys
from collections import defaultdict

import numpy as np

from network_clearance import GENTLE, PIECES, RAMPS_M, TOGETHER_M, load, ramp
from network_pack import pack

GROUND = os.path.join(PIECES, "..", "..", "scenery", "ground")
LONG_M = 300.0          # a shorter one can be a road or a street over a cutting
COVER_M = 7.6           # from the rail to the land over it: a roof over the wires, and a metre of earth
ENOUGH_M = 6.5          # one that goes through a hill has more somewhere, however little at its mouths
SIDE, DEPTH = 8, 8      # as in src/route/land.ts


class Square:
    """The lie of the land in one square: src/route/land.ts, for a few places."""
    def __init__(self, file, cell):
        d = json.load(open(file)); self.x, self.y = [int(v) * cell for v in d["id"].split("_")]; self.cell = cell; self.blocks = []; at = [0]
        def walk(depth, row, col):
            if depth < DEPTH:
                split = d["tree"][at[0]] == "1"; at[0] += 1
                if split:
                    for i, j in ((0, 0), (0, 1), (1, 0), (1, 1)): walk(depth + 1, 2 * row + i, 2 * col + j)
                    return
            self.blocks.append((depth, row, col))
        walk(0, 0, 0)
        n = SIDE + 1; z = np.array(d["z"], float).reshape(-1, n, n); first = np.cumsum(z[:, 0, 0]); z[:, 0, 0] = first
        self.z = z.cumsum(1).cumsum(2) / 10

    def at(self, x, y):
        for (depth, row, col), z in zip(self.blocks, self.z):
            step = self.cell / (SIDE << depth); u, v = (x - self.x) / step - col * SIDE, (y - self.y) / step - row * SIDE
            if 0 <= u < SIDE and 0 <= v < SIDE:
                c, r = int(u), int(v); f, g = u - c, v - r
                return (z[r, c] * (1 - f) + z[r, c + 1] * f) * (1 - g) + (z[r + 1, c] * (1 - f) + z[r + 1, c + 1] * f) * g
        return float("nan")


def shallow(sections, ground):
    """Long tunnels with too little land over them: (section, first point, last point, the land over each of them)."""
    out = []
    for i, s in sections.items():
        for a, b in s.get("tunnels") or []:
            on = np.flatnonzero((s["along"] >= a) & (s["along"] <= b))
            if b - a < LONG_M or len(on) < 3: continue
            over = np.array([ground(*s["p"][k]) for k in on[::4]]) - s["h"][on[::4]]
            if np.nanmax(over) < ENOUGH_M: out.append((i, on[0], on[-1], over))
    return out


def main(check):
    sections, files = load(); cell = json.load(open(os.path.join(PIECES, "..", "index.json")))["cellM"]; squares = {}
    def ground(x, y):
        key = f"{int(x // cell)}_{int(y // cell)}"
        if key not in squares: squares[key] = Square(os.path.join(GROUND, key + ".json"), cell)
        return squares[key].at(x, y)
    found = shallow(sections, ground)
    if check:
        for i, *_, over in found: print(f"track {i} in a tunnel at {sections[i]['p'][len(sections[i]['p']) // 2].round().tolist()}: {np.nanmedian(over):.1f} m of land over it")
        return bool(found)
    ends, move = defaultdict(list), {}
    for i, s in sections.items():
        for joint, k in zip(s["joints"], (0, len(s["p"]) - 1)): ends[joint].append((i, k))
    # By most of its length, so that a dip in the land over it does not take all of it down; and tracks beside each other alike.
    alone = [COVER_M - np.nanpercentile(over, 25) for *_, over in found]; middle = [sections[i]["p"][(a + b) // 2] for i, a, b, _ in found]
    for n, (i, first, last, over) in enumerate(found):
        down = max(d for d, m in zip(alone, middle) if np.hypot(*(m - middle[n])) < TOGETHER_M); long = next((m for m in RAMPS_M if m >= GENTLE * down), RAMPS_M[-1])
        for (j, k), f in ramp(sections, ends, [(i, k) for k in range(first, last + 1)], long).items(): move[j, k] = max(move.get((j, k), 0), down * f)
        print(f"track {i} at {sections[i]['p'][(first + last) // 2].round().tolist()}: {np.nanmedian(over):.1f} m of land over it, sunk by {down:.1f} m, from {long} m before it on")
    touched = set()
    for (j, k), by in move.items(): sections[j]["h"][k] -= by; touched.add(j)
    for j in touched: sections[j]["raw"]["z"] = pack(np.round(sections[j]["h"] * 1000))
    for f in {sections[j]["file"] for j in touched}:
        with open(os.path.join(PIECES, f), "w") as g: g.write(json.dumps(files[f], ensure_ascii=False, separators=(",", ":")) + "\n")
    print(f"{len(found)} tunnels too near the surface; {len(touched)} tracks changed")


if __name__ == "__main__": sys.exit(main(sys.argv[1:] == ["check"]))
