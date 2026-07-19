# Product

## Register

product

## Platform

web

## Users

Train-sim enthusiasts and railfans first (documented in DESIGN.md D2) — people
who know real routes, notice authenticity, and will happily drive a 54-minute
run end to end. They arrive deliberately, usually on a desktop with a keyboard;
the sim is keyboard-driven by design. A casual "relaxation" audience is a
possible later funnel, not the primary target.

## Product Purpose

A driving experience built from real cab-ride footage: the player pilots a real
rail line and the recording is time-warped to match how they drive (the
free-driving warp). Success is speed legibility — the footage visually reading
as the speed the cab claims — plus the feeling of being entrusted with a real
line, real unit, real timetable. Routes are ingested from recordings; the
long-term shape is a growing global catalogue.

## Positioning

The sim where the world is real footage that obeys your driving — not a 3D
imitation of a place, the place itself.

## Brand Personality

Documentary and atmospheric. Quiet, cinematic, precise — the golden-hour
footage does the talking and the UI recedes into timetable-like rigor. Closest
named reference: JR East Train Simulator's shell (functional menus over
evocative real imagery). Emotionally: calm concentration, the privilege of the
cab, anticipation before departure.

## Anti-references

- SaaS dashboard grammar: icon card grids, Inter-and-gradient startup chrome.
- Retro kitsch: faux wood, sepia, forced nostalgia filters.
- Nationality-branded framing: this is not "a Portuguese rail sim" — the
  catalogue is global by design; national identity belongs to each Route's own
  footage and metadata, never to the shell.

## Design Principles

- The footage is the hero: every surface is built around real frames from the
  Recordings; chrome recedes.
- Authentic over gamey: real units, measured data, authentic Route–Unit pairing
  (ADR-0008). If it isn't sourced, it isn't shown.
- Timetable rigor: numbers, distances, and times are presented with the
  precision culture of railway operations — that precision IS the aesthetic.
- Global by design: the shell is nationality-neutral; place comes from the
  Route.
- Keyboard-first: the whole product is drivable from the keyboard; pointer is
  optional everywhere.

## Accessibility & Inclusion

WCAG 2.1 AA target: ≥4.5:1 body contrast, visible focus everywhere, full
keyboard operability, screen-reader labels on controls, no information by
color alone, prefers-reduced-motion honored with non-animated equivalents.
