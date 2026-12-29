"""Room for a train where one track passes over another: moves the two apart in network/pieces/ where the heights leave too little.

  python3 tools/network_clearance.py [check]      run it after network_pack.py; `check` changes nothing, and
                                               fails if there is too little room or a train's way too steep

Across a bridge the survey has no rail, and its height is carried over from the banks, which can be
metres out. GUESSED: which of the two tracks is out, and by how much. The upper one is raised over a ramp as
short as grades allow, and only where they do not the lower one goes down for a part of it, or for all.
"""

import heapq, json, math, os, sys
from collections import defaultdict

import numpy as np

from network_pack import pack, unpack

NETWORK = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "network")
PIECES = os.path.join(NETWORK, "pieces")
CLEAR_M = 7.0          # from rail to rail: a train under its wire, and the bridge's deck
ENOUGH_M = 6.9
RAMPS_M = (320, 480, 700, 1000, 1400)
SHARES = (0, 0.25, 0.5, 0.75, 1)       # of what is missing, how much the lower track goes down
STEEP = 0.022          # nothing is made steeper than this over 100 m, or than it was. IP's Network Statement 2028, Annex 2.3.6: 22 per thousand
STEEPEST = {"broad": 0.0255, "metre": 0.0355}       # over 100 m: more than any way here has, as tests/drive-all.ts has it
GENTLE = 110.0         # metres of ramp for each that a track moves, also where no train runs
TOGETHER_M = 60.0      # tracks beside each other on one bridge rise alike


def crossings(sections):
    """Where two tracks cross with no switch: (upper, its point, lower, its point, metres between)."""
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
                if spanned(up, n, "bridges") and not spanned(up, n, "tunnels") or spanned(low, l, "tunnels") and not spanned(up, n, "tunnels"): found.append((up["id"], n, low["id"], l, abs(gap)))
    return found


def ramp(sections, ends, starts, long):
    """How much of a move at some points is left at each point round them, by the way along the track."""
    left, queue = {}, [(0.0, *start) for start in starts]
    while queue:
        d, i, k = heapq.heappop(queue)
        if d > long or (i, k) in left: continue
        t = 1 - d / long; left[i, k] = t * t * (3 - 2 * t); s = sections[i]
        for n in (k - 1, k + 1):
            if 0 <= n < len(s["p"]): heapq.heappush(queue, (d + abs(s["along"][n] - s["along"][k]), i, n))
        for joint, n in zip(s["joints"], (0, len(s["p"]) - 1)):
            if n == k:
                for other in ends[joint]: heapq.heappush(queue, (d, *other))
    return left


class Ways:
    """Every stretch that trains take, to know how steep it is."""
    def __init__(self, sections):
        self.runs, self.on = [], defaultdict(set)
        for path in json.load(open(os.path.join(NETWORK, "paths.json")))["paths"]:
            for run in path["runs"]:
                for q in run["sections"]: self.on[abs(q)].add(len(self.runs))
                self.runs.append(run["sections"])
        self.sections = sections

    def profile(self, run, move):
        along, z, end = [], [], 0.0
        for q in run:
            s = self.sections[abs(q)]; h = s["h"] + move.get(abs(q), 0.0); a = s["along"]
            if q < 0: h, a = h[::-1], a[-1] - a[::-1]
            along.append(end + a); z.append(h); end += a[-1]
        return np.concatenate(along), np.concatenate(z)

    def steepest(self, n):
        """The most that a way rises or falls over 100 m, per metre."""
        along, z = self.profile(self.runs[n], {}); at = np.arange(0, max(1, along[-1] - 100), 5)
        return float(np.abs(np.interp(at + 100, along, z) - np.interp(at, along, z)).max() / 100)

    def too_steep(self, move):
        """The most by which a move makes any 100 m of a way steeper than it may be."""
        worst = 0.0
        for n in {n for i in move for n in self.on[i]}:
            (along, z), (_, was) = self.profile(self.runs[n], move), self.profile(self.runs[n], {})
            at = np.arange(0, max(1, along[-1] - 100), 5); rise = lambda h: np.abs(np.interp(at + 100, along, h) - np.interp(at, along, h)) / 100
            worst = max(worst, float((rise(z) - np.maximum(rise(was), STEEP)).max()))
        return worst


def parted(sections, found):
    """How much each point of some sections moves up."""
    ends, ways, total = defaultdict(list), Ways(sections), {}
    for i, s in sections.items():
        for joint, k in zip(s["joints"], (0, len(s["p"]) - 1)): ends[joint].append((i, k))
    left = [c for c in found if c[-1] < ENOUGH_M]
    while left:
        at = lambda c: sections[c[0]]["p"][c[1]]
        group = [c for c in left if np.hypot(*(at(c) - at(left[0]))) < TOGETHER_M]; left = [c for c in left if c not in group]
        more = CLEAR_M - min(c[-1] for c in group); best = None
        for share in SHARES:
            for long in [m for m in RAMPS_M if m >= GENTLE * more * max(share, 1 - share)]:
                move = {}
                for starts, by in (([c[:2] for c in group], more * (1 - share)), ([c[2:4] for c in group], -more * share)):
                    if by:
                        for (i, k), f in ramp(sections, ends, starts, long).items(): move.setdefault(i, np.zeros(len(sections[i]["p"])))[k] += by * f
                room = min(gap + move.get(u, np.zeros(n + 1))[n] - move.get(l, np.zeros(m + 1))[m] for u, n, l, m, gap in group)
                over = ways.too_steep(move)
                if room >= ENOUGH_M and (best is None or over < best[0] - 1e-5): best = (over, share, long, move)
                if best and best[0] < 2e-4: break
            if best and best[0] < 2e-4: break
        over, share, long, move = best
        print(f"at {at(group[0]).round().tolist()} {CLEAR_M - more:.1f} m: apart by {more:.1f} m over {long} m, {share:.0%} of it down" + (f", {1000 * over:.1f} per thousand too steep" if over > 2e-4 else ""))
        for i, m in move.items(): total[i] = total.get(i, 0) + m; sections[i]["h"] = sections[i]["h"] + m
    return total


def load():
    sections, files = {}, {}
    for f in sorted(os.listdir(PIECES)):
        files[f] = json.load(open(os.path.join(PIECES, f)))
        for s in files[f].get("sections", []):
            p = np.stack([unpack(s["x"]), unpack(s["y"])], 1) / 1000
            sections[s["id"]] = dict(s, p=p, h=unpack(s["z"]) / 1000, along=np.concatenate([[0], np.cumsum(np.hypot(*np.diff(p, axis=0).T))]), raw=s, file=f)
    return sections, files


def main(check):
    sections, files = load(); found = crossings(sections); little = [c for c in found if c[-1] < ENOUGH_M]
    if check:
        for i, k, low, _, gap in little: print(f"track {i} over {low} at {sections[i]['p'][k].round().tolist()}: {gap:.1f} m")
        ways = Ways(sections); steep = [n for n, run in enumerate(ways.runs) if ways.steepest(n) > STEEPEST["broad" if sections[abs(run[0])].get("gaugeMm", 1668) > 1100 else "metre"]]
        for n in steep: print(f"the way from track {ways.runs[n][0]} to {ways.runs[n][-1]}: {1000 * ways.steepest(n):.0f} per thousand over 100 m")
        return bool(little or steep)
    touched = set()
    for i, move in parted(sections, found).items():
        s = sections[i]; s["raw"]["z"] = pack(np.round(s["h"] * 1000)); touched.add(s["file"])
    print(f"{len(found)} places where one track passes over another; {len(touched)} pieces changed")
    for f in touched:
        with open(os.path.join(PIECES, f), "w") as g: g.write(json.dumps(files[f], ensure_ascii=False, separators=(",", ":")) + "\n")


if __name__ == "__main__": sys.exit(main(sys.argv[1:] == ["check"]))
