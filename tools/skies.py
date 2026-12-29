"""The clouds in the sky of the built world: assets/skies/*.webp.

  python3 tools/skies.py fetch DIR            the photographed skies they are taken from
  python3 tools/skies.py make DIR [name …]    takes the clouds out of them, and writes assets/skies/credits.json

Only the clouds are kept, and not the sky behind them or the sun, which are the game's own (src/route/daylight.ts).
A picture is the sky from the horizon to overhead, all round, with the photograph's sun in the middle: over it how
much of the sky the clouds hide, and under it how bright they are. The photographs are in the public domain (SOURCES).
Needs numpy, Pillow and the network for `fetch`.
"""

import json, os, sys, urllib.request

import numpy as np
from PIL import Image, ImageFilter

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "..", "assets", "skies")
AGENT = {"User-Agent": "railway-geometry-script/1.0"}
WIDE, HIGH = 4096, 1024          # pixels, of the half sphere
MOST = 1.8                      # the brightest a cloud is written as, over what a bright one is
SOURCES = {
    "few": dict(id="kloofendal_48d_partly_cloudy_puresky", title="Kloofendal 48d Partly Cloudy (Pure Sky)", by=["Greg Zaal", "Jarod Guest"]),
    "heaps": dict(id="sunflowers_puresky", title="Sunflowers (Pure Sky)", by=["Sergej Majboroda", "Jarod Guest"]),
    "fleece": dict(id="kloofendal_38d_partly_cloudy_puresky", title="Kloofendal 38d Partly Cloudy (Pure Sky)", by=["Greg Zaal", "Jarod Guest"]),
    "veil": dict(id="scythian_tombs_puresky", title="Scythian Tombs (Pure Sky)", by=["Sergej Majboroda", "Jarod Guest"]),
    "grey": dict(id="overcast_soil_puresky", title="Overcast Soil (Pure Sky)", by=["Sergej Majboroda", "Jarod Guest"], whole=True),
}


def radiance(path):
    """A Radiance picture (.hdr) as linear light."""
    raw = np.fromfile(path, np.uint8); head = raw[:2000].tobytes(); at = head.index(b"\n\n") + 2; end = head.index(b"\n", at)
    _, h, _, w = head[at:end].split(); h, w = int(h), int(w); data, at = raw[end + 1:].tobytes(), 0
    out = np.empty((h, 4, w), np.uint8)
    for y in range(h):
        assert data[at] == 2 and data[at + 1] == 2, "only pictures packed the new way"
        at += 4
        for c in range(4):
            row, x = bytearray(), 0
            while len(row) < w:
                n = data[at]
                if n > 128: row += data[at + 1:at + 2] * (n - 128); at += 2
                else: row += data[at + 1:at + 1 + n]; at += 1 + n
            out[y, c] = np.frombuffer(bytes(row), np.uint8)
    e = out[:, 3].astype(np.int32)
    return (out[:, :3].astype(np.float32) * np.where(e > 0, np.exp2(e - 136.0), 0)[:, None].astype(np.float32)).transpose(0, 2, 1)


def smooth(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def along(v, n): k = np.hanning(2 * n + 1); return np.convolve(np.pad(v, n, mode="edge"), k / k.sum(), "valid")


def clouds(im, whole):
    """How much of the sky is hidden, and how bright what hides it is, a bright cloud being 1."""
    top = im[:im.shape[0] // 2]; light = top @ np.array([0.2126, 0.7152, 0.0722], np.float32)
    v, u = np.unravel_index(np.argmax(np.asarray(Image.fromarray(light).resize((512, 128), Image.BOX))), (128, 512)); n = top.shape[1]
    top, light = (np.roll(a, n // 2 - int((u + 0.5) * n / 512), 1) for a in (top, light))
    if whole:
        hidden, bright = np.ones_like(light), light
    else:
        # A clear sky is blue, and least so near the horizon; a cloud is not.
        blue = 1 - top[..., 0] / np.maximum(top[..., 2], 1e-6)
        clear = along(np.maximum(np.percentile(blue, 96, axis=1), 0.12), 40)[:, None]
        hidden = smooth(0.12, 0.8, 1 - blue / clear)
        bare = hidden < 0.05
        behind = along(np.array([np.median(l[b]) if b.sum() > 60 else np.nan for l, b in zip(light, bare)]).astype(float) if bare.any() else light.mean(1), 1)
        behind = np.where(np.isnan(behind), np.nanmedian(behind), behind)
        bright = np.maximum(light - (1 - hidden) * along(behind, 30)[:, None], 0) / np.maximum(hidden, 0.15)
    full = np.percentile(bright[hidden > 0.75], 80)
    return hidden, np.minimum(bright / full, MOST), (v + 0.5) * 90 / 128


def write(name, hidden, bright):
    size = lambda a: np.asarray(Image.fromarray(a.astype(np.float32)).resize((WIDE, HIGH), Image.LANCZOS))
    both = np.concatenate([size(hidden), np.sqrt(np.clip(size(bright), 0, MOST) / MOST)])
    path = os.path.join(OUT, f"{name}.webp")
    Image.fromarray((np.clip(both, 0, 1) * 255 + 0.5).astype(np.uint8)).save(path, quality=62, method=6)
    return os.path.getsize(path) // 1024


if __name__ == "__main__":
    if len(sys.argv) < 3 or sys.argv[1] not in ("fetch", "make"): sys.exit(__doc__)
    what, folder, names = sys.argv[1], sys.argv[2], sys.argv[3:] or list(SOURCES)
    os.makedirs(OUT if what == "make" else folder, exist_ok=True)
    for name in names:
        s = SOURCES[name]; path = os.path.join(folder, f"{s['id']}_4k.hdr")
        if what == "fetch":
            with urllib.request.urlopen(urllib.request.Request(f"https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/4k/{s['id']}_4k.hdr", headers=AGENT), timeout=120) as answer, open(path, "wb") as f: f.write(answer.read())
            print(name, os.path.getsize(path) // 1024, "kB")
        else:
            hidden, bright, down = clouds(radiance(path), s.get("whole", False))
            print(name, f"hides {hidden.mean():.0%}, its sun {90 - down:.0f}° up, {write(name, hidden, bright)} kB")
    if what == "make":
        with open(os.path.join(OUT, "credits.json"), "w") as f:
            json.dump([dict(title=s["title"], by=s["by"], site="Poly Haven", licence="CC0 1.0", link=f"https://polyhaven.com/a/{s['id']}", used="clouds") for s in SOURCES.values()], f, indent=2, ensure_ascii=False); f.write("\n")
