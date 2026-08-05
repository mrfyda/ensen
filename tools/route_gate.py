#!/usr/bin/env python3
"""Post-ingest acceptance gate over a Route package (docs/ingestion-acceptance.md).

Runs the automatable gates A1-A5 against routes/<id>/ and prints a verdict:
  A1 package integrity   (telemetry span vs re-encode, sampling gaps)
  A2 distance-freeze sweep (ensen#10; distance-trace sources only)
  A3 stop-table / dwell agreement
  A4 per-leg scale vs station chainage (ensen#5)
  A5 physics envelope (sustained accel, unit ceiling)

Schema validity (part of A1 in the spec) is delegated to `pnpm schema:check`,
which already owns the strictly-increasing-t invariant. A6 (turnout
observability) needs the media and a tuned band — it runs at ingest, not here.

stdlib only, no venv needed. The A2 confirm stage shells out to ffmpeg +
tesseract when --confirm is given and the package carries its Recording.

  tools/route_gate.py routes/st-moritz-tirano
  tools/route_gate.py routes/st-moritz-tirano --confirm --speed-crop X,Y,W,H
"""

import argparse, csv, json, math, re, subprocess, sys, tempfile
from pathlib import Path

# A2: a constant-distance run is flagged when it outlives FREEZE_MULT x the
# expected 0.1 km tick interval at the speed implied by the trace around it.
# 2.5 catches the 33 s Brusio freeze (expected tick 12 s at 30 km/h) while a
# clean steady tick (~1x) keeps a wide margin. Floor of 10 s ignores tick noise.
FREEZE_MULT = 2.5
FREEZE_MIN_S = 10.0
FREEZE_SIDE_WINDOW_S = 30.0
DIST_RESOLUTION_KM = 0.1

DWELL_V_KMH = 2.0        # A3: below this is "at rest"
DWELL_MIN_S = 2.0        # A3: brief halts are 3-4 samples at 1 Hz (Bernina's request stops)
DWELL_EXPLAIN_S = 8.0    # A3: dwells this long must be a stop or carry a note
DWELL_MATCH_SLACK_S = 10.0

# A2 confirm: the burnt-in numerals sit on changing scenery, so one binary
# threshold cannot work everywhere — sweep and take the first legible read.
OCR_THRESHOLDS = (190, 225, 160)

LEG_MEDIAN_PCT = 3.0     # A4
LEG_WORST_PCT = 10.0     # A4

ACCEL_LIMIT_MS2 = 1.3    # A5: sustained over 3 s
ACCEL_WINDOW_S = 3.0
CEILING_TOL = 1.05       # A5: v may exceed the unit ceiling by 5% (GPS jitter)
FLAGGED_FRAC = 0.005     # A5: >0.5% of samples in violation fails


def read_yaml_scalars(path):
    """Flat `key: value` scalars only — enough for id/unit/fps/frameCount.
    Plus the one nested thing this gate needs: ocr.speedCrop."""
    out = {}
    if not path.exists():
        return out
    text = path.read_text()
    for line in text.splitlines():
        m = re.match(r"^([A-Za-z_][A-Za-z0-9_]*):\s*([^#]\S*)\s*(#.*)?$", line)
        if m:
            out[m.group(1)] = m.group(2).strip()
    m = re.search(r"^\s+speedCrop:\s*\[([\d,\s]+)\]", text, re.M)
    if m:
        out["speedCrop"] = tuple(int(v) for v in m.group(1).split(","))
    return out


def load_package(route_dir):
    pkg = {"dir": route_dir}
    pkg["meta"] = json.loads((route_dir / "meta.json").read_text())
    pkg["telemetry"] = json.loads((route_dir / "telemetry.json").read_text())
    pkg["route"] = read_yaml_scalars(route_dir / "route.yaml")
    src = pkg["telemetry"].get("source", {})
    pkg["csv"] = None
    if src.get("csv"):
        csv_path = route_dir / src["csv"]
        if csv_path.exists():
            with open(csv_path) as f:
                pkg["csv"] = list(csv.DictReader(f))
    return pkg


class Gate:
    def __init__(self, name, title):
        self.name, self.title = name, title
        self.verdict, self.lines = "PASS", []

    def fail(self, msg):
        self.verdict = "FAIL"
        self.lines.append(msg)

    def scope(self, msg):
        if self.verdict == "PASS":
            self.verdict = "SCOPE"
        self.lines.append(msg)

    def skip(self, msg):
        self.verdict = "SKIP"
        self.lines.append(msg)

    def note(self, msg):
        self.lines.append(msg)


# ── A1 package integrity ────────────────────────────────────────────────────

def gate_a1(pkg):
    g = Gate("A1", "package integrity")
    kf = pkg["telemetry"]["keyframes"]
    fps = float(pkg["route"].get("fps", 0) or 0)
    frames = float(pkg["route"].get("frameCount", 0) or 0)
    if fps and frames:
        dur = frames / fps
        span = kf[-1]["t"] - kf[0]["t"]
        if abs(dur - span) > 0.01 * dur:
            g.fail(f"telemetry spans {span:.1f} s but the re-encode is "
                   f"{dur:.1f} s ({frames:.0f} frames @ {fps} fps) — the tail flat-extrapolates")
        else:
            g.note(f"span {span:.1f} s vs re-encode {dur:.1f} s — covered")
    else:
        g.fail("route.yaml carries no fps/frameCount — span unverifiable")
    gaps = [(a["t"], b["t"]) for a, b in zip(kf, kf[1:]) if b["t"] - a["t"] > 2.0]
    if gaps:
        worst = max(b - a for a, b in gaps)
        g.fail(f"{len(gaps)} sampling gap(s) > 2 s (worst {worst:.1f} s, first at t={gaps[0][0]:.0f})")
    else:
        g.note(f"{len(kf)} keyframes, no gap > 2 s")
    g.note("schema validity: delegated to `pnpm schema:check` (strictly-increasing t lives there)")
    return g


# ── A2 distance-freeze sweep (ensen#10) ─────────────────────────────────────

def dist_rows(pkg):
    rows = []
    for r in pkg["csv"] or []:
        if r.get("dist_km", "") not in ("", None):
            rows.append((float(r["t_s"]), float(r["dist_km"])))
    return rows


def implied_speed_kmh(rows, i_lo, i_hi):
    """Distance slope (km/h) just outside a [i_lo, i_hi] run, from the trace
    itself — v_kmh is downstream of the freeze and reads a fake decel."""
    t0, d0 = rows[i_lo]
    t1, d1 = rows[i_hi]
    sides = []
    j = i_lo
    while j > 0 and t0 - rows[j][0] < FREEZE_SIDE_WINDOW_S:
        j -= 1
    if t0 - rows[j][0] >= 5:
        sides.append((d0 - rows[j][1]) / (t0 - rows[j][0]) * 3600)
    k = i_hi
    while k < len(rows) - 1 and rows[k][0] - t1 < FREEZE_SIDE_WINDOW_S:
        k += 1
    if rows[k][0] - t1 >= 5:
        sides.append((rows[k][1] - d1) / (rows[k][0] - t1) * 3600)
    return max(sides) if sides else 0.0


def gate_a2(pkg, confirm=False, speed_crop=None):
    g = Gate("A2", "distance-freeze sweep (ensen#10)")
    rows = dist_rows(pkg)
    if not rows:
        g.skip("no distance trace in this package (speed-mode OCR or CV telemetry) — n/a")
        return g
    runs, i = [], 0
    while i < len(rows):
        j = i
        while j + 1 < len(rows) and rows[j + 1][1] == rows[i][1]:
            j += 1
        if j > i:
            runs.append((i, j))
        i = j + 1
    stops = []
    for s in pkg["meta"].get("stations", []):
        if not s.get("stop"):
            continue
        lo = s.get("arr") if s.get("arr") is not None else s.get("dep")
        hi = s.get("dep") if s.get("dep") is not None else s.get("arr")
        if lo is not None:
            stops.append((lo, hi, s["name"]))
    flagged = []
    for i_lo, i_hi in runs:
        t0, t1 = rows[i_lo][0], rows[i_hi][0]
        dur = t1 - t0
        if dur < FREEZE_MIN_S:
            continue
        v_imp = implied_speed_kmh(rows, i_lo, i_hi)
        if v_imp < 3.0:
            continue  # surrounded by stillness: part of a dwell, not a freeze
        tick = DIST_RESOLUTION_KM / v_imp * 3600
        if dur > max(FREEZE_MULT * tick, FREEZE_MIN_S):
            near = [n for lo, hi, n in stops if t0 - 15 <= hi and lo <= t1 + 15]
            flagged.append({"t0": t0, "t1": t1, "dur": dur, "dist_km": rows[i_lo][1],
                            "v_implied": v_imp, "stop_overlap": near})
    if not flagged:
        g.note(f"{len(runs)} constant-distance runs, none outlives {FREEZE_MULT}x its expected tick")
        return g
    media = pkg["dir"] / "recording.mp4"
    can_confirm = confirm and media.exists() and speed_crop
    unconfirmed_stop, unconfirmed_open = [], []
    for f in flagged:
        label = (f"t {f['t0']:.0f}-{f['t1']:.0f} ({f['dur']:.0f} s) at km {f['dist_km']}, "
                 f"implied {f['v_implied']:.0f} km/h")
        if f["stop_overlap"]:
            label += f" [stop table: {', '.join(f['stop_overlap'])}]"
        if can_confirm:
            v_src = confirm_source_speed(media, f, speed_crop)
            if v_src is None:
                g.fail(f"UNCONFIRMED (in-frame readout unreadable at 3 samples): {label}")
            elif v_src > 5:
                g.fail(f"CONFIRMED FREEZE — source reads {v_src:.0f} km/h while our distance is frozen: {label}")
            elif f["stop_overlap"]:
                g.note(f"cleared, real stop (source at rest): {label}")
            else:
                g.scope(f"cleared as at-rest, but absent from the stop table — see A3: {label}")
        elif f["stop_overlap"]:
            unconfirmed_stop.append(label)
        else:
            unconfirmed_open.append(label)
    if unconfirmed_open:
        g.fail(f"{len(unconfirmed_open)} open-line constant-distance run(s) — prime freeze suspects, "
               "run --confirm with the speed crop:")
        for l in unconfirmed_open:
            g.note("  ! " + l)
    if unconfirmed_stop:
        g.fail(f"{len(unconfirmed_stop)} run(s) overlap the stop table — a dwell and a freeze are "
               "indistinguishable at 0.1 km tick resolution without the in-frame readout, run --confirm:")
        for l in unconfirmed_stop:
            g.note("    " + l)
    return g


def confirm_source_speed(media, run, crop):
    """OCR the source's own burnt-in speed readout inside a flagged run.
    Returns the median read across 3 sampled frames, or None if nothing
    legible came back. Per frame, sweeps OCR_THRESHOLDS — the numerals sit
    on scenery, so the workable binarisation varies frame to frame."""
    x, y, w, h = crop
    reads = []
    for frac in (0.25, 0.5, 0.75):
        t = run["t0"] + frac * (run["t1"] - run["t0"])
        for thr in OCR_THRESHOLDS:
            with tempfile.NamedTemporaryFile(suffix=".png", delete=False) as tmp:
                png = tmp.name
            r = subprocess.run(
                ["ffmpeg", "-y", "-v", "error", "-ss", f"{t:.2f}", "-i", str(media),
                 "-frames:v", "1",
                 "-vf", f"crop={w}:{h}:{x}:{y},scale=iw*4:ih*4,format=gray,"
                        f"lutyuv=y='if(gt(val,{thr}),0,255)'",
                 png], capture_output=True)
            if r.returncode != 0:
                continue
            o = subprocess.run(
                ["tesseract", png, "stdout", "--psm", "7",
                 "-c", "tessedit_char_whitelist=0123456789"],
                capture_output=True, text=True)
            m = re.fullmatch(r"\d{1,3}", (o.stdout or "").strip())
            if m:
                reads.append(float(m.group(0)))
                break
    if not reads:
        return None
    reads.sort()
    return reads[len(reads) // 2]


# ── A3 stop-table / dwell agreement ─────────────────────────────────────────

def dwells(kf):
    out, i = [], 0
    while i < len(kf):
        if kf[i]["v"] < DWELL_V_KMH:
            j = i
            while j + 1 < len(kf) and kf[j + 1]["v"] < DWELL_V_KMH:
                j += 1
            if kf[j]["t"] - kf[i]["t"] >= DWELL_MIN_S:
                out.append((kf[i]["t"], kf[j]["t"]))
            i = j + 1
        else:
            i += 1
    return out

def gate_a3(pkg):
    g = Gate("A3", "stop-table / dwell agreement")
    kf = pkg["telemetry"]["keyframes"]
    t_end = kf[-1]["t"]
    dw = dwells(kf)
    stations = pkg["meta"].get("stations", [])
    stop_rows = [s for s in stations if s.get("stop")]
    if not stop_rows:
        g.skip("no stop:true stations (non-stop Service) — dwell check only")
    matched = set()
    for s in stop_rows:
        arr = s.get("arr")
        dep = s.get("dep")
        lo = (arr if arr is not None else dep)
        hi = (dep if dep is not None else arr)
        if lo is None:
            g.fail(f"stop '{s['name']}' has neither arr nor dep")
            continue
        hit = [d for d in dw if d[0] - DWELL_MATCH_SLACK_S <= hi and lo <= d[1] + DWELL_MATCH_SLACK_S]
        if hit:
            matched.update(hit)
        elif hi >= t_end - DWELL_MATCH_SLACK_S:
            # the Recording is cut at (or just after) arrival — the stop can
            # never dwell in-telemetry, but it also can't be scored past the cut
            v_cut = kf[-1]["v"]
            g.scope(f"stop '{s['name']}' arrives at the cut (final sample v={v_cut:g} km/h) — "
                    "not scorable beyond the footage, record in meta")
        else:
            g.fail(f"stop '{s['name']}' (arr {arr}, dep {dep}) has no telemetry dwell within ±{DWELL_MATCH_SLACK_S:.0f} s")
    for d in dw:
        if d in matched or d[1] - d[0] < DWELL_EXPLAIN_S:
            continue
        g.fail(f"unexplained dwell t {d[0]:.0f}-{d[1]:.0f} ({d[1]-d[0]:.0f} s) — not in the stop table, no note")
    g.note(f"{len(dw)} dwells (v<{DWELL_V_KMH:g} for ≥{DWELL_MIN_S:g} s), {len(stop_rows)} stop stations")
    return g


# ── A4 per-leg scale (ensen#5) ──────────────────────────────────────────────

def integrate_km(kf, t0, t1):
    """Trapezoid over the piecewise-linear speed series, km covered in [t0,t1]."""
    def v_at(t):
        for a, b in zip(kf, kf[1:]):
            if a["t"] <= t <= b["t"]:
                if b["t"] == a["t"]:
                    return a["v"]
                f = (t - a["t"]) / (b["t"] - a["t"])
                return a["v"] + f * (b["v"] - a["v"])
        return kf[0]["v"] if t < kf[0]["t"] else kf[-1]["v"]
    pts = [(t0, v_at(t0))] + [(k["t"], k["v"]) for k in kf if t0 < k["t"] < t1] + [(t1, v_at(t1))]
    return sum((b[0] - a[0]) * (a[1] + b[1]) / 2 for a, b in zip(pts, pts[1:])) / 3600

def bridged_fraction(pkg, t0, t1):
    """Fraction of OCR rows inside [t0, t1] whose flag is not 'ok' — a leg
    over a declared dropout (interp/miss/reject) is approximate by construction."""
    if not pkg["csv"] or "flag" not in (pkg["csv"][0] or {}):
        return 0.0
    from_row = int(pkg["telemetry"].get("source", {}).get("fromRow", 0) or 0)
    rows = [r for r in pkg["csv"]
            if t0 <= float(r["t_s"]) - from_row <= t1]
    if not rows:
        return 0.0
    return sum(1 for r in rows if r.get("flag") != "ok") / len(rows)


def gate_a4(pkg):
    g = Gate("A4", "per-leg scale vs chainage (ensen#5)")
    kf = pkg["telemetry"]["keyframes"]
    sts = []
    for s in pkg["meta"].get("stations", []):
        t_out = s.get("dep") if s.get("dep") is not None else s.get("t")
        t_in = s.get("arr") if s.get("arr") is not None else s.get("t")
        if s.get("km") is not None and (t_out is not None or t_in is not None):
            sts.append((s["name"], s["km"], t_out, t_in))
    if len(sts) < 2:
        g.skip("fewer than two stations carry both chainage and a time — n/a")
        return g
    errs, bridged = [], []
    for (na, ka, ta_out, _), (nb, kb, _, tb_in) in zip(sts, sts[1:]):
        if ta_out is None or tb_in is None or tb_in <= ta_out:
            g.note(f"{na}→{nb}: no usable time pair — skipped")
            continue
        dk = kb - ka
        if dk <= 0:
            g.note(f"{na}→{nb}: chainage resets ({ka}→{kb}) — exempt")
            continue
        got = integrate_km(kf, ta_out, tb_in)
        err = (got - dk) / dk * 100
        line = f"{na}→{nb}: telemetry {got:.2f} km vs chainage {dk:.2f} km ({err:+.1f}%)"
        frac = bridged_fraction(pkg, ta_out, tb_in)
        if frac > 0.2:
            bridged.append(f"{line} — {frac*100:.0f}% of the leg is bridged/rejected OCR rows, "
                           "approximate by construction (informational)")
        else:
            errs.append((err, line))
    for b in bridged:
        g.note("  ~ " + b)
    if not errs:
        g.skip("no measurable legs")
        return g
    errs_only = sorted(e for e, _ in errs)
    median = errs_only[len(errs_only) // 2]
    worst = max(errs, key=lambda e: abs(e[0]))
    g.note(f"{len(errs)} measurable legs, median {median:+.1f}%, worst {worst[0]:+.1f}%")
    for e, line in errs:
        if abs(e) > LEG_WORST_PCT:
            g.note("  ! " + line)
    if abs(median) > LEG_MEDIAN_PCT or abs(worst[0]) > LEG_WORST_PCT:
        exact_scale = bool(pkg["telemetry"].get("source", {}).get("csv"))
        if exact_scale:
            g.fail(f"scale error with an exact-scale source (median {median:+.1f}%, worst {worst[0]:+.1f}%) "
                   f"— chainage or telemetry is wrong, investigate")
        else:
            g.scope(f"scale residual (median {median:+.1f}%, worst {worst[0]:+.1f}%) with approximate-scale "
                    f"telemetry (no exact trace committed) — record in meta pending ensen#5")
    return g


# ── A5 physics envelope ─────────────────────────────────────────────────────

def gate_a5(pkg, repo_root):
    g = Gate("A5", "physics envelope")
    kf = pkg["telemetry"]["keyframes"]
    viol, times = 0, []
    for a, b in zip(kf, kf[3:]):
        dt = b["t"] - a["t"]
        if 0 < dt <= ACCEL_WINDOW_S + 1:
            acc = abs(b["v"] - a["v"]) / 3.6 / dt
            if acc > ACCEL_LIMIT_MS2:
                viol += 1
                times.append(a["t"])
    episodes = []
    for t in times:
        if episodes and t - episodes[-1][1] <= 5:
            episodes[-1][1] = t
        else:
            episodes.append([t, t])
    ceiling = None
    unit = pkg["route"].get("unit")
    prof = repo_root / "trains" / (unit or "") / "profile.yaml"
    if prof.exists():
        m = re.search(r"maxSpeedKmh:\s*([\d.]+)", prof.read_text())
        if m:
            ceiling = float(m.group(1))
    over = 0
    if ceiling:
        over = sum(1 for k in kf if k["v"] > ceiling * CEILING_TOL)
        vmax = max(k["v"] for k in kf)
        g.note(f"unit {unit} ceiling {ceiling:g} km/h, series max {vmax:.0f} km/h, {over} sample(s) above ceiling+5%")
    else:
        g.note(f"no unit ceiling found (unit={unit}) — ceiling check skipped")
    total = viol + over
    g.note(f"{viol} window(s) exceed {ACCEL_LIMIT_MS2} m/s² sustained over {ACCEL_WINDOW_S:g} s"
           + (f", in {len(episodes)} episode(s): "
              + ", ".join(f"t {a:.0f}-{b:.0f}" for a, b in episodes[:8])
              + (" …" if len(episodes) > 8 else "") if episodes else ""))
    if total / max(len(kf), 1) > FLAGGED_FRAC:
        g.fail(f"{total} flagged samples is {total/len(kf)*100:.2f}% of the series (limit {FLAGGED_FRAC*100:g}%)")
    return g


# ── runner ──────────────────────────────────────────────────────────────────

def main():
    ap = argparse.ArgumentParser(description="Post-ingest acceptance gate (docs/ingestion-acceptance.md)")
    ap.add_argument("route", help="routes/<id> directory")
    ap.add_argument("--confirm", action="store_true",
                    help="A2: confirm flagged runs against the in-frame speed readout (ffmpeg+tesseract)")
    ap.add_argument("--speed-crop", help="X,Y,W,H of the source's burnt-in speed numerals, for --confirm")
    ap.add_argument("--json", action="store_true", help="machine-readable output")
    args = ap.parse_args()

    route_dir = Path(args.route)
    repo_root = route_dir.resolve().parent.parent
    pkg = load_package(route_dir)
    crop = (tuple(int(v) for v in args.speed_crop.split(","))
            if args.speed_crop else pkg["route"].get("speedCrop"))

    gates = [
        gate_a1(pkg),
        gate_a2(pkg, confirm=args.confirm, speed_crop=crop),
        gate_a3(pkg),
        gate_a4(pkg),
        gate_a5(pkg, repo_root),
    ]

    fails = [g for g in gates if g.verdict == "FAIL"]
    scoped = [g for g in gates if g.verdict == "SCOPE"]
    verdict = ("REJECT (or repair and re-gate)" if fails
               else "ACCEPT, SCOPE RECORDED" if scoped else "ACCEPT")

    if args.json:
        print(json.dumps({"route": pkg["meta"].get("id", route_dir.name), "verdict": verdict,
                          "gates": [{"gate": g.name, "title": g.title, "verdict": g.verdict,
                                     "detail": g.lines} for g in gates]}, indent=1))
    else:
        print(f"route: {pkg['meta'].get('id', route_dir.name)}")
        for g in gates:
            print(f"  {g.name} {g.verdict:5s} {g.title}")
            for line in g.lines:
                print(f"        {line}")
        print(f"verdict: {verdict}")
    sys.exit(1 if fails else 0)


if __name__ == "__main__":
    main()
