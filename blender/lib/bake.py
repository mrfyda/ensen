"""From kits to Blender meshes: normals, how much of the sky each corner sees, and the attributes the game reads."""
import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

# Car metres (ahead, up, right) are Blender's (x, z, -y); its glTF exporter turns them back.
TO_BLENDER = np.array([[1, 0, 0], [0, 0, -1], [0, 1, 0]], float)


def flat(parts):
    """Every part of one mesh together: corner positions, normals, paint, as triangles."""
    P, N, C, F = [], [], [], []
    loose = [p for p in parts if p[3] is None]
    for points, faces, paint, normals, _ in parts:
        if normals is None:
            continue
        tri = np.array([t for f in faces for t in ((f,) if len(f) == 3 else ((f[0], f[1], f[2]), (f[0], f[2], f[3])))])
        P.append(points[tri]); N.append(normals[tri]); C.append(_paint(paint, len(tri)))
    by_crease = {}
    for p in loose:
        by_crease.setdefault(p[4], []).append(p)
    for crease, some in by_crease.items():
        points, faces, paints, at = [], [], [], 0
        for pts, fs, paint, _, _ in some:
            points.append(pts)
            faces.extend(tuple(i + at for i in f) for f in fs)
            paints.extend([paint] * len(fs))
            at += len(pts)
        me = bpy.data.meshes.new("shading")
        me.from_pydata(np.concatenate(points).tolist(), [], faces)
        me.shade_smooth()
        me.set_sharp_from_angle(angle=np.radians(crease))
        me.calc_loop_triangles()
        n = len(me.loop_triangles)
        loops, polys = np.empty(n * 3, int), np.empty(n, int)
        me.loop_triangles.foreach_get("loops", loops); me.loop_triangles.foreach_get("polygon_index", polys)
        verts = np.empty(len(me.loops), int); me.loops.foreach_get("vertex_index", verts)
        normals = np.empty(len(me.loops) * 3); me.corner_normals.foreach_get("vector", normals)
        allp = np.concatenate(points)
        P.append(allp[verts[loops]].reshape(-1, 3, 3)); N.append(normals.reshape(-1, 3)[loops].reshape(-1, 3, 3))
        known = {p: p.all if p else np.zeros(7) for p in set(paints)}
        C.append(np.array([known[paints[i]] for i in polys]))
        bpy.data.meshes.remove(me)
    return np.concatenate(P), np.concatenate(N), np.concatenate(C)


def _paint(paint, n):
    return np.tile(paint.all if paint else np.zeros(7), (n, 1))


def weld(P, N, C, fine=5000):
    """Corners that agree in everything become one; places to one part in `fine` of a metre."""
    p, n, c = P.reshape(-1, 3), N.reshape(-1, 3), np.repeat(C, 3, 0)
    key = np.c_[np.round(p * fine), np.round(n * 100), np.round(c * 250)].astype(np.int64)
    _, first, at = np.unique(key, axis=0, return_index=True, return_inverse=True)
    f = at.reshape(-1, 3)
    good = (f[:, 0] != f[:, 1]) & (f[:, 1] != f[:, 2]) & (f[:, 0] != f[:, 2])
    n = np.where(np.isfinite(n).all(1, keepdims=True), n, 0)
    return p[first], n[first], c[first], f[good]


def tree(meshes, ground=None):
    """What stands in the way of light: all of these triangles, and the ground if there is any."""
    P = np.concatenate([p.reshape(-1, 3) for p in meshes])
    F = np.arange(len(P)).reshape(-1, 3)
    if ground is not None:
        n, s = len(P), 60
        P = np.vstack([P, [(-s, ground, -s), (s, ground, -s), (s, ground, s), (-s, ground, s)]])
        F = np.vstack([F, [(n, n + 2, n + 1), (n, n + 3, n + 2)]])
    return BVHTree.FromPolygons(P.tolist(), F.tolist())


def sky_seen(points, normals, faces, trees, rays=48, reach=0.8, seed=1):
    """The share of the light from all round that reaches each corner past what is near it. What a whole train shades the game works out itself."""
    rng = np.random.default_rng(seed)
    k = np.arange(rays) + 0.5
    r, a = np.sqrt(k / rays), k * 2.399963
    local = np.c_[r * np.cos(a), r * np.sin(a), np.sqrt(1 - k / rays)]
    # In the middle of a large face a corner looks out from a little above it, or whatever small stands next to it would darken all of the face.
    edge, count = np.zeros(len(points)), np.zeros(len(points))
    for i, j in ((0, 1), (1, 2), (2, 0)):
        long = np.linalg.norm(points[faces[:, i]] - points[faces[:, j]], axis=1)
        for k in (i, j):
            np.add.at(edge, faces[:, k], long); np.add.at(count, faces[:, k], 1)
    lift = np.clip(0.3 * (edge / np.maximum(count, 1) - 0.06), 0.004, 0.07)
    out = np.empty(len(points))
    keys = np.round(np.c_[points * 500, normals * 8]).astype(np.int64)
    _, first, at = np.unique(keys, axis=0, return_index=True, return_inverse=True)
    values = np.empty(len(first))
    for j, i in enumerate(first):
        n = normals[i]
        if not np.dot(n, n) > 0.5:                         # a sliver without one; a ray that goes nowhere never ends
            values[j] = 1
            continue
        u = np.cross(n, [0, 1, 0] if abs(n[1]) < 0.9 else [1, 0, 0]); u /= np.linalg.norm(u)
        t = rng.random() * 6.28
        u = u * np.cos(t) + np.cross(n, u) * np.sin(t)
        dirs = local @ np.array([u, np.cross(n, u), n])
        o = Vector(points[i] + n * lift[i])
        lost = 0.0
        for d in dirs:
            v = Vector(d)
            near = min((h[3] for h in (t_.ray_cast(o, v, reach) for t_ in trees) if h[3] is not None), default=None)
            if near is not None:
                lost += 1 - 0.75 * (near / reach) ** 1.5
        values[j] = 1 - lost / rays
    out[:] = values[at.ravel()]
    return np.clip(out, 0.03, 1)


def seen_from_outside(points, faces, rays=240, far=40, eye=0.1, seed=1):
    """Which triangles can be seen past the others from somewhere outside, by an eye no lower than `eye` over the rail."""
    k = np.arange(rays) + 0.5
    r, a = np.sqrt(k / rays), k * 2.399963
    rng = np.random.default_rng(seed)
    local = np.vstack([(0, 0, 1), rng.permutation(np.c_[r * np.cos(a), r * np.sin(a), np.sqrt(1 - k / rays)])])
    t = np.radians(np.arange(0, 360, 5))
    beside = np.c_[np.cos(t), np.full(len(t), 0.03), np.sin(t)]
    corners = np.array([(1 / 3, 1 / 3, 1 / 3), (0.96, 0.02, 0.02), (0.02, 0.96, 0.02), (0.02, 0.02, 0.96)])
    all_, p = tree([points[faces]]), points[faces]
    n = np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0])
    n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)
    long = np.linalg.norm(p - np.roll(p, 1, 1), axis=2).max(1)

    def seen(i):
        u = np.cross(n[i], [0, 1, 0] if abs(n[i][1]) < 0.9 else [1, 0, 0])
        u /= max(np.linalg.norm(u), 1e-12)
        ways = [(Vector(d), far if d[1] >= 0 else d[1]) for d in np.vstack([local @ np.array([u, np.cross(n[i], u), n[i]]), beside[beside @ n[i] > 0]])]
        # All over it, the closer the longer it is.
        for share in np.vstack([corners, rng.dirichlet((1, 1, 1), int(min(24 + long[i] / 0.02, 400)))]):
            o = Vector(share @ p[i] + n[i] * 1e-3)
            if any(all_.ray_cast(o, d, reach if reach > 0 else min(far, max(o[1] - eye, 0) / -reach))[0] is None for d, reach in ways):
                return True
        return False
    return np.array([seen(i) for i in range(len(faces))])


def to_object(name, p, n, c, f, seen, collection):
    me = bpy.data.meshes.new(name)
    me.from_pydata((p @ TO_BLENDER.T).tolist(), [], f.tolist())
    me.shade_smooth()
    me.normals_split_custom_set_from_vertices((n @ TO_BLENDER.T).tolist())
    if seen is not None:
        colour = me.color_attributes.new("Color", "FLOAT_COLOR", "POINT")
        colour.data.foreach_set("color", np.c_[c[:, :3], seen].astype(np.float32).ravel())
        finish = me.attributes.new("_FINISH", "FLOAT_VECTOR", "POINT")
        finish.data.foreach_set("vector", c[:, 3:6].astype(np.float32).ravel())
        if c[:, 6].any():
            me.attributes.new("_GLOW", "FLOAT", "POINT").data.foreach_set("value", c[:, 6].astype(np.float32))
    ob = bpy.data.objects.new(name, me)
    collection.objects.link(ob)
    return ob
