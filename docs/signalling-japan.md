# Signals and signs in Japan

What the signals and signs on JR West's Ōito Line, Minami-Otari to Itoigawa, mean here, where they
stand, and what the train does before a red one. Each rule has its source, or says ASSUMED.
Portugal's are in [signalling.md](signalling.md), and so is how trains are kept apart, which is the
same code for both.

| | Source | Read |
|---|---|---|
| **S** | Ministry of Land, Infrastructure, Transport and Tourism, interpretation of the ministerial ordinance on technical standards for railways (鉄道に関する技術上の基準を定める省令等の解釈基準), by article and point ([PDF](https://www.mlit.go.jp/common/001968198.pdf)) | 2026-12-31 |
| **D** | JR West, *データで見るJR西日本2026*, chapter 5 ([PDF](https://www.westjr.co.jp/company/info/issue/data/pdf/data2026_05.pdf)) | 2026-12-31 |
| **P** | Nagano Prefecture, *大糸線の現状について*, 28 April 2026, page 2 ([PDF](https://www.pref.nagano.lg.jp/kotsu/oitosen/documents/03siryou1.pdf)) | 2026-12-31 |
| **A** | Aircraft and Railway Accidents Investigation Commission, interim report on the accident on JR West's Fukuchiyama Line, 6 September 2005 ([PDF](https://www.mlit.go.jp/fukuchiyama/image/050906_2.pdf)): notes 7 to 10, and figure 10, a station with its signals, coils and signs drawn and photographed | 2026-12-31 |
| **R** | The same commission's final report, RA2007-3-1, which quotes JR West's operating standard (運転取扱実施基準). **Not opened**: seen only as a search engine quotes it | 2026-12-31 |

**Which signals and signs there are, what they mean and where they stand comes from these documents, from
OpenStreetMap, or from a rule in them, and is then ASSUMED.** Nothing stands or is missing here because a
film or a photograph shows it. Photographs only show what a documented form looks like.

## How trains are kept apart

- Special automatic block (特殊自動閉そく式): P. One train at a time between two stations that divide
  the line. Track circuits lie in the stations alone, and there are no signals in between (D, S 54).
- Home and starting signals go to red by themselves while a train is on the block (S 54, 1 (5)).
- The stations that divide it are Minami-Otari, Nechi, Itoigawa, and ASSUMED: Hiraiwa, where trains
  can turn back (P). The timetable cannot be kept without it.
- **Two trains may come into Nechi at once.** S 105 allows that where a device stops a train at a red
  signal by itself, and ATS-SW does (D). So nobody is held outside for it.
- A train goes when its starting signal is green. ASSUMED: it is asked for 120 s before the train
  leaves, so that it is green before the train passes the home signal if the line is free.

## What a signal tells the Driver

| Shows | Order | Source |
|---|---|---|
| Red | Stop before it. | S 117, 1 (4) |
| Yellow, at a home signal | The starting signal is red, or the track ends. 45 km/h at the most, from the signal to where the train stands. | S 117, 1 (12) and 2 (1); the 45 from R, that it holds from the signal on from A 2.7 |
| Green | Run at the speed that the line allows. | S 117, 2 (1) |
| Yellow, at a distant signal | The home signal is red. | S 117, 1 (6) |
| Yellow over green, at a distant signal | The home signal is yellow. | S 117, 1 (6) and (12) |
| Green, at a distant signal | The home signal is green. | S 117, 1 (6) |

- A home signal is not green while the starting signal behind it is red (S 117, 2 (3)).
- The home signal at Itoigawa is never green: its track there is a bay, which the map has with a
  buffer stop (S 117, 1 (12) 3).
- ASSUMED: starting signals have two positions, green and red, and home signals three. S knows both. One
  of three positions could not be green before the next station's home signal is cleared (S 117, 2 (3)), and
  that is up to 14 km off.
- R has 55 km/h past yellow on lines that JR West names. ASSUMED: this is not one of them.
- Two yellows (25 km/h) are left out: with ATS none is needed (S 55, 41).

## ATS-SW

A coil in the track before a signal rings in the cab when that signal is red (A, notes 7 to 9; D).

- A bell and a chime begin at once. The Driver has 5 s to put the brake on **and** to press the button.
  If not, the emergency brake goes in. In the game the button is Enter, and it does nothing without
  the brake.
- It rings again for the starting signal of a station, if that is red as the train comes in.
- Going past a signal at red puts the emergency brake in at once. That is the rule for the whole game
  (signalling.md, *Convel*).
- ASSUMED: the coil is 500 m before its signal. The two in A are 471 and 505 m before theirs, on a
  faster line. ASSUMED too: how the bell and the chime sound, and that they ring for three seconds.
- Left out: the coils that check the speed before curves and points (D), as no source has them here.

## What they look like, and where they stand

| What | Looks | Stands |
|---|---|---|
| Home, starting signal | A black board with round ends. Home: green, yellow, red from the top, and yellow over red for the bay. Starting: green over red (S 55, 1, p. 63). White behind ([Kutani, on another line of JR West](https://commons.wikimedia.org/wiki/File:Kutani_to_Hamasaka.JPG)) | Home: 100 m before the points, or before where trains stop; S 55, 36 asks for that much at the least. Starting: 20 m past the platform, as S 55, 39 only asks for a place ahead of the train. Both ASSUMED |
| Distant signal | A square black board: yellow, a gap, yellow, green (S 55, 6, p. 65; [photograph](https://commons.wikimedia.org/wiki/File:Distance%E2%80%90signal.jpg)) | Where a train that brakes at 0.5 m/s² has to begin. S 55, 27 asks for no more than what the emergency brake needs, which is less. Only before a home signal that is seen too late: see below |
| Speed limit (速度制限標識) | A white plate, the figure in black (A, figure 10) | Where a limit of `line.yaml` begins. Those are JR West's by section, 65, 85 and 65 km/h |
| Stopping place (列車停止位置目標) | A black square with a white diamond and the number of cars (A, figure 10) | Where the front of the train is to stand. ASSUMED: one at every platform |
| Kilometre and half-kilometre post (距離標) | A white post with a black foot, a corner to the track ([97 km on the Kansai Line](https://commons.wikimedia.org/wiki/File:Kansai_line_97km_post.jpg), [a half](https://commons.wikimedia.org/wiki/File:Kilopost-b.jpg)) | They have to stand (S 33). Counted from Matsumoto. ASSUMED: one at each kilometre and each half, spread between the stations by the line's official distances |
| Gradient post (こう配標) | A low white post with two arms, each white for the train that comes to its slope ([Himi Line](https://commons.wikimedia.org/wiki/File:Himi_Line_(15081182195).jpg)) | They have to stand (S 33). ASSUMED: all else. Post and figure are those of the built track, whose heights are the survey's |
| Name board (駅名標) | White, the name in both scripts, a blue band ([Kubiki-Ōno](https://commons.wikimedia.org/wiki/File:%E9%A0%B8%E5%9F%8E%E5%A4%A7%E9%87%8E%E9%A7%85%E9%A7%85%E5%90%8D%E6%A8%99.JPG)) | On the platforms |

- Photographs and drawings on Wikimedia Commons were looked at. None is in the repository.
- ASSUMED: signals and signs stand on the left of their track, or on the right where there is no room;
  and every height, size and distance not named above.
- ASSUMED: a name board has neither JR West's mark nor its name in kana, nor the next stations. The one
  at Minami-Otari is really JR East's.

### Which home signals have a distant signal

- A home signal has none if the Driver sees it from as far off as the train needs to stop before it. S 55, 25 and
  S 117, 1 (13) want every main signal seen from so far, or a signal before it that depends on it.
- S 55, 26 names distant signals for this, and only what the emergency brake needs, which is less far. It holds on
  special automatic block where the signal before has two positions, as the starting signals here are
  ASSUMED to. With three it would be a repeating signal (S 55, 29).
- What the train needs: 5 s at the limit there, and then its service brake, 0.9 m/s² (an estimate, in
  `trains/jrw-kiha120/`), as on level track. **271 m at 65 km/h, 428 m at 85 km/h.** ASSUMED: the 5 s, which is
  what ATS-SW leaves the Driver (A). The only figure in S is 600 m, the most that any emergency brake may need
  (S 106, 5).
- What the Driver sees: from 2.6 m above the middle of the track to the lowest lamp, the red one, 4.2 m up
  and 2.35 m to the left. The land beside the track hides it, as the elevation tiles have it and the game builds
  it, and so do the walls and mouths of tunnels. Where it is lost again on the way, it counts from where
  it stays in sight.
- ASSUMED: nothing else hides one. Trees, houses, masts and bridges are not reckoned with.
- `tools/japan.py signals` works it out. What it found for each is at the end of `countries/japan/network/signals.txt`.

## Left out

- Limits for single curves and points, and the signs that end them (速度制限解除標識): no document was
  found that has them for this line.
- Whistle posts (気笛吹鳴標識). S 119, 1 (2) 12 wants them before level crossings with no bell and no barrier.
  Neither the map nor a document says which those are here, and 92% of JR West's crossings have both (D).
- The lights that warn of an obstacle on a level crossing, shunting signals, curve posts, posts each
  100 m, signs for snow ploughs and for the radio.
- What a train does when a signal fails, and leave given by a person to pass one.
