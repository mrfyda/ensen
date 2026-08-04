#!/usr/bin/env python3
"""route_align.py — put both Lisbon recordings on one distance axis, so their turnout detections
can corroborate each other without going near ensen#12's label set.

Campolide->Alverca and Alcantara->Castanheira cover the same track (Linha de
Cintura then Linha do Norte, same direction); Alcantara's package says it
supersets the Campolide one. Their station km tables agree exactly once
Campolide's 1.4 km offset in Alcantara's frame is removed, so "km from
Campolide" is a common axis.

t -> km is built per recording by INTEGRATING ITS OWN SPEED and then
rubber-sheeting each inter-station leg to that leg's known km length. The
rubber-sheet is the point: Campolide's telemetry is far-field VO with a
documented +8..+26% shape over-read on the curvy Cintura segments (its
meta.json says so), which would accumulate badly over 24 km. Anchoring at every
shared station bounds the error to within one leg instead.

Alcantara stops everywhere, so its anchor is `arr` — the train is stationary
from arr to dep, so any time in that window is the same km. Campolide runs
non-stop, so its anchor is the platform-pass time `t`.

WHAT IT IS FOR. Two independent recordings of the same track give a corroboration
signal that does not depend on anyone's hand labels — which matters while
ensen#12's labelled set is under repair (ensen#17). Detections that co-locate
across two different runs, cameras and days are unlikely to be a shared artefact.

WHAT IT CANNOT DO. Campolide->Alverca runs NON-STOP and Alcantara->Castanheira
makes 16 stops, and the Linha do Norte is four-track over the outer suburban
stretch. A stopping service and a non-stop service are then on different track
PAIRS, with different pointwork, and the comparison is meaningless there however
good the alignment is. Measured: they agree tightly through the Campolide/Sete
Rios throats and at Alverca, where everything funnels onto shared tracks, and
disagree over km 12.5-22.5 — where Alcantara's own scores show almost no
intrusions at all (median 0.030, 3% of frames over 0.15), i.e. its track really
is plainer there rather than its detector missing anything.

So read a match as evidence and a non-match as "check whether these two trains
were even on the same rails" before reading it as a detector error.
"""
import json, sys
import numpy as np

def campolide_speed():
    # The Route's own generated series. It used to be scraped out of a
    # telemetry-route.js at the repo root with a regex — that file was folded into
    # routes/campolide-alverca/ when the content became data (ensen#9 D3), so this
    # read was broken until it was pointed here.
    kf = json.load(open("routes/campolide-alverca/telemetry.json"))["keyframes"]
    return np.array([k["t"] for k in kf], float), np.array([k["v"] for k in kf], float)

def alcantara_speed():
    t, v = [], []
    for line in open("routes/alcantara-castanheira/speed-ocr.csv").readlines()[1:]:
        f = line.rstrip("\n").split(",")
        if len(f) < 2 or not f[1]:
            continue
        t.append(float(f[0])); v.append(float(f[1]))
    return np.array(t), np.array(v)

def cumdist(t, v, grid):
    """Cumulative metres on `grid`, from km/h samples."""
    vi = np.interp(grid, t, v, left=0.0, right=0.0) / 3.6
    d = np.concatenate([[0.0], np.cumsum(np.diff(grid) * (vi[:-1] + vi[1:]) / 2)])
    return d

def make_map(t, v, anchors, dur):
    """t -> km-from-Campolide, integrated then rubber-sheeted leg by leg.

    anchors: [(time, km_from_campolide)] in increasing time.
    """
    grid = np.arange(0.0, dur + 0.5, 0.5)
    d = cumdist(t, v, grid)
    at = np.array([a[0] for a in anchors], float)
    ak = np.array([a[1] for a in anchors], float)
    ad = np.interp(at, grid, d)                 # integrated metres at each anchor
    out = np.empty_like(d)
    for i in range(len(anchors) - 1):
        m = (grid >= at[i]) & (grid <= at[i + 1])
        span = ad[i + 1] - ad[i]
        frac = (d[m] - ad[i]) / span if span > 1 else 0.0
        out[m] = ak[i] + frac * (ak[i + 1] - ak[i])
    m = grid < at[0]
    out[m] = ak[0] + (d[m] - ad[0]) / 1000.0
    m = grid > at[-1]
    out[m] = ak[-1] + (d[m] - ad[-1]) / 1000.0
    return lambda ts: np.interp(ts, grid, out)

STATIONS = ["Campolide", "Sete Rios", "Entrecampos", "Roma-Areeiro",
            "Braço de Prata", "Oriente", "Sacavém", "Póvoa", "Alverca"]

def anchors_for(rid, key):
    m = json.load(open(f"routes/{rid}/meta.json"))
    off = 1.4 if rid == "alcantara-castanheira" else 0.0
    out = []
    for s in m["stations"]:
        if s["name"] in STATIONS and s.get(key) is not None:
            out.append((float(s[key]), float(s["km"]) - off))
    return sorted(out)

def load_cands(path):
    return [(float(l.split("\t")[0]), float(l.split("\t")[1]))
            for l in open(path) if l[0] not in "#t"]

if __name__ == "__main__":
    camp_c, alc_c = sys.argv[1], sys.argv[2]
    tol = float(sys.argv[3]) if len(sys.argv) > 3 else 0.150   # km

    ca = anchors_for("campolide-alverca", "t")
    aa = anchors_for("alcantara-castanheira", "arr")
    print(f"anchors: Campolide {len(ca)}, Alcantara {len(aa)}")
    cmap = make_map(*campolide_speed(), ca, 1450.0)
    amap = make_map(*alcantara_speed(), aa, 3262.0)

    print("\nsanity — each anchor should land on its own km:")
    for (t, k) in ca:
        print(f"   Campolide  t={t:7.1f} km_true={k:6.2f} km_mapped={cmap(t):6.2f}")
    for (t, k) in aa:
        print(f"   Alcantara  t={t:7.1f} km_true={k:6.2f} km_mapped={amap(t):6.2f}")

    C = [(t, s, float(cmap(t))) for t, s in load_cands(camp_c)]
    A = [(t, s, float(amap(t))) for t, s in load_cands(alc_c)]
    A_in = [a for a in A if -0.2 <= a[2] <= 24.6]
    print(f"\nCampolide candidates: {len(C)}")
    print(f"Alcantara candidates: {len(A)} total, {len(A_in)} inside the shared "
          f"0..24.4 km window")

    # Alignment error grows with distance from the nearest anchor, because the
    # rubber-sheet pins the anchors exactly and Campolide's per-leg scale is off
    # by up to 21% in between. So report each match's distance to its nearest
    # station too: near an anchor a small gap means something, mid-leg it does not.
    skm = {n: k for n, k in
           [(s["name"], float(s["km"])) for s in
            json.load(open("routes/campolide-alverca/meta.json"))["stations"]]}
    def near_station(k):
        n, d = min(((n, k - v) for n, v in skm.items()), key=lambda x: abs(x[1]))
        return n, d

    print(f"\nnearest Alcantara detection to each Campolide detection "
          f"(tolerance {tol*1000:.0f} m):")
    print(f"{'camp_t':>8} {'score':>6} {'km':>6} | {'alc_t':>8} {'km':>6} | "
          f"{'gap':>7} {'match':>5} | nearest station")
    gaps, near = [], []
    for t, s, k in C:
        if not A_in:
            break
        j = int(np.argmin([abs(a[2] - k) for a in A_in]))
        at, asc, ak = A_in[j]
        d = ak - k
        n, off = near_station(k)
        gaps.append(abs(d)); near.append(abs(off))
        print(f"{t:8.2f} {s:6.3f} {k:6.2f} | {at:8.2f} {ak:6.2f} | "
              f"{d*1000:+7.0f}m {'YES' if abs(d) <= tol else 'no':>5} | "
              f"{n} {off*1000:+.0f}m")
    gaps, near = np.array(gaps), np.array(near)
    print(f"\nmatched within {tol*1000:.0f} m: {(gaps<=tol).sum()}/{len(gaps)} "
          f"= {(gaps<=tol).mean():.0%}")
    print(f"gap distribution: median={np.median(gaps)*1000:.0f}m "
          f"p25={np.percentile(gaps,25)*1000:.0f}m "
          f"p75={np.percentile(gaps,75)*1000:.0f}m max={gaps.max()*1000:.0f}m")
    for lim in (0.3, 0.6):
        m = near <= lim
        if m.sum():
            print(f"  of the {m.sum()} within {lim*1000:.0f} m of a station "
                  f"(high-confidence alignment): median gap "
                  f"{np.median(gaps[m])*1000:.0f}m, matched "
                  f"{(gaps[m]<=tol).sum()}/{m.sum()}")
    m = near > 0.6
    if m.sum():
        print(f"  of the {m.sum()} mid-leg (alignment weakest): median gap "
              f"{np.median(gaps[m])*1000:.0f}m, matched "
              f"{(gaps[m]<=tol).sum()}/{m.sum()}")

    # A null model: are the gaps smaller than chance? Shuffle the Alcantara
    # positions uniformly over the shared window and re-measure.
    rng = np.random.default_rng(7)
    null = []
    for _ in range(2000):
        fake = rng.uniform(-0.2, 24.6, len(A_in))
        g = [min(abs(fake - k)) for (_, _, k) in C]
        null.append(np.median(g))
    print(f"\nnull model (Alcantara positions shuffled uniformly, 2000 draws):")
    print(f"  median nearest-gap observed = {np.median(gaps)*1000:.0f} m")
    print(f"  median nearest-gap by chance = {np.median(null)*1000:.0f} m "
          f"(5th pct {np.percentile(null,5)*1000:.0f} m)")
    print(f"  p(chance <= observed) = {(np.array(null)<=np.median(gaps)).mean():.4f}")
