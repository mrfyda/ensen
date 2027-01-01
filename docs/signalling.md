# Signals and the other trains

What the signals of the national network mean here, where they stand, and how the
other trains are kept apart. Each rule has its source, or says ASSUMED.

What signals order comes from the text of the regulation itself, RGS II. The table
[The game against the regulation](#the-game-against-the-regulation) sets every rule of the
game beside its section, so that anyone can check it. The text says little of *where*
signals stand and when each is cleared: that comes from the other sources, or is ASSUMED.

| | Source | Read |
|---|---|---|
| **RGS** | IMT, *Regulamento Geral de Segurança II – Sinais*, V1.0, June 2023, 154 pages. **RGS A1** is its Annex 1, for the Cascais line. Not in the repository: all rights reserved | 2026-12-28 |
| **DR** | IP, *Diretório da Rede 2027, 1.ª Adenda*: Annexes 2.1, 2.3.3, 2.3.10, 2.3.13 ([PDF](https://servicos.infraestruturasdeportugal.pt/sites/default/files/1%C2%AA%20Adenda%20Diretorio%20da%20Rede%202027_signed.pdf)) | 2026-12-26 |
| **T** | IP, *Terminologia*, which quotes RGS II for the kinds of signal ([page](https://www.infraestruturasdeportugal.pt/pt-pt/terminologia)) | 2026-12-26 |
| **R** | REFER (the manager before IP), seminar on traffic safety, 2012 ([PDF](http://www.logistel.pt/noticias/Seminario/BC_REFER.pdf)) | 2026-12-26 |
| **EU** | Commission Decision 2006/679/EC, Annex B: Ebicab 700 ([page](https://www.legislation.gov.uk/eudn/2006/679)) | 2026-12-26 |
| **C** | G. Ribeiro, thesis on Convel and signals passed at danger, IST Lisbon ([PDF](https://fenix.tecnico.ulisboa.pt/downloadFile/1126295043841143/Tese_GuilhermeRibeiro_90263.pdf)) | 2026-12-26 |
| **L** | H. Leandro, *Modern Signalling Systems*. A hobby source, used where nothing better was found ([page](https://auran.com/trainz/database/sig_aspects.html)) | 2026-12-26 |
| **P** | H. Leandro, *CONVEL*, 2007: each part of the panel in the cab, with a drawing. A hobby source ([page](http://trainsim.pt/hugoleandro/files/convel.htm)) | 2027-01-01 |
| **SE** | Transportstyrelsen, *STM FRS, BVS 544.65001* 5.2, chapter 4, p. 101 to 105: the Swedish system of the same family ([PDF](https://www.transportstyrelsen.se/globalassets/global/jarnvag/nationella-krav/stm-frs-bvs-544.65001-version-5.2-kapitel-4.pdf)) | 2027-01-01 |

## What a signal tells the Driver

| Shows | Order | Source |
|---|---|---|
| Red | Stop before it, and wait until it clears. | RGS 20 |
| Red, with a blue plate and a white P | Stop before it and stand 30 s. Then go on [at sight](#at-sight), until the tail is past the next signal. | RGS 21.1.1, 21.3.1 |
| Yellow | The next signal may show caution or stop. | RGS 23.2 |
| Double yellow | The same, one signal earlier: the next one shows yellow. | RGS 23.2 gives it the words of one yellow, and 23.3.2 a higher speed. R has the order: "Vermelho – Amarelo – Duplo Amarelo – Verde" |
| Green | Run at the speed the line allows. | RGS 28 |
| A white square with a red chevron | The home signal of the Vouga line. Go in at sight, as far as the place to stop. It never changes. | RGS 22.1.4, 22.2.6 |

**The Cascais line has a code of its own** (RGS A1, 3.2 to 3.7). It covers the whole line
from Cais do Sodré to Cascais, and nothing else: here, the track with that line's own
automatic braking (DR 2.3.13).

| Shows | Order | In the game |
|---|---|---|
| Green | Run normally. | As elsewhere. |
| Orange | A stop is likely on the stretch that it protects. | The next signal is at danger, or the track ends. |
| Orange, flashing | The next main signal sets the speed. | The next signal shows orange. |
| Red | Stop before it. | Home and starting signals. |
| Red, flashing, with a blue plate | Stand 5 s, then go on at sight. A train that is at sight already need not stand. | Block signals. |

ASSUMED: what decides between orange and flashing orange. The annex has only the words above.
Its *protected stretch* runs from one signal to the next, or to the end of the track (A1 1.2).
So a stop before the next signal is a stop on that stretch.

- A **main signal** can order a stop: home, starting or block. A **distant signal**
  (*sinal avançado*) shows only yellow or green here, for the main signal after it. It goes
  by whether that one is *closed* (RGS 11.1.2). So it shows green before a yellow one.
- What a signal shows follows from the next one at danger on the way. An automatic signal
  on a double line is green by itself while its block is free, whether a train has asked
  for it or not. The Player's signals are asked for early enough that none holds it back
  only because the next has not been cleared yet.
- ASSUMED: a line shows double yellow where the next block is shorter than a train
  needs to stop at 0.5 m/s² from the posted speed. RGS does not say where it is used.

### Behind another train

What a Player sees on the way up to a train that stands ahead.

| Line | One after the other | Source |
|---|---|---|
| Automatic | green, double yellow where the last block is short, yellow, red. The red of a block signal can be passed at sight after 30 s; a home or starting signal's cannot. | RGS 28, 23.2, 21.3.1, 20.3; *RCAP* in 4: what a signal shows always depends on the next |
| Automatic with distants | green, **distant** yellow, red. The main signals tell nothing of each other. The red of a block signal can be passed as above. | *RCASA* in 4: no signal depends on the next in open line, but a distant on its main signal; 11.1.2; 21.3.1 |
| Interposed | red at the starting signal, until the train ahead is in the next station. Then green, distant yellow, home signal red. | *RCI* in 4; 11.1.2; 20 |
| Telephone | no order to go, until then. Then the order, distant yellow with 45 km/h at the home signal, home signal red. | *RCT* in 4; 90.4; 23.3.2; 20 |
| Simplified (Vouga) | no order to go, until the next station has a track free. Then in at sight past the home board. | *SISE* in 4; 44; 22.2.6 |
| Cascais | green, flashing orange, orange, flashing red. That one can be passed at sight after 5 s. | RGS A1, 3.4 to 3.7 |

`tests/traffic.test.ts` runs a Player up behind a train on each kind of line, and checks
these sequences.

### At sight

*Marcha à vista*: the Driver has to be able to stop within the track that is seen, and
never runs faster than 30 km/h (RGS 4). On the Cascais line it is 40 km/h (RGS A1 1.2). There
it is 30 over switches, but no block that can be entered at sight has a switch in it here.

- **Only the Player runs past a red at sight.** The screen counts the seconds down, and says
  when the train may go on. Going past sooner is still passing a signal at danger.
- The speed at sight is scored like any other limit, from the signal until the tail is past
  the next (RGS 21.3.1, 6.1).
- The screen tells the metres to the train ahead from 500 m on. RGS 21.3.1 has the Driver
  stop at a suitable distance from it, as it could roll back. ASSUMED: 30 m. A train still
  moving nearer than that is stopped at once, 40 m off, and it costs 100 points on the
  safety axis: the game shows no collision.
- It is allowed where the trains on the block all go the same way, and no switch lies in it.
  If the block is free, the signal is about to clear, and does within seconds.
- **The other trains wait** at such a signal until it clears, which is simpler than the rule.
  In a whole day three of 1,324 trains wait there for 30 s or more. In return no other
  train is ever let onto a block with a train in it, and `pnpm traffic:day` can check just that.
- On the Vouga line every train goes in at sight, from the home board to where it stands.

### Speed after caution

Convel's panel in the cab gives the speed where there is one (RGS 23.3.1). The game does
not have its braking curve: see [Convel](#convel). Of the lines without it, only the
telephone lines have yellow signals:

- **45 km/h at the home signal** after a yellow distant (RGS 23.3.2). It has to be reached by
  the next signal at the latest (RGS 6.2). ASSUMED: it holds over the last 20 m before it.
- **30 km/h to a siding**, after a yellow home signal: from the switch to the place to stop,
  or until the tail is off the siding (RGS 23.3.2, 23.4, 90.5.1).
- ASSUMED: a home signal there is yellow for a siding and green straight on, as no signal
  stands behind it that it could tell of. A siding is track whose speed the map does not
  have. CP's times speak for this. With a yellow signal and 30 km/h at every stop, half the
  arrivals on these lines are within 15 s of time, and without it 79% are.
- On the Cascais line orange has no figure (RGS A1, 3.5 and 3.6), so none is enforced.

The Player is told of these speeds as of the speed limits, in time to brake, and they are
scored in the same way.

## The game against the regulation

| Rule here | RGS | |
|---|---|---|
| Signals stand on the left of their track, or on the right with an arrow | 11 | as the regulation |
| Bands of 75 cm on home signals and on main signals in open line | 11.1.1 | as the regulation. The second kind is only drawn where the map has a signal in open line whose name begins with S (16) |
| Bands of 30 cm on distants and, on automatic lines, on the last block signal before a home signal | 11.1.2 | as the regulation: what that one shows depends on the home signal |
| Plain posts for starting signals and the other block signals | 11.1.1, 11.1.3 | the text names no bands for them |
| Names on a plate | 16 | as the regulation, where the map has them |
| A rounded black board with a white edge; a round one for a distant that tells only of its main signal | 17.2 | as the regulation. ASSUMED which distants those are: on interposed and telephone lines, where nothing watches the track in between |
| Which lamps a board has, and in which order | 18 (p. 34) | as the regulation |
| The lowest lamp 4.20 m above the rail | 4, *sinal luminoso alto* | as the regulation; lower in tunnels, which is ASSUMED |
| Red is a stop until it clears | 20 | simplified: nobody gives leave to pass it (20.4) |
| The board of red and white squares, which a train passes as it leaves | 20.1.5, 20.3 | as the regulation: on the Vouga line alone |
| Red with a P: 30 s, then at sight | 21.1.1, 21.3.1 | as the regulation for the Player; simplified for the others, which wait |
| Red with a white lamp | 21.1.2, 21.3.2 | left out: nothing tells when one is used |
| Flashing red | 22.1.1 | left out, but on the Cascais line. It lets a train up to a main signal at sight |
| The Vouga's home board | 22.1.4, 22.2.6 | as the regulation |
| Yellow, double yellow | 23.2 | as the regulation |
| The speed after them, without Convel | 23.3.2, 23.4, 6.2 | as the regulation for the Player; the others brake for the signal itself |
| The same, with Convel | 23.3.1 | [the panel](#the-panel-in-the-cab) shows it, in the cabs that have one; [only limits are enforced](#when-it-brakes) |
| Flashing yellow; green with flashing yellow; flashing green | 25, 26, 27 | left out. All three may stand on main, distant and block signals, but nothing tells where. Double yellow does the work of the first |
| Green | 28 | as the regulation |
| Shunting signals | 29, 30 | left out; the lamp for it is drawn unlit |
| At sight: 30 km/h | 4, 6.1 | as the regulation |
| Speed limits and their boards | 33 to 35 | see [Speed limits](#speed-limits) |
| The box at the end of the Vouga's stations | 44 | as the regulation: a level red bar, or an upright white one |
| Boards that count down to a signal | 45 | left out |
| The order to go on telephone lines | 90.4, 90.5.1 | simplified: a person gives it with a whistle, and a rolled red flag or a green lantern. It is told on the screen, and nobody is drawn |
| The Cascais line's signals and what they order | A1 2.1, 3.2 to 3.7 | as the regulation, but for the choice of orange, which is ASSUMED |
| Its blue lamp, for stations that are closed | A1 3.4.1 | left out: nothing tells when one is closed |

## What signals look like

From dated photographs on Wikimedia Commons, whose authors describe what they show. They
were looked at; none is in the repository. Drawn by `src/route/signal-posts.ts`.

| What | Photograph |
|---|---|
| A black board with round ends and a white edge. Green above red above yellow. | [Combined station signal](https://commons.wikimedia.org/wiki/File:Sinal_combinado_de_esta%C3%A7%C3%A3o_(fechado).jpg), 2012; [Castelo Branco](https://commons.wikimedia.org/wiki/File:Castelo_Branco_Sinais_(27627824278).jpg), 2018 |
| Four lamps in the board, red the third, and one more on a round board under it. The post in black and white bands of 75 cm: a main signal. Its name, "S1", on a black plate. | [Home signal at Aveiro](https://commons.wikimedia.org/wiki/File:Sinal_ferrovi%C3%A1rio_principal_de_entrada_em_Portugal_(5_luzes,_fechado).jpg), 2020 |
| Bands of 30 cm: a distant signal, "SA 31". Signals stand on the left of the track. This one stands on the right, and an arrow points to its track. | [Distant signal near Aveiro](https://commons.wikimedia.org/wiki/File:Sinal_avan%C3%A7ado_ferrovi%C3%A1rio_em_Portugal_(vermelho_e_amarelo).jpg), 2020 |
| Signals left of their tracks, three lamps and a round board. | [Entrecampos](https://commons.wikimedia.org/wiki/File:Linha_de_Cintura_01.jpg), 2025 |
| On the Vouga line, a black box at the end of a station: a level red bar is closed, an upright white one is open. | [SCAC](https://commons.wikimedia.org/wiki/File:Sinal_Ferrovi%C3%A1rio_de_%C2%ABCondi%C3%A7%C3%B5es_de_Acesso_a_Cant%C3%A3o%C2%BB_(fechado).jpg), 2020 |
| A square board of red and white squares, where a train on a simplified line has to stop before it leaves a station. | [Absolute stop, RES and SISE](https://commons.wikimedia.org/wiki/File:Sinal_ferrovi%C3%A1rio_de_paragem_absoluta_(RES_e_SISE).jpg), 2021 |

- Those are how signals look. **Which stands where goes by RGS**: 11, 16 to 22, and A1 2.1.
  `src/route/signal-forms.ts` says it, for the posts and for the screen alike. Four lamps
  stand where double yellow can be shown, and three elsewhere.
- ASSUMED: every height and distance but the 4.20 m; the size of the blue plates; that a
  flashing lamp is on for half a second and off for as long.
- The round board under a home or starting signal is drawn with its lamp out. What it
  shows is for shunting, which is left out.
- **On telephone lines no signal stands for the order to go.** RGS has it given by a person
  (90.4), and knows stations there without starting signals (23.4, 61.2) and even with
  distants alone (22.2.4). ASSUMED: every one of them has distants and home signals, and
  none has a starting signal. The map has none either.
- On the Vouga line the board of squares and the black box above it stand at the end of a
  station, and the board with the chevron before it. ASSUMED: how they are arranged.
- No semaphore is drawn. L says that some lines had mechanical signals, but no source was
  found for where one still works.
- Lamps are drawn no smaller than a few pixels, so that they can be read from as far as a
  Driver would read them, and fade out at 2.6 km.

## What the Player sees and does

- The next signal, its distance and what it shows are at the top right, in words and with
  the lit lamp in its place, on a head like the real one's. A blue plate under it means that
  its red can be passed at sight. A distant signal is called one.
- A signal at danger has its reason under the task: "Red signal: IR 995 has the single
  line to Pinhão". Under that stands what to do, if there is anything: "Stand 12 s more, then go
  on at sight".
- While the train runs at sight, the limit says so, and the task tells how far the next
  train is.
- The debrief names each signal passed at danger, with its place and the speed, and says at which
  station how long signals had kept the train.
- Where a train has to stand before a signal, the Service's clock runs on. What a starting
  signal at danger adds to a departure costs no points there (ADR-0009).

## Speed limits

| Rule | Source |
|---|---|
| A limit holds from where the first vehicle reaches its board. A higher one counts only once the tail is past the board. | RGS 34 |
| A warning comes before a lower limit: a white triangle with a black edge, point down, and the speed in black. | RGS 33.2 |
| The limit begins at a white square with a black edge, standing on its point, with the speed in black. | RGS 34.1 |
| On lines with Convel, limits of 100 km/h and more are shown in the cab alone. They begin at the same square, with CNV on it. | RGS 34.2 |
| A warning that stands further than 800 m before its limit has a small white plate with the metres. | RGS 35.1 |
| Boards stand on the left of their track, or on the right with an arrow to it. They are 2 m or more above the rail, where that can be. | RGS 11 and chapter 4 |

`src/route/limit-boards.ts` puts these boards up beside the track of the train that is
driven, for every limit the map has. They were drawn after the figures of RGS 33 to 35.

- ASSUMED: a warning stands where a train that brakes at 0.5 m/s² has to begin, and at
  least 200 m before its limit. RGS does not say where.
- ASSUMED: a warning never stands before the board of an earlier limit, because RGS has it
  speak of the very next one. Less than 40 m before its limit there is none.
- ASSUMED: there is no warning of a higher limit; a board is 0.84 m wide; its white throws
  the headlights' light back.
- A limit that is assumed has no board. Three boards of 1,599 on the network are left out,
  because a train would hit them.
- Left out: the boards for trains the other way and on other tracks; yellow boards for
  temporary limits; and those that give classes of trains a speed of their own (RGS 33.3
  to 33.6), where the board shows the speed of the train that is driven.

**The Player sees the next lower limit** under the signal, as a triangle with the metres
to it. It comes up 20 s before braking has to begin, for a train at the speed of the line.
Then the panel turns over and says BRAKE NOW, with two falling notes. It says BRAKE
HARDER if the braking will not do.

- When that is comes from the train's own profile: half of its full service brake, its
  rolling resistance and the slopes on the way, and 4 s to begin in.
- Higher limits are not told ahead, because there is nothing to do before the train is
  there. Once the nose is past the board, the old limit stays up, with the metres that it
  still holds for the tail.
- A limit beyond the next stop is told when the train stands there.
- An assumed limit is told too, with a broken edge and in words. A posted one behind it is
  told in time all the same, for a Player who does not mind the assumed one.

**What brakes a train that is too fast** depends on the train and the line together:

- Where both have Convel, Convel does, by [its own rule](#when-it-brakes).
- Everywhere else the game does, with the emergency brake: at once at 20 km/h over, and
  after 5 s over a limit in which the train does not slow down. The screen counts those
  seconds. This is a rule of the game's own (ADR-0009). It holds for a Unit or a line
  without Convel, on the Cascais and the Vouga line, abroad, and on every filmed Route.
- A limit that is only assumed is enforced by neither.

`pnpm drive:all --screen` drives every path with a Player who has the limits off the
screen alone, and fails if either ever brakes.

## What keeps trains apart

DR gives the block system of every stretch of line, by map (2.3.10) and in kilometres (2.1).

| Here | IP's name | Rule | Source |
|---|---|---|---|
| `automatic` | Cantonamento Automático Puro (RCAP) | Signals divide the line. Each shows what the next one does. | R, L |
| `automatic-distants` | …com Sinais Avançados (RCASA) | At least two blocks from station to station. Main signals show red or green, and a distant announces each. | L |
| `interposed` | Cantonamento Interpostos (RCI) | One block from station to station: the starting signal is locked electrically with the next station's signals. | T, L |
| `telephone` | Cantonamento Telefónico (RCT) | One block from station to station, asked for and granted by telephone. | T, R |
| `simplified` | SISE, on the Vouga line | One block from station to station, by orders to the train. | R, for the older RES |

On telephone and simplified lines the order to go is a person's, not a signal's. The
starting signals in the data stand for that order there.

## Where signals stand

- Where the map has a train's signal that faces a train's way, it is used.
- **Home**: 240 m before the first switch of a station or junction.
- **Starting**: 20 m past the platform's end, on every track that leads to a switch;
  130 m before the switch where there is no platform.
- **Block**: every 600 m where the posted speed is 100 km/h or less, every 900 m above
  that, and once half-way on `automatic-distants` lines.
- **Distant**: where a train that brakes at 0.5 m/s² from the posted speed has to begin.
- Lines with one block from station to station have no signals in between. Six that the map
  has there are left out: RGS knows block signals on automatic lines alone (11.1.3).
- The Vouga line has no distants, because its home boards never change.

The first four distances are the medians of the map's own signals (106 starting, 52
home, and 211 pairs of block signals). Everything placed by them carries `assumed`. The counts for each
line are in `network/signals.txt`.

ASSUMED: a passing loop beside a mapped platform has one too. DR's Annex 2.3.3 lists
platforms on both tracks of such stations; the map often has one.

## Convel

Convel (Ebicab 700) covers the main lines, not Marco–Pocinho, Caldas–Louriçal,
Abrantes–Elvas, Casa Branca–Beja or the Vouga line. The Cascais line has its own
automatic braking (DR 2.3.13).

- It warns at 5 km/h over the allowed speed and brakes at 10 over (EU, C, P).
- It brakes a train that passes a signal at danger until it stands (C).
- It knows of up to five blocks ahead (EU).

The game takes all three. **Passing a signal at danger** puts the emergency brake in
until the train stands and costs 100 points on the safety axis. The train is then put
back before the signal, as after an overrun: the track beyond belongs to another train.
Until then nobody is let onto the track that it will stand on again. If it comes within
30 m of another train there, it is put back at once (ASSUMED: the game shows no collision).
On lines without Convel nothing would brake the train but the Driver; the game brakes
it there too. A block signal that the train may pass at sight is none of this.

Left out: the braking curve towards a signal at danger or a lower limit, whose terms no
source gives. The game tells the Player when to brake, and Convel acts once they are too fast.

Left out too: that a signal at danger, once told, holds the train to 24 km/h until it is past it,
also where it has cleared in the meantime (P). The real one learns of signals only from the beacons
that it runs over. The screen here tells of a signal as it is now, so the Player would be braked for
one that they see green, and would lose some 18 s each time through no fault of theirs.

### When it brakes

A train says in its profile whether it has Convel, and where that is from
(`trains/<id>/profile.yaml`, `protection`). The line says it in `network/signals.json`.
`src/engine/protection.ts` joins the two, and has the rule of each such system.

| Over the limit | What happens | Source |
|---|---|---|
| Up to 5 km/h | Nothing. The time over the limit costs points all the same, as on every line. | P; EU, C |
| More than 5 | Short tones, as long as it lasts, and the green lamp on the panel | P; the tones: SE F4124D |
| 10 or more | The service brake, until the train is at the limit | P; EU, C |
| Then | The brake stays in until the Driver takes it back. Convel has a key for that, whose lamp flashes once it may be pressed. Here it is Enter, as for all that is asked. | P |

- ASSUMED: it is the full service brake. P says only "service brake"; SE has the full one (F4124E).
- ASSUMED: it does not use the emergency brake for speed. SE does at 15 over (F4124F), a figure of
  Sweden's. EU keeps that brake for when the other is not enough.
- ASSUMED: a lower limit that the train runs into too fast is like any other. The real one would have
  braked on the way there.
- ASSUMED: where the line's Convel ends, its brake can be taken back at any speed.
- SE lets the Driver have the brake back already at less than 5 over. P is followed, as it is of the
  Portuguese one.
- The handle goes to full service brake with it, and is still there when the brake is taken back.
  Where the Player leaves that to the game, it goes to coasting at the limit.
- ASSUMED: the UQE 2400 has it, as the 2300 has. Of the 0350 no source says whether it does, so it is
  braked by the game's own rule.
- At sight its limit is the 30 km/h of the regulation, and it is enforced like any other.
- Its brake costs 25 points of the safety axis, half of what an emergency brake costs (ADR-0009).

### The panel in the cab

`src/engine/convel.ts` says what it shows, `src/unit-models/convel-displays.ts` draws it, in the nine
cabs that have one: 592, 1400, 2240, 2300, 2600, 3400, 3500, 4000 and 5600. It is the same unit in all,
where the photographs behind each cab have it.

| Shows | Means | Source |
|---|---|---|
| Green, steady | The speed allowed now. | P |
| Green, flashing | Braking has to begin for this lower speed. It goes on until that speed holds. Of several the lowest is shown. | P; the lowest: SE F4199F |
| Amber | The next lower speed, or a signal at danger, while there is nothing to do yet. | P |
| `00` | The next signal is at danger. | P |
| `0d` | The one after the next is at danger. | P |
| `00`, green and steady | At sight. | P |
| The green lamp | More than 5 km/h over the limit. | P; EU, C |
| Dark | No Convel there, or a limit that is only assumed. | |

- It takes the limits, and when braking has to begin, from what the screen tells. A signal at danger
  is reckoned as a limit of nought, with the same brake.
- ASSUMED: it knows of everything as soon as the screen would tell of it, and lets go of a signal as
  soon as that clears. The real one learns only from beacons in the track: it can know of a limit
  earlier, and [holds a train to a signal at danger](#convel) until it is past it (P).
- ASSUMED: `00` stays in amber while the green one flashes. SE has it so (F4199C), and both show
  `00` in the photograph of 4003's desk, standing at a platform.
- ASSUMED: it flashes as SE does, 0.3 s on and off while the train is above that speed, 0.5 s after.
- ASSUMED: a signal at danger beyond the second is not shown yet, as P has no code for it.
- Left out: `000` and `00d`, for a last approach at 14 km/h in place of 24, as no source tells which
  signals have it; `3d`, `4d`, `6d` and `10d` for the speed over switches, which the map does not tell
  from other limits and the panel shows as figures; the two lamps for faults; every key,
  the one for the brake included, whose lamp is not lit.
- The green display of the 3400 reads `404` in the photograph of its desk, a code that P does not have.
- On a filmed Route it is dark, because nothing tells the game of the signals there.

### The other lamps in the cabs

A lamp lights for the doors, the brake or the vigilance device where a photograph of the desk, or of a
sister train's, tells what it is for. These rest on less. ASSUMED, each of them, and said so in its cab:

| Cab | Lights for | Known | Assumed |
|---|---|---|---|
| 2240 | brake, vigilance | A red lamp with a round sign, lit at a stand; an amber button | What both are for |
| KiHa 120 | doors shut, gear, ATS, EB | Their signs | When they burn |
| 592 | emergency brake, doors, brake, vigilance | The colours, and that the amber one was lit at a platform, before the rebuild | What each is for |
| 2600 | taps at zero, doors, vigilance | An amber sign and a red pair | What each is for |
| 1400 | vigilance | The only lamp on the desk | What it is for |
| 4000 | brake, doors shut | A red and a green lamp, lit at a stand | What both are for |
| 0350 | doors, brake, vigilance | Three red lamps | What each is for |
| 450 | parking brake | A ring and a dot on red | What it is for, and when it burns |

The 2300 has none for the brake: its "e.p. em serviço" says something else, and stays dark.

## The signalman

A signal is cleared for a train when:

1. the track up to the next main signal is free, switches included, and
2. afterwards every train could still get home, one after another.

On the Vouga line the home board cannot hold a train. So the order to go is only given when
the next station has a track free as well. A train that comes towards the Player takes the
other track there, however late the Player is.

The second rule keeps opposing trains off a single line, and it makes a deadlock
impossible: there is always a train that can go on. A train may wait on the way only
where the others can pass it.

- Trains keep to the booked track. Where it is taken, or the Player or a train that
  does not stop will need it, a train goes round by a loop. It waits up to 2 minutes
  for that loop to be free (ASSUMED). A train that has the time to wait for an opposing
  one that does not stop leaves the booked track to it. One that changes ends on the way
  can do that on another platform track too.
- **The booked order holds for 5 minutes** (ASSUMED). A train lets one that is booked
  before it go first, if that one is on the move and can be there within 5 minutes. A
  train that is booked to stand for longer than its passengers need, or has more time
  to its next stop than it can use, waits for as long as it has that time. So a
  crossing stays where the timetable has it while a train is a little late. If it is
  very late the other goes on, and they cross at another station. R describes both:
  the booked crossing, and the regulator who moves it.
- **It waits as far on as it can.** It goes on if it reaches the next loop before an
  opposing train comes there, or, before a train that overtakes it, the next station
  where it is booked to stand for long.
- **CP gives no times where a train passes without a stop.** They are ASSUMED. For every
  stretch of track, the train that CP times closest to the quickest possible run shows how
  slow the line is there: works and slow running are not on the map. A train that does not
  stop there is reckoned to be that slow too, and what time it still has is spread evenly.
  On 2027-01-13 CP lets 48 trains stand for 4 minutes or more while a faster one goes by.
  These times have the faster one by before the stand is over in all 48.
- **The Player waits like the others**, but only for as long as it can still be at its next
  stop on time. So it is kept where CP has the time for it to be overtaken, and goes at
  its time from everywhere else.
- A signal beyond a stop is cleared 45 s before the train leaves that stop (ASSUMED), so
  that it keeps no junction from others while it stands. The Player's block and home
  signals are cleared earlier.
- The Player's train holds track like any other, and is never sent another way. If it
  still stands at a platform 2 minutes after its time with its signal cleared, and
  another train needs the track, the signal goes back to danger (ASSUMED).
- So where the map has the Player's platform on the through track, a train that overtakes
  it there goes round by the loop, at 30 km/h where the map has no limit (ASSUMED). That
  can take 2 to 3 minutes longer than CP has, and the Player waits for it.
- An empty train that has ended its run, or has long to wait, leaves a track that
  another train needs.

## The other trains

- All CP trains of the date run, in their Units and on their paths, at the speed that
  brings them to the next stop on time, but no slower than 30 km/h where the line allows
  it (ASSUMED). Late ones run as fast as they can.
- ASSUMED: an empty train stands at its first platform for 5 minutes before it leaves,
  and at its last for 3 minutes. One that is followed from there by a train of the
  same Unit within 30 minutes stays, and becomes that train.
- Slopes are left out of the other trains' running.
- They are drawn (`src/route/other-trains.ts`) up to 2.6 km away: as the Unit's own model
  within 105 m of the eye, and further off as a box a car with pictures of that model.
  ASSUMED: how a saloon is lit behind its windows (`src/unit-models/saloon.ts`), and the sound of one that passes.
- `pnpm traffic:day` runs a whole day of them and checks every second that no two are
  in one block, that no two opposing ones are on one single line, and that none passes
  a signal at danger. `pnpm drive:all --traffic` and `pnpm drive:late` put the Player
  among them. `pnpm drive:browser` drives the real page among them, and fails if a stop
  or a wait differs from the run without a screen.

## Left out

- **Freight, Fertagus and engineering trains**: they are not in CP's timetable. The
  Sul line between Campolide and Setúbal is really busier than here.
- Signals for shunting and for the wrong track, and leave given by a person to pass a
  signal at danger (RGS 20.4).
- Aspects and indicators for a diverging route (RGS 35.2). The switch's speed limit is on
  the line's own boards.
- The aspects marked so in [the table](#the-game-against-the-regulation), among them the
  flashing green for trains above 140 km/h (RGS 27).
- An overlap beyond a signal at danger.
