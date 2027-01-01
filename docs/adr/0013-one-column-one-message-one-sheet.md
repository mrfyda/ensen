# The display while driving: one column, one message, one sheet

**Status: accepted** (ensen#31). It replaces the task panel, the clock panel, the roundel and the
toasts of ADR-0009; what is scored, and what is told of it, is as it was.

The old display grew one box at a time, and its boxes lay over each other. The model for the new
one is JR East Train Simulator: what the Driver needs now, always in the same place, and an empty
picture ahead.

## Rules

- **Six rows that never move**, top right: the clock and the time left; the next stop; the next
  lower limit; the next signal; the limit, speed and notch now; the slope. A row with nothing to say
  is blank.
- **What comes first is bright.** Stop, limit and signal have a bar as long as they are far, and the
  nearest of them stands out.
- **The slope stands still.** Read off the survey metre by metre it would never be the same twice. The
  way is cut beforehand into stretches of even slope, as few as keep within half a metre of the heights
  under the whole train (`src/engine/slopes.ts`), and the figure changes only where one ends. Under
  2 per thousand is told as level, by a flat dash and no figure. No height known: blank.
- **The way ahead is a line** at the right of that row: the next 2000 m, or as far as the last stop,
  made of the same stretches, so that figure and line cannot disagree. The train is a dot that stands
  still, and the line slides through it, once every 5 m. Its scale never moves: half of the row is 24 m
  of climb, and what goes beyond is cut off by the row, not bent along its edge, which would read as
  level.
- **One message at a time**, top left: a question that the Player called up, then what brakes the
  train, then what asks for an answer, then what went wrong, then why a signal is red, then the rest
  (`message` in `src/route/hud-words.ts`).
- **One sheet at a time**: timetable, about this drive, keys, pause, or the debug readout. `Esc` closes
  the one that is open, and ends a pause.
- **What loses the drive asks first**: `R` to start again, and `Esc` with no sheet open to end it. The same
  key once more is a yes, any other a no that does what it always does, and a key held down is pressed
  once. Of two questions the later one stands. A yes counts only once the question has been on the
  screen: while the train changes ends it waits for the new cab. While a drive is loading `Esc` leads
  back at once.
- **It can be hidden**, in every view, with `V` or in the settings. Then only what cannot wait is said, in
  the same place and the same words (`whileHidden`): what asks something of the Driver, what brakes the
  train, what went wrong, a signal at red once braking has to begin, and a lower limit when it is
  nearly too late for it. The sheets still come when they are asked for, and a button that brings the
  display back comes with the pointer. The credit is seen as it is otherwise, for the sources of the
  land ask for it.
- **The settings are a sheet of the menu** over the drive (ADR-0014). Clock and train wait, as in a pause,
  for its keys are the handle's. The column stays beside it, so that one sees it go and come back, and
  the train goes on sounding while the volume is chosen, so that one hears it.
- **The score only when it changes**, for six seconds, with the reason.
- **Every part has a place that nothing else reaches into**, and is cut off at its edge rather than
  lie over another. `src/route/hud-layout.ts` is the one module that knows the places;
  `tests/hud-layout.test.ts` checks them in every state at every size, `tests/hud-browser.ts` that
  nothing in them is cut off.
- **Nothing by colour alone**, and no print below 12 px.
- **No notes over the start of a drive.** What matters for driving is said when it matters: that a
  limit is assumed, that a signal may be passed at red, that there is a film. Key `I` has the rest,
  short, with the sources; the debrief has it in full.

## The timetable is paper

In a cab that has a place for it the timetable lies there as a sheet of paper, lit like the desk,
with the times it really was written in by hand. `T` bends the Driver over it while the train runs
on. The 3500 has a clip on its writing lid, the 3150 a holder on the pillar, the 2600 a rest for the
timetable book with a lamp over it. In the dark a lamp lights the card while it is read; only the
2600's has a source. In other cabs, and outside, the same rows come up on the screen.

## Alternatives considered

- **One strip along the top.** Rejected: one has to look all over the picture.
- **The line ahead as a ribbon**, with stops, signals and limits where they come. Rejected: it covers
  too much of the picture. Its use, seeing what comes first, is in the bars of the rows.
- **The slope small under the notch**, with no row of its own. Rejected: there is no room for what comes
  next, and beside a long note it touches it. **The next change in words**, as "18 ‰ in 400 m".
  Rejected: three figures in one thin row, and they say only one change.
- **The display drawn on the canvas**, as before. Rejected: the whole canvas was wiped, drawn and
  sent again for every picture, and no screen reader could read it.
