#!/usr/bin/env python3
"""Where along the national network a film was shot, moment by moment.

  python3 tools/film_way.py campolide-alverca --lineup /tmp/lineup/lineup.csv

Reads the Route's track plan (track.json), the platform edges timed in its track.yaml, the
network, and the run that `film_lineup.py align` found; writes the Route's entry in
network/films.json. Needs numpy.

  1. Track: the plan's path is followed over the network, section by section. That is what says
     which trains run on the rails the film was shot on.
  2. Place: the line-up drifts by up to 50 m, so at every timed platform it is moved to where the
     middle of that platform is, and in between by the share of both.

It ends with what is left of the error at each platform edge. Without --lineup the places are kept
and only the track is followed again: for a network whose sections have new numbers.
"""

import argparse, json, math, sys
from pathlib import Path

import numpy as np
import yaml

from network import project
from network_pack import Network, plain

ROOT = Path(__file__).resolve().parent.parent
UNDER = 1.5         # m from the path to the track it runs on; the next track is 3.5 m away or more
AHEAD = 4.0         # an edge is timed as it leaves the frame, this far ahead of the nose, as in track_osm.py
EVERY = 2.0         # s between the moments kept


def on_grid(plan, origin):
    """A path on the network's grid. The plan's own is flat, about its origin, as track_osm.py lays it out."""
    (lat, lon), (x, y) = origin, plan.T
    return project(lat + y / 111000, lon + x / (111320 * math.cos(math.radians(lat))))


def lengths(p):
    return np.r_[0, np.cumsum(np.hypot(*np.diff(p, axis=0).T))]


def place(q, p, s):
    """How far along a line the point of it nearest to `q` is, and how far off."""
    a, d = p[:-1], np.diff(p, axis=0)
    f = np.clip(((q - a) * d).sum(1) / (d ** 2).sum(1), 0, 1)
    off = np.hypot(*(q - a - f[:, None] * d).T)
    i = off.argmin()
    return s[i] + f[i] * (s[i + 1] - s[i]), off[i]


def follow(net, p):
    """The sections under a path, in order: [id, metres from the path's start], with the id negative where it is run from its end to its start."""
    s, found = lengths(p), []
    for name in {f"{x}_{y}" for x, y in np.floor(p / net.index["cellM"]).astype(int)}:
        for q in net.piece(name).get("sections", ()):
            if (q["p"].max(0) < p.min(0) - UNDER).any() or (q["p"].min(0) > p.max(0) + UNDER).any():
                continue
            at, off = np.array([place(v, p, s) for v in q["p"]]).T
            on = (at > 0) & (at < s[-1])                    # the first and the last reach past the path's ends
            if on.sum() < 2 or off[on].max() > UNDER:
                continue
            ahead, k = at[on][-1] > at[on][0], np.flatnonzero(on)[0]
            begins = at[k] - q["s"][k] if ahead else at[k] - (q["s"][-1] - q["s"][k])
            found.append((begins, q["id"] if ahead else -q["id"]))
    found.sort()
    joints = [net.section(i)["joints"][::1 if i > 0 else -1] for _, i in found]
    for (_, i), (_, j), a, b in zip(found, found[1:], joints, joints[1:]):
        if a[1] != b[0]:
            sys.exit(f"film_way: track {i} does not lead into track {j}")
    # Along the sections themselves, so that a run over them has the same metres.
    out = [[found[0][1], found[0][0]]]
    for _, i in found[1:]:
        out.append([i, out[-1][1] + net.section(out[-1][0])["s"][-1]])
    return out


def platforms(net, way):
    """Every platform beside the way: [name, from, to], in order."""
    beside, on = {}, {abs(i): (i, begins, begins + net.section(i)["s"][-1]) for i, begins in way}
    for q in (q for p in net.loaded.values() for q in p.get("platforms", ())):
        for e in q["edges"]:
            if e["section"] in on:
                i, begins, end = on[e["section"]]
                a, b = (begins + e["from"], begins + e["to"]) if i > 0 else (end - e["to"], end - e["from"])
                was = beside.get(q["stop"], (a, b))
                beside[q["stop"]] = min(a, was[0]), max(b, was[1])
    return sorted(([net.names[k], a, b] for k, (a, b) in beside.items()), key=lambda v: v[1])


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("route"); ap.add_argument("--lineup", type=Path, help="what film_lineup.py align wrote")
    a = ap.parse_args()
    out, route, net = ROOT / "network/films.json", ROOT / "routes" / a.route, Network(ROOT / "network")
    films = {f["route"]: f for f in json.loads(out.read_text())["films"]} if out.exists() else {}
    track = json.loads((route / "track.json").read_text())
    plan = np.array(track["path"]).reshape(-1, 2)
    path = on_grid(plan, track["origin"])
    way = follow(net, path)

    if a.lineup:
        t, m = np.loadtxt(a.lineup, delimiter=",", skiprows=1).T
        m = np.interp(m, lengths(plan), lengths(path))      # the two scales differ by 0.06%
        beside, marks = platforms(net, way), []
        for p in yaml.safe_load((route / "track.yaml").read_text())["platforms"]:
            here = next((b for b in beside if plain(p["station"]) in plain(b[0])), None)
            if not here:
                print(f"{p['station']}: no platform beside the track in the network, left out")
                continue
            marks.append((here[0], [(x, edge - AHEAD) for x, edge in zip(p["t"], here[1:]) if x is not None]))
        middle = [np.mean([x for x, _ in e]) for _, e in marks]
        moved = m + np.interp(t, middle, [np.mean([edge - np.interp(x, t, m) for x, edge in e]) for _, e in marks])
        print("platform edges, m from where the network has them: the line-up, and as kept")
        for name, e in marks:
            print(f"  {name:24s}" + "".join(f"{np.interp(x, t, m) - edge:+8.0f}{np.interp(x, t, moved) - edge:+6.0f}" for x, edge in e))
        at = np.r_[t[0], np.arange(EVERY, t[-1], EVERY), t[-1]]
        places = [[round(float(x), 1), round(float(y), 1)] for x, y in zip(at, np.maximum.accumulate(np.interp(at, t, moved)))]
    else:
        places = films[a.route]["at"]
    films[a.route] = {"route": a.route, "sections": [[i, round(float(b), 1)] for i, b in way], "at": places}
    out.write_text(json.dumps({"films": [films[k] for k in sorted(films)]}, separators=(",", ":")) + "\n")
    print(f"{len(way)} sections, {places[-1][1] - places[0][1]:.0f} m in {places[-1][0] - places[0][0]:.0f} s: wrote {out.relative_to(ROOT)}, {out.stat().st_size / 1000:.0f} kB")


if __name__ == "__main__":
    main()
