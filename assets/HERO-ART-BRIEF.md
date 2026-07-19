# Splash / menu hero art — generation brief

Drop the finished render at `assets/hero.jpg` (16:9, ≥2560×1440, JPEG).
The shell picks it up automatically (splash + menu background); until the
file exists it falls back to route footage.

## Prompt (paste into your generator of choice)

> Photorealistic wide cinematic shot, three modern trains side by side at a
> large open rail junction at golden hour, low warm sun, long shadows:
> a green-and-white Japanese E5 Shinkansen with its long duck-bill nose,
> a stainless-steel Portuguese suburban EMU with a blue stripe (CP UQE 2300
> style, boxy 1990s commuter face), and a white German ICE 3 high-speed
> train with a red cheatline. Slight low three-quarter angle, catenary
> masts and signals receding into haze, no people, no logos or lettering,
> painterly-real like a Transport Fever 2 cover. Muted documentary color
> grade, deep blacks — the image will sit under a dark UI scrim.

## Spec

- File: exactly `assets/hero.jpg` (JPEG) — the CSS references this path.
- 16:9 · minimum 2560×1440, ideal 3840×2160 (rendered `cover` + ~1.05× Ken
  Burns drift ⇒ ~5% overscan).
- Weight ≤ 1.5 MB (quality ~80) — it's the app's first paint.
- Safe areas: `cover` crops edges at non-16:9 windows → keep the trains in
  the central ~70% horizontally. Lower third calm (splash wordmark + "press
  any key" live there); avoid a bright focal point bottom-left (menu items).
- Grade: dark exposure, deep blacks — a dark scrim (72–90%) sits on top, so
  bright images go muddy. Golden-hour warmth matches the accent palette.
- No readable branding/lettering: fictional-neutral liveries.
