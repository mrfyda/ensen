# Signals and the other trains

What the signals of the national network mean here, where they stand, and how the
other trains are kept apart. Each rule has its source, or says ASSUMED.

The regulation itself, RGS II, is published by IMT. IMT's site refuses automated
readers, so **nobody has checked these rules against its text**. They come from what
the infrastructure manager and others publish about it.

| | Source | Read |
|---|---|---|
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
- ASSUMED: a line shows double yellow where the next block is shorter than a train
  needs to stop at 0.5 m/s² from the posted speed.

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
signals shown there stand for that order.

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
  for that loop to be free (ASSUMED).
- **The booked order holds for 5 minutes** (ASSUMED). A train lets one that is booked
  before it go first, if that one is on the move and can be there within 5 minutes. A
  train that is booked to stand for longer than its passengers need, or has more time
  to its next stop than it can use, waits for as long as it has that time. So a
  crossing stays where the timetable has it while a train is a little late. If it is
  very late the other goes on, and they cross at another station. R describes both:
  the booked crossing, and the regulator who moves it.
- The Player's train holds track like any other, and is never sent another way. If it
  still stands at a platform 2 minutes after its time with its signal cleared, and
  another train needs the track, the signal goes back to danger (ASSUMED).
- An empty train that has ended its run, or has long to wait, leaves a track that
  another train needs.

## The other trains

- All CP trains of the date run, in their Units and on their paths, at the speed that
  brings them to the next stop on time. Late ones run as fast as they can.
- ASSUMED: an empty train stands at its first platform for 5 minutes before it leaves,
  and at its last for 3 minutes. One that is followed from there by a train of the
  same Unit within 30 minutes stays, and becomes that train.
- Slopes are left out of the other trains' running.
- `pnpm traffic:day` runs a whole day of them and checks every second that no two are
  in one block, that no two opposing ones are on one single line, and that none passes
  a signal at danger. `pnpm drive:all --traffic` and `pnpm drive:late` put the Player
  among them.

## Left out

- **Freight, Fertagus and engineering trains**: they are not in CP's timetable. The
  Sul line between Campolide and Setúbal is really busier than here.
- Signals for shunting and for the wrong track, and permission to pass a block signal
  at danger at walking pace: a red here is always a stop until it clears.
- Aspects and indicators for a diverging route. The switch's speed limit is on the
  line's own boards.
- The flashing green above 140 km/h, which only the hobby source describes.
- An overlap beyond a signal at danger.
