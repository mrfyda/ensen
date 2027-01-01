"""Works out the light in a cab that the game makes in code: python from_code.py <folder> <train id> [samples] [<an earlier -cab.json>]

Takes <train id>.json and .bin, which tools/cab-shapes.ts writes, and leaves beside them <train id>-cab.raw.glb and -cab.json, which
pack.py makes the game's file of, the light map as -cab.webp, and -cab.blend to look into. The shapes stay as they are: what no eye
in the Driver's seat can see is left out, and large faces are cut up as far as the light on them needs. With an earlier -cab.json its windows are kept, and so the patches of sun
as they fell; else they are looked for.
"""
import json
import math
import sys
import time
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE)]

import bpy
from mathutils import Matrix, Vector
import numpy as np

from lib import bake, daylight, sight

SIZE = 2048
FINE = 100_000                                             # places are kept to a hundredth of a millimetre
LARGE = 0.02                                               # square metres from which a mesh has its light in the picture
CUT, CUT_PRINT = 0.05, 0.04                                # how long an edge may be where the light is kept at corners (m)
UNEVEN = (0.035, 0.006)                                    # how far, by its own square root and besides, the light may be from even between two corners without a cut there
UNEVEN_IN = {"cp-9630": (0.10, 0.02)}                      # in cabs whose small parts are many, and look the same with fewer cuts
PRINTED = (0.3, 0.3, 0.3)                                  # what is printed throws back as much light as grey does
RODS = 10
AS_LIVE = 1.03                                             # how bright what the Driver has before them is, by what it is when the game lights it live
LESS_SUN = {"cp-ld-1400": 0.25, "cp-ld-1400-turned": 0.25}  # by eye: the share of the sun's light that counts in a cab all cream with windows all round, whose paint would lose its colour
LINING = 0.5                                               # square metres from which what bears a picture is a wall: it stands in the light's way, and has the light asked at its own corners
BESIDE = 0.0002                                            # walls nearer to each other than that lie in one plane (m)
OUTSIDE = 0.3                                              # the most light of the sky on what is seen through a window, such as a locomotive's own hood: with all of it that would be paler than when lit live
LIFTED = 0.0004                                            # how far before what it lies on a print looks at the light (m)


def split(P, N, UV, limit):
    """Halves the longest edge of each triangle until none is longer than that; neighbours stay corner to corner."""
    done = []
    while len(P):
        long = np.linalg.norm(P - np.roll(P, -1, 1), axis=2)
        k, small = long.argmax(1), long.max(1) <= limit
        done.append((P[small], N[small], UV[small]))
        P, N, UV, k = P[~small], N[~small], UV[~small], k[~small]
        i = np.arange(len(P))
        turned = [np.stack([V[i, k], V[i, (k + 1) % 3], V[i, (k + 2) % 3]], 1) for V in (P, N, UV)]
        middles = [(V[:, 0] + V[:, 1]) / 2 for V in turned]
        middles[1] /= np.maximum(np.linalg.norm(middles[1], axis=1, keepdims=True), 1e-9)
        P, N, UV = (np.stack([np.stack([V[:, 0], m, V[:, 2]], 1), np.stack([m, V[:, 1], V[:, 2]], 1)], 1).reshape(-1, 3, V.shape[2]) for V, m in zip(turned, middles))
    return tuple(np.concatenate(v) for v in zip(*done))


def in_ids(rows):
    """Rows of whole numbers as one number each."""
    return np.unique(rows, axis=0, return_inverse=True)[1].ravel()


def thinned(uncut, mesh, lights, uneven):
    """A mesh again, whose triangles `uncut` were cut up, with only those cuts that the lights at its corners need, being further than `uneven` from even: its new faces, and which corners they use."""
    p, n, c, _ = mesh
    own = lambda P, N, C: np.c_[np.round(P * FINE), np.round(N * 100), np.round(C * 250)].astype(np.int64)
    P, N, C = (np.concatenate(v) for v in zip(*uncut))
    levels = []
    while True:
        long = np.linalg.norm(P - np.roll(P, -1, 1), axis=2)
        k, cut = long.argmax(1), long.max(1) > CUT
        levels.append((P, N, C, cut))
        if not cut.any():
            break
        i, k = np.arange(cut.sum()), k[cut]
        turned = [np.stack([V[cut][i, k], V[cut][i, (k + 1) % 3], V[cut][i, (k + 2) % 3]], 1) for V in (P, N)]
        middles = [(V[:, 0] + V[:, 1]) / 2 for V in turned]
        middles[1] /= np.maximum(np.linalg.norm(middles[1], axis=1, keepdims=True), 1e-9)
        P, N = (np.stack([np.stack([V[:, 0], m, V[:, 2]], 1), np.stack([m, V[:, 1], V[:, 2]], 1)], 1).reshape(-1, 3, 3) for V, m in zip(turned, middles))
        C = np.repeat(C[cut], 2, 0)
    ids = in_ids(np.concatenate([own(p, n, c), *(own(P.reshape(-1, 3), N.reshape(-1, 3), np.repeat(C, 3, 0)) for P, N, C, _ in levels)]))
    corner_of = np.zeros(ids.max() + 1, int)
    corner_of[ids[:len(p)]] = np.arange(len(p))
    faces = np.split(corner_of[ids[len(p):]].reshape(-1, 3), np.cumsum([len(cut) for *_, cut in levels])[:-1])
    # Each cut by its middle, which two triangles side by side have in common; and whether the light there is other than between its ends.
    at = [f[::2, 1] for f in faces[1:]]
    middle = np.split(in_ids(np.round(p[np.concatenate(at)] * FINE).astype(np.int64)), np.cumsum([len(a) for a in at])[:-1]) if at else []
    needed = [np.any([np.abs(v[a] - (v[f[::2, 0]] + v[f[1::2, 1]]) / 2) > uneven[0] * v[a] + uneven[1] for v in lights], 0) for a, f in zip(at, faces[1:])]
    taken = np.zeros(max((m.max() for m in middle), default=0) + 1, bool)
    while True:
        before = taken.sum()
        for j in reversed(range(len(at))):
            below = np.zeros(len(levels[j + 1][3]), bool)
            if j + 1 < len(at):
                below[levels[j + 1][3]] = needed[j + 1]
            needed[j] |= taken[middle[j]] | below.reshape(-1, 2).any(1)
            taken[middle[j][needed[j]]] = True
        if taken.sum() == before:
            break
    out, there = [], np.ones(len(faces[0]), bool)
    for j, (*_, cut) in enumerate(levels):
        on = np.zeros(len(cut), bool)
        if j < len(at):
            on[cut] = needed[j]
        out.append(faces[j][there & ~on])
        there = np.repeat((there & on)[cut], 2)
    f = np.concatenate(out)
    f = f[(f[:, 0] != f[:, 1]) & (f[:, 1] != f[:, 2]) & (f[:, 0] != f[:, 2])]
    used, f = np.unique(f, return_inverse=True)
    return (p[used], n[used], c[used], f.reshape(-1, 3)), used


def split_in_order(P, N, UV, limit):
    """The same with each triangle's pieces where it was, for what is found again by its number."""
    parts = [split(P[i:i + 1], N[i:i + 1], UV[i:i + 1], limit) for i in range(len(P))]
    return tuple(np.concatenate(v) for v in zip(*parts))


def within(line, at):
    """Which of these places on a picture an outline goes round."""
    a, b = np.array(line), np.roll(line, -1, 0)
    x, y = at[..., 0, None], at[..., 1, None]
    with np.errstate(divide="ignore", invalid="ignore"):
        cross = ((a[:, 1] > y) != (b[:, 1] > y)) & (x < a[:, 0] + (b[:, 0] - a[:, 0]) * (y - a[:, 1]) / (b[:, 1] - a[:, 1]))
    return cross.sum(-1) % 2 == 1


def cut_out(P, N, UV, holes, fine):
    """What is left of a surface whose picture has holes: their edges are as good as `fine` (m), for a frame lies over them."""
    for line in holes:
        done = []
        while len(P):
            inside = within(line, UV).sum(1)
            # A large triangle may have a hole between its corners.
            small = np.linalg.norm(P - np.roll(P, -1, 1), axis=2).max(1)
            ready = (small < fine) | (small < 0.03) & (inside % 3 == 0)
            keep = ready & ~within(line, UV.mean(1))
            done.append((P[keep], N[keep], UV[keep]))
            rest = ~ready
            if not rest.any():
                break
            P, N, UV = split(P[rest], N[rest], UV[rest], max(fine * 0.99, small[rest].max() / 2))
        P, N, UV = (np.concatenate(v) for v in zip(*done))
    return P, N, UV


class Frame:
    def __init__(self, twelve):
        rows = np.array(twelve).reshape(4, 3)
        self.axes, self.at, self.twelve = rows[:3], rows[3], [round(float(v), 6) for v in twelve]

    def move(self, p):
        return p @ self.axes + self.at


def seen(P, two, eyes, tree, first):
    """Which triangles an eye can see from before, and which from behind, being sheets with two sides: some are both, for a Driver who bends over sees more than one who sits. `first` is the number of the first of them in `tree`."""
    out = np.cross(P[:, 1] - P[:, 0], P[:, 2] - P[:, 0])
    fronts = np.array([np.einsum("ij,ij->i", e - P[:, 0], out) > 0 for e in eyes])
    before, behind = fronts.any(0), np.zeros(len(P), bool)
    if two:
        for i in np.flatnonzero(~fronts.all(0)):
            # On a long one more places, for all but a corner of it may be hidden.
            rows = int(np.clip(np.linalg.norm(P[i] - np.roll(P[i], -1, 0), axis=1).max() / 0.02, 1, 30))
            spots = [P[i].T @ np.array((a + 0.1, b + 0.1, rows - a - b + 0.1)) / (rows + 0.3) for a in range(rows + 1) for b in range(rows + 1 - a)] + [P[i].mean(0)]
            for e in (e for e, front in zip(eyes, fronts[:, i]) if not front):
                for spot in spots:
                    way = Vector(spot - e)
                    hit = tree.ray_cast(Vector(e), way.normalized(), way.length + 1e-3)
                    if hit[2] == first + i or (not before[i] and hit[3] is not None and hit[3] > way.length - 1e-4):
                        behind[i] = True
                        break
                if behind[i]:
                    break
    return before, behind


def looks(P, N, seed):
    """Places all over a print: how much light falls on it is asked there, for its corners may lie under a frame."""
    rng, area = np.random.default_rng(seed), np.linalg.norm(np.cross(P[:, 1] - P[:, 0], P[:, 2] - P[:, 0]), axis=1)
    n = int(np.clip(area.sum() / 2 / 0.015 ** 2, 16, 80))
    t, w = rng.choice(len(P), n, p=area / area.sum()), rng.dirichlet((1, 1, 1), n)
    at, out = np.einsum("ij,ijk->ik", w, P[t]), np.einsum("ij,ijk->ik", w, N[t])
    return specks(at, out / np.linalg.norm(out, axis=1, keepdims=True))


def part_from_others(large):
    """Lifts the smaller of two walls that lie in one plane, one over the other: each would keep the light from the other, by chance here and there."""
    if not large:
        return
    owner, tree = np.repeat(np.arange(len(large)), [len(p["P"]) for p in large]), sight.tree_of(np.concatenate([p["P"] for p in large]))
    whole = [np.linalg.norm(np.cross(p["P"][:, 1] - p["P"][:, 0], p["P"][:, 2] - p["P"][:, 0]), axis=1) / 2 for p in large]
    lifted = set()
    for i, p in enumerate(large):
        over = {}
        for at, n, area in zip(p["P"].mean(1), p["N"].mean(1), whole[i]):
            if at @ n > 0:
                continue
            hit, facing, j, _ = tree.ray_cast(Vector(at + 1.5 * BESIDE * n), Vector(-n), 3 * BESIDE)
            while hit is not None:
                if owner[j] != i and np.dot(facing, n) > 0.999:
                    over[owner[j]] = over.get(owner[j], 0) + area
                hit, facing, j, _ = tree.ray_cast(hit - Vector(n) * 1e-5, Vector(-n), 3 * BESIDE)
        for j, area in over.items():
            less = min(i, j, key=lambda k: whole[k].sum())
            if area > 0.004 and less not in lifted:
                lifted.add(less)
    for i in lifted:
        print(f"  {large[i]['node']} lies in one plane with another, and is lifted")
        large[i]["P"] = large[i]["P"] + BESIDE * large[i]["N"]


def specks(at, out):
    """Tiny triangles a little before these places."""
    side = np.cross(out, np.where(np.abs(out[:, 1:2]) < 0.9, (0, 1, 0), (1, 0, 0)))
    side = 2e-4 * side / np.linalg.norm(side, axis=1, keepdims=True)
    up = np.cross(out, side)
    return np.stack([at - side - up / 2, at + side - up / 2, at + up], 1) + LIFTED * out[:, None], np.repeat(out[:, None], 3, 1)


def spread(light, open_, P, N, at):
    """What falls on a print, asked at P, at its corners `at`: as it changes evenly across a flat one, for on something white the grain of a few places would be seen as clouds."""
    p, light = P[open_], light[open_]
    if len(p) > 8 and np.ptp(N[open_], axis=0).max() < 0.05:
        middle = p.mean(0)
        _, _, axes = np.linalg.svd(p - middle, full_matrices=False)
        size = max(np.abs(p - middle).max(), 1e-6)
        terms = lambda q: (lambda u, v: np.stack([np.ones_like(u), u, v, u * u, u * v, v * v], 1))(*((q - middle) @ axes[:2].T / size).T)
        return np.clip(terms(at) @ np.linalg.lstsq(terms(p), light, rcond=None)[0], light.min(), light.max())
    near = 1 / (np.linalg.norm(at[:, None] - p[None], axis=2) ** 2 + 1e-5)
    return near @ light / near.sum(1)


def covered(P, N, tree):
    """Which corners lie right under something, such as those of a display under its frame: they are not seen, but the light at them would darken the face between them."""
    return np.array([tree.ray_cast(Vector(p + 3e-4 * n), Vector(n), 0.015)[0] is not None for p, n in zip(P, N)])


def evened(light, faces):
    """The light at a surface's corners without the grain of the bake: each as it and its neighbours are on average, a few times."""
    pairs = np.concatenate([faces[:, [a, b]] for a in range(3) for b in range(3) if a != b])
    count = 1 + np.bincount(pairs[:, 0], minlength=len(light))
    for _ in range(4):
        light = (light + np.bincount(pairs[:, 0], light[pairs[:, 1]], len(light))) / count
    return light


def from_beside(light, under, faces):
    """The light at those corners as it is at the nearest ones that are open."""
    out, known, pairs = light.copy(), ~under, np.concatenate([faces[:, [a, b]] for a in range(3) for b in range(3) if a != b])
    for _ in range(4):
        use = pairs[known[pairs[:, 1]] & ~known[pairs[:, 0]]]
        much, count = np.bincount(use[:, 0], out[use[:, 1]], len(out)), np.bincount(use[:, 0], minlength=len(out))
        new = count > 0
        out[new] = much[new] / count[new]
        known |= new
    return np.maximum(light, out)


def beyond(P, windows):
    """Which places the Driver sees through a window."""
    out = np.zeros(len(P), bool)
    for at, x, y, _ in windows:
        n = np.cross(x, y)
        with np.errstate(divide="ignore", invalid="ignore"):
            share = (at @ n) / (P @ n)
        on = P * np.where((share > 0) & (share < 0.98), share, np.nan)[:, None] - at
        out |= (np.abs(on @ x) < x @ x) & (np.abs(on @ y) < y @ y)
    return out


def as_live(meshes, lights):
    """How many times the sky's light has to be taken for a cab to be as bright as when the game lights it live, from (corners, normals, faces, sky's light, window lights') of what is before the Driver.

    By the terms of cab-view.ts for the one and those of baked-cab.ts and cab-rays.ts for the other, under a grey sky.
    """
    level, behind, whole = 0.45, [one for one in lights if one[2] >= 0.5], sum(one[3] for one in lights if one[2] < 0.5)
    seen = []
    for P, N, F, fell, beam in meshes:
        T, n = P[F], N[F].mean(1)
        n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)
        at = T.mean(1)
        far = np.linalg.norm(at, axis=1)
        shown = -np.einsum("ij,ij->i", n, at) * np.linalg.norm(np.cross(T[:, 1] - T[:, 0], T[:, 2] - T[:, 0]), axis=1) / far ** 3
        before = (shown > 0) & (np.abs(np.arctan2(at[:, 0], -at[:, 2])) < 0.8) & (np.abs(at[:, 1] / far + 0.25) < 0.55)
        direct = beam[F].mean(1) * whole + sum(share * np.clip(n @ np.array((x, y, z)) / math.hypot(x, y, z), 0, 1) for x, y, z, share in behind)
        seen.append(np.c_[fell[F].mean(1), direct, n[:, 1], shown][before])
    fell, direct, up, shown = np.concatenate(seen).T
    live = (0.6 + 1.5 * level) * (0.55 + 0.45 * up) + 1.9 * level * direct + (0.2 + 1.3 * level) * 0.35 * math.pi

    def bright(times):
        now = math.pi * (6.6 * level * 0.72 * (times * fell) ** 0.55 + (0.16 + 0.12 * level) * (times * fell) ** 0.5) + 1.9 * level * direct
        order = np.argsort(now / live)
        so_far = np.cumsum(shown[order])
        return (now / live)[order][np.searchsorted(so_far, so_far[-1] / 2)]
    lo, hi = 0.1, 10
    for _ in range(30):
        middle = math.sqrt(lo * hi)
        lo, hi = (middle, hi) if bright(middle) < AS_LIVE else (lo, middle)
    return lo


def portals(windows):
    """Tells Cycles where the sky comes in, so that it looks for it there."""
    for i, (at, x, y, _) in enumerate(windows):
        light = bpy.data.lights.new(f"window-{i}", "AREA")
        light.shape, light.size, light.size_y, light.cycles.is_portal = "RECTANGLE", 2 * np.linalg.norm(x) + 0.03, 2 * np.linalg.norm(y) + 0.03, True
        right, up = x / np.linalg.norm(x), y / np.linalg.norm(y)
        out = -np.cross(right, up)
        m = np.eye(4)
        # It shines along its own -z.
        m[:3, :3] = daylight.TO_BLENDER @ np.stack([-right, up, out], 1)
        m[:3, 3] = daylight.TO_BLENDER @ (at + 0.005 * out)
        ob = bpy.data.objects.new(light.name, light)
        ob.matrix_world = Matrix(m.tolist())
        bpy.context.scene.collection.objects.link(ob)


def with_uv(ob, uv):
    layer, at = ob.data.uv_layers.new(name="UVMap"), np.empty(len(ob.data.loops), int)
    ob.data.loops.foreach_get("vertex_index", at)
    layer.data.foreach_set("uv", uv[at].astype(np.float32).ravel())


def main():
    folder, name, samples = Path(sys.argv[1]), sys.argv[2], int(sys.argv[3]) if len(sys.argv) > 3 else 256
    start, told = time.time(), lambda what: print(f"cab: {what}, {time.time() - start:.0f} s", flush=True)
    made = json.loads((folder / f"{name}.json").read_text())
    raw = np.fromfile(folder / f"{name}.bin", np.float32).reshape(-1, 3, 8).astype(float)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    collection = bpy.context.scene.collection
    frames = [Frame(p["frame"]) for p in made["parts"]]
    pieces = []
    for m in made["meshes"]:
        t = raw[m["first"] // 3:(m["first"] + m["count"]) // 3]
        P, N, UV = t[:, :, :3], t[:, :, 3:6], t[:, :, 6:]
        out = np.cross(P[:, 1] - P[:, 0], P[:, 2] - P[:, 0])
        good = np.linalg.norm(out, axis=1) > 1e-12
        # A shape that was mirrored in code may have its normals behind the side that is drawn.
        N = np.where((np.einsum("ij,ikj->i", out, N) < 0)[:, None, None], -N, N)
        r, g, b, rough, metal, glow, grained = m["paint"]
        pieces.append(dict(m, P=P[good], N=N[good], UV=UV[good], paint=np.array([r, g, b, rough, metal, grained, glow])))
    placed = lambda p: p["P"] if p["part"] < 0 else frames[p["part"]].move(p["P"])
    area = lambda P: np.linalg.norm(np.cross(P[:, 1] - P[:, 0], P[:, 2] - P[:, 0]), axis=1).sum() / 2
    solid = [p for p in pieces if p["kind"] == "solid"]
    still = [p for p in solid if p["part"] < 0]

    # ── Where the light comes in, and what stands in its way ──
    part_from_others([p for p in still if area(p["P"]) > LARGE])
    linings = [dict(p, P=P, N=N, UV=UV, paint=np.array([0.5, 0.5, 0.5, 0.8, 0, 0, 0])) for p in pieces if p["kind"] == "print" and p["part"] < 0 and area(p["P"]) > LINING for P, N, UV in [cut_out(p["P"], p["N"], p["UV"], p.get("holes") or [], 0.008)]]
    everything = np.concatenate([placed(p) for p in solid + linings])
    tree = sight.tree_of(everything)
    places = sight.heads(tree)
    large = [p for p in still if area(p["P"]) > LARGE]
    boards = [p["P"] for p in large + linings]
    slabs, shut = np.concatenate(boards), [placed(p) for p in pieces if p["kind"] in ("print", "screen", "paper") and not p["clear"] and not any(p["node"] == one["node"] for one in linings)]
    windows, gaps, seen_walls = sight.windows(sight.tree_of(slabs), sight.tree_of(np.concatenate([everything, *shut])), places)
    if len(sys.argv) > 4:
        windows = [(*(np.array(w[k]) for k in ("at", "x", "y")), w["round"]) for w in json.loads(Path(sys.argv[4]).read_text())["windows"]]
    for at, x, y, r in windows:
        print(f"  window {2 * np.linalg.norm(x):.2f} x {2 * np.linalg.norm(y):.2f} m at {at.round(2)}, round by {r:.3f}")
    for n, at in gaps:
        print(f"  gap near {at.round(2)}, seen by {n} lines of sight")
    box = slabs.reshape(-1, 3).min(0), slabs.reshape(-1, 3).max(0)
    ledges = sight.ledges(sight.tree_of(slabs), box)
    print("  ledges at", [one["y"] for one in ledges], "ending before the eye at", [round(float(np.interp(0, *np.array(one["line"]).T)), 3) for one in ledges])
    rods = []
    for p in solid:
        size = np.ptp(p["P"].reshape(-1, 3), axis=0)
        if p in large or np.linalg.norm(size) < 0.045:
            continue
        a, b, r, off = sight.rod(p["P"].reshape(-1, 3))
        if off < 0.45 and r > 0.0025:
            # A lever's shadow is looked at, for it moves; a wiper's, out before the glass, is hardly to be seen.
            outside = p["part"] < 0 and any(np.cross(x, y) @ ((a + b) / 2 - at) < 0 for at, x, y, _ in windows)
            rods.append((r * (np.linalg.norm(b - a) + r) * (3 if p["part"] >= 0 else 0.2 if outside else 1), dict(a=a.round(5).tolist(), b=b.round(5).tolist(), r=round(r, 5), **(dict(part=f"move-{p['part']}") if p["part"] >= 0 else {}))))
    rods = [one for _, one in sorted(rods, key=lambda v: -v[0])[:RODS]]
    print(f"  {len(rods)} rods, {sum('part' in one for one in rods)} of them moving")
    spots = [placed(p).mean((0, 1)) + 0.01 * p["N"].mean((0, 1)) for p in pieces if p["kind"] in ("print", "screen", "paper") and p["part"] < 0]
    screens = sight.screens(boards, windows, [*spots[::max(1, len(spots) // 24)], *places[:6]], ledges[0]["y"] + 0.03)
    for share, i, at, x, y in screens:
        print(f"  screen {(large + linings)[i]['node']} before {100 * share:.1f} % of the windows, {2 * np.linalg.norm(x):.2f} x {2 * np.linalg.norm(y):.2f} m at {at.round(2)}")
    told("looked round")

    # ── The shapes, by how their light is kept ──
    lean = np.array(made["lean"] or (0, 0, 0))
    eyes = [np.array(e) for e in ((0, 0, 0), (0.05, 0, 0), (-0.05, 0, 0), (0, 0.04, 0), (0, -0.04, 0), (0, 0, 0.05), (0, 0, -0.05))] + [lean * s + e for s in (0.5, 1) for e in ((0, 0, 0), (0.03, 0.03, 0), (-0.03, -0.03, 0))]
    starts = dict(zip(map(id, solid), np.cumsum([0, *(len(p["P"]) for p in solid)])))
    unseen, zones, small, uncut = [], [], [], [[]]
    paints = lambda p, n: np.tile(p["paint"], (n, 1))
    for p in still:
        before, behind = seen(p["P"], p["two"], eyes, tree, starts[id(p)])
        P, N, UV = (np.concatenate([p[k][before], p[k][behind][:, ::-1] * (-1 if k == "N" else 1)]) for k in ("P", "N", "UV"))
        rest = ~(before | behind)
        if rest.any():
            unseen.append((p["P"][rest], p["N"][rest], paints(p, rest.sum())))
        if not len(P):
            continue
        if p in large:
            far = np.average(np.linalg.norm(P.mean(1), axis=1), weights=np.linalg.norm(np.cross(P[:, 1] - P[:, 0], P[:, 2] - P[:, 0]), axis=1))
            zones.append((daylight.add(f"room-{p['node']}", bake.weld(P, N, paints(p, len(P)), FINE), collection), float(np.clip(0.85 / far, 0.3, 1))))
        else:
            uncut[-1].append((P, N, paints(p, len(P))))
            P, N, UV = split(P, N, UV, CUT)
            small.append((P, N, paints(p, len(P))))
    together = lambda some: bake.weld(*(np.concatenate(v) for v in zip(*some)), FINE)
    parts = together(small)
    meshes, corners, under = [(parts, None)], [daylight.add("parts", parts, collection)], covered(parts[0], parts[1], tree)
    unseen += [(p["P"], p["N"], paints(p, len(p["P"]))) for p in linings]
    walls = sight.shell(windows, box, seen_walls)
    unseen.append((walls, np.zeros_like(walls) + (0, 1, 0), np.zeros((len(walls), 7))))
    hidden = daylight.add("unseen", together(unseen), collection)
    for k, frame in enumerate(frames):
        own = [(*split(p["P"], p["N"], p["UV"], CUT)[:2], p) for p in solid if p["part"] == k]
        if own:
            uncut.append([(p["P"], p["N"], paints(p, len(p["P"]))) for *_, p in own])
            meshes.append((together([(P, N, paints(p, len(P))) for P, N, p in own]), frame))
            corners.append(daylight.add(f"move-{k}", meshes[-1][0], collection, frame))
    # What is printed only looks at the light, and stands in nobody's way. One that lies wholly under another is left out.
    printed, bearing = [], []
    flat = [p for p in pieces if p["kind"] in ("print", "screen", "paper")]
    over = [sight.tree_of(placed(p)) if not p["clear"] else None for p in flat]
    for i, p in enumerate(flat):
        P, N, UV = split_in_order(placed(p), p["N"] if p["part"] < 0 else p["N"] @ frames[p["part"]].axes, p["UV"], CUT_PRINT)
        # What lies wholly in a hole is not to be seen; the hole's edge is in the picture.
        P, N, UV = (v[~np.any([within(line, UV).all(1) for line in p.get("holes") or []] or [np.zeros(len(P), bool)], 0)] for v in (P, N, UV))
        if any(t is not None and j != i and all(t.ray_cast(Vector(s), Vector(n), 0.0015)[0] is not None for s, n in zip(P.mean(1), N[:, 0])) for j, t in enumerate(over)):
            print(f"  print {p['node']} lies under another")
            continue
        printed.append((P, N, np.dstack([np.tile([*PRINTED, 0.5, 0, 0, 0], (len(P), 3, 1)), UV])))
        bearing.append([p["node"], len(P), p["part"], p["kind"]])
    P, N, C = (np.concatenate(v) for v in zip(*printed))
    key = np.unique(np.round(np.c_[P.reshape(-1, 3) * FINE, N.reshape(-1, 3) * 100, C.reshape(-1, 9)[:, 7:] * 4096, np.repeat(np.arange(len(bearing)), [3 * b[1] for b in bearing])]).astype(np.int64), axis=0, return_index=True, return_inverse=True)
    one, c = key[1], C.reshape(-1, 9)
    prints = daylight.add("prints", (P.reshape(-1, 3)[one], N.reshape(-1, 3)[one], c[one][:, :7], key[2].reshape(-1, 3)), collection)
    with_uv(prints, c[one][:, 7:])
    owner, corner, facing = key[0][:, -1], P.reshape(-1, 3)[one], N.reshape(-1, 3)[one]
    whole = [area(P) > LINING for P, _, _ in printed]
    asked = [specks(corner[owner == k], facing[owner == k]) if whole[k] else looks(P, N, k) for k, (P, N, _) in enumerate(printed)]
    prints.hide_render = True
    where, facing = (np.concatenate(v).reshape(-1, 3) for v in zip(*asked))
    asking = daylight.add("asking", (where, facing, np.tile([*PRINTED, 0.5, 0, 0, 0], (len(where), 1)), np.arange(len(where)).reshape(-1, 3)), collection)
    room = daylight.spread_out(zones, SIZE)
    room.name = "room"
    told(f"laid out: {len(room.data.polygons)} triangles in the picture, {sum(len(ob.data.polygons) for ob in corners)} by their corners, {len(hidden.data.polygons)} never seen")

    # ── The light ──
    daylight.sky()
    portals(windows)
    daylight.cycles(samples)
    for flag in ("visible_diffuse", "visible_shadow", "visible_glossy", "visible_transmission"):
        setattr(asking, flag, False)
    moving = corners[1:]
    for ob in (asking, *moving):
        ob.hide_render = True
    picture = daylight.smooth(daylight.to_picture(room, SIZE), folder)
    told("light map")
    for ob in (asking, *moving):
        ob.hide_render = False
    falls = daylight.to_corners([*corners, asking])
    whose = np.repeat(np.arange(len(asked)), [len(p) for p, _ in asked])
    spots_, facing = where.reshape(-1, 3, 3).mean(1), facing.reshape(-1, 3, 3)[:, 0]
    sky = falls.pop("asking").reshape(-1, 3).mean(1)
    # What lies under a frame or a hand's root is as bright as what is beside it.
    open_ = np.concatenate([sky[whose == k] >= 0.2 * np.percentile(sky[whose == k], 80) for k in range(len(asked))])

    def on_prints(light):
        out, faces = np.empty(len(owner)), key[2].reshape(-1, 3)
        for k in range(len(asked)):
            m, mine = whose == k, owner == k
            if whole[k]:
                out[mine] = evened(light[m], (np.cumsum(mine) - 1)[faces[mine[faces[:, 0]]]])
            else:
                out[mine] = spread(light[m], open_[m], spots_[m], facing[m], corner[mine])
        return out
    falls["prints"], falls["parts"] = on_prints(sky), from_beside(falls["parts"], under, parts[3])
    told("corners")
    # Where the game's own lights in place of the windows reach: for the sheen, which the game works out from it.
    for ob in [ob for ob in collection.objects if ob.type == "LIGHT"]:
        bpy.data.objects.remove(ob)
    daylight.suns([one for one in made["lights"] if one[2] < 0.5])
    bpy.context.scene.cycles.samples = min(samples, 96)
    for ob in (asking, *moving):
        ob.hide_render = True
    beam = daylight.smooth(daylight.to_picture(room, SIZE), folder)
    for ob in (asking, *moving):
        ob.hide_render = False
    beams = daylight.to_corners([*corners, asking])
    beams["prints"], beams["parts"] = on_prints(beams.pop("asking").reshape(-1, 3).mean(1)), from_beside(beams["parts"], under, parts[3])
    used = as_live([(parts[0], parts[1], parts[3], falls["parts"], beams["parts"]), (corner, N.reshape(-1, 3)[one], key[2].reshape(-1, 3)[~np.array(whole)[owner[key[2].reshape(-1, 3)[:, 0]]]], falls["prints"], beams["prints"])], made["lights"])
    picture[:, :, :3] *= used
    told(f"window lights; the sky's is taken {used:.2f} times")
    falls["parts"] = np.where(beyond(parts[0], windows), np.minimum(falls["parts"], OUTSIDE / used), falls["parts"])
    # The cuts have served to ask for the light.
    corners, before = [], sum(len(mesh[3]) for mesh, _ in meshes)
    for name_, some, (mesh, frame) in zip(["parts", *(ob.name for ob in moving)], uncut, meshes):
        mesh, kept = thinned(some, mesh, [np.sqrt(np.clip(v, 0, 1)) for v in (used * falls[name_], beams[name_])], UNEVEN_IN.get(name, UNEVEN))
        bpy.data.objects.remove(bpy.data.objects[name_])
        falls[name_], beams[name_] = falls[name_][kept], beams[name_][kept]
        corners.append(daylight.add(name_, mesh, collection, frame))
    moving = corners[1:]
    told(f"{before} triangles by their corners made {sum(len(ob.data.polygons) for ob in corners)}, of {sum(len(P) for some in uncut for P, *_ in some)} uncut")
    for ob in (*corners, prints):
        ob.data.attributes.new("_BEAM", "FLOAT", "POINT").data.foreach_set("value", np.sqrt(np.clip(beams[ob.name], 0, 1)).astype(np.float32))
    for ob in (*corners, prints):
        colour = ob.data.color_attributes["Color"]
        c = np.empty(len(ob.data.vertices) * 4, np.float32); colour.data.foreach_get("color", c)
        c[3::4] = np.sqrt(np.clip(used * falls[ob.name], 0, 1))
        colour.data.foreach_set("color", c)

    # ── The files ──
    for ob in [hidden, asking, *(ob for ob in collection.objects if ob.type == "LIGHT")]:
        bpy.data.objects.remove(ob)
    glass = [(placed(p), p["N"], paints(p, len(p["P"]))) for p in pieces if p["kind"] == "glass"]
    if glass:
        daylight.add("glass", together(glass), collection)
    place = lambda v: v.round(5).tolist()
    (folder / f"{name}-cab.json").write_text(json.dumps(dict(
        eye=[0, 0, 0], nodes=made["nodes"], corners=int(sum(m["count"] for m in made["meshes"])), bears=bearing, moves=[p["node"] for p in made["parts"]],
        moving={ob.name: frames[int(ob.name[5:])].twelve for ob in moving}, frames=[f.twelve for f in frames],
        windows=[dict(at=place(at), x=place(x), y=place(y), round=round(r, 4)) for at, x, y, r in windows], screens=[dict(at=place(at), x=place(x), y=place(y)) for _, _, at, x, y in screens], rods=rods, ledges=ledges, reach="highest", sun=LESS_SUN.get(name, round(min(1.0, used), 2)), **({"stains": made["stains"]} if made.get("stains") else {}))))
    daylight.save_greys([picture[:, :, :3] @ (0.2126, 0.7152, 0.0722), beam[:, :, 0]], folder / f"{name}-cab.webp")
    bpy.ops.wm.save_as_mainfile(filepath=str(folder / f"{name}-cab.blend"), compress=True)
    bpy.ops.export_scene.gltf(
        filepath=str(folder / f"{name}-cab.raw.glb"), export_format="GLB", export_yup=True, export_normals=True, export_texcoords=True, export_materials="NONE",
        export_attributes=True, export_vertex_color="NAME", export_vertex_color_name="Color", export_animations=False, export_skins=False, export_morph=False)
    told("done")


main()
