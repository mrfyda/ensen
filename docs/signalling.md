# Signals and the other trains

What the signals of the national network mean here, where they stand, and how the
other trains are kept apart. Each rule has its source, or says ASSUMED.

The regulation itself, RGS II, is published by IMT. IMT's site refuses automated
readers, so the rules for signals come from what the infrastructure manager and others
publish about it, and **nobody has checked those against its text**. The rules for
[speed limits](#speed-limits) are from the text.

| | Source | Read |
|---|---|---|
| **RGS** | IMT, *Regulamento Geral de Segurança II – Sinais*, V1.0. Not in the repository: all rights reserved | 2026-12-28 |
| **DR** | IP, *Diretório da Rede 2027, 1.ª Adenda*: Annexes 2.1, 2.3.3, 2.3.10, 2.3.13 ([PDF](https://servicos.infraestruturasdeportugal.pt/sites/default/files/1%C2%AA%20Adenda%20Diretorio%20da%20Rede%202027_signed.pdf)) | 2026-12-26 |
| **T** | IP, *Terminologia*, which quotes RGS II for the kinds of signal ([page](https://www.infraestruturasdeportugal.pt/pt-pt/terminologia)) | 2026-12-26 |
| **R** | REFER (the manager before IP), seminar on traffic safety, 2012 ([PDF](http://www.logistel.pt/noticias/Seminario/BC_REFER.pdf)) | 2026-12-26 |
| **EU** | Commission Decision 2006/679/EC, Annex B: Ebicab 700 ([page](https://www.legislation.gov.uk/eudn/2006/679)) | 2026-12-26 |
| **C** | G. Ribeiro, thesis on Convel and signals passed at danger, IST Lisbon ([PDF](https://fenix.tecnico.ulisboa.pt/downloadFile/1126295043841143/Tese_GuilhermeRibeiro_90263.pdf)) | 2026-12-26 |
| **L** | H. Leandro, *Modern Signalling Systems*. A hobby source, used where nothing better was found ([page](https://auran.com/trainz/database/sig_aspects.html)) | 2026-12-26 |

## What a signal tells the Driver

| Shows | Order | Source |
|---|---|---|
| Red | Stop before it. | T: a main signal is one that can order an absolute stop |
| Yellow | Be ready to stop at the next main signal. | R: red follows yellow; T: *sinal de precaução* |
| Double yellow | The next one shows yellow: the signal at danger is the second. | R: "Vermelho – Amarelo – Duplo Amarelo – Verde", on the newer lines |
| Green | Run at the speed the line allows. | T: *sinal de via livre* |

- A **main signal** (home, starting or block) shows any of them. A **distant signal**
  (*sinal avançado*) shows only yellow or green, for the main signal after it (T, L).
- What a signal shows follows from the next one at danger on the way. An automatic signal
  on a double line is green by itself while its block is free, whether a train has asked
  for it or not. The Player's signals are asked for early enough that none holds it back
  only because the next has not been cleared yet.
- ASSUMED: a line shows double yellow where the next block is shorter than a train
  needs to stop at 0.5 m/s² from the posted speed.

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

- ASSUMED: every height and distance; that the lamp above the green is the second yellow;
  four lamps on every main signal, as any of them can have to show double yellow in the
  game. The photographs show boards with three as well.
- The round board under a home or starting signal is drawn with its lamp out. What it
  shows is for shunting, which is left out.
- **On telephone lines the order to go is a person's.** ASSUMED: the board of red and
  white squares stands where the starting signal would. It never changes. The order is
  told on the screen, as "Order to go: not yet" or "given".
- On the Vouga line the black box shows it. Home signals on both kinds of line are drawn
  as colour lights, which is ASSUMED.
- No semaphore is drawn. L says that some lines had mechanical signals, but no source was
  found for where one still works.
- Lamps are drawn no smaller than a few pixels, so that they can be read from as far as a
  Driver would read them, and fade out at 2.6 km.

## What the Player sees and does

- The next signal, its distance and what it shows are at the top right, in words and with
  the lit lamp in its place. A distant signal is called one.
- A signal at danger has its reason under the task: "Red signal: IR 995 has the single
  line to Pinhão".
- The debrief says how many were passed at danger, and how long the train was kept.
- Where a train has to stand before a signal, the Service's clock runs on.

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

**The system brakes** at once at 20 km/h over, and after 5 s over a limit in which the
train does not slow down. The screen counts those seconds. Convel warns at 5 over and
brakes at 10 over (EU, C). ADR-0009's rules are kept, as on every line and Unit alike;
only the exception for a train that is slowing down is new.
`pnpm drive:all --screen` drives every path with a Player who has the limits off the
screen alone, and fails if the system ever brakes.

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
starting signals there stand for that order.

## Where signals stand

- Where the map has a train's signal that faces a train's way, it is used.
- **Home**: 240 m before the first switch of a station or junction.
- **Starting**: 20 m past the platform's end, on every track that leads to a switch;
  130 m before the switch where there is no platform.
- **Block**: every 600 m where the posted speed is 100 km/h or less, every 900 m above
  that, and once half-way on `automatic-distants` lines.
- **Distant**: where a train that brakes at 0.5 m/s² from the posted speed has to begin.

The first four distances are the medians of the map's own signals (106 starting, 52
home, and 211 pairs of block signals). Everything placed by them carries `assumed`. The counts for each
line are in `network/signals.txt`.

ASSUMED: a passing loop beside a mapped platform has one too. DR's Annex 2.3.3 lists
platforms on both tracks of such stations; the map often has one.

## Convel

Convel (Ebicab 700) covers the main lines, not Marco–Pocinho, Caldas–Louriçal,
Abrantes–Elvas, Casa Branca–Beja or the Vouga line. The Cascais line has its own
automatic braking (DR 2.3.13).

- It warns at 5 km/h over the allowed speed and brakes at 10 over (EU, C).
- It brakes a train that passes a signal at danger until it stands (C).
- It knows of up to five blocks ahead (EU).

The game takes the last two. **Passing a signal at danger** puts the emergency brake in
until the train stands and costs 100 points on the safety axis. The train is then put
back before the signal, as after an overrun: the track beyond belongs to another train.
Until then nobody is let onto the track that it will stand on again. If it comes within
30 m of another train there, it is put back at once (ASSUMED: the game shows no collision).
On lines without Convel nothing would brake the train but the Driver; the game brakes
it there too.

Left out: the braking curve towards a signal at danger, whose terms no source gives;
the speed supervision at 5 and 10 km/h, because ADR-0009 already has a rule for speed.

## The signalman

A signal is cleared for a train when:

1. the track up to the next main signal is free, switches included, and
2. afterwards every train could still get home, one after another.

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
  ASSUMED: the red tail lamps of a train that is far away, and the sound of one that passes.
- `pnpm traffic:day` runs a whole day of them and checks every second that no two are
  in one block, that no two opposing ones are on one single line, and that none passes
  a signal at danger. `pnpm drive:all --traffic` and `pnpm drive:late` put the Player
  among them. `pnpm drive:browser` drives the real page among them, and fails if a stop
  or a wait differs from the run without a screen.

## Left out

- **Freight, Fertagus and engineering trains**: they are not in CP's timetable. The
  Sul line between Campolide and Setúbal is really busier than here.
- Signals for shunting and for the wrong track, and permission to pass a block signal
  at danger at walking pace: a red here is always a stop until it clears.
- Aspects and indicators for a diverging route (RGS 35.2). The switch's speed limit is on
  the line's own boards.
- The flashing green above 140 km/h, which only the hobby source describes.
- An overlap beyond a signal at danger.
