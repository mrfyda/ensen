"""Works out the light in a cab that the game makes in code: python from_code.py <folder> <train id> [samples]

Takes <train id>.json and .bin, which tools/cab-shapes.ts writes, and leaves beside them <train id>-cab.raw.glb and -cab.json, which
pack.py makes the game's file of, the light map as -cab.webp, and -cab.blend to look into. The shapes stay as they are: what no eye
in the Driver's seat can see is left out, and large faces are cut up as far as the light on them needs.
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
PRINTED = (0.3, 0.3, 0.3)                                  # what is printed throws back as much light as grey does
RODS = 10
USUAL = 0.065                                              # of the sky's light falls on instruments: with that cabs are as bright as when the game lights them live. By eye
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


def split_in_order(P, N, UV, limit):
    """The same with each triangle's pieces where it was, for what is found again by its number."""
    parts = [split(P[i:i + 1], N[i:i + 1], UV[i:i + 1], limit) for i in range(len(P))]
    return tuple(np.concatenate(v) for v in zip(*parts))


class Frame:
    def __init__(self, twelve):
        rows = np.array(twelve).reshape(4, 3)
        self.axes, self.at, self.twelve = rows[:3], rows[3], [round(float(v), 6) for v in twelve]

    def move(self, p):
        return p @ self.axes + self.at


def seen(P, two, eyes, tree, first):
    """Which triangles an eye can see from before, and which only from behind, being sheets with two sides. `first` is the number of the first of them in `tree`."""
    out = np.cross(P[:, 1] - P[:, 0], P[:, 2] - P[:, 0])
    before = np.any([np.einsum("ij,ij->i", e - P[:, 0], out) > 0 for e in eyes], 0)
    behind = np.zeros(len(P), bool)
    if two:
        for i in np.flatnonzero(~before):
            spots = [P[i].T @ w for w in ((1 / 3, 1 / 3, 1 / 3), (0.8, 0.1, 0.1), (0.1, 0.8, 0.1), (0.1, 0.1, 0.8))]
            for e in eyes:
                for spot in spots:
                    way = Vector(spot - e)
                    hit = tree.ray_cast(Vector(e), way.normalized(), way.length + 1e-3)
                    if hit[2] == first + i or (hit[3] is not None and hit[3] > way.length - 1e-4):
                        behind[i] = True
                        break
                if behind[i]:
                    break
    return before, behind


def looks(P, N, seed):
    """Places all over a print, as tiny triangles a little before it: how much light falls on it is asked there, for its corners may lie under a frame."""
    rng, area = np.random.default_rng(seed), np.linalg.norm(np.cross(P[:, 1] - P[:, 0], P[:, 2] - P[:, 0]), axis=1)
    n = int(np.clip(area.sum() / 2 / 0.015 ** 2, 16, 80))
    t, w = rng.choice(len(P), n, p=area / area.sum()), rng.dirichlet((1, 1, 1), n)
    at, out = np.einsum("ij,ijk->ik", w, P[t]), np.einsum("ij,ijk->ik", w, N[t])
    out /= np.linalg.norm(out, axis=1, keepdims=True)
    side = P[t][:, 1] - P[t][:, 0]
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
    return np.array([tree.ray_cast(Vector(p + 3e-4 * n), Vector(n), 0.008)[0] is not None for p, n in zip(P, N)])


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
    solid = [p for p in pieces if p["kind"] == "solid"]
    still = [p for p in solid if p["part"] < 0]

    # ── Where the light comes in, and what stands in its way ──
    everything = np.concatenate([placed(p) for p in solid])
    tree = sight.tree_of(everything)
    places = sight.heads(tree)
    area = lambda P: np.linalg.norm(np.cross(P[:, 1] - P[:, 0], P[:, 2] - P[:, 0]), axis=1).sum() / 2
    large = [p for p in still if area(p["P"]) > LARGE]
    slabs = np.concatenate([p["P"] for p in large])
    windows, gaps = sight.windows(sight.tree_of(slabs), places)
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
    boards = [p["P"] for p in large]
    spots = [placed(p).mean((0, 1)) + 0.01 * p["N"].mean((0, 1)) for p in pieces if p["kind"] in ("print", "screen", "paper") and p["part"] < 0]
    screens = sight.screens(boards, windows, [*spots[::max(1, len(spots) // 24)], *places[:6]], ledges[0]["y"] + 0.03)
    for share, i, at, x, y in screens:
        print(f"  screen {large[i]['node']} before {100 * share:.1f} % of the windows, {2 * np.linalg.norm(x):.2f} x {2 * np.linalg.norm(y):.2f} m at {at.round(2)}")
    told("looked round")

    # ── The shapes, by how their light is kept ──
    lean = np.array(made["lean"] or (0, 0, 0))
    eyes = [np.array(e) for e in ((0, 0, 0), (0.05, 0, 0), (-0.05, 0, 0), (0, 0.04, 0), (0, -0.04, 0), (0, 0, 0.05), (0, 0, -0.05))] + [lean * s + e for s in (0.5, 1) for e in ((0, 0, 0), (0.03, 0.03, 0), (-0.03, -0.03, 0))]
    starts = dict(zip(map(id, solid), np.cumsum([0, *(len(p["P"]) for p in solid)])))
    unseen, zones, small = [], [], []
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
            P, N, UV = split(P, N, UV, CUT)
            small.append((P, N, paints(p, len(P))))
    together = lambda some: bake.weld(*(np.concatenate(v) for v in zip(*some)), FINE)
    parts = together(small)
    corners, under = [daylight.add("parts", parts, collection)], covered(parts[0], parts[1], tree)
    walls = sight.shell(windows, box)
    unseen.append((walls, np.zeros_like(walls) + (0, 1, 0), np.zeros((len(walls), 7))))
    hidden = daylight.add("unseen", together(unseen), collection)
    for k, frame in enumerate(frames):
        own = [(*split(p["P"], p["N"], p["UV"], CUT)[:2], p) for p in solid if p["part"] == k]
        if own:
            corners.append(daylight.add(f"move-{k}", together([(P, N, paints(p, len(P))) for P, N, p in own]), collection, frame))
    # What is printed only looks at the light, and stands in nobody's way. One that lies wholly under another is left out.
    printed, bearing, asked = [], [], []
    flat = [p for p in pieces if p["kind"] in ("print", "screen", "paper")]
    over = [sight.tree_of(placed(p)) if not p["clear"] else None for p in flat]
    for i, p in enumerate(flat):
        spots, out = placed(p).mean(1), p["N"][:, 0] if p["part"] < 0 else p["N"][:, 0] @ frames[p["part"]].axes
        if any(t is not None and j != i and all(t.ray_cast(Vector(s), Vector(n), 0.0015)[0] is not None for s, n in zip(spots, out)) for j, t in enumerate(over)):
            print(f"  print {p['node']} lies under another")
            continue
        P, N, UV = split_in_order(placed(p), p["N"] if p["part"] < 0 else p["N"] @ frames[p["part"]].axes, p["UV"], CUT_PRINT)
        printed.append((P, N, np.dstack([np.tile([*PRINTED, 0.5, 0, 0, 0], (len(P), 3, 1)), UV])))
        bearing.append([p["node"], len(P), p["part"], p["kind"]])
        asked.append(looks(P, N, i))
    P, N, C = (np.concatenate(v) for v in zip(*printed))
    key = np.unique(np.round(np.c_[P.reshape(-1, 3) * FINE, N.reshape(-1, 3) * 100, C.reshape(-1, 9)[:, 7:] * 4096, np.repeat(np.arange(len(bearing)), [3 * b[1] for b in bearing])]).astype(np.int64), axis=0, return_index=True, return_inverse=True)
    one, c = key[1], C.reshape(-1, 9)
    prints = daylight.add("prints", (P.reshape(-1, 3)[one], N.reshape(-1, 3)[one], c[one][:, :7], key[2].reshape(-1, 3)), collection)
    with_uv(prints, c[one][:, 7:])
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
    owner, whose, corner = key[0][:, -1], np.repeat(np.arange(len(asked)), [len(p) for p, _ in asked]), P.reshape(-1, 3)[one]
    spots_, facing = where.reshape(-1, 3, 3).mean(1), facing.reshape(-1, 3, 3)[:, 0]
    sky = falls.pop("asking").reshape(-1, 3).mean(1)
    # What lies under a frame or a hand's root is as bright as what is beside it.
    open_ = np.concatenate([sky[whose == k] >= 0.2 * np.percentile(sky[whose == k], 80) for k in range(len(asked))])

    def on_prints(light):
        out = np.empty(len(owner))
        for k in range(len(asked)):
            m = whose == k
            out[owner == k] = spread(light[m], open_[m], spots_[m], facing[m], corner[owner == k])
        return out
    falls["prints"], falls["parts"] = on_prints(sky), from_beside(falls["parts"], under, parts[3])
    used = USUAL / np.median(falls["prints"])
    picture[:, :, :3] *= used
    told(f"corners: all is made {used:.2f} times as bright")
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
    for ob in (*corners, prints):
        ob.data.attributes.new("_BEAM", "FLOAT", "POINT").data.foreach_set("value", np.sqrt(np.clip(beams[ob.name], 0, 1)).astype(np.float32))
    told("window lights")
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
        windows=[dict(at=place(at), x=place(x), y=place(y), round=round(r, 4)) for at, x, y, r in windows], screens=[dict(at=place(at), x=place(x), y=place(y)) for _, _, at, x, y in screens], rods=rods, ledges=ledges, reach="highest")))
    daylight.save_greys([picture[:, :, :3] @ (0.2126, 0.7152, 0.0722), beam[:, :, 0]], folder / f"{name}-cab.webp")
    bpy.ops.wm.save_as_mainfile(filepath=str(folder / f"{name}-cab.blend"), compress=True)
    bpy.ops.export_scene.gltf(
        filepath=str(folder / f"{name}-cab.raw.glb"), export_format="GLB", export_yup=True, export_normals=True, export_texcoords=True, export_materials="NONE",
        export_attributes=True, export_vertex_color="NAME", export_vertex_color_name="Color", export_animations=False, export_skins=False, export_morph=False)
    told("done")


main()
