# Lining a film up with the known track

Can a cab-ride film be placed on a known track plan automatically, with no camera
calibration entered by hand? Tested on Campolide → Alverca with `tools/film_lineup.py`.

**Four films so far, and none has passed the first time.** On the second, the third and the fourth, which it had never seen, the tool failed
at first: [31% on average, 92% at worst](#second-film-alcântara-terra--castanheira-do-ribatejo),
[2.3% and 13.3%](#third-film-régua--pocinho) and [2.0% and 30.1%](#fourth-film). Each time one fault was behind it, and with
that mended all films pass: 0.7 / 1.4, 0.4 / 1.7, 0.3 / 1.2 and 0.9 / 4.2. The third film's failure taught the tool to refuse a run that it cannot trust, and **it refused
the failed run on the fourth film by itself**. So it can be used by us, on films it accepts. It is not proven on any film a
Player may bring.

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

## Why it failed

**In curved tunnels the film turns more, or less, than the track.** The turn is read off corners followed from
frame to frame. In the Bagaúste tunnel the film says 57° where the track turns 18°; four more tunnels
are 5 to 32° out. In the four that bend, the error per half second is 3 to 6 times that in the open; in the straight
Saião tunnel it is no worse. In the dark there are a third as many corners, all on walls close
by. The horizon cannot be told there either, and the last one is kept.

**The coarse search did not mind; the smooth fit after it did.** The search counts any single miss up to
a limit only, and its run was right: 7 m out at the 45 edges (median), 43 m at worst. The smooth fit starts from
that run but lets the heading drift slowly and evenly. 40° within a tunnel do not fit that, so it
moved the train instead, by up to 325 m round the Valeira tunnel. The first two films could not show this: their
dark stretches are straight.

Looked at and **not** the cause:

- **The overlay, the logo and the captions.** 7% of the corners stand still on the picture (median), up to 65% in
  the dark. Leaving them out changes nothing.
- **The start of the horizon search.** From the film's median horizon, or with more rounds, the tunnels are as bad.
- **60 frames a second.** With samples twice as long, as at 30 fps, the bare slide is as good: 0.6 / 1.8.
- **The other track at Régua.** With the path moved 8 m to a side the run changes by 1 m (median).

## A second fault, found on the way

The speed is a path through a table, traced back from its end. The trace was kept in 8-bit numbers and
wrapped round at 6.35 rows a frame, **some 75 to 85 km/h on the first two films**. Above that it jumped to a wrong
speed until it found its way back: in a third of the first film's samples and a tenth of the second's. The third film, at 60 fps,
slides less per frame and never gets there. With this mended the bare slide on the first film goes from
1.3 / 2.1 to 0.5 / 0.9, and its stations from 31 m out to 6 m (median).

## After three changes: all three films pass

1. The trace is no longer 8-bit.
2. In the smooth fit a sudden change of the heading drift counts for less, by the rule the tool has for every other
   outlier (twice the expected size).
3. The heading may wander by 0.1° every 20 m, not 0.05°. That was a guess made on the first film.

**This film is no longer a blind test.** The third change was chosen by looking at the scores. With the first two
alone the films already pass (0.8 / 1.6, 0.4 / 1.6, 0.3 / 1.3), but at half the old value the third is lost. From 0.05° to 0.2°
all three pass.

| film | untouched | now | bare slide, before | bare slide, now | misfit, before | misfit, now |
|---|---|---|---|---|---|---|
| 1: Campolide – Alverca | 0.7 / 1.6 | 0.7 / 1.4 | 1.3 / 2.1 | 0.5 / 0.9 | 0.66° | 0.56° |
| 2: Alcântara-Terra – Castanheira | 0.7 / 2.4 | 0.4 / 1.7 | 1.0 / 2.5 | 0.8 / 2.4 | 0.53° | 0.36° |
| 3: Régua – Pocinho | **2.3 / 13.3** | **0.3 / 1.2** | 0.6 / 1.7 | 0.6 / 1.7 | 13.0° | 0.80° |

Leg length error in %, mean / worst. "Untouched" is the tool at `0970e2f`. Films 1 and 2 were run again from the
start. The third film's signals are those of its first run: none of the changes alters them. To score it again:
`align ../prototype-lines/line-net-regua-pocinho --work DIR`, then `timed --film 3 --work DIR`.

| station | line-up, m | leg from the one before |
|---|---|---|
| Régua (leaving) | −19 | |
| Covelinhas | −7 | +0.1% |
| Ferrão | +26 | +0.5% |
| Pinhão | +15 | −0.1% |
| Tua | −1 | −0.1% |
| Alegria | +3 | +0.1% |
| Ferradosa | −38 | −0.6% |
| Vargelas | −21 | +1.2% |
| Vesúvio | −8 | +0.2% |
| Freixo de Numão | −5 | +0.1% |
| Pocinho | −6 | 0.0% |

- **At the 45 timed edges:** 7 m out (median), 48 m at worst. At the 24 tunnel mouths 19 m at worst.
- **The worst edge may be the truth's fault.** Only the far end of Ferrão is 48 m out; its near end is 3 m out. The old high
  platform goes on past the station house there, and the map may mean an end some 40 m sooner. It
  was left as timed.
- **A check nobody planned: speed boards.** [Fourteen of them](#speed-boards-read-off-the-film) stand where the map
  changes to the same limit. The line-up puts them 7 m from there (median), 31 m at worst. Neither the tool nor the truth used them.
- **Half the film with one end left open** lands within 15 m of the whole run.
- **Settings** halved or doubled move this run by 2 m or less (median), 32 m at most. All three films pass with
  every one of them.
- **Is the matching of turns worth it?** On leg length the bare slide passes on all three films. In position it is 160 m
  out at worst here and 125 m on the second film, against 38 and 45 m for the line-up. On the first film it is better: 33 m
  against 47 m, because of the false turning on straights described above.

## Can a run judge itself?

Yes for a wrong line, mostly for wrong ends and cuts. `align` now refuses, and writes nothing, over either limit:

- **misfit, 3°**: how far the film's heading and the plan's differ;
- **strain, 6%**: how far the run departs from the bare slide over a kilometre. That is three times what
  the slide is trusted to.

| misfit, strain | film 1 | film 2 | film 3 |
|---|---|---|---|
| **the right plan** | 0.6°, 3.8% | 0.4°, 2.7% | 0.8°, 3.7% |
| the untouched tool's first run | | (33.5°) | 13°, 13.6% |
| mirrored; backwards | 106°; 56° | 83°; 57° | 343°; 171° |
| Cascais line, both ways | 64°; 38° | 62°; 33° | 158°; 131° |
| twelve other lines of the right length | 33–85° | 30–70° | 105–227° |
| ends given 100 m wrong | 0.6°, 3.8–4.4% | 0.4°, 2.7–5.7% | 0.8°, 3.7–7.4% |
| 300 m wrong | 1.0–1.5°, 6.8–15.9% | 1.0–1.1°, 13.9–17.9% | 0.8–0.9°, 13.2–22.6% |
| 500 m wrong | 10–13°, 3.7–6.5% | 0.9–1.3°, 28–30% | 1.3–1.7°, 28–35% |
| 1000 m wrong (one way; the other way no run is possible) | 34°, 3.7% | 24°, 8.8% | 131°, 11.8% |
| 10 s cut out of the middle | 0.7°, 8.2% | 0.4°, **3.9%** | 0.9°, 16.7% |
| 30 s cut out | 0.7°, 8.1% | 0.4°, 9.1% | 1.6°, 25.6% |

- **A wrong line cannot pass for the right one**: 48 tries, and the best of them is 30° out.
- **Ends 300 m wrong or more, and cuts of 30 s, are refused** on all three films.
- **Ends 100 m wrong mostly go unseen.** They pull that end of the run up to 82 m away; the middle stays. A
  10 s cut went unseen once, and did little harm (54 m).
- The strain limit was chosen on these films, and the first film with ends 300 m wrong is only just over it.

## Speed boards read off the film

The 41 diamond boards that face the train, found by two searches of the film (2 and 10 frames a second) and read by eye.
All stand to the left. "km" is from Régua as in the line's `meta.json`, by the line-up: good to about 10 m, and to 40 m near
Ferrão, Pinhão and Ferradosa. "Map" is the limit it has 45 m past the board. "Speed" is the train's, by the line-up; the one
shown in the film is up to 18 s out of step with the picture. Yellow boards are taken to be temporary, which the film does not say.

| film s | km | board | map | speed | | film s | km | board | map | speed |
|---|---|---|---|---|---|---|---|---|---|---|
| 553 | 5.28 | yellow 30 | 80 | 34 | | 3330 | 45.03 | 30 | 50 | 34 |
| 579 | 5.51 | 80 | 80 | 30 | | 3443 | 46.14 | 20 | 50 | 23 |
| 633 | 5.97 | 30 | 80 | 30 | | 3448 | 46.17 | 50 | 50 | 16 |
| 668 | 6.26 | 80 | 80 | 33 | | 3632 | 48.13 | yellow 10 | 50 | 17 |
| 843 | 8.92 | 70 | 80 | 26 | | 3712 | 48.41 | 50 | 50 | 15 |
| 898 | 9.18 | 80 | 80 | 30 | | 3755 | 48.73 | 80 | 80 | 37 |
| 1308 | 16.25 | 30 | 80 | 28 | | 4139 | 54.35 | 30 | 80 | 27 |
| 1320 | 16.36 | 80 | 80 | 29 | | 4145 | 54.39 | 80 | 80 | 23 |
| 1478 | 18.45 | 10 | 30 | 14 | | 4470 | 58.81 | 70 | 70 | 70 |
| 1495 | 18.50 | 80 | 80 | 13 | | 4483 | 59.05 | 80 | 80 | 68 |
| 1540 | 18.83 | 60 | 60 | 40 | | 4515 | 59.53 | 10 | 10 | 21 |
| 1583 | 19.42 | 80 | 80 | 58 | | 4563 | 59.60 | yellow 30 | 80 | 16 |
| 1753 | 22.66 | yellow 30 | 80 | 30 | | 4564 | 59.61 | 80 | 80 | 13 |
| 1758 | 22.70 | 80 | 80 | 29 | | 4763 | 61.23 | 80 | 80 | 34 |
| 1789 | 22.96 | 30 | 80 | 31 | | 4931 | 63.81 | 60 | 60 | 61 |
| 1798 | 23.03 | 60 | 60 | 32 | | 4938 | 63.93 | 80 | 80 | 59 |
| 1968 | 24.38 | 80 | 80 | 54 | | 4973 | 64.42 | yellow 30 | 80 | 46 |
| 2462 | 34.85 | 60 | 60 | 62 | | 5077 | 65.36 | 80 | 80 | 30 |
| 2553 | 36.25 | 30 | 30 | 35 | | 5212 | 67.12 | 60 | 60 | 48 |
| 2691 | 37.10 | 50 | 50 | 33 | | 5243 | 67.50 | 40? | 40 | 42 |
| 2925 | 40.21 | 50 | 50 | 30 | |  | | | |  |

- **Pinhão – Tua: the map has 60 km/h from km 28.05 to 36.25. The film contradicts the first 6.8 km of that.**
  An 80 board stands at km 24.38, the next one, 60, only at km 34.85, and a 30 at km 36.25. From km 26 to 34 the
  train runs at 75 to 83 km/h. Neither search found another board there, though each alone missed some that the other
  found. By eye there is none within 450 m of where the map begins its 60.
- The map lacks the short limits at km 5.97, 8.92, 16.25, 22.96, 45.03, 46.14 and 54.35. At km 18.45 the board
  says 10 and the map 30.
- The last board is so faded that only its 0 can be read; the 4 is a guess from its outline.

## Cost

10 591 s of processor time for the 5220 s of film, 629 MB at most per worker. That is twice the film's length, for 60 fps;
the first two films take 0.6 and 0.9 times theirs. The alignment takes 20 to 30 s, and 1.8 GB
as the whole film's signals are held at once. The Mac slept in between, so this run gives no time on the clock. At the
pace of its undisturbed parts, two workers would need about 40 minutes.

## Is it ready?

As a tool run by us, yes. As a feature for any film a Player loads, not yet:

- **No film has yet passed that the tool was not made or mended on.** The fault was a different one each time, so a
  fourth film may well show another. It should be scored untouched, like this one.
- **What has changed is what a failure does.** Both blind failures would now be refused, not used.
- **It cannot stop a train at a platform.** It is 7 m out in the median and up to 40 or 50 m, and a stop needs 3 m.
- **The trim is still by hand**, and this film opens on 95 s of preview and map. A cut of 30 s inside the ride is
  refused, a shorter one may not be.
- **Not tried:** rain, night, a dirty window, other gauges, a line with long straights at 25 fps, and a film from a camera
  that zooms or is stabilised.

# Fourth film

A blind test again. The tool has been mended on each of the three films, so none of them says what it does on
a film it has never seen. This section was committed step by step, each step before the next one was begun.

## How the film is chosen, written before looking for one

A film fits if all of this holds:

- **What it shows:** the view ahead from the cab of a train on lines that are in `network/`, by day, from a camera that is
  fixed to the train.
- **How much:** one unbroken piece of 30 minutes or more that begins and ends beside a platform and has 8 stations or more
  with platforms, stopped at or passed. No cuts and no change of speed inside that piece: the tool is known not to
  handle them. Titles before and after it are cut off by the rule used for the third film.
- **Where:** none of it on the stretches of the first three films, in either direction: Alcântara-Terra or Campolide to
  Castanheira do Ribatejo, and Régua to Pocinho. All of it on one path of the network.
- **Gauge:** Iberian. The tool has it as a constant and says so, which leaves out the metre-gauge Vouga line.
- **Picture:** 720 lines or more.
- **Leave to use it:** the page and the channel do not forbid it, and the site gives it without a login.

**Rain, a dirty window, reflections, an overlay, tunnels, long straights, or another frame rate are no reason to
pass a film over.** Nor is anything else that looks hard.

The search is YouTube's own, 50 results for each of these in turn, in the order the site gives them: `cab ride Portugal`,
`cab view Portugal comboio`, `viagem na cabine comboio linha Portugal`, `Führerstandsmitfahrt Portugal`. **The first
film that fits is taken**, from a channel that none of the first three came from. Only if all four searches have none does a
film from a channel already used count. Films are judged by title, length, description and a few
still pictures. If one is taken and then turns out not to fit before the tool has seen it, the next one is taken
and that is written down.

## The film taken

Searched on 28 December 2026. The first search, `cab ride Portugal`, already held one that fits, at place 21, so the other
three were not used.

| place | film | why it was passed over |
|---|---|---|
| 1–6, 8–12, 18 | twelve by Rail Relaxation, 56 to 156 min | the channel of the third film |
| 7 | Nó Ferroviário, Entroncamento – Castelo Branco, 106 min | the view is from the last carriage, backwards |
| 13 | Nó Ferroviário, Valença – Porto, 100 min | the same |
| 14–16 | three by Rail World PT, 20 to 55 min | the channel of the first two films; one of them is the second film |
| 17 | lorirocks777, Vallorbe – Le Brassus, 35 min | in Switzerland |
| 19 | Dieseltriebzug, Guarda – Coimbra, 121 min | 360 lines only |
| 20 | Rail World PT, Lisboa Santa Apolónia – Azambuja, 56 min | the channel of the first two films |
| **21** | **Window to the Globe, Faro – Lagos, 111 min** | **taken** |

- **Film:** "Führerstandsmitfahrt Algarve Linie - Faro nach Lagos Cab Ride [4K UHD]", channel Window to the Globe, put up on
  16 December 2023, <https://www.youtube.com/watch?v=pBSZzoxqB2Y>, 6694 s at 25 frames a second. From a two-car diesel
  railcar of series 0450. The page asks for no login and neither it nor the channel forbids its use; no leave has been asked
  either. It is kept as reference on one computer for this measurement, in 1080 lines (`yt-dlp -f 137`), and is not in the repository.
- **Line:** the Algarve line, the network's path `faro-lagos`: 83.8 km and 17 stations, single track.
- **What the stills show:** low sun ahead, a window with dirt that lights up in it, the edge of the car's front in the lowest
  rows, name plates laid over the picture at stations, long straights. Works along the line west of Tunes. All of these are
  new to the tool, and none was looked for.

## Set before any result

- **Pass:** over the legs between the stations, the length error is **2% or less on average and 5% or less at worst**, with
  no setting entered by hand for this film. The mark is that of the first three films.
- **Tool:** `tools/film_lineup.py` exactly as at commit `7ba2303`. It is given the film, the plan, the names of the two end
  stations and the trim. It is run once and scored once.
- **What it says of itself counts too.** It passes only if the run is within the mark **and** the tool accepts it. A good run
  that it refuses is a failure of its judgement, and a bad run that it accepts is a failure of both.
- **Plan:** the national network's path, `network_line.py faro-lagos`, as it comes.
- **Trim:** the third film's rule. From the first whole second after the opening titles have gone and the train
  stands at the first platform, to the last whole second before the closing ones. The rule looks at the picture only.
- **Truth:** the film times at which the two ends of each platform leave the picture, read by eye, at their positions on the
  map. A station's position is the mean of its two ends. A leg counts only if both its stations are timed. Where works have
  changed a platform since the map or the film was made, that end is left out and the reason given.
- **Second truth, inside the legs:** level crossings, bridges and switches, timed by eye in the same way. It decides
  nothing about the pass; it shows whether a run that is right at the stations is right between them.
- **Baseline:** the tool's own speed with no matching of turns, stretched between the two ends.
- **Wrong track:** mirrored, backwards, another line, other lines of the right length, both ends given wrong and a track 8 m to
  the side, as on the third film.
- All times and their uncertainties are committed before the tool is started on this film. Anything after a change to the
  tool is reported apart, and is no longer a blind test.

## The truth, timed before the tool was started

All of it was read by eye off a strip made from the film: row 1000 of the 1080 of every frame, one under the other, so that a line is
0.04 s. Whatever lies on the ground shows there once, as it passes a fixed spot ahead of the camera. Doubtful places were also looked at
in pictures 0.2 s apart. A platform's edge is then 4 m ahead of the camera, one across the next track 8.5 m, and anything at rail level
5.5 m, from the gauge and the sleepers in the picture. The tool had not been started on this film.

**Trim:** seconds 33 to 6693. The opening dissolve is over at 32.4 s, and the film has no closing titles: it ends at 6693.8 s, with the train
at the buffers. The name plate "Faro" is on the picture until 44 s, as such plates are at every station. No cut was found: every frame was
compared with the one before.

| station | near end: film s | map m | far end: film s | map m | platform | good to, m |
|---|---|---|---|---|---|---|
| Faro | (starts beside it) |  | 89.8 | 593.6 | R | 8 |
| Parque das Cidades | 426.35 | 8 327.1 | 487 | 8 476.1 | R | 5 |
| Almancil | 746.5 | 12 625.6 | 764.7 | 12 723.6 | R | 4 |
| Loulé | 983.9 | 15 907.5 | 1451 | 16 226.9 | R | 8 |
| Boliqueime | 1924.95 | 24 619.3 | 1935 | 24 701.8 | across the next track | 5 |
| Albufeira - Ferreiras | 2411.75 | 33 147.2 | 2509.65 | 33 447.4 | L | 4 |
| Tunes | 2773.2 | 38 326.9 | 3156.6 | 38 627.2 | R | 5 |
| Algoz | 3394.2 | 42 878.0 | 3459.5 | 42 980.4 | L | 4 |
| Poço Barreto | 3952.9 | 50 676.4 | 4027.7 | 50 756.4 | R | 5 |
| Silves | 4302.7 | 55 709.6 | 4384.7 | 55 915.7 | L | 5 |
| Estômbar - Lagoa | 4712.6 | 61 766.1 | 4813.5 | 61 934.2 | L | 5 |
| Ferragudo | 4978 | 64 922.9 | 4990.5 | 65 003.0 | L | 5 |
| Portimão | 5272.4 | 66 879.3 | 5405.55 | 67 059.0 | L | 6 |
| Mexilhoeira Grande | 5970.2 | 75 736.2 | (being rebuilt) |  | L | 5 |
| Meia Praia | 6358.1 | 81 176.9 | 6369.55 | 81 259.3 | L | 5 |
| Lagos | 6629.4 | 83 658.0 | (stops beside it) |  | L | 4 |

| film s | map m | what | good to, m | | film s | map m | what | good to, m |
|---|---|---|---|---|---|---|---|---|
| 122.05 | 1 000.1 | crossing | 4 | | 3634.55 | 46 371.1 | crossing | 4 |
| 177.50 | 2 075.3 | bridge | 5 | | 3664.85 | 46 919.4 | crossing | 4 |
| 183.20 | 2 203.8 | crossing | 4 | | 3805.80 | 47 871.1 | crossing | 4 |
| 197.05 | 2 522.8 | bridge | 5 | | 3884.27 | 49 472.4 | crossing | 4 |
| 219.70 | 3 071.0 | crossing | 4 | | 3940.90 | 50 537.7 | crossing | 6 |
| 288.55 | 4 869.8 | crossing | 4 | | 4213.65 | 53 648.3 | crossing | 4 |
| 561.10 | 9 265.5 | crossing | 4 | | 4301.35 | 55 691.9 | crossing | 4 |
| 810.00 | 12 729.3 | crossing | 4 | | 4921.00 | 63 677.9 | bridge | 5 |
| 910.85 | 14 555.6 | crossing | 4 | | 4959.10 | 64 617.7 | crossing | 4 |
| 1610.90 | 18 832.1 | crossing | 4 | | 5098.65 | 65 860.1 | bridge, start | 5 |
| 1645.50 | 19 880.9 | crossing | 4 | | 5117.35 | 66 175.0 | bridge, end | 5 |
| 1676.20 | 20 853.3 | crossing | 4 | | 5425.60 | 67 206.6 | crossing | 6 |
| 1743.20 | 21 772.3 | crossing | 4 | | 5726.00 | 72 677.6 | bridge | 5 |
| 1835.35 | 22 942.7 | crossing | 4 | | 5784.85 | 73 537.8 | crossing | 4 |
| 2084.05 | 26 089.2 | bridge | 6 | | 6069.35 | 76 149.6 | crossing | 4 |
| 2113.70 | 26 786.8 | bridge | 5 | | 6114.35 | 76 945.9 | crossing | 4 |
| 3372.85 | 42 582.5 | crossing | 4 | | 6165.85 | 77 547.0 | bridge | 5 |
| 3381.40 | 42 722.9 | crossing | 4 | | 6221.45 | 78 290.2 | crossing | 4 |
| 3502.78 | 43 522.3 | crossing | 4 | | 6355.70 | 81 152.9 | crossing | 4 |
| 3604.95 | 45 749.4 | bridge | 5 | | | | | | |

- "Good to" is an estimate, as before: 4 m for an edge on the map and more where it is not clear. Crossings and bridges are timed at
  their middle.
- **Checked by the ground gone by.** Round every station the distance the track bed moves in the picture was measured apart from the tool, with
  the sleepers (0.60 m) as the scale. It is good to 1 or 2%. It says which edge the map means, and the ends above agree with it to 10 m or
  better. It is not used for anything else.
- **Alcantarilha is left out.** The platform in the film is 236 m long, the one on the map 104 m. The line west of Tunes was being
  rebuilt when the film was made. For the same reason only the near end is used at Mexilhoeira Grande, where the far half was a building site.
- **Boliqueime** is timed on the platform across the next track. The one beside the train runs on for 184 m, the map's for 99 m.
- **At Loulé the train stands on another track** than the plan's, 13 m to the side, and at Portimão on the next one.
- That leaves 16 stations and 15 legs.
- **Seen while timing, before any run:** between two crossings the train averages 114 km/h. The tool tries speeds up to 14 rows a frame,
  and at 25 frames a second with this camera that is about 90 km/h. So it may fail where the train is fast. It is left as it is.

## Is the truth still true? A rule set before any result was seen

The film was put up in December 2023. The map is of December 2026, and in between the line west of Tunes was electrified. A platform, switch
or crossing that was moved in between would make a false truth. The maintainer raised this while the tool was running. **At that moment 4 of
its 39 parts were done. No result existed, and nothing it had written had been opened** but the log's first line, which gives the size of the film
and the starting horizon.

What is checked, none of it with the tool: the map as it was when the film was made against the map now; the lengths of the platforms and the
gaps between fixed things in the film against the map; and what has been published about the works.

- **A point stays** if the old map has it within 10 m of where the new one has it, or if the old map lacks it and the film's own ground gone by puts it
  within 10 m, or 1.5% of the gap, of where the map has it from the nearest point that stays. Bridges that carry the track count as fixed unless the works replaced them.
- **A point is dropped** if neither shows it, if the works moved or rebuilt it, or if the film's platform and the map's are more than 10 m apart in
  length. A station with one end dropped is timed by the other. What the tool says of a point plays no part.
- **A leg counts** if both its stations stay and the track between them has not been moved: over the leg the old map's and the new map's lengths differ
  by less than 0.5%.
- **The film gives a fair verdict** if the stations at both ends of the run stay, as the tool is told them, and 8 stations or more stay in all, and the
  legs that count cover at least two thirds of the path.
- If so, the run is scored on what stays, and given on all points too. If not, the film is set aside with its result unopened, and the search goes on.

### What stays and what is dropped

Still before any result: the run had 10 of its 39 parts, and nothing of it had been opened.

**The track itself has not moved.** Compared with OpenStreetMap as it was on 16 December 2023, every switch, road crossing and bridge that both maps have is
where it was, to 3 m (one bridge, at 26 787 m, is drawn 12 m shorter, which moves its middle 6 m), and no leg differs in length by more than 0.1%. IP's page on the Tunes – Lagos contract names no
realignment: 400 m of track was lowered, two metal bridges were altered for the wires and stand where they stood, one road
crossing was closed and two were made into foot crossings ([IP](https://www.infraestruturasdeportugal.pt/index.php/pt-pt/node/4855)).

**The platforms did change.** IP finished raising and adjusting the length of platforms at 17 stations of the line by April 2025
([IP](https://www.infraestruturasdeportugal.pt/index.php/pt-pt/node/7396)), and does not name them. A
[notice by CP](https://cp.pt/passageiros/en/train-times/Alerts/algarve-line-platform-works) names twelve. Its page would not open here, so that list and the
report on Estômbar are from the text of search results.

| station | map of 2023 against now | length in the film, m | on the map, m | works | |
|---|---|---|---|---|---|
| Faro | far end the same | | | | **stays** (far end) |
| Parque das Cidades | the same | 150 | 149 | none found | **stays** |
| Almancil | ends 5 and 2 m apart | 96 | 98 | none found | **stays** |
| Loulé | the same | 309 | 319 | none found | dropped: 11 m apart in length, limit 10 |
| Boliqueime | drawn anew | 83 | 83 | on CP's list | dropped |
| Albufeira - Ferreiras | the same | 299 | 300 | none found | **stays** |
| Tunes | the same | 299 | 300 | none found | **stays** |
| Algoz | the same | 102 | 102 | on CP's list | dropped |
| Alcantarilha | 17 m and 99 m apart | 238 | 104 | on CP's list | was left out already |
| Poço Barreto | far end 16 m apart | 84 | 80 | on CP's list | dropped |
| Silves | the same | 204 | 206 | finished in the film | **stays** |
| Estômbar - Lagoa | the same | 165 | 168 | being rebuilt in January 2024 | dropped |
| Ferragudo | the same | 82 | 80 | on CP's list | dropped |
| Portimão | the same | 176 | 180 | finished in the film | **stays** |
| Mexilhoeira Grande | 25 and 37 m apart | | | on CP's list | dropped |
| Meia Praia | 12 m apart | 84 | 82 | on CP's list | dropped |
| Lagos | 1 m apart | | | none found | **stays** (near end) |

Lengths in the film are by the ground gone by, good to 1 or 2%.

**Crossings and bridges:** 37 of the 39 stay. All of them are at the same place in both maps. Two are not in the old map, and there the ground gone by
decides: the bridge at 26 089 m comes out 27 m off and the crossing at 73 538 m some 30 m. Both are dropped.

**So the film can give a fair verdict:** 8 stations stay, which is just enough, among them the two at the ends, and their 7 legs cover the whole run. The first half of it, Faro to
Tunes, had its wires already and was not part of the works.

**One thing makes this easier than it should be.** Where stations drop out, legs join up, and errors even out over long legs: these are 3 to 21 km. So the same mark, 2% and 5%,
is also put on the gaps between neighbouring points of any kind that stay, taken in order and at least 800 m apart, as short as the shortest leg of the first film. **The
harsher of the two is the verdict.** All points as first timed are given beside it.

## Untouched result: it fails, and it refuses itself

Run once and scored once, with `tools/film_lineup.py` byte for byte as at `7ba2303`.

| the mark: 2% on average, 5% at worst | legs | line-up | slide only | |
|---|---|---|---|---|
| the 8 stations that stay | 7 | 0.1 / 0.2 | 1.1 / 2.1 | within |
| **every fixed point that stays, 800 m apart or more** | 33 | **2.0 / 30.1** | 2.8 / 36.3 | **fails** |
| all 16 stations as first timed | 15 | 0.5 / 2.0 | 1.4 / 6.8 | within |

- **The verdict is the harsher one: fail.** For about 5 km between Loulé and Boliqueime the run is wrong, by up to 305 m. It is right again at the next station,
  so the stations alone do not show it.
- **The tool says so itself.** `align` refused the run and wrote nothing: "the run departs from the slide by 12.2% over a kilometre, over 6%". The other
  limit was not touched: the headings differ by 0.70°, under 3°. The refusal is right.
- **Elsewhere it holds.** 28 of the 33 gaps are within 2%, and the 37 crossings and bridges are 7 m out in the median.

| station | map m | line-up | slide only | leg from the one before | line-up | slide only |
|---|---|---|---|---|---|---|
| Faro | 590 | +2 | +0 |  | |  |
| Parque das Cidades | 8 398 | +2 | −40 | 7 808 m | +0.0% | −0.5% |
| Almancil | 12 671 | −7 | +0 | 4 273 m | −0.2% | +0.9% |
| Loulé * | 16 063 | +31 | +6 | 3 393 m | +1.1% | +0.2% |
| Boliqueime * | 24 652 | −19 | −580 | 8 589 m | −0.6% | −6.8% |
| Albufeira | 33 293 | +4 | −433 | 8 641 m | +0.3% | +1.7% |
| Tunes | 38 473 | +11 | −370 | 5 180 m | +0.1% | +1.2% |
| Algoz * | 42 925 | −9 | −338 | 4 452 m | −0.4% | +0.7% |
| Poço Barreto * | 50 712 | −27 | −307 | 7 787 m | −0.2% | +0.4% |
| Silves | 55 809 | −16 | −257 | 5 096 m | +0.2% | +1.0% |
| Estômbar * | 61 846 | +1 | −131 | 6 038 m | +0.3% | +2.1% |
| Ferragudo * | 64 959 | −48 | −108 | 3 113 m | −1.6% | +0.7% |
| Portimão | 66 965 | −8 | −33 | 2 006 m | +2.0% | +3.7% |
| Mexilhoeira Grande * | 75 732 | −0 | +1 | 8 767 m | +0.1% | +0.4% |
| Meia Praia * | 81 214 | −1 | +12 | 5 482 m | −0.0% | +0.2% |
| Lagos | 83 654 | +4 | +0 | 2 440 m | +0.2% | −0.5% |

Position errors in metres. Stations marked * are the ones that were dropped; they are here because they were timed. The bare slide is set right at both ends.

| gap | map m | line-up | slide only | then out, m | | gap | map m | line-up | slide only | then out, m |
|---|---|---|---|---|---|---|---|---|---|---|
| Faro – bridge 2 075 | 1 480 | −0.0% | +0.4% | +1 | | crossing 43 522 – bridge 45 749 | 2 227 | +0.1% | +0.8% | +1 |
| bridge 2 075 – crossing 3 071 | 996 | −1.0% | +1.3% | −8 | | bridge 45 749 – crossing 46 919 | 1 170 | −0.4% | +0.6% | −4 |
| crossing 3 071 – crossing 4 870 | 1 799 | +0.5% | +1.5% | +1 | | crossing 46 919 – crossing 47 871 | 952 | +1.5% | +2.0% | +11 |
| crossing 4 870 – Parque das Cidades | 3 533 | +0.0% | −2.5% | +2 | | crossing 47 871 – crossing 49 472 | 1 601 | −0.0% | +0.2% | +11 |
| Parque das Cidades – crossing 9 266 | 862 | −0.2% | +3.0% | +1 | | crossing 49 472 – crossing 50 538 | 1 065 | −1.8% | −0.9% | −8 |
| crossing 9 266 – Almancil | 3 411 | −0.2% | +0.4% | −7 | | crossing 50 538 – crossing 53 648 | 3 111 | +0.2% | +0.4% | −3 |
| Almancil – crossing 14 556 | 1 880 | −0.5% | +0.1% | −17 | | crossing 53 648 – Silves | 2 166 | −0.6% | +0.9% | −16 |
| crossing 14 556 – crossing 18 832 | 4 276 | +7.5% | −0.2% | +305 | | Silves – bridge 63 678 | 7 864 | +0.1% | +1.8% | −5 |
| crossing 18 832 – crossing 19 881 | 1 049 | −1.3% | −11.8% | +292 | | bridge 63 678 – crossing 64 618 | 940 | −3.8% | −0.1% | −41 |
| crossing 19 881 – crossing 20 853 | 972 | −30.1% | −36.3% | −1 | | crossing 64 618 – bridge 65 860 | 1 242 | +3.4% | +6.8% | +1 |
| crossing 20 853 – crossing 21 772 | 919 | −6.7% | −9.8% | −62 | | bridge 65 860 – Portimão | 1 111 | −0.8% | −0.2% | −8 |
| crossing 21 772 – crossing 22 943 | 1 170 | +1.4% | −0.6% | −45 | | Portimão – bridge 72 678 | 5 707 | +0.3% | +0.5% | +7 |
| crossing 22 943 – bridge 26 787 | 3 844 | +1.1% | +1.0% | −2 | | bridge 72 678 – crossing 76 150 | 3 472 | −0.4% | +0.0% | −7 |
| bridge 26 787 – Albufeira | 6 512 | +0.1% | +1.7% | +4 | | crossing 76 150 – bridge 77 547 | 1 397 | −0.9% | −0.6% | −19 |
| Albufeira – Tunes | 5 180 | +0.1% | +1.2% | +11 | | bridge 77 547 – crossing 81 153 | 3 606 | +0.5% | +0.7% | −0 |
| Tunes – crossing 42 582 | 4 104 | −0.5% | +0.7% | −9 | | crossing 81 153 – Lagos | 2 507 | +0.2% | −0.5% | +4 |
| crossing 42 582 – crossing 43 522 | 940 | +0.8% | +1.6% | −1 | |  | | | |  |

**Cost:** 3401 s on the clock with two workers and 5152 s of processor time for 6660 s of film, 0.8 times its length, on the 12-core Mac with other work running. At most 562 MB
per worker, and 1.3 GB at the end when the parts are joined. The alignment takes 29 s and 1.3 GB.

## Does the untouched tool know a wrong track?

| plan | misfit | search cost | strain | |
|---|---|---|---|---|
| the right one | 0.7° | 1.92 | 12.2% | refused |
| mirrored; run backwards | 337°; 154° | 4.17; 4.74 | 4.2%; 4.6% | refused |
| Cascais line, scaled to length; backwards | 130°; 142° | 3.86; 3.66 | 7.5%; 4.1% | refused |
| twelve other stretches of the national network, 84 km each | 90–214° | 4.04–6.02 | 3.4–13.0% | refused |
| both ends given 100 m wrong | 0.7° | 1.92–2.02 | 12.2% | refused |
| 300 m wrong | 0.8–3.1° | 2.24–2.62 | 10.7–12.4% | refused |
| 500 m wrong | 3.0–4.4° | 2.57–3.84 | 19.4–22.5% | refused |
| 1000 m wrong (the other way: no run possible) | 6.4° | 4.28 | 24.1% | refused |
| a track 8 m to either side | 0.7° | 1.93 | 11.6–12.2% | refused |

Yes. All sixteen wrong lines are 90° out or more. The right one is refused too, for the reason below, but its headings fit a hundred times better.

## Why it failed

**The tool never tried a speed above 14 rows of ground a frame.** What that is in km/h depends on the camera and the frame rate: with this
camera a row is 76 mm, so at 25 frames a second it is 96 km/h. On the first two films, at 30 frames a second, it is 160 or more, and at 60 frames a second far more. This train runs
faster than 96 km/h in several places, and at some 110 for over a minute between Loulé and Boliqueime. There the measured speed lies flat on the ceiling and then drops, and some 570 m of
track go missing. The matching of turns has little to hold on to there: 3 km of that stretch turn by 18° in all, where 3 km of this line mostly turn by a hundred. So it puts
the metres back in the wrong place.

**The picture was good enough.** The likeness of the strips peaks plainly at 16 to 17 rows, at 0.6, and stays under 0.35 below 14. This was written down as a risk
[before the run](#the-truth-timed-before-the-tool-was-started), from the timed crossings alone.

**Not** the cause: the low sun, the dirt on the window, the name plates and the edge of the car's front. They are all still there in the run after the mend, and it passes.

## After one mend: all four films pass

The tool now tries every speed that the strips can show, 21 rows a frame. Nothing else was changed, and there is a test for it in `tests/test_film_lineup.py`.
**For this film it is no longer a blind test.**

| film | gaps or legs, untouched | now | misfit, strain | |
|---|---|---|---|---|
| 1: Campolide – Alverca | | 0.7 / 1.4 | 0.6°, 3.8% | accepted |
| 2: Alcântara-Terra – Castanheira | | 0.4 / 1.7 | 0.4°, 2.7% | accepted |
| 3: Régua – Pocinho | | 0.3 / 1.2 | 0.8°, 3.7% | accepted |
| 4: Faro – Lagos, every fixed point that stays | **2.0 / 30.1** | **0.9 / 4.2** | 0.7°, 3.8% | accepted |
| 4: the 8 stations that stay | 0.1 / 0.2 | 0.1 / 0.2 | | |
| 4: all 16 stations as first timed | 0.5 / 2.0 | 0.4 / 2.0 | | |

The first three films never come near the old ceiling. Their speeds are the same to the bit, so their results are too. For the fourth the decoding was not done again: its last step, which
uses the speed, was run again from the kept parts. With the untouched tool that way gives the first result to the metre.

| station | map m | line-up | slide only | leg from the one before | line-up | slide only |
|---|---|---|---|---|---|---|
| Faro | 590 | +2 | +0 |  | |  |
| Parque das Cidades | 8 398 | −1 | +74 | 7 808 m | −0.0% | +0.9% |
| Almancil | 12 671 | −5 | +70 | 4 273 m | −0.1% | −0.1% |
| Loulé * | 16 063 | −12 | +83 | 3 393 m | −0.2% | +0.4% |
| Boliqueime * | 24 652 | −20 | +0 | 8 589 m | −0.1% | −1.0% |
| Albufeira | 33 293 | +4 | +59 | 8 641 m | +0.3% | +0.7% |
| Tunes | 38 473 | +11 | +69 | 5 180 m | +0.1% | +0.2% |
| Algoz * | 42 925 | −3 | +56 | 4 452 m | −0.3% | −0.3% |
| Poço Barreto * | 50 712 | −27 | +8 | 7 787 m | −0.3% | −0.6% |
| Silves | 55 809 | −18 | +7 | 5 096 m | +0.2% | −0.0% |
| Estômbar * | 61 846 | +1 | +71 | 6 038 m | +0.3% | +1.1% |
| Ferragudo * | 64 959 | −48 | +69 | 3 113 m | −1.6% | −0.1% |
| Portimão | 66 965 | −8 | +125 | 2 006 m | +2.0% | +2.8% |
| Mexilhoeira Grande * | 75 732 | −2 | +81 | 8 767 m | +0.1% | −0.5% |
| Meia Praia * | 81 214 | +2 | +36 | 5 482 m | +0.1% | −0.8% |
| Lagos | 83 654 | +4 | +0 | 2 440 m | +0.1% | −1.5% |

| gap | map m | line-up | slide only | then out, m | | gap | map m | line-up | slide only | then out, m |
|---|---|---|---|---|---|---|---|---|---|---|
| Faro – bridge 2 075 | 1 480 | −0.3% | −0.6% | −2 | | crossing 43 522 – bridge 45 749 | 2 227 | −0.0% | −0.2% | +2 |
| bridge 2 075 – crossing 3 071 | 996 | −0.8% | +0.3% | −10 | | bridge 45 749 – crossing 46 919 | 1 170 | −0.7% | −0.5% | −7 |
| crossing 3 071 – crossing 4 870 | 1 799 | +0.4% | +1.0% | −2 | | crossing 46 919 – crossing 47 871 | 952 | +2.0% | +0.9% | +13 |
| crossing 4 870 – Parque das Cidades | 3 533 | +0.0% | +1.8% | −1 | | crossing 47 871 – crossing 49 472 | 1 601 | −0.2% | −0.8% | +10 |
| Parque das Cidades – crossing 9 266 | 862 | +0.3% | +1.9% | +1 | | crossing 49 472 – crossing 50 538 | 1 065 | −1.7% | −1.9% | −9 |
| crossing 9 266 – Almancil | 3 411 | −0.2% | −0.6% | −5 | | crossing 50 538 – crossing 53 648 | 3 111 | +0.1% | −0.6% | −4 |
| Almancil – crossing 14 556 | 1 880 | +0.0% | +0.5% | −4 | | crossing 53 648 – Silves | 2 166 | −0.6% | −0.1% | −18 |
| crossing 14 556 – crossing 18 832 | 4 276 | +0.4% | −0.3% | +12 | | Silves – bridge 63 678 | 7 864 | +0.1% | +0.8% | −6 |
| crossing 18 832 – crossing 19 881 | 1 049 | +4.1% | +2.3% | +55 | | bridge 63 678 – crossing 64 618 | 940 | −3.8% | −0.6% | −41 |
| crossing 19 881 – crossing 20 853 | 972 | −4.2% | −5.6% | +15 | | crossing 64 618 – bridge 65 860 | 1 242 | +3.4% | +6.1% | +1 |
| crossing 20 853 – crossing 21 772 | 919 | −0.3% | −0.1% | +12 | | bridge 65 860 – Portimão | 1 111 | −0.9% | −1.2% | −8 |
| crossing 21 772 – crossing 22 943 | 1 170 | −2.1% | −1.6% | −13 | | Portimão – bridge 72 678 | 5 707 | +0.2% | −0.3% | +5 |
| crossing 22 943 – bridge 26 787 | 3 844 | +0.3% | +0.0% | −0 | | bridge 72 678 – crossing 76 150 | 3 472 | −0.4% | −1.0% | −8 |
| bridge 26 787 – Albufeira | 6 512 | +0.1% | +0.6% | +4 | | crossing 76 150 – bridge 77 547 | 1 397 | −1.0% | −1.6% | −23 |
| Albufeira – Tunes | 5 180 | +0.1% | +0.2% | +11 | | bridge 77 547 – crossing 81 153 | 3 606 | +0.7% | −0.4% | +3 |
| Tunes – crossing 42 582 | 4 104 | −0.4% | −0.3% | −5 | | crossing 81 153 – Lagos | 2 507 | +0.0% | −1.5% | +4 |
| crossing 42 582 – crossing 43 522 | 940 | +0.8% | +0.5% | +2 | |  | | | |  |

- **The 37 crossings and bridges:** 6 m out in the median, 56 m at worst. Before the mend it was 7 and 305 m.
- **Wrong tracks:** mirrored, backwards, both ways of the Cascais line and the twelve other lines are 110° out or more, and all are refused. So are ends given 300 m wrong or more.
  Ends 100 m wrong go unseen, as on the other films, and pull that end up to 61 m away.
- **A track 8 m to the side** moves the run by 1 m (median), 11 m at most.
- **Half or a third of the film, with one end left open,** lands within 23 m of the whole run. With the untouched tool the first third was up to 559 m out, and was refused.
- **Settings** halved or doubled move the run by 3 m or less (median), 41 m at most, and none of them makes the tool refuse it.

## What is still weak

- **There is still a ceiling, only higher:** 21 rows are 143 km/h with this camera at 25 frames a second. A film of an Alfa Pendular at 25 frames a second would hit it. The
  run would then most likely be refused, as this one was.
- **How fast the speed may change is also counted in rows and frames.** It was meant as 0.1 g. Here it is 0.39 m/s², and a train brakes harder than that. This is
  behind the 48 m at Ferragudo. Put in metres and seconds it gives this film 0.5 / 3.1 with 36 m at worst, and changes the second film a little (0.5 / 1.2). It was tried and
  **not** put in: the film passes without it, and a change chosen by its score should be judged on the next film.
- **Stations alone can hide a failure.** The untouched run was right at all 16 stations, to 48 m, and 305 m wrong in between. A later test should always time things inside the legs.
- **Eight stations is the least that was asked for**, and all of them lie on long legs. The crossings carry this verdict.
- **The trim is by hand**, and so are the line and the names of its two ends. No other setting is.

## What the film may be used for

It cannot be the windscreen of today's trains on this line, whatever the line-up says. It was filmed from a diesel railcar of series 0450, and since 19 July 2026 CP runs electric UTE 2240s there
([ADR-0008](adr/0008-authentic-route-unit-pairing.md) asks for the train of the film). It also shows stations that have been rebuilt, and a line without wires west of Tunes. It is a test of the tool and nothing more.

## Is it ready?

- **As a tool run by us, yes,** on films that it accepts. Since it learned to refuse, the only wrong runs it has accepted on the four films are ends given 100 m off and one cut of 10 s.
- **For any film a Player loads, not yet.** Three blind tests, three failures, each from a different fault. Two of them, on the second film and on this one, were fixed limits that had suited the films before.
  A fifth film should be scored untouched too: from today's railway, so that it can also be used.
