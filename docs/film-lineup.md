# Lining a film up with the known track

Can a cab-ride film be placed on a known track plan automatically, with no camera
calibration entered by hand? Tested on Campolide → Alverca with `tools/film_lineup.py`.

**Two films so far.** On the second, which it had never seen, the tool
[failed](#second-film-alcântara-terra--castanheira-do-ribatejo): 31% on average, 92% at worst.
One fault was behind it. With that mended both films pass, but the second is then no longer a
blind test. Whether it holds on any film is still open.

**On the first film: yes.** Leg lengths are wrong by 0.7% on average and 1.5% at worst.
At the timed platforms the position is at most 44 m out, mostly under 20 m. That is good enough to
replace the measured telemetry, but not to stop a train at a platform by.

## Pass mark, set before any result

- **Pass:** over the eight legs between the stations of `telemetry-scorecard.md`,
  the length error is **2% or less on average and 5% or less at worst**, with no
  setting entered by hand for this film.
- **Truth:** the platform edges timed to 0.1 s in the Route's `track.yaml`, at their
  positions on the map (`track.json`). A station's position is the mean of its two
  edges. Campolide has only the edge it leaves by and Alverca only the edge it
  arrives by. The tool may read none of these times, nor the `fit` in `track.json`,
  which is made from them.
- **Second truth, for mid-leg positions:** the turnouts confirmed in
  `turnout-labels.tsv` against the switches on the map.
- **Baselines:** the Route's telemetry as it is, and the same stretched to the right
  total length.
- **Wrong track:** the same film against a mirrored plan, a reversed plan, a shifted
  plan and other plans must fit clearly worse, or a good fit means nothing.

The mark and then the method were committed before the first scoring. The method did
not change after it. "Slide only" was added as a third baseline, also before scoring.

## Method

From the film alone, in one decode:

1. **Horizon.** Corners are followed from frame to frame. The point they spread from
   is the vanishing point, found again every second.
2. **Speed.** The ground ahead is laid flat, following the bend of the rails. How far
   it slides between frames gives the speed, limited to what a train can accelerate.
3. **Turning.** The rotation left once the spreading is taken out.

Then, with the plan and the two end platforms:

4. A search over all runs finds the one that turns where the plan turns. A smooth fit
   refines it. The focal length and the metres per unit of slide are solved, not given.

## Result

Distances are metres along the map's path. The Route's own distances are 3.5% short of
it (24 450 m against 25 304 m) and are not used.

| station | film s | map m | truth good to | line-up | slide only | telemetry | stretched |
|---|---|---|---|---|---|---|---|
| Campolide (leaving) | 26.1 | 496 | ±5 m | −10 | 0 | 0 | 0 |
| Sete Rios | 124.5–154.9 | 1294 | ±5 m | +2 | −7 | −32 | −5 |
| Entrecampos | 271.4–298.6 | 3015 | ±10 m | −11 | −27 | −108 | −23 |
| Roma-Areeiro | 358.5–373.5 | 4130 | ±15 m | +6 | −50 | −139 | −17 |
| Braço de Prata | 649.7–663.3 | 7941 | ±5 m | −12 | −79 | −58 | +201 |
| Oriente | 769.6–782.8 | 10 271 | ±5 m | −16 | −123 | −18 | +324 |
| Sacavém | 887.2–895.7 | 13 310 | ±5 m | −21 | −158 | −116 | +330 |
| Póvoa | 1192.5–1201.0 | 21 174 | ±5 m | −44 | −28 | −750 | −52 |
| Alverca (arriving) | 1406.5 | 25 344 | ±5 m | −10 | 0 | −842 | 0 |

The last four columns are position errors in metres. The three baselines are set right
at Campolide, and "slide only" and "stretched" at Alverca too; the line-up is not.
"Truth good to" is an estimate: half the difference between a platform's length on the
map and on the film, and at least 5 m. Neither edge is clear at Roma-Areeiro.

| leg | map m | line-up | slide only | telemetry | stretched |
|---|---|---|---|---|---|
| Campolide – Sete Rios | 798 | +1.5% | −0.9% | −4.0% | −0.7% |
| Sete Rios – Entrecampos | 1721 | −0.7% | −1.2% | −4.4% | −1.0% |
| Entrecampos – Roma-Areeiro | 1115 | +1.5% | −2.1% | −2.8% | +0.6% |
| Roma-Areeiro – Braço de Prata | 3812 | −0.5% | −0.8% | +2.1% | +5.7% |
| Braço de Prata – Oriente | 2329 | −0.2% | −1.9% | +1.7% | +5.3% |
| Oriente – Sacavém | 3039 | −0.1% | −1.1% | −3.2% | +0.2% |
| Sacavém – Póvoa | 7864 | −0.3% | +1.7% | −8.1% | −4.8% |
| Póvoa – Alverca | 4171 | +0.8% | +0.7% | −2.2% | +1.2% |
| **mean / worst** | | **0.7 / 1.5** | 1.3 / 2.1 | 3.6 / 8.1 | 2.4 / 5.7 |

- Five more platforms were timed but are not in the scorecard. With them, the 13 legs
  give 0.7 / 1.5 for the line-up and 4.3 / 11.6 for the telemetry.
- **Most of the gain is the new speed measurement.** "Slide only" is that speed stretched
  between the two ends, with no matching of turns, and it passes too. Matching the turns
  halves the leg error and cuts the worst position error from 164 m to 44 m.
- The 25 confirmed turnouts lie 18 m (median) from a mapped switch. Moved 100–400 m along,
  the same run gives 96 m. The telemetry gives 49 m.

### Against the scorecard as written, it fails

By the scorecard's own film times and GPS metres the line-up scores 4.5 / 20.6, and the
telemetry 6.0 / 18.7, the documented 6% and 19%. That truth is too coarse to decide a 2%
mark. Its times for Sete Rios and Entrecampos are 8 and 10 s before the middle of the
platform. Its GPS legs are 1–10% shorter than the map. The result above rests on the
platform edges and on the map being right.

## Does it know a wrong track?

"Misfit" is how far the film's heading and the plan's differ, in degrees rms.

| plan | misfit | search cost |
|---|---|---|
| the right one | 0.7 | 1.35 |
| mirrored | 107 | 3.21 |
| run backwards | 49 | 3.76 |
| Cascais line, scaled to length | 56 | 4.72 |
| Cascais line backwards | 29 | 4.49 |
| right line, both ends given 100 m wrong | 0.7 | 1.35–1.54 |
| 300 m wrong | 1.1–4.0 | 1.67–2.95 |
| 500 m wrong | 4.7–6.3 | 2.92–3.02 |
| 1000 m wrong | 15 (the other way: no run possible) | 2.97 |

A wrong line is plain to see. With the ends given up to 500 m wrong, the middle of the
run still comes out close to the right place (median 0–93 m away), so the film does hold on to
the real curves.

- **Parts of the film**, with one end left open: the first and second half land within
  15 m of the whole run, the first and last third within 11 m.
- **Which of the parallel tracks** hardly matters: the path moved 8 m to either side
  changes positions by 1 m (median) and 20 m at most.
- **Settings** halved or doubled change positions by 4 m or less (median), 42 m at most.

## What was tuned, and on what

Nothing was tuned on station times. All of it was tuned on this film, so the constants
have not been tried on another.

- **Trust in the slide (2%)**: from how steady the sleeper spacing and the gauge look.
- **Trust in the plan's heading (0.6°)**: from the size and run of the fit's own residual.
- **Heading drift, distance scales, step sizes**: guesses. See "settings" above.
- **The strip of ground, corner and texture filters**: from looking at frames and at the
  signals. The strip assumes a horizon about a quarter of the way down the picture.
- **Entered by hand but not for the film**: gauge, and the names of the end stations.
- **Hidden hand work**: `track.json` follows running lines read off this film. The test
  with the path moved sideways suggests that this is not what makes it work.

## What went wrong on the way

- **The horizon moves**, by 64 px over the film. The older tool holds it fixed. With the
  horizon followed, the apparent gauge is steady to 1–2%, so on this film the camera looks rigid.
- **Rails, wires and platform edges say "no turn"** in a steady bend, because they stand
  still in the picture. Only true corners are followed.
- **Blurred ground is followed wrongly** and also reads as standing still. A point below
  the horizon that moves slower than the ground could is dropped.
- **On curves the slanted rails** fake a standstill unless the strip follows the bend.

## Weak points left

- **Long straights.** Nothing there corrects the slide. The largest errors, 29–44 m, are
  between Bobadela and Póvoa. Nearly all errors are short, and why is not known.
- **The map's path is sometimes not the film's.** Near 1.9 km the film changes track at
  other places than `track.json` does.
- **Darkness.** In the tunnel at 340 s the speed is carried across, not measured.
- **One film, one camera, 30 fps.** Windows and the limit on acceleration count frames. A second
  film is [below](#second-film-alcântara-terra--castanheira-do-ribatejo).
- **Intros, cuts and credits** are not handled. This film was trimmed by hand.

## Cost

On a 12-core Mac with other work running, two workers: 397 s for the 1450 s film, 1050 s
of processor time, up to 532 MB per worker. The alignment takes 4 s and 330 MB. Two full
runs from an empty folder gave identical results.

**In a browser (estimate, nothing was built):** WebCodecs can decode, and the ground strip
and its matching suit WebGPU or WASM. Following corners is the main work to port, as OpenCV
does it here. At two to three times this processor time over four workers, expect 10–15
minutes per film. Memory can be lower, as only a few seconds of frames are needed at once.

## Conclusion

The idea works well enough to go on with, on two conditions. Try a second film with a
different camera before building the feature, as every constant here has seen only one. And
do not rely on it for stopping: a stop needs about 3 m, so the platforms themselves would
have to be recognised in the picture.

# Second film: Alcântara-Terra → Castanheira do Ribatejo

A blind test. The tool above was made on one film. Does it hold on a film from another
train that it has never seen? This section was committed before the tool saw the film.

## Set before any result

- **Film:** the Recording of `routes/alcantara-castanheira`, from a CP UQE 3500, 1080p30.
  Times below are film times: Route time is film time less 20 s. The tool gets seconds 20
  to 3282, the Route's own trim, through `--span`, as intros and credits are not handled.
- **Tool:** `tools/film_lineup.py` exactly as at commit `33789b4`. It is given the film, the
  plan and the names of the two end stations, nothing else.
- **Plan:** the national network's path, `network_line.py alcantara-terra-castanheira-do-ribatejo`.
- **Pass:** over the 16 legs between the 17 stations, the length error is **2% or less on
  average and 5% or less at worst**, with no setting entered by hand for this film.
- **Truth:** the times at which the two ends of the platform pass the camera, read by eye
  in the film, at the positions of those ends on the map. A station's position is the mean
  of its two ends. The times and an uncertainty for each go in before the tool is
  scored. At least 8 stations; a leg counts only if both its ends are timed.
- **Second truth:** the film's own GPS speed summed up, after its scale error is worked out.
- **Baselines:** the tool's own speed with no matching of turns, the GPS speed summed up from
  the first station, and the same stretched to the right length.
- **Wrong track:** mirrored, backwards, another line, and both ends given wrong.
- Whatever the untouched tool scores is reported first. Anything after a change to the
  tool is reported apart, and is no longer a blind test.

## The truth, timed before the tool was run

Film seconds at which each end of the platform leaves the picture, from close-ups 0.2 s
apart. "Map" is where that end lies along the path. The camera is then 3 m short of it
(9 m for an end on the far side of the next track, marked R), from the camera's height and
view angle.

| station | near end: film s | map m | far end: film s | map m | good to |
|---|---|---|---|---|---|
| Alcântara-Terra | (starts beside it) | | 46.6 | 485.9 | ±5 m |
| Campolide | 341.75 | 2911.9 | 425.9 | 3137.4 | ±6 m |
| Sete Rios | 509.4 | 4019.8 | 590.5 | 4286.4 | ±5 m |
| Entrecampos | 720.5 | 5707.2 | 793.35 | 6047.6 | ±6 m |
| Roma-Areeiro | 853.65 R | 6910.7 | 927.35 R | 7148.9 | ±6 m |
| Marvila | 1105.95 | 9707.4 | 1161.7 | 9818.8 | ±5 m |
| Braço de Prata | 1212.95 | 10 661.9 | 1281.75 | 10 961.5 | ±4 m |
| Oriente | 1365.6 | 12 989.4 | 1454.55 | 13 291.5 | ±4 m |
| Moscavide | 1501.75 | 14 106.8 | 1559.55 | 14 326.7 | ±4 m |
| Sacavém | 1638.6 | 16 033.6 | 1700.35 R | 16 291.7 | ±5 m |
| Bobadela | 1762.0 | 17 433.6 | 1837.2 | 17 666.3 | ±5 m |
| Santa Iria | 1976.35 | 21 386.7 | 2003.3 | 21 607.0 | ±6 m |
| Póvoa | 2170.3 | 23 944.0 | 2304.75 | 24 164.2 | ±4 m |
| Alverca | 2463.95 | 28 224.6 | 2573.8 | 28 480.1 | ±5 m |
| Alhandra | 2757.95 | 32 552.3 | 2778.0 | 32 688.9 | ±5 m |
| Vila Franca de Xira | 2969.35 | 36 805.8 | 3039.3 | 37 032.6 | ±4 m |
| Castanheira do Ribatejo | 3249.35 | 40 869.3 | (stops beside it) | | ±5 m |

- "Good to" is an estimate: about 4 m for a platform end on the map, 0.1 s of the train's
  speed, and more where it is not clear which edge the map means. Those are a ramp or a
  gate at Campolide, Entrecampos, Marvila and Santa Iria. Two stations 5 m out give a leg
  7 m out: 0.7% of the shortest leg.
- The platform in the film is on the same side as the one the path runs along at all 17
  stations, so the plan's track is the film's track there.

## Untouched result: it fails

One change was needed to run at all. This film is a fragmented MP4 with no frame count in
it, and the tool stopped on that. The count now comes from the duration. Nothing that is
measured changed, and the alignment ran from the file as it is at `33789b4`.

| leg | map m | line-up | slide only | GPS | GPS stretched |
|---|---|---|---|---|---|
| Alcântara-Terra – Campolide | 2539 | +92% | +88% | −41% | −38% |
| Campolide – Sete Rios | 1128 | +57% | +32% | −32% | −28% |
| Sete Rios – Entrecampos | 1724 | −59% | −65% | −4.9% | +0.7% |
| Entrecampos – Roma-Areeiro | 1146 | −4.4% | −5.6% | −7.3% | −1.8% |
| Roma-Areeiro – Marvila | 2739 | +30% | +33% | −2.6% | +3.2% |
| Marvila – Braço de Prata | 1049 | −14% | −12% | −4.0% | +1.8% |
| Braço de Prata – Oriente | 2329 | −2.5% | +0.5% | −3.3% | +2.5% |
| Oriente – Moscavide | 1076 | +2.0% | +14% | −6.0% | −0.4% |
| Moscavide – Sacavém | 1943 | −25% | −17% | −3.8% | +1.9% |
| Sacavém – Bobadela | 1390 | −53% | −50% | −2.0% | +3.9% |
| Bobadela – Santa Iria | 3947 | −62% | −60% | −0.9% | +5.0% |
| Santa Iria – Póvoa | 2557 | +34% | +39% | −1.6% | +4.3% |
| Póvoa – Alverca | 4298 | −13% | −12% | −1.4% | +4.5% |
| Alverca – Alhandra | 4268 | −2.1% | +0.5% | −2.0% | +3.8% |
| Alhandra – Vila Franca de Xira | 4299 | −16% | −15% | −1.2% | +4.7% |
| Vila Franca de Xira – Castanheira | 3950 | +29% | +31% | −1.6% | +4.3% |
| **mean / worst** | | **31 / 92** | 30 / 88 | 7.3 / 41 | 6.8 / 38 |

- **Fail**, by a wide margin. Stations are 2.3 km out (median) and 3.3 km at worst.
- **It is the measured speed that fails**, not the matching: "slide only" is as bad.
- **The tool can tell.** The film's and the plan's headings differ by 33.5° rms (0.7° on the
  first film). But it could not say which plan is right: mirrored gives 45°, backwards 49°,
  the Cascais line 22°, and the ends given up to 500 m wrong 31–36°. Half the film with one end
  open lands kilometres away from the whole.
- **The GPS** itself has no signal in the first tunnel and reads a third short around Campolide.
  From Sete Rios on it is 1–2% short on the move and loses 20–30 m more at each departure,
  as it shows zero for some seconds. With both put right it agrees with the timed
  platforms to 12 m rms a leg, 21 m at worst, so no station in the truth is far out.
- 1128 s for the 3262 s film with two workers, 2627 s of processor time, 549 MB per worker.
  The alignment takes 9 s and 737 MB.

## Why it failed

**The tool lost the horizon at every stop.** Each time this train sets off, the whole picture
shifts down by a quarter of its height within a second, from row 290 to row 550 of 1080.
A minute or so later it goes back. The tool looks for the horizon again every second, but it
refused any answer more than 80 px from the last one, taking it for noise while standing. So
after a stop it refused every right answer, until its next 145 s part of the film began. It was
wrong for 47% of the time the train moved. With a wrong horizon the strip of "ground" is partly
sky and hills, which stand still, so the speed reads as nearly zero.

The first film could not show this: that train never goes below 1 m/s, and its horizon moves by
64 px in all.

Looked at and **not** the cause:

- **Overlays.** The speed box is outside the strip of ground and holds 1.4% of the corners.
- **The tunnel** (76–155 s). With the fix the leg through it is right to 0.1%.
- **Another track than the plan's.** The platforms agree at all 17 stations.
- **The camera's tilt.** The shift moves the picture and does not turn the camera: the metres per row
  of slide are the same in both states (107.9 ± 0.5 and 107.1 ± 0.3 mm), where a tilt would change
  them by about 4%.

## After one fix: it passes, but this is no longer a blind test

A far answer now counts if four different starts agree on it, and nothing is looked for while
the picture stands still. Nothing else that measures was changed, and no setting was tuned on the
stations. Halving or doubling the three new limits moves the horizon by over 10 px in none of the
594 seconds tried.

| station | line-up | slide only | GPS stretched |
|---|---|---|---|
| Alcântara-Terra (leaving) | −1 | 0 | 0 |
| Campolide | +1 | −55 | −958 |
| Sete Rios | −5 | −76 | −1279 |
| Entrecampos | −13 | −92 | −1266 |
| Roma-Areeiro | −8 | −121 | −1287 |
| Marvila | −7 | −102 | −1198 |
| Braço de Prata | −7 | −105 | −1180 |
| Oriente | +20 | −116 | −1122 |
| Moscavide | −2 | −132 | −1126 |
| Sacavém | −48 | −133 | −1090 |
| Bobadela | −25 | −112 | −1036 |
| Santa Iria | −32 | −124 | −837 |
| Póvoa | +2 | −110 | −728 |
| Alverca | −30 | −85 | −535 |
| Alhandra | −14 | −47 | −371 |
| Vila Franca de Xira | −10 | +6 | −169 |
| Castanheira (arriving) | −7 | 0 | 0 |

Position errors in metres. The truth is good to 4–6 m.

| leg | line-up | slide only |
|---|---|---|
| Alcântara-Terra – Campolide | +0.1% | −2.2% |
| Campolide – Sete Rios | −0.6% | −1.8% |
| Sete Rios – Entrecampos | −0.4% | −0.9% |
| Entrecampos – Roma-Areeiro | +0.4% | −2.5% |
| Roma-Areeiro – Marvila | 0.0% | +0.7% |
| Marvila – Braço de Prata | 0.0% | −0.3% |
| Braço de Prata – Oriente | +1.2% | −0.5% |
| Oriente – Moscavide | −2.0% | −1.4% |
| Moscavide – Sacavém | −2.4% | 0.0% |
| Sacavém – Bobadela | +1.7% | +1.5% |
| Bobadela – Santa Iria | −0.2% | −0.3% |
| Santa Iria – Póvoa | +1.4% | +0.5% |
| Póvoa – Alverca | −0.7% | +0.6% |
| Alverca – Alhandra | +0.4% | +0.9% |
| Alhandra – Vila Franca de Xira | +0.1% | +1.2% |
| Vila Franca de Xira – Castanheira | +0.1% | −0.2% |
| **mean / worst** | **0.7 / 2.4** | 1.0 / 2.5 |

- The first film, run again from the start, still passes: 0.7 / 1.6 (it was 0.7 / 1.5).
- **Again the speed does most of the work.** Stretched between the two ends it passes alone.
  Matching the turns cuts the worst position error from 133 m to 48 m, but on the straights
  from Oriente to Póvoa it makes the legs worse.
- Between stations, against the GPS fitted to the timed ends: at most 61 m out.

### Does it know a wrong track now?

| plan | misfit before the fix | misfit | search cost |
|---|---|---|---|
| the right one | 33.5° | 0.5° | 0.80 |
| mirrored | 45° | 85° | 3.31 |
| run backwards | 49° | 81° | 3.63 |
| Cascais line, scaled to length | 22° | 61° | 4.21 |
| Cascais line backwards | 22° | 24° | 4.08 |
| both ends given 100 m wrong | 32–36° | 0.5° | 0.80–0.94 |
| 300 m wrong | 32–35° | 1.1–1.2° | 1.27–1.95 |
| 500 m wrong | 31–33° | 1.0–1.7° | 2.16–3.12 |
| 1000 m wrong | 34° (the other way: no run possible) | 20° | 3.27 |

- With the ends given up to 500 m wrong the middle of the run stays where it was, and only the
  ends are pulled away. The misfit hardly shows it; the search cost does.
- Each half and each outer third of the film, with one end left open, lands within 28 m of the
  whole run. But with the start given 500 m wrong **and** the end left open the run is lost by
  kilometres, at a misfit of 108°.
- A track 8 m to either side changes positions by 2 m (median) and 12 m at most, so which of
  the parallel tracks is taken hardly matters. Settings halved or doubled: 39 m at most.
- Cost: 2689 s of processor time for the 3262 s film, 554 MB per worker. The Mac
  slept during this run, so it gives no time on the clock; the untouched run took 1128 s.

## Errors are short again

14 of 17 stations are short, by 11 m on average. On the first film it was 12 of 14, by 15 m. Two things
add up:

- **A fixed part of 6–8 m**, seen on the curves of both films, where the line-up holds best.
  The film's heading belongs to a point some way behind the camera, and a wrong distance to it
  moves every position by just that much. The match cannot notice: its misfit stays the same for
  any distance from 0 to 30 m. On this film the tool takes 10 m. The timed curves say 14 m
  (12–18), so about 4 m of the 6 is explained. No delay in time shows up. On the first film the
  curves are too few to say.
- **On long straights the film turns when the track does not**, by some 2–3° per kilometre,
  unevenly. The match can only explain it by shifting the run along the track, up to 50 m. This
  goes either way: +20 m at Oriente, −48 m at Sacavém. Through Oriente, on straight track, the
  film turns by about 3°. Where the false turning comes from is not shown.

## Does "it stands at a platform here" help?

No, not for the position. The 16 times this film stands still (one stop counts twice) all fell on
a platform already, the right one each time, without being told which. So the plain rule changes
nothing. Expecting the same spot along each platform does not help either: this train stands
79 m past the middle on average but varies by 21 m, and the tool is already at 17 m. Pulled a
quarter of the way there, the worst station goes from 48 to 42 m and the median from 8 to 14 m.

It would make a good **check**. Platforms are a tenth of this line, so sixteen stands on
platforms do not happen by chance on a wrong plan.

## What is still missing

- **Two films from one channel are not "any film".** A third film, not looked at beforehand, has to
  pass untouched. Best from another camera, with rain, night or a dirty window, and at 25 or
  50 fps: windows and the limit on acceleration still count frames.
- **The trim is still by hand.** Titles and credits have to be cut off.
- **Standing is not always seen.** In 94 s at Póvoa a sign laid over the track and a grainy
  picture add 72 m of false movement. The curves took it out again.
- **A run should refuse itself.** The misfit does tell: 33° when lost, 0.5–0.7° when right. The
  tool prints it but accepts any value. A limit near 3° would catch a lost horizon or a wrong
  line. Ends given wrong need the search cost or the check on stands.
- **Straights** need something that does not drift, such as the bend of the rails ahead, or the
  platforms and switches seen in the picture. Stopping at a platform needs the same.

# Third film: Régua → Pocinho

The test that decides whether this works in general: another channel, another camera, 60 frames
a second, and a winding single-track line with tunnels. This section was committed before the
tool saw the film.

## Set before any result

- **Film:** Régua to Pocinho on the Douro line, July 2026, by Rail Relaxation: 1080p, 59.94 fps,
  5317.8 s. All times below are film times.
- **Tool:** `tools/film_lineup.py` exactly as at commit `0970e2f` (last changed in `941fe09`,
  blob `c672674`). It is given the film, the plan, the names of the two end stations and the trim.
- **Trim:** seconds 96 to 5316, through `--span`. The film opens with a logo, a preview made of
  cuts and a map, and closes on a logo. The rule: from the first whole second after the opening
  dissolve is over (95.7 s) to the last whole second before the closing one starts (5316.1 s).
  The train stands at both. The rule looks at the picture only, not at any result.
- **Plan:** the national network's path, `network_line.py porto-sao-bento-pocinho --from Régua`.
- **Pass:** over the legs between the stations, the length error is **2% or less on average
  and 5% or less at worst**, with no setting entered by hand for this film.
- **Truth:** the film times at which the ends of the platforms and the mouths of the tunnels pass
  the camera, read by eye, at their positions on the map. A station's position is the mean of its
  two ends. A leg counts only if both its stations are timed. Times and uncertainties go in
  before the tool is scored.
- **Second truth:** the distance covered that the film shows, to 0.1 km, once its zero and
  its scale are checked against the first.
- **Baselines:** the tool's own speed with no matching of turns, and the distance shown on the
  film, both stretched between the two ends.
- **Wrong track:** mirrored, backwards, another line, and both ends given wrong. Is a misfit limit
  of 3°, suggested by the first two films, enough for the tool to judge itself?
- What the untouched tool scores is reported first. Anything after a change is reported apart.

## The truth, timed before the tool was scored

Film seconds at which each edge leaves the picture, read by eye from close-ups 0.03 to 0.4 s apart. "Map" is
where that edge lies along the path. The camera is then 3 m short of it. The signals were being
measured meanwhile, but nothing had been aligned or looked at.

| station | near end: film s | map m | far end: film s | map m | side | good to, m |
|---|---|---|---|---|---|---|
| Régua | (starts beside it) |  | 165.4 | 507.2 | R | ±8 |
| Covelinhas | 844.9 | 9 353.5 | 856.1 | 9 433.6 | L | ±5 |
| Ferrão | 1224.9 | 16 210.5 | 1258.1 | 16 320.5 | L | ±5 |
| Pinhão | 1836.7 | 23 780.7 | 1864.9 | 24 003.9 | R | ±6 |
| Tua | 2572.55 | 36 840.2 | 2621.0 | 37 024.5 | L | ±4 |
| Alegria | 3049.72 | 42 223.9 | 3059.75 | 42 298.9 | R | ±4 |
| Ferradosa | 3618.6 | 48 502.9 | 3654.0 | 48 662.9 | R | ±5 |
| Vargelas | 3817.25 | 50 004.0 | 3823.35 | 50 079.4 | R | ±4 |
| Vesúvio | 4200.8 | 55 278.7 | 4215.2 | 55 403.7 | R | ±4 |
| Freixo de Numão | 4503.85 | 59 844.8 | 4523.5 | 59 995.0 | L | ±5 |
| Pocinho | 5288.35 | 68 419.1 | 5305.1 | 68 578.5 | R | ±5 |

| tunnel | entrance: film s | map m | exit: film s | map m | length in the caption, m | good to, m |
|---|---|---|---|---|---|---|
| Bagaúste | 475.54 | 4 142.5 | 494.9 | 4 562.4 | 425 | ±4 |
| Pedra Caldeira | 598.55 | 6 082.7 | 617.92 | 6 257.8 | 174 | ±4 |
| Rapa | 2820.52 | 39 307.2 | 2825.13 | 39 382.2 | 68 | ±4 |
| Valeira | 3231.5 | 44 110.4 | 3288.83 | 44 915.6 | 712 | ±11 |
| Vargelas | 3891.23 | 50 445.5 | 3921.46 | 50 816.5 | 364 | ±4 |
| Arnozelo I | 4033.76 | 52 797.6 | 4035.19 | 52 832.6 | 31 | ±4 |
| Arnozelo II | 4041.69 | 52 962.6 | 4044.5 | 53 022.6 | 57 | ±4 |
| Arnozelo III | 4045.76 | 53 042.6 | 4048.76 | 53 107.6 | 62 | ±4 |
| Fontainhas I | 4901.6 | 63 681.5 | 4909.72 | 63 841.6 | 162 | ±4 |
| Meão | 5043.16 | 65 497.4 | 5050.86 | 65 562.2 | 62 | ±4 |
| Saião | 5077.83 | 65 797.4 | 5144.37 | 66 547.4 | 752 | ±4 |
| Vale Meão | 5160.9 | 66 767.5 | 5167.47 | 66 862.6 | 91 | ±4 |

- "Good to" is an estimate: about 4 m for an edge on the map, and more where it is not clear which edge the
  map means (ramps at Covelinhas and Pinhão, a concrete gallery before the Valeira tunnel).
- **The map is good here.** The film names the length of all twelve tunnels in captions. But for Valeira, whose
  gallery the caption leaves out, the map agrees to 7 m or better. The bends on the map also
  come where the picture shows them round the first and the ninth tunnel.
- The platform is on the side the plan has it at ten stations. At **Régua the train leaves
  from the far side of the island platform**, one track over from the plan's, some 10 m to the side.
- **The train stops past the platform at Pocinho.** The camera comes to rest beyond its end, where the
  plan's last station ends too, so the tool must place the end of the film too short, by about 30 m.
- **The distance shown on the film is not a strong truth.** Its zero and its total are good: stretched between the
  ends by 0.06% it is 28 m out (median) at the 45 edges. But it runs in and out of step with the picture: 97 m
  rms, 295 m at worst. It is some 12 s ahead early on and stalls after tunnels. The speed shown is no
  better: it reads 0 at Ferrão from 1232 s while the platform still goes by, and its sum
  is 2.4% short and up to 333 m out. Distance and speed do not agree with each other either.
  So the platform ends and tunnel mouths decide, and what the film shows is kept as a baseline only.

## Untouched result: it fails

The tool ran as it is, with no change of any kind: 60 frames a second does not stop it.

| leg | map m | truth good to | line-up | slide only | shown distance, stretched | shown speed, stretched |
|---|---|---|---|---|---|---|
| Régua – Covelinhas | 8886 | 0.1% | +0.1% | −0.9% | +0.1% | +1.9% |
| Covelinhas – Ferrão | 6872 | 0.1% | +0.6% | +0.2% | +0.8% | +0.6% |
| Ferrão – Pinhão | 7627 | 0.1% | −0.3% | −0.6% | −0.5% | +1.2% |
| Pinhão – Tua | 13 040 | 0.0% | −0.1% | −0.4% | −0.1% | −1.5% |
| Tua – Alegria | 5329 | 0.1% | +0.4% | +0.3% | +1.3% | −0.4% |
| Alegria – Ferradosa | 6322 | 0.1% | **−5.1%** | −0.2% | −1.5% | +0.2% |
| Ferradosa – Vargelas | 1459 | 0.3% | **+13.3%** | +1.7% | 0.0% | −1.1% |
| Vargelas – Vesúvio | 5300 | 0.1% | +2.0% | −0.1% | −0.4% | −2.0% |
| Vesúvio – Freixo de Numão | 4579 | 0.1% | −0.8% | +0.5% | +0.1% | +1.3% |
| Freixo de Numão – Pocinho | 8579 | 0.1% | +0.4% | +1.2% | +0.3% | −0.6% |
| **mean / worst** | | | **2.3 / 13.3** | 0.6 / 1.7 | 0.5 / 1.5 | 1.1 / 2.0 |

| station | map m | truth good to | line-up | slide only | shown distance | shown speed |
|---|---|---|---|---|---|---|
| Régua (leaving) | 504 | ±8 | −18 | 0 | 0 | 0 |
| Covelinhas | 9391 | ±4 | −10 | −80 | +9 | +172 |
| Ferrão | 16 262 | ±3 | +30 | −68 | +61 | +216 |
| Pinhão | 23 889 | ±4 | +6 | −112 | +20 | +306 |
| Tua | 36 929 | ±3 | −11 | −160 | +8 | +113 |
| Alegria | 42 258 | ±3 | +8 | −145 | +75 | +92 |
| Ferradosa | 48 580 | ±4 | **−315** | −159 | −17 | +105 |
| Vargelas | 50 039 | ±3 | **−121** | −134 | −17 | +88 |
| Vesúvio | 55 338 | ±3 | −13 | −142 | −36 | −16 |
| Freixo de Numão | 59 917 | ±3 | −51 | −117 | −32 | +44 |
| Pocinho | 68 496 | ±4 | −18 | −13 | −6 | −9 |

Position errors in metres. The baselines are set right at Régua's far end and Pocinho's near end.

- **Fail**: 2.3% on average and 13.3% at worst, against 2% and 5%. Eight of the ten legs are within
  1%, and the median of the 45 timed edges is 17 m. It is lost round Ferradosa: up to 324 m out.
- **The speed did not fail this time.** The bare slide, stretched between the ends, passes: 0.6 / 1.7. This
  is the reverse of the second film. It is the matching of turns that makes it worse.
- **The tool can tell.** The film's and the plan's headings differ by 13.0° rms, far over the 3° suggested.
- 72 parts, 10 591 s of processor time for the 5220 s film, 629 MB at most per worker. The alignment
  takes 19 s and 1.8 GB. The Mac slept for part of the run, so its 9209 s on the clock mean little.

### Does the untouched tool know a wrong track?

| plan | misfit | search cost |
|---|---|---|
| the right one | 13° | 2.40 |
| mirrored | 429° | 6.39 |
| run backwards | 137° | 6.75 |
| Cascais line, scaled to length; backwards | 103°; 288° | 5.30; 5.56 |
| twelve other stretches of the national network, 68 km each | 71–429° | 5.62–6.36 |
| both ends given 100 m wrong | 13° | 2.40–2.50 |
| 300 m wrong | 13° | 2.75–3.05 |
| 500 m wrong | 13° | 3.35–5.61 |
| 1000 m wrong | 62° (the other way: no run possible) | 6.62 |
| a track 8 m to either side | 13° | 2.42–2.45 |

- **It could have told by itself, both ways.** A limit of 3° refuses this run, which is right. And it is
  still plain which plan is the right one: all sixteen wrong ones fit at least five times worse.
- The "twelve others" are new: real lines of the same length with ends that fit, not scaled to size.
- With the ends given up to 500 m wrong the middle does not move at all (median 0 m).
