"""Room for a train where one track passes over another: raises the upper one in network/pieces/ where the heights leave too little.

  python3 tools/network_clearance.py [check]      run it after network_pack.py; `check` only says what it would do,
                                               and fails if there is anything

Across a bridge the survey has no rail, and its height is carried over from the banks, which can be
metres out. GUESSED: that it is the upper track that is out, and that it comes down again over GENTLE
metres for each that it rises.
"""

import heapq, json, math, os, sys
from collections import defaultdict

import numpy as np

from network_pack import pack, unpack

PIECES = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "network", "pieces")
CLEAR_M = 7.0          # from rail to rail: a train under its wire, and the bridge's deck
GENTLE, SHORTEST_M = 110.0, 320.0
TOGETHER_M = 60.0      # tracks beside each other on one bridge rise alike


def crossings(sections):
    """Where two tracks cross with no switch: (upper, its point, lower, metres between)."""
    cells, found = defaultdict(list), []
    for i, s in sections.items():
        for k, (x, y) in enumerate(s["p"][:-1]): cells[int(x // 50), int(y // 50)].append((i, k))
    spanned = lambda s, k, what: any(a - 15 <= s["along"][k] <= b + 15 for a, b in s.get(what) or [])
    for (a, b), here in cells.items():
        near = [q for da in (-1, 0, 1) for db in (-1, 0, 1) for q in cells.get((a + da, b + db), [])]
        for i, k in here:
            s = sections[i]
            if not spanned(s, k, "bridges") and not spanned(s, k, "tunnels"): continue
            p, r = s["p"][k], s["p"][k + 1] - s["p"][k]
            for j, m in near:
                t = sections[j]
                if j == i or j < i and (spanned(t, m, "bridges") or spanned(t, m, "tunnels")): continue        # found from the other one
                q = t["p"][m + 1] - t["p"][m]; den = r[0] * q[1] - r[1] * q[0]
                if abs(den) < 1e-9: continue
                d = t["p"][m] - p; f, g = (d[0] * q[1] - d[1] * q[0]) / den, (d[0] * r[1] - d[1] * r[0]) / den
                if not (0 <= f <= 1 and 0 <= g <= 1): continue
                gap = s["h"][k] + f * (s["h"][k + 1] - s["h"][k]) - t["h"][m] - g * (t["h"][m + 1] - t["h"][m])
                if abs(gap) < 0.5 and set(s["joints"]) & set(t["joints"]): continue        # a switch
                (up, n), (low, l) = ((s, k), (t, m)) if gap > 0 else ((t, m), (s, k))
                if spanned(up, n, "bridges") and not spanned(up, n, "tunnels") or spanned(low, l, "tunnels") and not spanned(up, n, "tunnels"): found.append((up["id"], n, low["id"], abs(gap)))
    return found


def raised(sections, found):
    """How much higher each point must be."""
    at = lambda c: sections[c[0]]["p"][c[1]]
    need = [(c, max(CLEAR_M - o[3] for o in found if np.hypot(*(at(o) - at(c))) < TOGETHER_M)) for c in found if c[3] < CLEAR_M - 0.02]
    ends, up = defaultdict(list), defaultdict(float)
    for i, s in sections.items():
        for joint, k in zip(s["joints"], (0, len(s["p"]) - 1)): ends[joint].append((i, k))
    for (i, k, _, _), more in need:
        best, queue, ramp = {}, [(0.0, i, k)], max(SHORTEST_M, GENTLE * more)
        while queue:
            d, i, k = heapq.heappop(queue)
            if d > ramp or (i, k) in best: continue
            best[i, k] = d; s = sections[i]
            for n in (k - 1, k + 1):
                if 0 <= n < len(s["p"]): heapq.heappush(queue, (d + abs(s["along"][n] - s["along"][k]), i, n))
            for joint, n in zip(s["joints"], (0, len(s["p"]) - 1)):
                if n == k:
                    for other in ends[joint]: heapq.heappush(queue, (d, *other))
        for point, d in best.items(): t = 1 - d / ramp; up[point] = max(up[point], more * t * t * (3 - 2 * t))
    return up


def load():
    sections, files = {}, {}
    for f in sorted(os.listdir(PIECES)):
        files[f] = json.load(open(os.path.join(PIECES, f)))
        for s in files[f].get("sections", []):
            p = np.stack([unpack(s["x"]), unpack(s["y"])], 1) / 1000
            sections[s["id"]] = dict(s, p=p, h=unpack(s["z"]) / 1000, along=np.concatenate([[0], np.cumsum(np.hypot(*np.diff(p, axis=0).T))]), raw=s, file=f)
    return sections, files


def main(check):
    sections, files = load(); found = crossings(sections); up = raised(sections, found); touched = set()
    for i, k, low, gap in found:
        if gap < CLEAR_M - 0.02: print(f"track {i} over {low} at {sections[i]['p'][k].round().tolist()}: {gap:.1f} m")
    for i in {i for i, _ in up}:
        s = sections[i]; more = np.array([up.get((i, k), 0.0) for k in range(len(s["p"]))])
        s["raw"]["z"] = pack(np.round((s["h"] + more) * 1000)); touched.add(s["file"])
    print(f"{len(found)} places where one track passes over another; {len({i for i, _ in up})} sections raised in {len(touched)} pieces")
    if check: return bool(up)
    for f in touched:
        with open(os.path.join(PIECES, f), "w") as g: g.write(json.dumps(files[f], ensure_ascii=False, separators=(",", ":")) + "\n")


if __name__ == "__main__": sys.exit(main(sys.argv[1:] == ["check"]))
