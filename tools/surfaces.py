"""The pictures that the track and the platforms are made of: assets/surfaces/*.webp.

  python3 tools/surfaces.py fetch DIR            the photographed materials they are made from
  python3 tools/surfaces.py make DIR [name …]    makes the pictures from them, and assets/surfaces/credits.json

Laid out here in metres, after photos of Portuguese stations and track; grain, stains and
stones come from photographed materials in the public domain (SOURCES). The same every time.
Colours are what the surface itself throws back, with the shade in its hollows and no other.
Needs numpy, Pillow and the network for `fetch`.
"""

import io, json, math, os, sys, time, urllib.request, zipfile

import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "..", "assets", "surfaces")
AGENT = {"User-Agent": "railway-geometry-script/1.0"}
SOURCES = {
    "Rocks006": dict(title="Rocks 006", by=["Lennart Demes"], used="stones of the ballast"),
    "Concrete044D": dict(title="Concrete 044 D", by=["Lennart Demes"], used="concrete of sleepers and platforms"),
    "Rust004": dict(title="Rust 004", by=["Lennart Demes"], used="rust of the rails"),
    "concrete_wall_007": dict(title="Concrete Wall 007", by=["Charlotte Baglioni", "Dario Barresi", "Rico Cilliers"], used="walls of platforms"),
    "weathered_brown_planks": dict(title="Weathered Brown Planks", by=["Dimitrios Savva", "Rico Cilliers"], used="timber sleepers"),
    "scuffed_cement": dict(title="Scuffed Cement", by=["Dimitrios Savva", "Dario Barresi"], used="paving of country platforms"),
    "granular_concrete": dict(title="Granular Concrete", by=["Michael Jenkins", "Dario Barresi"], used="paving of platforms"),
    "dry_ground_rocks": dict(title="Dry Ground Rocks", by=["Rob Tuytel"], used="earth beside the track"),
    "cliff_side": dict(title="Cliff Side", by=["James Ray Cock", "Jenelle van Heerden", "Dario Barresi"], used="schist in cuttings"),
    "rock_face_03": dict(title="Rock Face 03", by=["Dario Barresi", "Rico Cilliers"], used="granite and limestone in cuttings"),
    "rustic_stone_wall_02": dict(title="Rustic Stone Wall 02", by=["Amal Kumar"], used="walls of schist"),
    "rustic_stone_wall": dict(title="Rustic Stone Wall", by=["Dimitrios Savva"], used="walls of granite and limestone"),
}
from_acg = lambda name: name[0].isupper()        # the two sites name their materials differently


# ── Pictures as numbers ─────────────────────────────────────────────────────
def linear(v): return np.where(v <= 0.04045, v / 12.92, ((v + 0.055) / 1.055) ** 2.4)
def shown(v): v = np.clip(v, 0, 1); return np.where(v <= 0.0031308, v * 12.92, 1.055 * v ** (1 / 2.4) - 0.055)
def rgb(text): return linear(np.array([int(text[i:i + 2], 16) for i in (1, 3, 5)]) / 255)
def smooth(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def mix(a, b, t): return a + (b - a) * (t[..., None] if 3 in np.shape(a)[-1:] + np.shape(b)[-1:] and np.ndim(t) else t)
def grey(c): return c @ np.array([0.2126, 0.7152, 0.0722])


def picture(path, size=None):
    im = Image.open(path)
    if im.mode not in ("RGB", "L"): im = im.convert("L" if im.mode.startswith(("I", "L")) else "RGB")
    if size: im = im.resize((size, size), Image.LANCZOS)
    return np.asarray(im, np.float32) / 255


def blurred(im, size):
    """A picture that repeats, smoothed over so much of its width."""
    if im.ndim == 3: return np.stack([blurred(im[..., k], size) for k in range(im.shape[2])], -1)
    h, w = im.shape; fy, fx = np.fft.fftfreq(h)[:, None], np.fft.rfftfreq(w)[None]
    return np.fft.irfft2(np.fft.rfft2(im) * np.exp(-2 * (math.pi * size * w) ** 2 * (fx ** 2 + fy ** 2)), im.shape).astype(np.float32)


class Source:
    """A photographed material that repeats, at a size of our own in metres. What varies over more than `even` metres is taken out: it is what shows a repeat from afar."""
    def __init__(self, folder, name, metres, px=None, even=None):
        d = os.path.join(folder, name); self.metres = metres
        self.colour = linear(picture(f"{d}/colour.jpg", px)).astype(np.float32)
        n = picture(f"{d}/normal.jpg", px) * 2 - 1
        self.normal = n / np.linalg.norm(n, axis=-1, keepdims=True)
        self.height = picture(f"{d}/height.jpg", px)
        if self.height.ndim == 3: self.height = self.height[..., 0]
        self.mean = self.colour.reshape(-1, 3).mean(0)
        if even:
            self.colour *= self.mean / blurred(self.colour, even / metres); self.height = self.height - blurred(self.height, even / metres)

    def at(self, what, x, y):
        """Read at places in metres, between its points."""
        im = getattr(self, what); n = im.shape[0]
        u, v = np.mod(x / self.metres, 1) * n, np.mod(-y / self.metres, 1) * n
        i, j = np.floor(u).astype(int), np.floor(v).astype(int); f, g = (u - i).astype(np.float32), (v - j).astype(np.float32)
        if im.ndim == 3: f, g = f[..., None], g[..., None]
        i, j = i % n, j % n; k, l = (i + 1) % n, (j + 1) % n
        return (im[j, i] * (1 - f) + im[j, k] * f) * (1 - g) + (im[l, i] * (1 - f) + im[l, k] * f) * g

    def grain(self, x, y):
        """Its colour, as so many times its mean."""
        return self.at("colour", x, y) / self.mean


def grid(w_px, h_px, w_m, h_m):
    """Places of a picture's points in metres, from its bottom left."""
    return np.meshgrid((np.arange(w_px) + 0.5) / w_px * w_m, (h_px - np.arange(h_px) - 0.5) / h_px * h_m)


def noise(rng, x, y, size, w_m, h_m, octaves=3):
    """Soft patches about `size` metres across, from 0 to 1, that repeat with the picture."""
    total, weight = 0, 0
    for o in range(octaves):
        nx, ny = max(1, round(w_m / size * 2 ** o)), max(1, round(h_m / size * 2 ** o)); v = rng.random((ny, nx))
        u, t = np.mod(x / w_m, 1) * nx, np.mod(y / h_m, 1) * ny
        i, j = np.floor(u).astype(int), np.floor(t).astype(int); f, g = smooth(0, 1, u - i), smooth(0, 1, t - j)
        i, j = i % nx, j % ny; k, l = (i + 1) % nx, (j + 1) % ny
        total = total + 0.5 ** o * ((v[j, i] * (1 - f) + v[j, k] * f) * (1 - g) + (v[l, i] * (1 - f) + v[l, k] * f) * g); weight += 0.5 ** o
    return total / weight


def slope(height_m, w_m, h_m):
    """The normals of a height, which repeats."""
    h, w = height_m.shape
    dx = (np.roll(height_m, -1, 1) - np.roll(height_m, 1, 1)) / (2 * w_m / w); dy = (np.roll(height_m, 1, 0) - np.roll(height_m, -1, 0)) / (2 * h_m / h)
    return np.stack([-dx, -dy, np.ones_like(dx)], -1) / np.sqrt(dx ** 2 + dy ** 2 + 1)[..., None]


def both(a, b, strength=1.0):
    """Fine normals `b` on top of coarse ones `a`."""
    n = np.stack([a[..., 0] + b[..., 0] * strength, a[..., 1] + b[..., 1] * strength, a[..., 2] * b[..., 2]], -1)
    return n / np.linalg.norm(n, axis=-1, keepdims=True)


def save(name, image, quality, size=None, normal=False, raw=False):
    os.makedirs(OUT, exist_ok=True)
    v = image * 0.5 + 0.5 if normal else image if raw or image.ndim == 2 else shown(image)
    im = Image.fromarray((np.clip(v, 0, 1) * 255 + 0.5).astype(np.uint8))
    if size: im = im.resize(size, Image.LANCZOS)
    path = os.path.join(OUT, name + ".webp"); im.save(path, quality=quality, method=6)
    print(f"{name:16} {im.width}x{im.height} {os.path.getsize(path) // 1024:5} kB, {im.width * im.height * 16 // 3 // 1024 // 1024 or 1} MB on the card")


# ── Ballast ─────────────────────────────────────────────────────────────────
BALLAST_M = 4.0
STONE = rgb("#94897e")

def stones(folder):
    """Broken granite of 3 to 6 cm. Pieces of the photo are laid over each other every way round, and at each place the highest stone wins, so that they join along stones and not across them."""
    px, rng = 2048, np.random.default_rng(26); x, y = grid(px, px, BALLAST_M, BALLAST_M)
    rock = Source(folder, "Rocks006", 1.85, 948, even=0.09)
    best = np.full((px, px), -9.0, np.float32); colour, normal, height = np.zeros((px, px, 3), np.float32), np.zeros((px, px, 3), np.float32), np.zeros((px, px), np.float32)
    n, apart = 6, BALLAST_M / 6
    for i in range(n):
        for j in range(n):
            cx, cy = (i + rng.random()) * apart, (j + rng.random()) * apart
            dx, dy = np.mod(x - cx + BALLAST_M / 2, BALLAST_M) - BALLAST_M / 2, np.mod(y - cy + BALLAST_M / 2, BALLAST_M) - BALLAST_M / 2
            near = dx ** 2 + dy ** 2 < 0.85 ** 2; dx, dy = dx[near], dy[near]
            a, (ox, oy) = rng.random() * 2 * math.pi, rng.random(2) * rock.metres; c, s = math.cos(a), math.sin(a)
            u, v = c * dx + s * dy + ox, -s * dx + c * dy + oy
            h = rock.at("height", u, v); score = h * 0.55 + 1 - np.hypot(dx, dy) / 0.85
            won = score > best[near]; where = np.flatnonzero(near)[won]
            best.flat[where] = score[won]; height.flat[where] = h[won]
            colour.reshape(-1, 3)[where] = rock.at("colour", u, v)[won]
            m = rock.at("normal", u, v)[won]
            normal.reshape(-1, 3)[where] = np.stack([c * m[:, 0] - s * m[:, 1], s * m[:, 0] + c * m[:, 1], m[:, 2]], -1)
    # The photo's slate is blue: granite is not, and is lighter. What differs from stone to stone stays.
    light = grey(colour); hue = colour / light[:, :, None]; hue /= hue.reshape(-1, 3).mean(0)
    lo, hi = np.quantile(height, [0.01, 0.99]); height = np.clip((height - lo) / (hi - lo), 0, 1)
    light = (light / light.mean()) ** 1.05; light *= 0.34 + 0.66 * smooth(0.05, 0.5, height)
    out = STONE * (0.35 + 0.65 * hue) * light[:, :, None]; out *= grey(STONE) / grey(out).mean()
    return out, normal, height

def ballast(folder):
    out, normal, height = stones(folder)
    save("ballast", out, 72); save("ballast-normal", normal, 80, (1024, 1024), normal=True); save("ballast-height", 0.5 + 0.5 * height, 60, (512, 512))


def stone(folder):
    """The grain of broken granite, as a share of its colour: 30 cm square."""
    speck, coat = Source(folder, "granular_concrete", 0.42, even=0.05), Source(folder, "Concrete044D", 0.3, even=0.06); x, y = grid(256, 256, 0.3, 0.3)
    v = grey(speck.at("colour", x * 1.4, y * 1.4) / speck.mean) ** 1.1 * grey(coat.grain(x, y)) ** 0.8
    save("stone", np.repeat((0.86 * v / v.mean())[:, :, None], 3, 2), 78)

def smear(folder):
    """How far stones, passing too fast to be seen, are lighter or darker than the rest: 8 m along, 4 across."""
    out, _, _ = stones(folder); w, h = 512, 512; light = np.asarray(Image.fromarray(grey(out).astype(np.float32)).resize((1024, 1024), Image.BOX))
    reach = np.convolve(np.ones(90), np.ones(60)); reach /= reach.sum(); wide = np.concatenate([light, np.roll(light, 389, 0)], 1); n = wide.shape[1]
    run = np.fft.irfft(np.fft.rfft(wide, axis=1) * np.fft.rfft(reach, n)[None], n, axis=1); run = 1 + 1.6 * (run / run.mean() - 1)
    save("smear", np.repeat(run[:, :, None], 3, 2) * 0.6, 70, (w, h))


# ── Sleepers ────────────────────────────────────────────────────────────────
# Eight tops above each other, four of concrete and four of timber, each `SLEEPER_M` long and wide.
SLEEPER_M, RAIL_M = (2.6, 0.30), 0.87
GREASE, DUST = np.array([0.40, 0.33, 0.27]), np.array([0.50, 0.33, 0.21])      # what brakes and rust leave, as a share of the light that is left

def sleepers(folder):
    w, h, rng = 1024, 128, np.random.default_rng(4); (long, wide) = SLEEPER_M; x, y = grid(w, h, long, wide); x -= long / 2; y -= wide / 2
    concrete, planks = Source(folder, "Concrete044D", 1.3), Source(folder, "weathered_brown_planks", 1.8 * 0.27 / 0.1385)
    stone, stone_normal, stone_height = stones(folder); tops, normals = [], []
    pile = lambda im, i: im[(int(i * 331) + np.arange(h)[:, None]) % 2048, (int(i * 577) + (np.arange(w) * 1.25).astype(int))[None] % 2048]
    for i in range(8):
        n = noise(rng, x + 2, y + 1, 0.35, 5.2, 0.6); fine = noise(rng, x + 2, y + 1, 0.05, 5.2, 0.6); ox, oy = rng.random(2) * 3
        if i < 4:
            base = rgb("#aca294") * concrete.grain(x + ox, y + oy) ** 0.8 * (0.86 + 0.28 * n)[..., None]; bumps = concrete.at("normal", x + ox, y + oy)
        else:
            plank = (81 + 157.5 * (rng.integers(12) + 0.5)) / 2048 * planks.metres
            base = rgb("#6d5c4d") * planks.grain(x + ox, y * 0.98 - plank) ** 0.9 * (0.75 + 0.5 * n)[..., None]; bumps = planks.at("normal", x + ox, y * 0.98 - plank)
        rail = np.exp(-(((np.abs(x) - RAIL_M) / 0.2) ** 2)) * (0.75 + 0.5 * fine); under = smooth(1.15, 0.7, np.abs(x)) * (0.35 + 0.6 * n)
        base = base * mix(np.ones(3), DUST, np.clip(rail, 0, 1) * 0.85) * mix(np.ones(3), GREASE, np.clip(under, 0, 1) * 0.8)
        # Stones lie over the long edges, and dirt in front of them.
        edge = wide / 2 - np.abs(y); ragged = edge - 0.05 * noise(rng, x + 2, y + 1, 0.12, 5.2, 0.6) + (0 if i < 4 else 0.03); high = pile(stone_height, i)
        over = smooth(-0.04, 0.04, high - 0.2 - ragged / 0.045); base *= (1 - 0.55 * smooth(0.075, 0.0, ragged))[..., None]
        dirt = mix(np.ones(3), DUST, np.clip(rail, 0, 1) * 0.8) * mix(np.ones(3), GREASE, smooth(1.3, 0.8, np.abs(x)) * 0.65)
        tops.append(mix(base, pile(stone, i) * dirt * (1 if i < 4 else 0.7), over)); m = mix(bumps, pile(stone_normal, i), over); normals.append(m / np.linalg.norm(m, axis=-1, keepdims=True))
    save("sleepers", np.concatenate(tops), 80); save("sleepers-normal", np.concatenate(normals), 80, (1024, 512), normal=True)


# ── Rails ───────────────────────────────────────────────────────────────────
# Four metres of rail. The lower three quarters are its side, by height from foot to head; the rest is its head, across.
RAIL_SIDE = 0.75

def rail(folder):
    w, h, rng = 1024, 256, np.random.default_rng(9); x, v = grid(w, h, 4.0, 1.0); rust = Source(folder, "Rust004", 0.8, even=0.3)
    up = np.clip(v / 0.72, 0, 1); across = (v - 0.77) / 0.22 * 0.072 - 0.036                    # as a share of 0.166 m; m from the middle of the head
    n, fine = noise(rng, x, v, 0.5, 4.0, 1.0), noise(rng, x, v * 0.25, 0.04, 4.0, 0.25)
    side = rgb("#3d3028") * (0.25 + 0.75 * rust.grain(x, up * 0.17) ** np.array([0.7, 0.8, 0.9])) * (0.65 + 0.7 * n)[..., None] * (0.75 + 0.5 * fine)[..., None]
    side = mix(side, rgb("#6b5b4c") * (0.6 + 0.8 * fine)[..., None], 0.6 * smooth(0.35, 0.02, up) * (0.4 + 0.8 * n))      # dust settles on the foot
    side = mix(side, rgb("#241c16"), 0.75 * smooth(0.60, 0.72, up) * smooth(0.90, 0.80, up))                              # and none gets under the head
    # Wheels run on a band that is not in the middle, and leave its edges brown.
    wander = 0.0015 * np.sin(x * math.pi / 2) + 0.003 * (n - 0.5)
    bright = smooth(0.021, 0.0165, np.abs(across - 0.005 - wander) + 0.002 * (fine - 0.5))
    lines = noise(rng, x * 0.05, v, 0.012, 0.2, 1.0, 2); steel = np.array([0.84, 0.82, 0.79]) * (0.86 + 0.28 * lines)[..., None]
    top = mix(rgb("#5f4836") * (0.75 + 0.5 * fine)[..., None], steel, bright); head = v > RAIL_SIDE
    colour = np.where(head[..., None], top, side); metal, rough = np.where(head, bright, 0), np.where(head, mix(0.75, 0.24 + 0.14 * lines, bright), 0.85)
    save("rail", colour, 82); save("rail-metal", np.stack([np.ones_like(metal), rough, metal], -1), 80, (512, 256), raw=True)


# ── Platforms ───────────────────────────────────────────────────────────────
# Eight metres along. From the top, for a rebuilt station and then for a country one: the wall, 1.1 m high; the coping, across and then its face; the strip.
EDGE_M, WALL_PX, COPING_PX, FACE_PX, STRIP_PX, SPARE_PX = 8.0, 256, 96, 40, 104, 16

def edge(folder):
    w, rng = 2048, np.random.default_rng(17); parts, heights = [], []
    plain, wall = Source(folder, "Concrete044D", 1.6), Source(folder, "concrete_wall_007", 2.0, even=0.5)
    for country in (False, True):
        joint = lambda x, every, half=0.004: smooth(half, half * 0.4, np.abs(np.mod(x + every / 2, every) - every / 2))
        # The wall: panels of concrete, or old whitewash; streaks run down it, and the foot is black with brake dust.
        x, y = grid(w, WALL_PX, EDGE_M, 1.1); n, fine = noise(rng, x, y, 0.8, EDGE_M, 1.1), noise(rng, x, y, 0.06, EDGE_M, 1.1)
        runs = noise(rng, x, y * 0.08, 0.07, EDGE_M, 1.1, 2) * 0.6 + noise(rng, x, y * 0.05, 0.35, EDGE_M, 1.1, 2) * 0.4
        body = rgb("#aaa293" if country else "#9b968c") * wall.grain(x, y) * (0.8 + 0.4 * n)[..., None]
        if country: body = mix(body, rgb("#8c8071") * plain.grain(x, y), smooth(0.52, 0.6, fine * 0.4 + n * 0.6) * 0.9)
        streak = smooth(0.5, 0.75, runs) * smooth(0.1, 1.0, y + 0.3 * n); body = body * mix(np.ones(3), np.array([0.45, 0.40, 0.34]), streak * 0.75)
        foot = smooth(0.55, 0.05, y - 0.35 * (n - 0.5)); body = body * mix(np.ones(3), np.array([0.34, 0.27, 0.21]), foot * 0.85)
        body = body * mix(np.ones(3), np.array([0.35, 0.33, 0.30]), 0.8 * smooth(1.02, 1.10, y))                         # in the coping's shade
        gaps = joint(x, EDGE_M / 3 if country else 2.0, 0.006); body = body * (1 - 0.6 * gaps)[..., None]
        parts.append(body); heights.append(-0.004 * gaps + 0.0015 * fine)
        # The coping: concrete blocks, or longer cut stones, worn at their edge.
        length = EDGE_M / 6 if country else 1.0; tone = rng.random(64)
        for px, metres, face in ((COPING_PX, 0.38, False), (FACE_PX, 0.16, True)):
            x, y = grid(w, px, EDGE_M, metres); n, fine = noise(rng, x, y, 0.3, EDGE_M, metres), noise(rng, x, y, 0.03, EDGE_M, metres)
            block = np.floor(np.mod(x + length / 2, EDGE_M) / length).astype(int); own = 0.88 + 0.24 * tone[block + (32 if country else 0)]
            top = rgb("#b5aa9a" if country else "#aaa59b") * plain.grain(x + block * 0.37, y) ** 0.7 * (own * (0.82 + 0.36 * n))[..., None]
            gaps = joint(x + length / 2, length, 0.007 if country else 0.004); wear = smooth(0.05, 0.0, y - 0.03 * fine) if not face else smooth(0.05, 0.0, y - 0.02 * fine)
            top = top * mix(np.ones(3), np.array([0.5, 0.42, 0.35]), wear * 0.8) * (1 - 0.65 * gaps)[..., None]
            if face: top = top * mix(np.ones(3), np.array([0.5, 0.44, 0.38]), smooth(0.45, 0.8, noise(rng, x, y * 0.1, 0.09, EDGE_M, metres, 2)) * 0.8)
            parts.append(top); heights.append(-0.004 * gaps + 0.001 * fine)
        # The strip: yellow paint, on ribs where the station was rebuilt, worn off where people wait.
        x, y = grid(w, STRIP_PX, EDGE_M, 0.4); n, fine = noise(rng, x, y, 0.5, EDGE_M, 0.4), noise(rng, x, y, 0.025, EDGE_M, 0.4)
        ribs = np.zeros_like(x) if country else smooth(0.35, 0.75, 0.5 + 0.5 * np.cos(y / 0.05 * 2 * math.pi)); gaps = joint(x, 0.4, 0.003) * (0 if country else 1)
        under = rgb("#8f887c") * plain.grain(x, y); paint = rgb("#c99a2e") * (0.85 + 0.3 * n)[..., None]
        kept = smooth(0.24, 0.42, fine * 0.55 + n * 0.45 + 0.08 * ribs) * (0.85 if country else 0.96); top = mix(under, paint, kept)
        top = top * mix(np.ones(3), np.array([0.55, 0.5, 0.44]), 0.55 * (1 - ribs) * (0.4 + 0.6 * fine) + 0.3 * smooth(0.5, 0.8, n)) * (1 - 0.55 * gaps)[..., None]
        parts.append(top); heights.append(0.004 * ribs - 0.003 * gaps + 0.0006 * kept)
        parts.append(np.repeat(top[-1:], SPARE_PX, 0)); heights.append(np.repeat(heights[-1][-1:], SPARE_PX, 0))
    save("edge", np.concatenate(parts), 78); save("edge-normal", np.concatenate([slope(h, EDGE_M, h.shape[0] * EDGE_M / w) for h in heights]), 80, (1024, 512), normal=True)


def paving(folder):
    """Concrete flags of 40 cm, 6.4 m by 3.2: no two alike, a few newer, dirt in the joints and where water stands."""
    w, h, rng = 2048, 1024, np.random.default_rng(5); W, H, F = 6.4, 3.2, 0.4; x, y = grid(w, h, W, H); speck = Source(folder, "granular_concrete", 1.6, even=0.1)
    j = np.floor(y / F).astype(int); x = np.mod(x + (j % 2) * F / 2, W); i = np.floor(x / F).astype(int); k = j * 16 + i; tone, warm, tilt = rng.random(128), rng.random(128), rng.normal(0, 0.006, (128, 2))
    u, v = np.mod(x, F), np.mod(y, F); rim = np.minimum(np.minimum(u, F - u), np.minimum(v, F - v)); n, fine = noise(rng, x, y, 1.1, W, H), noise(rng, x, y, 0.05, W, H)
    top = mix(rgb("#8f8a82"), rgb("#928a7f"), warm[k]) * speck.grain(x + tone[k] * 1.6, y + warm[k] * 1.6) * (0.88 + 0.16 * tone[k] + 0.14 * (rng.random(128) > 0.95)[k])[..., None]
    gap = smooth(0.0035, 0.001, rim); dirt = smooth(0.03, 0.0, rim - 0.015 * fine) * (0.35 + 0.65 * n); top = top * mix(np.ones(3), np.array([0.6, 0.54, 0.46]), dirt * 0.7) * (0.82 + 0.36 * n)[..., None]
    top = mix(top, rgb("#4b4438") * (0.7 + 0.6 * fine)[..., None], gap * 0.75)
    for _ in range(90):                                                                                                  # chewing gum and drips
        cx, cy, r = rng.random() * W, rng.random() * H, 0.008 + 0.012 * rng.random(); d = np.hypot(np.mod(x - cx + W / 2, W) - W / 2, np.mod(y - cy + H / 2, H) - H / 2); top = top * (1 - 0.4 * smooth(r, r * 0.6, d))[..., None]
    flat = slope(-0.004 * gap, W, H); flat[..., :2] += tilt[k]
    save("paving", top, 74); save("paving-normal", both(flat, speck.at("normal", x, y), 0.6), 78, (1024, 512), normal=True)


def cement(folder):
    """What a country platform is laid with: cement cast in bays of 2 m, 4 m square, patched and cracked."""
    px, rng = 1024, np.random.default_rng(8); S = 4.0; x, y = grid(px, px, S, S); coat = Source(folder, "scuffed_cement", 2.0, even=0.4); speck = Source(folder, "granular_concrete", 1.6, even=0.1)
    n, m, fine = noise(rng, x, y, 1.3, S, S), noise(rng, x, y, 0.4, S, S), noise(rng, x, y, 0.05, S, S)
    top = rgb("#a1978a") * coat.grain(x, y) ** 0.9 * speck.grain(x, y) ** 0.6 * (0.76 + 0.48 * n)[..., None]
    joint = np.maximum(smooth(0.007, 0.003, np.abs(np.mod(x + 1, 2) - 1)), smooth(0.007, 0.003, np.abs(np.mod(y + 1, 2) - 1)))
    crack = np.zeros_like(x)
    for x0, y0, long, a in ((0.2, 0.9, 1.7, 0.5), (1.3, 1.35, 0.8, 2.3), (2.5, 2.2, 1.4, 1.2), (3.2, 0.3, 1.1, 1.9), (0.7, 3.4, 1.0, -0.4)):
        u, v = np.mod(x - x0 + S / 2, S) - S / 2, np.mod(y - y0 + S / 2, S) - S / 2; u, v = u * math.cos(a) + v * math.sin(a), -u * math.sin(a) + v * math.cos(a)
        wide = 0.004 * smooth(0, 0.2, u) * smooth(long, long * 0.5, u); crack = np.maximum(crack, smooth(wide + 0.002, wide * 0.4, np.abs(v - 0.22 * (n - 0.5) - 0.12 * (m - 0.5) - 0.025 * (fine - 0.5))) * (wide > 0.0004))
    stain = smooth(0.55, 0.72, m); top = top * mix(np.ones(3), np.array([0.62, 0.56, 0.48]), 0.6 * stain)
    top = mix(top, rgb("#4a4636") * (0.6 + 0.8 * fine)[..., None], np.maximum(joint, crack * 0.8) * 0.85)
    save("cement", top, 76); save("cement-normal", both(slope(-0.005 * np.maximum(joint, crack), S, S), coat.at("normal", x, y), 0.8), 78, (512, 512), normal=True)


def stains(folder):
    """What water, feet and years leave on any large surface, as a share of the light. It is laid over others at a size of its own, so that they repeat together only far apart."""
    px, rng = 512, np.random.default_rng(3); S = 1.0; x, y = grid(px, px, S, S); n, m, fine = noise(rng, x, y, 0.33, S, S, 4), noise(rng, x, y, 0.12, S, S, 3), noise(rng, x, y, 0.02, S, S)
    v = 0.72 + 0.56 * n; v = v - 0.16 * smooth(0.5, 0.62, m) * (0.5 + 0.5 * fine); v = v + 0.10 * smooth(0.40, 0.30, m)
    for _ in range(26):
        cx, cy, r = rng.random(3); r = 0.01 + 0.035 * r ** 2; d = np.hypot(np.mod(x - cx + S / 2, S) - S / 2, np.mod(y - cy + S / 2, S) - S / 2) + 0.012 * (fine - 0.5); v = v - (0.05 + 0.12 * rng.random()) * smooth(r, r * 0.7, d)
    save("stains", np.clip(v, 0.35, 1), 76)


# ── Earth, rock and walls of stone ──────────────────────────────────────────
def natural(folder, name, out, mean, even, shade, strength, quality=74, tone=1.0):
    """A photographed ground or wall as it is, in the colour that is about right for it here, with no light and dark patches that would show where it repeats."""
    px = 1024; it = Source(folder, name, 1.0, px, even=even); c = it.colour / it.mean; g = grey(c)[..., None]
    h = it.height; h = np.clip((h - np.percentile(h, 3)) / (np.percentile(h, 97) - np.percentile(h, 3)), 0, 1)[..., None]
    c = (g + (c - g) * 0.8) ** tone * (1 - shade + 2 * shade * h)
    save(out, c / c.reshape(-1, 3).mean(0) * mean, quality); save(f"{out}-normal", both(np.dstack([np.zeros((px, px, 2)), np.ones((px, px))]), it.normal, strength), 74, (512, 512), normal=True)

# The rock pictures are made for a middle grey: what a region's rock is coloured like is the shader's.
def earth(folder): natural(folder, "dry_ground_rocks", "earth", rgb("#8a7a66"), 0.3, 0.25, 1.0)
def schist(folder): natural(folder, "cliff_side", "schist", rgb("#8c8780"), 0.35, 0.35, 1.2)
def boulder(folder): natural(folder, "rock_face_03", "boulder", rgb("#8c8780"), 0.35, 0.3, 1.2)
def rubble(folder): natural(folder, "rustic_stone_wall_02", "rubble", rgb("#857d72"), 0.4, 0.25, 1.0)
def ashlar(folder): natural(folder, "rustic_stone_wall", "ashlar", rgb("#958d80"), 0.4, 0.2, 1.0)


def formwork(folder):
    """Concrete as it came out of its boards, in panels of 2.5 m, that rain has run down for years."""
    px, S, rng = 1024, 5.0, np.random.default_rng(31); x, y = grid(px, px, S, S); wall = Source(folder, "concrete_wall_007", 2.5, even=0.5); joint = lambda v, every, half: smooth(half, half * 0.4, np.abs(np.mod(v + every / 2, every) - every / 2))
    n, m, fine = noise(rng, x, y, 1.6, S, S, 4), noise(rng, x, y, 0.4, S, S), noise(rng, x, y, 0.04, S, S)
    panel = (np.floor(x / 2.5) + 2 * np.floor(y / 1.25)).astype(int) % 8; tone = 0.93 + 0.14 * rng.random(8)
    body = rgb("#a09a8f") * wall.grain(x, y) * (tone[panel] * (0.84 + 0.32 * n))[..., None]
    runs = noise(rng, x, y * 0.06, 0.09, S, S, 3) * 0.55 + noise(rng, x, y * 0.05, 0.5, S, S, 2) * 0.45; body = body * mix(np.ones(3), np.array([0.5, 0.46, 0.40]), smooth(0.5, 0.78, runs) * (0.45 + 0.5 * m))
    body = body * mix(np.ones(3), np.array([0.72, 0.60, 0.46]), 0.5 * smooth(0.66, 0.8, m))
    gaps = np.maximum(joint(x, 2.5, 0.009), joint(y, 1.25, 0.007)); boards = 0.25 * joint(y, 1.25 / 8, 0.004); hole = smooth(0.022, 0.015, np.hypot(np.mod(x, 1.25) - 0.625, np.mod(y, 1.25) - 0.625))
    body = body * (1 - 0.5 * gaps - 0.3 * boards - 0.6 * hole)[..., None]
    save("formwork", body, 74); save("formwork-normal", both(slope(-0.006 * gaps - 0.002 * boards - 0.02 * hole + 0.0012 * fine, S, S), wall.at("normal", x, y), 1.0), 74, (512, 512), normal=True)


def steel(folder):
    """Three things at once, each about a middle of a half: the flowers of zinc with what has run down it, where rust begins, and the grain of concrete."""
    px, S, rng = 512, 2.0, np.random.default_rng(12); x, y = grid(px, px, S, S)
    n = 1600; at = rng.random((n, 2)) * S; own = rng.random(n); near = np.full((px, px), 9.0); zinc = np.zeros((px, px))
    for (cx, cy), v in zip(at, own):
        d = np.hypot(np.mod(x - cx + S / 2, S) - S / 2, np.mod(y - cy + S / 2, S) - S / 2); won = d < near; near[won] = d[won]; zinc[won] = v
    broad, fine = noise(rng, x, y, 0.5, S, S, 4), noise(rng, x, y, 0.02, S, S, 2); runs = noise(rng, x, y * 0.08, 0.03, S, S, 3)
    zinc = 0.5 + 0.16 * (zinc - 0.5) + 0.5 * (broad - 0.5) - 0.35 * smooth(0.5, 0.75, runs) + 0.12 * (fine - 0.5)
    rust = 0.5 + 0.7 * (noise(rng, x, y, 0.16, S, S, 5) - 0.5) + 0.3 * (runs - 0.5); wall = grey(Source(folder, "Concrete044D", 1.0).grain(x, y))
    save("steel", np.dstack([zinc, rust, 0.5 * wall * (0.75 + 0.5 * broad)]), 82, raw=True)


# ── Commands ────────────────────────────────────────────────────────────────
MADE = {"ballast": ballast, "smear": smear, "stone": stone, "sleepers": sleepers, "rail": rail, "edge": edge, "paving": paving, "cement": cement, "stains": stains,
    "earth": earth, "schist": schist, "boulder": boulder, "rubble": rubble, "ashlar": ashlar, "formwork": formwork, "steel": steel}

def raw(url):
    time.sleep(0.5)
    return urllib.request.urlopen(urllib.request.Request(url, headers=AGENT), timeout=120).read()

def fetch(folder):
    for name in SOURCES:
        d = os.path.join(folder, name)
        if os.path.exists(f"{d}/colour.jpg"): continue
        os.makedirs(d, exist_ok=True)
        if from_acg(name):
            pack = zipfile.ZipFile(io.BytesIO(raw(f"https://ambientcg.com/get?file={name}_2K-JPG.zip")))
            for ours, theirs in (("colour", "Color"), ("normal", "NormalGL"), ("height", "Displacement")):
                with open(f"{d}/{ours}.jpg", "wb") as f: f.write(pack.read(f"{name}_2K-JPG_{theirs}.jpg"))
        else:
            files = json.loads(raw(f"https://api.polyhaven.com/files/{name}"))
            for ours, theirs in (("colour", "Diffuse"), ("normal", "nor_gl"), ("height", "Displacement")):
                with open(f"{d}/{ours}.jpg", "wb") as f: f.write(raw(files[theirs]["2k"]["jpg"]["url"]))
        print(name)

if __name__ == "__main__":
    if len(sys.argv) < 3 or sys.argv[1] not in ("fetch", "make"): sys.exit(__doc__)
    if sys.argv[1] == "fetch": fetch(sys.argv[2])
    else:
        for name in sys.argv[3:] or MADE: MADE[name](sys.argv[2])
        with open(os.path.join(OUT, "credits.json"), "w") as f:
            json.dump([dict(title=s["title"], by=s["by"], site="ambientCG" if from_acg(name) else "Poly Haven", licence="CC0 1.0",
                link=f"https://ambientcg.com/view?id={name}" if from_acg(name) else f"https://polyhaven.com/a/{name}", used=s["used"]) for name, s in SOURCES.items()], f, indent=2, ensure_ascii=False); f.write("\n")
