"""Makes the small file the game loads out of the one Blender exports: python pack.py <in.glb> <out.glbz> [<more.json>]

Places become whole steps of a fifth of a millimetre or more, normals bytes (KHR_mesh_quantization, which three.js reads by itself),
and each corner's colour and finish the number of its paint, with the paints listed once beside it. It is gzipped, which every
browser undoes by itself, so that no decoder has to come along.
With <more.json>, as for a cab, the steps are ten times as fine, and the game finds its content beside the paints.
"""
import gzip
import json
import struct
import sys
from pathlib import Path

import numpy as np

KIND = {5120: np.int8, 5121: np.uint8, 5122: np.int16, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}
WIDE = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}
MOST = 65_535


def read(path):
    data = open(path, "rb").read()
    n = struct.unpack("<I", data[12:16])[0]
    return json.loads(data[20:20 + n]), data[28 + n:]


def accessor(doc, blob, i):
    a = doc["accessors"][i]
    v = doc["bufferViews"][a["bufferView"]]
    k, w = np.dtype(KIND[a["componentType"]]), WIDE[a["type"]]
    at, stride = v.get("byteOffset", 0) + a.get("byteOffset", 0), v.get("byteStride", 0) or k.itemsize * w
    raw = np.lib.stride_tricks.as_strided(np.frombuffer(blob, np.uint8)[at:], (a["count"], k.itemsize * w), (stride, 1))
    out = np.ascontiguousarray(raw).view(k).reshape(a["count"], w)
    return out / np.iinfo(k).max if a.get("normalized") else out


def in_order(faces):
    """Corners numbered as they come, so that neighbours lie together."""
    used, first, at = np.unique(faces, return_index=True, return_inverse=True)
    rank = np.empty(len(used), int)
    rank[np.argsort(first)] = np.arange(len(used))
    old = np.empty(len(used), int)
    old[rank] = used
    return rank[at].reshape(-1, 3), old


def pieces(faces):
    """Runs of faces that share few enough corners for short indices."""
    start = 0
    while start < len(faces):
        lo, hi = start, len(faces)
        while lo < hi:
            mid = (lo + hi + 1) // 2
            lo, hi = (mid, hi) if len(np.unique(faces[start:mid])) <= MOST else (lo, mid - 1)
        yield faces[start:lo]
        start = lo


def main(source, target, more=None):
    finest = 2e-5 if more else 2e-4
    doc, blob = read(source)
    paints, known, out, body = [], {}, dict(asset={"version": "2.0", "generator": "ENSEN blender/pack.py"}, extensionsUsed=["KHR_mesh_quantization"], extensionsRequired=["KHR_mesh_quantization"], accessors=[], bufferViews=[], meshes=[], nodes=[]), bytearray()

    def put(array, kind, normalized=False, target=34962, pad=0, **more):
        a = np.ascontiguousarray(array)
        raw = np.pad(a, ((0, 0), (0, pad))) if pad else a
        while len(body) % 4:
            body.append(0)
        view = dict(buffer=0, byteOffset=len(body), byteLength=raw.nbytes, target=target)
        if target == 34962:
            view["byteStride"] = raw.dtype.itemsize * raw.shape[1]
        body.extend(raw.tobytes())
        out["bufferViews"].append(view)
        item = dict(bufferView=len(out["bufferViews"]) - 1, componentType=next(k for k, v in KIND.items() if v == a.dtype), count=a.size if kind == "SCALAR" else len(a), type=kind, **more)
        if normalized:
            item["normalized"] = True
        out["accessors"].append(item)
        return len(out["accessors"]) - 1

    for node in doc["nodes"]:
        if "mesh" not in node:
            continue
        prims = []
        for prim in doc["meshes"][node["mesh"]]["primitives"]:
            at = prim["attributes"]
            p, n = accessor(doc, blob, at["POSITION"]), accessor(doc, blob, at["NORMAL"])
            f = accessor(doc, blob, prim["indices"]).reshape(-1, 3).astype(int)
            lo, hi = p.min(0), p.max(0)
            step = max((hi - lo).max() / 65_000, finest)
            mid = (lo + hi) / 2
            paint = None
            if "_FINISH" in at:
                c, q = accessor(doc, blob, at["COLOR_0"]), accessor(doc, blob, at["_FINISH"])
                rows = np.round(np.c_[c[:, :3], q, accessor(doc, blob, at["_GLOW"])] if "_GLOW" in at else np.c_[c[:, :3], q], 4)
                kinds, which = np.unique(rows, axis=0, return_inverse=True)
                for row in kinds:
                    if tuple(row) not in known:
                        known[tuple(row)] = len(paints)
                        paints.append([round(float(v), 4) for v in row])
                paint = np.c_[np.array([known[tuple(r)] for r in kinds])[which.ravel()], np.round(c[:, 3] * 255)].astype(np.uint8)
                if "_BEAM" in at:
                    paint = np.c_[paint, np.round(accessor(doc, blob, at["_BEAM"]) * 255).astype(np.uint8)]
            for some in pieces(f):
                faces, old = in_order(some)
                q = np.round((p[old] - mid) / step).astype(np.int16)
                attributes = dict(POSITION=put(q, "VEC3", pad=1, min=q.min(0).tolist(), max=q.max(0).tolist()), NORMAL=put(np.round(np.clip(n[old], -1, 1) * 127).astype(np.int8), "VEC3", True, pad=1))
                if paint is not None:
                    attributes["_PAINT"] = put(paint[old], f"VEC{paint.shape[1]}", pad=4 - paint.shape[1])
                if "TEXCOORD_0" in at:
                    attributes["TEXCOORD_0"] = put(np.round(np.clip(accessor(doc, blob, at["TEXCOORD_0"])[old], 0, 1) * MOST).astype(np.uint16), "VEC2", True)
                prims.append(dict(attributes=attributes, indices=put(faces.astype(np.uint16).reshape(-1, 1), "SCALAR", target=34963)))
        out["meshes"].append(dict(name=node["name"], primitives=prims))
        out["nodes"].append(dict(name=node["name"], mesh=len(out["meshes"]) - 1, translation=[float(v) for v in mid], scale=[float(step)] * 3, **({"extras": node["extras"]} if "hinge" in node.get("extras", {}) else {})))
    assert len(paints) <= 256, f"{len(paints)} paints do not fit a byte"
    out["scenes"], out["scene"] = [dict(nodes=list(range(len(out["nodes"]))), extras=dict(paints=paints, **(json.loads(Path(more).read_text()) if more else {})))], 0
    out["buffers"] = [dict(byteLength=len(body))]
    text = json.dumps(out, separators=(",", ":")).encode()
    text += b" " * (-len(text) % 4)
    while len(body) % 4:
        body.append(0)
    with open(target, "wb") as raw, gzip.GzipFile("", "wb", 9, raw, 0) as f:
        f.write(struct.pack("<III", 0x46546C67, 2, 28 + len(text) + len(body)) + struct.pack("<II", len(text), 0x4E4F534A) + text + struct.pack("<II", len(body), 0x004E4942) + body)
    print(f"{target}: {Path(target).stat().st_size / 1e6:.2f} MB, {(28 + len(text) + len(body)) / 1e6:.2f} unpacked, {len(paints)} paints, {sum(a['count'] for a in out['accessors'] if a['type'] == 'SCALAR') // 3} triangles")


main(*sys.argv[1:4])
