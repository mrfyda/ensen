# A train sounds from where things happen, and is heard from where the picture is taken

**Status: accepted: chosen by ear by the maintainer among four** (ensen#7). Replaces ADR-0005.

Every sound of a drive belongs to a place: a bogie, an engine, a horn on the roof, a bell beside
the track, a car of another train. One listener hears them all, and is where the picture is taken
from: in the Driver's seat, or at the camera outside. Outside, what is near is louder, what is far
is duller, and what passes changes pitch. In the cab only a part of it gets in, and from there.

**All of it is worked out, and none of it is recorded.** Motors and gears sing at the pitches their
own figures give; a diesel is one bang after another; every axle strikes every gap it runs over,
when it does; air, wheels and blocks are noise of a measured colour. Recordings of the real trains
are measured, never played, and are not in the repository.

It is mixed by one program of our own in the browser's audio thread, not by the browser's
ready-made oscillators and filters.

## Why (the non-obvious part)

- The maintainer listened to four versions of the same run, with a 3500 and with a 1400: the
  sound the game had, one cut from recordings, this one, and one of both, and chose this one. It
  also needs nothing downloaded and nobody credited, and every type of train can have it.
- ADR-0005 was right that the Recording's own sound cannot be used: it has the Driver's speed and
  not the Player's. What it led to did not sound like a train. In the cab of a 3500 at 90 km/h
  steady notes hold up to 17 % of the sound; in the game they held 75 %.
- A sound that is a *level*, such as a hiss for as long as the handle is in brake, says that
  something happens when nothing does. So a sound is an *event* wherever the thing is one: air
  when the handle moves, a squeal in the last metres, a strike when an axle is over the gap. A train
  that stands is silent but for what really hums, idles or pumps.
- One program, because pitch that changes as a train passes, strikes on the right sample and
  hundreds of short sounds at once are hard with ready-made parts; and because the same program
  runs without a browser, where it can be tested and measured.

## Where things are

- `src/media/sound/`: `core.ts` puts the voices together, `stage.ts` has the places and the
  listener, `bank.ts` and what it uses makes the single sounds before the drive, in a worker.
- **A Train profile says what it needs to** (ADR-0007): `cars`, with every axle, and `sound`, with
  the kind of drive and its figures, the colours of its cab, and which recording it was held
  against. Published figures come first; what no source gives was measured on a recording of the
  real train where there is one, and is marked ESTIMATE where there is none.
- The Network says where switches, crossings, bells, tunnels, bridges and platforms are. Cuttings
  are read off the land as it comes into view. A filmed Route has what its author set, and its
  place on the Network where that is known: then the author's switches stand down, but for their squeals.
- What the game itself says, that a limit is near, passed or ahead, and the chime, comes from no
  place, and is as loud beside the train as in the cab.
- `pnpm sound:check` measures every train for clipping, clicks, a noisy stand, loudness and cost.
  `sound.html`, on the dev server only, plays the same run with any of them.

## Assumed, until somebody knows better

Rails are welded everywhere: no source used here says where they are jointed. The frog of a switch
is 27 m from its points, where the 220 m curve that the Network has there leaves the track. How loud
each thing is beside the others was set against recordings made with phones and cameras, many of
which even out loud and soft by themselves. The real range from a stand to full speed is wider than
the one here, by 10 dB or more: a cab that is played at a desk would otherwise be mute at a platform.

## Considered

- **Recordings alone.** Closest to a real train where there is a recording of that very train at
  known speeds, which there is for few of them.
- **Recordings for what is rough and airy, the rest worked out.** The proposal before the choice.
- **Mending the sound the game had.** The hiss and the view could be mended. Its notes could not:
  they were what it was made of.
