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
    "medieval_red_brick": dict(title="Medieval Red Brick", by=["Rob Tuytel"], used="vaults of tunnels"),
    "asphalt_01": dict(title="Asphalt 01", by=["Dario Barresi", "Charlotte Baglioni"], used="roads"),
    "gravel_road": dict(title="Gravel Road", by=["Amal Kumar"], used="tracks and the verges of roads"),
    "clay_roof_tiles_02": dict(title="Clay Roof Tiles 02", by=["Amal Kumar"], used="newer roofs"),
    "clay_roof_tiles": dict(title="Clay Roof Tiles", by=["Amal Kumar"], used="older roofs"),
    "white_plaster_02": dict(title="White Plaster 02", by=["Rob Tuytel"], used="plaster of houses"),
    "painted_plaster_wall": dict(title="Painted Plaster Wall", by=["Amal Kumar"], used="plaster of houses"),
    "worn_corrugated_iron": dict(title="Worn Corrugated Iron", by=["Jenelle van Heerden", "Dimitrios Savva"], used="sheds"),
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
def brick(folder): natural(folder, "medieval_red_brick", "brick", rgb("#7d5546"), 0.3, 0.25, 1.0, quality=66)


def seep(folder):
    """What water does to a tunnel's lining, 8 m along it and 8 m up: where it is damp, the lime that runs down from its joints, and how soot lies on it."""
    px, S, rng = 512, 8.0, np.random.default_rng(44); x, y = grid(px, px, S, S); damp = noise(rng, x, y * 0.6, 1.9, S, S, 5); lime = np.zeros((px, px)); fine = noise(rng, x, y, 0.09, S, S, 3)
    for _ in range(70):
        # A run begins at a joint, sharp, and thins on its way down. The picture's rows go down the wall.
        cx, top, long, wide = rng.random() * S, rng.random() * S, 0.6 + 3.4 * rng.random() ** 2, 0.02 + 0.09 * rng.random() ** 2
        down = np.mod(y - top, S); lean = 0.05 * np.sin(down * 3 + cx) * down; across = np.mod(x - cx + lean + S / 2, S) - S / 2
        lime = np.maximum(lime, np.exp(-(across / (wide * (1 + 0.5 * down))) ** 2) * smooth(0, 0.05, down) * np.clip(1 - down / long, 0, 1) ** 1.4 * (0.35 + 0.65 * rng.random()))
    save("seep", np.dstack([np.clip(0.5 + 1.5 * (damp - 0.5), 0, 1), np.clip(lime * (0.6 + 0.8 * fine), 0, 1), np.clip(0.5 + 1.3 * (0.6 * noise(rng, x, y, 0.8, S, S, 4) + 0.4 * fine - 0.5), 0, 1)]), 76, raw=True)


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


# ── What houses are faced with ──────────────────────────────────────────────
FACE_PX, BIG = 512, 4                   # a layer, and how much larger it is drawn at first
LAYERS = ["plain", "windows", "door", "balconies", "shopfront", "sheeting", "offices", "tall", "arches", "church", "glass", "concrete", "tiles", "metal", "soffit", "gravel",
          "oldtiles", "azulejo", "rubble", "ashlar", "panes", "doors", "glazing"]          # as FACINGS in src/route/houses.ts

class Front:
    """A picture of a front being drawn, a fourth part of it a bay wide and a floor high, with what is lit after dark on a sheet of its own. Lengths are parts of a bay of 128."""
    def __init__(self, seed, base):
        from PIL import ImageDraw
        n = FACE_PX * BIG; self.rng = np.random.default_rng(seed); self.im = Image.new("RGB", (n, n), base); self.lit = Image.new("L", (n, n), 0); self.shade = Image.new("L", (n, n), 128)
        self.d, self.l, self.s = (ImageDraw.Draw(i) for i in (self.im, self.lit, self.shade))
    def box(self, x, y, w, h, c, on=None):
        if w > 0 and h > 0: (on or self.d).rectangle([x * BIG, y * BIG, (x + w) * BIG - 1, (y + h) * BIG - 1], fill=c)
    def dark(self, x, y, w, h, by):
        """Darker, or lighter if less than 0, by so many of 128."""
        self.box(x, y, w, h, int(128 - by), self.s)
    def grade(self, x, y, w, h, top, foot):
        for k in range(int(h * BIG)): f = k / (h * BIG); self.d.line([x * BIG, y * BIG + k, (x + w) * BIG - 1, y * BIG + k], fill=tuple(int(a + f * (b - a)) for a, b in zip(top, foot)))
    def cells(self, draw):
        for j in range(4):
            for i in range(4): draw(i * 128, j * 128, i, j)

    def pane(self, x, y, w, h, lit, blind=0.0, leaves=2, frame=2.4, colour="#e6e4de", curtain=True, bars=0):
        r = self.rng; up = int(r.integers(-14, 14)); self.grade(x, y, w, h, (104 + up, 118 + up, 128 + up), (36, 43, 50))
        if r.random() < 0.6:                                        # what stands across the street
            for k in range(3): a, top = r.random() * 0.8, 0.5 + 0.35 * r.random(); self.box(x + a * w, y + h * top, w * (0.2 + 0.2 * r.random()) if a < 0.6 else w * (1 - a), h * (1 - top), tuple(int(v) for v in np.array([54, 58, 60]) + r.integers(-12, 12)))
        if curtain and r.random() < 0.55:
            for a, b in ((0, 0.12 + 0.3 * r.random()), (0.88 - 0.3 * r.random(), 1)):
                for k in range(int((b - a) * w)): v = int(150 + 16 * math.sin(k * 1.3) + r.integers(-6, 6)); self.box(x + a * w + k, y, 1, h, (v, v - 3, v - 10))
        for k in range(leaves + 1): self.box(min(x + w - frame, max(x, x + k * w / leaves - frame / 2)), y, frame, h, colour)
        for k in range(bars): self.box(x, y + (k + 1) * h / (bars + 1), w, frame * 0.6, colour)
        self.box(x, y, w, frame, colour); self.box(x, y + h - frame * 1.4, w, frame * 1.4, colour)
        down = h * blind
        if down > 1:
            v = int(r.integers(196, 226)); self.box(x, y, w, down, (v, v - 2, v - 8))
            for k in np.arange(2.2, down, 2.2): self.dark(x, y + k, w, 0.5, 34)
            self.dark(x, y + down, w, 1.6, 40)
        self.dark(x, y, w, 3.4, 52); self.dark(x, y, 1.6, h, 30)
        if lit and blind < 0.8:                                     # lightest under the lamp; the frame is dark before it
            most, side = int(r.integers(130, 235)), r.random()
            for k in range(int(w)):
                for q in range(4): self.box(x + k, y + down + q * (h - down) / 4, 1, (h - down) / 4, int(most * (1.08 - 0.13 * q) * (0.86 + 0.14 * math.sin(k * 1.3)) * (0.75 + 0.35 * (1 - abs(k / w - side)))), self.l)
            for k in range(leaves + 1): self.box(min(x + w - frame, max(x, x + k * w / leaves - frame / 2)), y, frame, h, 12, self.l)
            for k in range(bars): self.box(x, y + (k + 1) * h / (bars + 1), w, frame * 0.6, 12, self.l)
            self.box(x, y, w, frame, 12, self.l); self.box(x, y + h - frame * 1.4, w, frame * 1.4, 12, self.l)

    def opening(self, x, y, w, h, lit, stone="#cfc8ba", wide=5, sill=True, **more):
        if wide:
            self.box(x - wide, y - wide, w + 2 * wide, h + 2 * wide, stone); self.dark(x - wide, y - wide - 0.7, w + 2 * wide, 0.7, 20); self.dark(x + w + wide, y - wide, 0.8, h + 2 * wide, 26)
        self.pane(x, y, w, h, lit, **more)
        if sill:
            self.box(x - wide - 2, y + h, w + 2 * wide + 4, 3.6, "#d6d0c4"); self.dark(x - wide - 2, y + h + 3.6, w + 2 * wide + 4, 3, 52)
            for a in (x - wide - 1, x + w + wide - 2): self.run(a + self.rng.random() * 2, y + h + 5, 3 + 3 * self.rng.random(), 14 + 26 * self.rng.random())

    def run(self, x, y, w, long):
        """Where water leaves dirt behind it."""
        for k in range(int(long)): self.dark(x + 0.4 * math.sin(k / 5), y + k, w, 1, 26 * (1 - k / long))

    def door(self, x, foot, w, h, colour, stone="#cfc8ba", wide=5):
        self.box(x - wide, foot - h - wide, w + 2 * wide, h + wide, stone); self.box(x, foot - h, w, h, colour); self.dark(x, foot - h, w, 3, 50); self.dark(x + w / 2 - 0.5, foot - h, 1, h, 50)
        for a in (0.1, 0.56):
            for b, c in ((0.08, 0.34), (0.5, 0.42)): self.dark(x + a * w, foot - h * (1 - b), w * 0.34, h * c, 16); self.dark(x + a * w, foot - h * (1 - b), w * 0.34, 1.2, 40)
        self.box(x + w / 2 + 2, foot - h * 0.48, 1.6, 4, "#b9ad86"); self.dark(x - wide, foot - 6, w + 2 * wide, 6, 24)

    def done(self, grain=None):
        im = self.im.resize((FACE_PX, FACE_PX), Image.LANCZOS); c = linear(np.asarray(im, np.float32) / 255) * (np.asarray(self.shade.resize((FACE_PX, FACE_PX), Image.LANCZOS), np.float32) / 128)[..., None]
        if grain is not None: c = c * grain
        return c, np.asarray(self.lit.resize((FACE_PX, FACE_PX), Image.BOX), np.float32) / 255


def facings(folder):
    n = FACE_PX; x, y = grid(n, n, 4.0, 4.0); rng = np.random.default_rng(9); none = np.zeros((n, n), np.float32)
    worn, clean = Source(folder, "white_plaster_02", 4.0, n, even=1.6), Source(folder, "painted_plaster_wall", 2.0, n, even=0.8)
    soft = lambda g, by: 1 + by * (grey(g)[..., None] - 1) + 0.35 * by * (g - grey(g)[..., None])
    grain = soft(worn.grain(x, y), 0.4) * soft(clean.grain(x, y), 0.6) * (0.97 + 0.06 * noise(rng, x, y, 1.3, 4, 4, 4))[..., None]
    WALL, lit_ = "#f6f3ec", lambda i, j: (i * 7 + j * 5) % 11 < 3
    STONES, DOORS = ["#cbc3b4", "#c2bcb0", "#d4cdbf", "#bdb6a8"], ["#5a4330", "#3c5040", "#6a312b", "#3f464c"]
    def photo(name, metres, colour, repeat=1.0, even=None, keep=0.8, deep=0.35):
        it = Source(folder, name, metres, n, even=even); u, v = grid(n, n, 4.0, 4.0); g = it.at("colour", u, v) / it.mean; h = it.at("height", u, v); h = np.clip((h - np.percentile(h, 3)) / (np.percentile(h, 97) - np.percentile(h, 3)), 0, 1)[..., None]
        return (grey(g)[..., None] + (g - grey(g)[..., None]) * keep) * (1 - deep + 2 * deep * h) * colour
    out = {"plain": (rgb(WALL) * grain, none)}

    f = Front(1, WALL)
    def w1(x, y, i, j): f.opening(x + 42, y + 30, 44, 58, lit_(i, j), stone=STONES[(i + 2 * j) % 4], blind=float(f.rng.choice([0, 0, 0, 0.35, 0.6, 1.0])), leaves=2)
    f.cells(w1); out["windows"] = f.done(grain)

    f = Front(2, WALL)
    def w2(x, y, i, j):
        if i == j or ((i + 2) % 4 == (j + 1) % 4 and j % 2): f.door(x + 42, y + 126, 42, 90, DOORS[j], stone=STONES[(i + j) % 4])
        else: f.opening(x + 42, y + 32, 44, 56, lit_(i, j + 1), stone=STONES[(i + j) % 4], blind=float(f.rng.choice([0, 0, 0.5, 1.0])))
        f.box(x, y + 108, 42 if (i == j) else 128, 20, "#c9c3b7") if not (i == j or ((i + 2) % 4 == (j + 1) % 4 and j % 2)) else (f.box(x, y + 108, 37, 20, "#c9c3b7"), f.box(x + 89, y + 108, 39, 20, "#c9c3b7"))
        f.dark(x, y + 122, 128, 6, 24)
    f.cells(w2); out["door"] = f.done(grain)

    f = Front(3, WALL)
    def w3(x, y, i, j):
        if i % 2: f.opening(x + 32, y + 32, 64, 52, lit_(i, j), stone="#dcd8ce", wide=2.5, blind=float(f.rng.choice([0, 0, 0.3, 0.7, 1.0]))); return
        if (i + j) % 5 == 2:                                        # a balcony that was glazed in
            f.box(x + 4, y + 20, 120, 104, "#d9d6ce"); f.pane(x + 8, y + 24, 112, 54, lit_(i, j), leaves=5, colour="#eceae4"); f.box(x + 4, y + 80, 120, 44, "#dfdbd2"); f.dark(x + 4, y + 78, 120, 2, 40)
        else:
            f.box(x + 4, y + 8, 120, 116, "#8b877f"); f.dark(x + 4, y + 8, 120, 26, 56); f.dark(x + 4, y + 34, 120, 20, 26); f.pane(x + 22, y + 22, 84, 96, lit_(i, j), leaves=3, blind=float(f.rng.choice([0, 0, 0.3, 0.8])))
            f.box(x + 3, y + 78, 122, 42, "#e2ded5"); f.dark(x + 3, y + 82, 122, 1, 20); f.box(x + 2, y + 75, 124, 4, "#cfcac0"); f.dark(x + 3, y + 79, 122, 1.4, 34)
        f.box(x + 2, y + 119, 124, 7, "#d2cdc3"); f.dark(x + 2, y + 126, 124, 2, 60)
        for k in range(3): f.run(x + 8 + 110 * f.rng.random(), y + 84, 2 + 3 * f.rng.random(), 34 * f.rng.random())
    f.cells(w3); out["balconies"] = f.done(grain)

    f = Front(4, "#c4beb2")
    def w4(x, y, i, j):
        if (i + j) % 3 == 2:
            f.box(x + 8, y + 32, 112, 96, "#b1b2ad")
            for k in np.arange(3, 96, 4.5): f.dark(x + 8, y + 32 + k, 112, 1.2, 40)
        else: f.pane(x + 8, y + 36, 112, 90, (i + j) % 3 == 0, leaves=3, colour="#8f9190", curtain=False)
        f.box(x + 4, y + 12, 120, 20, ["#4c5a68", "#7a6857", "#5a6a5e", "#8a4f45"][(i + 2 * j) % 4]); f.dark(x + 4, y + 32, 120, 4, 56)
        for k in range(6): f.box(x + 20 + k * 14, y + 18, 9, 7, "#e9e6dd")
    f.cells(w4); out["shopfront"] = f.done(grain)

    iron = photo("worn_corrugated_iron", 1.8, rgb("#dcdcd6"), even=0.6, keep=0.5, deep=0.22); f = Front(5, "#ffffff"); mask = Front(5, "#000000")
    for i in range(4): f.pane(i * 128 + 8, 60, 112, 50, i == 1, leaves=4, curtain=False, colour="#aeb2b2"); mask.box(i * 128 + 8, 60, 112, 50, "#ffffff")
    f.box(276, 242, 92, 270, "#7c8486"); mask.box(276, 242, 92, 270, "#ffffff")
    for k in range(242, 512, 18): f.dark(276, k, 92, 2, 44)
    f.dark(276, 242, 92, 6, 60); f.dark(0, 486, 512, 26, 34); f.dark(0, 0, 512, 7, 30); f.dark(0, 7, 512, 5, 50)
    (a, l), (b, _) = f.done(), mask.done(); shade = np.asarray(f.shade.resize((n, n), Image.LANCZOS), np.float32)[..., None] / 128; out["sheeting"] = (a * b + iron * shade * (1 - b), l)

    f = Front(6, WALL)
    def w6(x, y, i, j): f.pane(x, y + 32, 128, 64, lit_(i, j) or lit_(j, i), leaves=3, blind=float(f.rng.choice([0, 0, 0, 0.4])), colour="#a9adad", bars=1); f.box(x, y + 96, 128, 4, "#cbc6bb"); f.dark(x, y + 100, 128, 3, 40)
    f.cells(w6); out["offices"] = f.done(grain)

    f = Front(7, WALL)
    def w7(x, y, i, j): f.opening(x + 32, y + 18, 64, 84, lit_(i, j), stone=STONES[(i + j) % 2], wide=6, bars=2); f.dark(x, y + 120, 128, 1.5, 20)
    f.cells(w7); out["tall"] = f.done(grain)

    f = Front(8, WALL)
    def w8(x, y, i, j):
        f.box(x, y + 112, 128, 16, "#b9b1a2"); f.door(x + 40, y + 127, 48, 100, ["#3f5342", "#5a4330"][j % 2], stone="#c5bdae", wide=7)
        for a in (45, 66): f.pane(x + a, y + 32, 17, 52, i != 2, leaves=1, curtain=False, colour=["#3f5342", "#5a4330"][j % 2], bars=3)
    f.cells(w8); out["arches"] = f.done(grain)

    f = Front(10, WALL); f.box(0, 478, 512, 34, "#c0b8a8"); f.box(0, 0, 512, 12, "#c0b8a8"); f.dark(0, 12, 512, 4, 40)
    for i in (0, 2):
        x0 = i * 128 + 64
        for grow, c in ((7, "#c0b8a8"), (0, "#39424a")): r = 17 + grow; f.d.ellipse([(x0 - r) * BIG, (150 - r) * BIG, (x0 + r) * BIG, (150 + r) * BIG], fill=c); f.box(x0 - r, 150, 2 * r, 130 + grow, c)
        for k in range(3): f.box(x0 - 9 + 8.5 * k, 136, 1.2, 144, "#878c8c")
        for k in range(8): f.box(x0 - 17, 150 + 17 * k, 34, 1.2, "#878c8c")
        if i: f.box(x0 - 17, 150, 34, 130, 90, f.l)
    out["church"] = f.done(grain)

    f = Front(11, "#c6d1cd")
    for k in range(0, 512, 64): f.box(k, 0, 4, 512, "#eceeea"); f.box(0, k, 512, 4, "#eceeea")
    out["glass"] = f.done(0.9 + 0.2 * noise(rng, x, y, 0.8, 4, 4)[..., None])
    wall = Source(folder, "concrete_wall_007", 2.0, n, even=0.5); runs = noise(rng, x, y * 0.07, 0.12, 4, 4, 3); f = Front(12, "#d8d4cb")
    for k in range(0, 512, 128): f.dark(0, k, 512, 1.6, 46); f.dark(k, 0, 1.4, 512, 40)
    out["concrete"] = f.done(wall.grain(x, y) * (1 - 0.35 * smooth(0.5, 0.8, runs))[..., None] * (0.86 + 0.28 * noise(rng, x, y, 1.0, 4, 4))[..., None])
    moss = lambda c, by: mix(c, np.array([0.8, 0.78, 0.5]) * grey(c)[..., None] * 0.9, by * smooth(0.46, 0.7, 0.45 * noise(rng, x, y, 0.8, 4, 4, 3) + 0.55 * noise(rng, x, y, 0.13, 4, 4, 3)))
    out["tiles"] = (moss(photo("clay_roof_tiles_02", 2.0, rgb("#a8705a"), even=0.8, keep=0.45, deep=0.4), 0.5), none)
    out["oldtiles"] = (moss(photo("clay_roof_tiles", 2.0, rgb("#8a6a5b"), even=0.8, keep=0.4, deep=0.4), 0.9), none)
    f = Front(13, "#e4e5e2")
    for k in range(0, 512, 32): f.dark(k, 0, 3, 512, 46); f.dark(k + 4, 0, 4, 512, -14)
    f.dark(0, 254, 512, 2, 30); dirt = (0.8 + 0.32 * noise(rng, x, y, 1.1, 4, 4, 4))[..., None] * (1 - 0.25 * smooth(0.5, 0.75, noise(rng, x, y * 0.1, 0.2, 4, 4)))[..., None]; out["metal"] = f.done(dirt)
    far = np.hypot(x - 2, y - 2) / 4; out["soffit"] = (out["metal"][0], np.interp(far, [0.05, 0.25, 0.62], [0.306, 0.18, 0.086]).astype(np.float32))
    gravel_ = Source(folder, "Rocks006", 1.0, n, even=0.3); out["gravel"] = (rgb("#9a948a") * gravel_.grain(x * 1.0, y) ** 0.8 * (0.75 + 0.5 * noise(rng, x, y, 1.2, 4, 4, 4))[..., None], none)

    # Tiles of 14 cm on fronts, in the blue and white, the green and the ochre of many towns: a star in a ring, made up. Its colour is the wall's paint.
    k = 28; u, v = np.mod(x / 4 * k, 1) - 0.5, np.mod(y / 4 * k, 1) - 0.5; r, a = np.hypot(u, v), np.arctan2(v, u); corner = np.hypot(np.abs(u) - 0.5, np.abs(v) - 0.5)
    ink = np.maximum(smooth(0.05, 0.02, np.abs(r - 0.27 - 0.06 * np.cos(8 * a))), np.maximum(smooth(0.24, 0.21, corner) - smooth(0.16, 0.13, corner), smooth(0.13, 0.1, r)))
    own = rng.random((k, k)); each = own[(np.floor(y / 4 * k) % k).astype(int), (np.floor(x / 4 * k) % k).astype(int)]; joint = smooth(0.485, 0.5, np.maximum(np.abs(u), np.abs(v)))
    out["azulejo"] = (np.ones((n, n, 1)) * mix(rgb("#f2efe6"), rgb("#5f7fa8"), 0.85 * ink) * (0.9 + 0.16 * each)[..., None] * (1 - 0.3 * joint)[..., None], none)
    out["rubble"] = (photo("rustic_stone_wall_02", 2.0, rgb("#a59c8f"), even=0.8, deep=0.3), none); out["ashlar"] = (photo("rustic_stone_wall", 2.0, rgb("#b8b1a4"), even=0.8, deep=0.25), none)

    # What is behind an opening near by, four to a layer; those on the right are lit.
    f = Front(14, "#444444")
    f.pane(0, 0, 256, 256, False, frame=13, leaves=2); f.pane(256, 0, 256, 256, True, frame=13, leaves=2); f.pane(0, 256, 256, 256, False, frame=13, leaves=2, blind=0.45); f.pane(256, 256, 256, 256, True, frame=13, leaves=2, blind=0.3); out["panes"] = f.done()
    f = Front(15, "#444444")
    for i, (cx, cy) in enumerate(((0, 0), (256, 0), (0, 256), (256, 256))):
        f.box(cx, cy, 256, 256, DOORS[i])
        for a in (0.05, 0.54):
            for b, c in ((0.06, 0.4), (0.54, 0.38)): f.dark(cx + a * 256, cy + b * 256, 105, c * 256, 14); f.dark(cx + a * 256, cy + b * 256, 105, 5, 44); f.dark(cx + a * 256, cy + b * 256, 6, c * 256, 34); f.dark(cx + a * 256, cy + (b + c) * 256 - 4, 105, 4, -30)
        f.dark(cx + 126, cy, 4, 256, 60); f.box(cx + 136, cy + 120, 8, 12, "#b9ad86"); f.dark(cx, cy + 236, 256, 20, 26)
    out["doors"] = f.done((0.85 + 0.3 * noise(rng, x * 4, y * 0.4, 0.3, 4, 4))[..., None])
    f = Front(16, "#444444")
    f.pane(0, 0, 256, 256, False, frame=8, leaves=3); f.pane(256, 0, 256, 256, True, frame=8, leaves=3); f.pane(0, 256, 256, 256, False, frame=6, leaves=5, bars=1); f.pane(256, 256, 256, 256, True, frame=7, leaves=2, curtain=False, colour="#8f9190"); out["glazing"] = f.done()

    strip = np.concatenate([np.dstack([shown(out[k][0]), out[k][1]])[::-1] for k in LAYERS])          # each from its foot up, as a card wants a stack of pictures
    path = os.path.join(OUT, "facings.webp"); Image.fromarray((np.clip(strip, 0, 1) * 255 + 0.5).astype(np.uint8), "RGBA").save(path, quality=80, method=6, exact=True, alpha_quality=60)
    print(f"facings {strip.shape[1]}x{strip.shape[0]} {os.path.getsize(path) // 1024} kB, {len(LAYERS)} layers")


def roads(folder):
    """What roads are laid with, one square on top of another: asphalt (3 m wide), granite setts in rows (1.6), pavements of small limestone cubes (1.5) and gravel (2). Red is how light, as half its mean; green and blue which way it leans."""
    n = 512; layers = []
    def layer(light, normal): v = light / light.mean() * 0.5; layers.append(np.dstack([np.clip(v, 0, 1), normal[..., 0] * 0.5 + 0.5, normal[..., 1] * 0.5 + 0.5]))
    tar = Source(folder, "asphalt_01", 3.0, n, even=0.7); layer(grey(tar.colour) ** 1.15, tar.normal)
    rock = Source(folder, "granular_concrete", 0.8, 1024, even=0.08)
    def laid(rng, size, cells, high, jitter, joint, tones):
        """Stones in rows: each place belongs to the stone whose middle is nearest, by the squarer of two measures."""
        x, y = grid(n, n, size, size); rows = round(size / high); wide, tall = size / cells, size / rows
        px, py = np.zeros((rows, cells)), np.zeros((rows, cells)); first, second, who = np.full((n, n), 9.0), np.full((n, n), 9.0), np.zeros((n, n), int)
        for r in range(rows):
            for c in range(cells):
                cx, cy = (c + 0.5 * (r % 2) + 0.5 + jitter * (rng.random() - 0.5)) * wide, (r + 0.5 + jitter * (rng.random() - 0.5)) * tall
                dx, dy = np.abs(np.mod(x - cx + size / 2, size) - size / 2) / wide, np.abs(np.mod(y - cy + size / 2, size) - size / 2) / tall; d = (dx ** 4 + dy ** 4) ** 0.25
                near = d < first; second = np.where(near, first, np.minimum(second, d)); who = np.where(near, r * cells + c, who); first = np.where(near, d, first)
        gap = second - first; top = smooth(0.0, joint, gap); tone = tones[0] + (tones[1] - tones[0]) * rng.random(rows * cells)
        light = tone[who] * grey(rock.grain(x + who * 0.137, y + who * 0.071)) ** 0.8 * (0.8 + 0.4 * noise(rng, x, y, 0.5, size, size)) * (0.34 + 0.66 * top)
        tilt = rng.normal(0, 0.05, (rows * cells, 2)); lean = slope(0.012 * top ** 0.5 * high / 0.1, size, size); lean[..., :2] = lean[..., :2] * 0.8 + tilt[who] * top[..., None]
        layer(light, lean / np.linalg.norm(lean, axis=-1, keepdims=True))
    laid(np.random.default_rng(61), 1.6, 12, 0.1143, 0.22, 0.16, (0.75, 1.25)); laid(np.random.default_rng(62), 1.5, 24, 0.0625, 0.55, 0.22, (0.82, 1.18))
    loose = Source(folder, "gravel_road", 2.0, n, even=0.5); layer(grey(loose.colour), loose.normal)
    path = os.path.join(OUT, "roads.webp"); strip = np.concatenate([v[::-1] for v in layers])
    Image.fromarray((np.clip(strip, 0, 1) * 255 + 0.5).astype(np.uint8)).save(path, quality=72, method=6); print(f"roads {strip.shape[1]}x{strip.shape[0]} {os.path.getsize(path) // 1024} kB, {len(layers)} layers")


# ── Commands ────────────────────────────────────────────────────────────────
MADE = {"ballast": ballast, "smear": smear, "stone": stone, "sleepers": sleepers, "rail": rail, "edge": edge, "paving": paving, "cement": cement, "stains": stains,
    "earth": earth, "schist": schist, "boulder": boulder, "rubble": rubble, "ashlar": ashlar, "brick": brick, "seep": seep, "formwork": formwork, "steel": steel, "facings": facings, "roads": roads}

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
