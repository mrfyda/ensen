#!/usr/bin/env python3
"""Signals for the national network, and the other tracks a train can be sent over in a station.

  python3 tools/signals.py [--network network] [--out network]

Reads the files tools/network.py wrote and adds two of its own: signals.json and
signals.txt, the report. Needs numpy. The same input gives the same files.

  1. finds the loops: at every station, the ways round by another track that leave a
     path at one switch and come back to it at a later one, and the other platforms a
     train can start from or end at;
  2. works out where trains can wait: before every group of switches, on each track
     that leads into it. That is where main signals belong;
  3. puts the map's own signals there where it has them, and places the rest by rule.
     Those are marked `assumed`;
  4. divides the line in between as its block system has it, and sets distant signals
     where that system uses them.

What a signal means, which line has which block system, and where the measures below
come from: docs/signalling.md.
"""

import argparse, collections, json, math, re
from pathlib import Path

import numpy as np

from network_pack import Network

# Measured on the map's own signals (docs/signalling.md): medians.
SLOW_BLOCK, FAST_BLOCK, FAST = 600.0, 900.0, 100     # m of automatic block, up to and above this speed (km/h)
HOME = 240.0        # m from a home signal to the first switch
PAST = 20.0         # m from the end of a platform to the starting signal
START = 130.0       # m from a starting signal to the switch, where there is no platform
# ASSUMED
BRAKING = 0.5       # m/s2 at which a distant signal's distance lets a train stop
NEAR = 700.0        # m before a switch within which a mapped signal is the one that guards it
THROAT = 150.0      # m: track shorter than this between switches is no place to wait
LINE = 1500.0       # m: track longer than this between switches is open line, not a station's
CLEAR = 5.0         # m from a signal to the switch it guards, at the least
TURN = 25           # degrees between two tracks that a train can still take, as in network.py
ROUND = 3500.0      # m: the longest way round
WRONG = 1000.0      # m: on a single line, a longer track that trains only run over the other way is a line, not a loop
ACROSS = 250.0      # m of the other track of a double line that a way round can lead over
CHOICES, ENDS = 3, 12   # ways round, and other platforms to end at, kept for one switch
PLATFORM = 35.0     # m of platform beside a track, for a train to call there: the shortest IP lists
UNPOSTED = 30       # km/h where the map has no limit, as src/content/timetabled-service.ts

AUTOMATIC, WITH_DISTANTS, INTERPOSED, TELEPHONE, SIMPLIFIED, SPECIAL, UNSIGNED = "automatic", "automatic-distants", "interposed", "telephone", "simplified", "special-automatic", "unsigned"
CONVEL, BRAKE, ATS_SW = "convel", "brake", "ats-sw"

# IP's Network Statement 2027, 1st addendum: block systems from Annex 2.3.10 and train protection from Annex 2.3.13, between two places.
# The map draws the Minho line from km 90 to Caminha as interposed; Annex 2.1 gives it 14.7 km of automatic block with distants, which is that.
SYSTEMS = [
    ("Porto - São Bento", "Nine", AUTOMATIC, CONVEL), ("Nine", "Braga", AUTOMATIC, CONVEL), ("Nine", "Minho km 90", INTERPOSED, CONVEL),
    ("Minho km 90", "Caminha", WITH_DISTANTS, CONVEL), ("Caminha", "Valença", INTERPOSED, CONVEL),
    ("Contumil", "São Gemil", AUTOMATIC, CONVEL), ("São Gemil", "Leça do Balio", INTERPOSED, CONVEL),
    ("Ermesinde", "Caíde", AUTOMATIC, CONVEL), ("Caíde", "Marco de Canaveses", INTERPOSED, CONVEL), ("Marco de Canaveses", "Pocinho", TELEPHONE, None),
    ("Lousado", "Lordelo", INTERPOSED, CONVEL), ("Lordelo", "Guimarães", WITH_DISTANTS, CONVEL),
    ("Lisboa - Santa Apolónia", "Porto - Campanhã", AUTOMATIC, CONVEL), ("Lamarosa", "Tomar", INTERPOSED, CONVEL),
    ("Espinho - Vouga", "Oliveira de Azeméis", SIMPLIFIED, None), ("Aveiro", "Sernada do Vouga", SIMPLIFIED, None),
    ("Pampilhosa", "Luso - Buçaco", AUTOMATIC, CONVEL), ("Luso - Buçaco", "Carregal do Sal", WITH_DISTANTS, CONVEL), ("Carregal do Sal", "Nelas", INTERPOSED, CONVEL),
    ("Nelas", "Mangualde", WITH_DISTANTS, CONVEL), ("Mangualde", "Contenças", INTERPOSED, CONVEL), ("Contenças", "Gouveia", WITH_DISTANTS, CONVEL),
    ("Gouveia", "Muxagata", INTERPOSED, CONVEL), ("Muxagata", "Vila Franca das Naves", WITH_DISTANTS, CONVEL), ("Vila Franca das Naves", "Pinhel", INTERPOSED, CONVEL),
    ("Pinhel", "Guarda", WITH_DISTANTS, CONVEL), ("Guarda", "Cerdeira", WITH_DISTANTS, CONVEL), ("Cerdeira", "Noémi", INTERPOSED, CONVEL),
    ("Noémi", "Vilar Formoso", WITH_DISTANTS, CONVEL),
    ("Granja do Ulmeiro - Alfarelos", "Verride", INTERPOSED, CONVEL), ("Verride", "Figueira da Foz", AUTOMATIC, CONVEL),
    ("Torres Vedras", "Caldas da Rainha", AUTOMATIC, CONVEL), ("Caldas da Rainha", "Louriçal", TELEPHONE, None),
    ("Louriçal", "Bifurcação de Lares", INTERPOSED, CONVEL), ("Louriçal", "Verride", INTERPOSED, CONVEL),
    ("Entroncamento", "Covilhã", INTERPOSED, CONVEL), ("Covilhã", "Guarda", WITH_DISTANTS, CONVEL), ("Abrantes", "Elvas", TELEPHONE, None),
    ("Lisboa - Rossio", "Sintra", AUTOMATIC, CONVEL), ("Lisboa - Oriente", "Sintra", AUTOMATIC, CONVEL),
    ("Agualva-Cacém", "Mira Sintra-Meleças", AUTOMATIC, CONVEL), ("Alcântara-Terra", "Lisboa - Oriente", AUTOMATIC, CONVEL),
    ("Lisboa - Santa Apolónia", "Sete Rios", AUTOMATIC, CONVEL), ("Cais do Sodré", "Cascais", AUTOMATIC, BRAKE),
    ("Barreiro", "Pinhal Novo", AUTOMATIC, CONVEL), ("Pinhal Novo", "Poceirão", AUTOMATIC, CONVEL), ("Pinhal Novo", "Praias Sado A", AUTOMATIC, CONVEL), ("Entrecampos", "Pinhal Novo", AUTOMATIC, CONVEL),
    ("Poceirão", "Bombel", WITH_DISTANTS, CONVEL), ("Bombel", "Vendas Novas", INTERPOSED, CONVEL), ("Vendas Novas", "Casa Branca", WITH_DISTANTS, CONVEL),
    ("Casa Branca", "Monte das Flores", WITH_DISTANTS, CONVEL), ("Monte das Flores", "Évora", INTERPOSED, CONVEL), ("Casa Branca", "Beja", TELEPHONE, None),
    ("Pinhal Novo", "Águas de Moura", AUTOMATIC, CONVEL), ("Águas de Moura", "Pinheiro", INTERPOSED, CONVEL), ("Pinheiro", "Somincor", WITH_DISTANTS, CONVEL),
    ("Somincor", "Grândola", AUTOMATIC, CONVEL), ("Grândola", "Ermidas-Sado", INTERPOSED, CONVEL), ("Ermidas-Sado", "Torre Vã", WITH_DISTANTS, CONVEL),
    ("Torre Vã", "Tunes", INTERPOSED, CONVEL), ("Lagos", "Tunes", INTERPOSED, CONVEL), ("Tunes", "Vila Real de Santo António", INTERPOSED, CONVEL),
]
# Where no CP train calls: metres on the national grid, at the station's first switch as network/ has it, or that far along the line.
PLACES = {
    "Minho km 90": (-60793, 232072), "Contenças": (34951, 99794), "Muxagata": (55461, 106590), "Pinhel": (74977, 116408), "Noémi": (97462, 96345),
    "Bombel": (-33882, -109072), "Monte das Flores": (15796, -127666), "Águas de Moura": (-51599, -120752), "Pinheiro": (-47886, -131896),
    "Somincor": (-35667, -157997), "Torre Vã": (-20895, -203094),
}
# OpenRailwayMap's words for what is no signal to a train about to run on.
SIGNS = {"electricity", "speed_limit", "speed_limit_distant", "whistle", "crossing", "crossing_distant", "minor", "station_distant", "shunting"}


class Track:
    """The network's sections with what stands beside them, by number; negative is the section run from its end to its start."""

    def __init__(self, folder):
        self.net = Network(folder)
        self.s, self.away, self.beside, self.mapped = {}, collections.defaultdict(list), collections.defaultdict(list), []
        for p in self.net.index["pieces"]:
            piece = self.net.piece(p["id"])
            for s in piece.get("sections", ()):
                self.s[s["id"]] = s
                self.away[s["joints"][0]].append(s["id"]); self.away[s["joints"][1]].append(-s["id"])
            for q in piece.get("platforms", ()):
                for e in q["edges"]:
                    self.beside[e["section"]].append((e["from"], e["to"], q["stop"]))
            self.mapped += piece.get("signals", ())
        self.runs = [r for p in self.net.paths.values() for r in p["runs"]]
        self.taken = collections.Counter(i for r in self.runs for i in r["sections"])
        self.on, self.guessed = {}, set()

    def length(self, i):
        return float(self.s[abs(i)]["s"][-1])

    def joint(self, i):
        """What it leads to."""
        return self.s[abs(i)]["joints"][1 if i > 0 else 0]

    def sets_off(self, i):
        p = self.s[abs(i)]["p"] if i > 0 else self.s[abs(i)]["p"][::-1]
        return p[1] - p[0]

    def onward(self, i):
        if i not in self.on:
            u, out = -self.sets_off(-i), []
            for k in self.away[self.joint(i)]:
                v = self.sets_off(k)
                if k != -i and abs(math.degrees(math.atan2(u[0] * v[1] - u[1] * v[0], u @ v))) < TURN:
                    out.append(k)
            self.on[i] = out
        return self.on[i]

    def platforms(self, i):
        """[(from, to, stop)] in metres from where a train comes onto it."""
        n = self.length(i)
        return [(a, b, stop) if i > 0 else (n - b, n - a, stop) for a, b, stop in self.beside[abs(i)]]

    def posted(self, i, m):
        """The limit m metres after a train comes onto it."""
        s = self.s[abs(i)]
        at = m if i > 0 else self.length(i) - m
        row = [v for v in s.get("limits") or [[0, None, None, None]] if v[0] <= max(at, 0)][-1]
        return row[1 if i > 0 else 2] or UNPOSTED


# ── The ways round ────────────────────────────────────────────────────────
def ways_round(t):
    """Every way over another track, and the booked track it leaves out: {(section before, *sections over, section after): sections}.
    No section after: it ends at a platform there; none before: it starts from one."""
    found = {}

    def look(sections, stop=None, back=False):
        """Ways off this run. With `stop`, also those that end at a platform of the stop it ends at. `back`: the run is given from its end, for the platforms it could start from."""
        taken = lambda i: t.taken[-i if back else i]
        for k in range(len(sections) - 1):
            i, booked = sections[k], sections[k + 1]
            others = [x for x in t.onward(i) if x != booked]
            if not others:
                continue
            ahead, m = {}, 0.0
            for y in sections[k + 1:]:
                if m > ROUND:
                    break
                ahead[y] = m; m += t.length(y)
            last = m <= ROUND and stop is not None
            single = taken(i) > 0 and taken(-i) > 0
            some, halts, stack = [], [], [([x], t.length(x)) for x in others]
            while stack:
                way, m = stack.pop()
                x = way[-1]
                if m > ROUND or len(way) > 12 or x in ahead or -x in ahead or t.s[abs(x)]["kind"] == "spur":
                    continue
                against = lambda v: taken(-v) and not taken(v) and t.s[abs(v)]["kind"] == "running"
                if against(x) and t.length(x) > (WRONG if single else ACROSS):
                    continue
                roomy = any(t.length(v) > THROAT and (single or not against(v)) for v in way)
                if last and roomy and any(s == stop and b - a > PLATFORM for a, b, s in t.platforms(x)):
                    halts.append((m, (i, *way), 0))
                sided = all(t.s[abs(v)]["kind"] != "yard" or t.beside[abs(v)] or t.taken[v] or t.taken[-v] for v in way)
                for y in t.onward(x):
                    if y in ahead:
                        if sided and roomy and y != booked:
                            some.append((abs(m - ahead[y]) + 0.2 * m, (i, *way), y))
                    elif y not in way and -y not in way:
                        stack.append((way + [y], m + t.length(y)))
            for _, way, y in ([] if back else sorted(some)[:CHOICES]) + sorted(halts)[:ENDS]:
                if back:
                    found[(0, *(-v for v in reversed(way[1:])), -i)] = []
                else:
                    found[(*way, y)] = sections[k + 1:sections.index(y, k + 1)] if y else []

    for p in t.net.paths.values():
        for n, r in enumerate(p["runs"]):
            look(r["sections"], r["calls"][-1]["stop"] if n == len(p["runs"]) - 1 else None)
            if n == 0:
                look([-i for i in reversed(r["sections"])], r["calls"][0]["stop"], back=True)
    # A train that was sent over one of them has the booked track beside it.
    for w, booked in list(found.items()):
        if booked and w[-1]:
            found.setdefault((w[0], *booked, w[-1]), list(w[1:-1]))
    return dict(sorted(found.items()))


def add_platforms(t, ways):
    """Crossing stations have a platform on both tracks (Annex 2.3.3), of which the map often has one. The other is put beside the middle of the loop's longest track."""
    for w, booked in ways.items():
        way = w[1:-1]
        here, there = stands(t, way), stands(t, booked)
        if not booked or not 0.8 < sum(map(t.length, way)) / sum(map(t.length, booked)) < 1.25:
            continue
        i = max((abs(v) for v in way), key=t.length)
        for stop, (lo, hi) in there.items():
            n = min(hi - lo, t.length(i) - 4 * PAST)
            if stop not in here and n > PLATFORM:
                a = (t.length(i) - n) / 2
                t.beside[i].append((a, a + n, stop)); t.guessed.add((i, stop))


# ── Where trains wait ─────────────────────────────────────────────────────
class Chain:
    """Track without a switch that any train here uses, in one direction."""

    def __init__(self, t, sections, guarded):
        self.sections, self.guarded = sections, guarded          # guarded: it leads to a switch
        self.begins = np.concatenate([[0], np.cumsum([t.length(i) for i in sections])])
        self.length = float(self.begins[-1])
        self.platforms = [(m + a, m + b, s) for m, i in zip(self.begins, sections) for a, b, s in t.platforms(i)]

    def spot(self, t, m):
        """The section and place m metres along, as the files give them."""
        k = min(int(np.searchsorted(self.begins, m, "right")) - 1, len(self.sections) - 1)
        i, at = self.sections[k], m - self.begins[k]
        return {"section": abs(i), "at": round(float(at if i > 0 else t.length(i) - at), 1), "facing": 1 if i > 0 else -1}


def chains(t, ways):
    steps = {s for r in t.runs for s in zip(r["sections"], r["sections"][1:])} | {s for w in ways for s in zip([v for v in w if v], [v for v in w if v][1:])}
    over = {i for r in t.runs for i in r["sections"]} | {i for w in ways for i in w if i}
    meets = collections.defaultdict(set)
    for a, b in steps:
        meets[t.joint(a)].add(frozenset((a, -b)) if a != -b else frozenset((a,)))
    pairs = collections.defaultdict(set)
    for a, b in steps:
        pairs[t.joint(a)].add(tuple(sorted((abs(a), abs(b)))))
    switch = {j for j, p in pairs.items() if len(p) > 1}
    after, before = {}, {}
    for a, b in steps:
        if t.joint(a) not in switch:
            after[a], before[b] = b, a
    out = []
    for i in sorted(over, key=lambda v: (abs(v), v)):
        if i in before:
            continue
        run = [i]
        while run[-1] in after and after[run[-1]] != i:
            run.append(after[run[-1]])
        out.append(Chain(t, run, t.joint(run[-1]) in switch))
    return out, switch


# ── The signals ───────────────────────────────────────────────────────────
def systems(t, ways, lines=None, places=None):
    """The block system and train protection of every section trains run over. `lines` and `places` are as SYSTEMS and PLACES, which they are if left out."""
    lines, places = SYSTEMS if lines is None else lines, PLACES if places is None else places
    got, seen = {}, set()
    for r in t.runs:
        at, m = collections.defaultdict(list), 0.0
        begins = []
        for i in r["sections"]:
            begins.append(m)
            for a, b, stop in t.platforms(i):
                at[t.net.names[stop]].append(m + (a + b) / 2)
            p = t.s[abs(i)]["p"]
            for name, q in places.items():
                d = np.hypot(*(p - q).T)
                if d.min() < 100:
                    v = float(t.s[abs(i)]["s"][int(d.argmin())])
                    at[name].append(m + (v if i > 0 else t.length(i) - v))
            m += t.length(i)
        for n, (a, b, block, protection) in enumerate(lines):
            if at[a] and at[b]:
                seen.add(n)
                lo, hi = sorted((float(np.mean(at[a])), float(np.mean(at[b]))))
                for i, m in zip(r["sections"], begins):
                    if lo - 1 <= m + t.length(i) / 2 <= hi + 1:
                        got.setdefault(abs(i), (block, protection))
    return spread(t, ways, got), [lines[n][:2] for n in range(len(lines)) if n not in seen]


def spread(t, ways, got):
    """Gives what is known of some track to the track it leads to: the ends of lines, and the ways round."""
    links = [s for r in t.runs for s in zip(r["sections"], r["sections"][1:])] + [s for w in ways for s in zip([v for v in w if v], [v for v in w if v][1:])]
    while True:
        new = {}
        for a, b in links:
            for x, y in ((abs(a), abs(b)), (abs(b), abs(a))):
                if x not in got and y in got:
                    new.setdefault(x, got[y])
        if not new:
            return got
        got.update(new)


def speaks(g):
    """What a mapped signal is: a train's own, a distant, or None."""
    ref, shows = g.get("ref", ""), set(g.get("shows", ()))
    if re.match(r"M\d", ref):
        return None
    if re.match(r"S?A[C]?\d", ref) or "distant" in shows:
        return "distant"
    return None if shows and shows <= SIGNS else "main"


def braking(kmh):
    return (kmh / 3.6) ** 2 / (2 * BRAKING)


def leads(t, spot):
    """The stops that trains past a place left last and come to next, as (from, to)."""
    i, at, out = spot["section"] * spot["facing"], spot["at"], set()
    for r in t.runs:
        if i in r["sections"]:
            k = r["sections"].index(i)
            m = sum(map(t.length, r["sections"][:k])) + (at if i > 0 else t.length(i) - at)
            before, after = [c for c in r["calls"] if c["at"] <= m], [c for c in r["calls"] if c["at"] > m]
            if before and after:
                out.add((before[-1]["stop"], after[0]["stop"]))
    return out


def place(t, chain_list, system, halts=(), home=HOME, distants=(), bays=()):
    """Every signal, and what happened to the map's. At the stops in `halts` the line is divided though it has no switch there, and on special
    automatic lines only the home signals between the pairs of stops in `distants` have one. At the stops in `bays` the track ends."""
    at = collections.defaultdict(list)
    for g in t.mapped:
        if g["facing"]:
            at[g["section"] * g["facing"]].append(g)
    out, dropped = [], collections.Counter()
    for c in chain_list:
        block, protection = system[abs(c.sections[-1])]
        posted = lambda m: t.posted(*next((i, m - b) for i, b in reversed(list(zip(c.sections, c.begins))) if b <= max(m, 0)))
        mine = []
        for i, b in zip(c.sections, c.begins):
            for g in at[i]:
                m = float(b + (g["at"] if i > 0 else t.length(i) - g["at"]))
                what = speaks(g)
                if what is None:
                    dropped["not for a running train: a shunting signal or a sign"] += 1
                elif what == "main" and any(a + 30 < m < b_ - 2 for a, b_, _ in c.platforms):
                    dropped["beside a platform, before the place where a train stops"] += 1
                else:
                    mine.append((m, what, g))
        mine.sort(key=lambda v: v[0])
        # The one that guards the switches ahead. A platform of the station beyond them can reach back to this side.
        there = {s for k in t.onward(c.sections[-1]) for _, _, s in t.platforms(k)} if c.length >= LINE else ()
        ends = [b for a, b, s in c.platforms if c.length - b < 500 and s not in there]
        kind = "starting" if ends or c.length < LINE else "home"
        put = []                                                # (m, kind, mapped signal or None)
        guard = None
        if c.guarded and c.length >= THROAT:
            near = [v for v in mine if v[1] == "main" and c.length - v[0] <= NEAR]
            if near:
                guard = near[-1][0]
                put.append((guard, kind, near[-1][2]))
            else:
                guard = max(ends) + PAST if ends else c.length - (START if kind == "starting" else home)
                guard = min(max(guard, c.length / 2), c.length - CLEAR)
                put.append((guard, kind, None))
        reach = guard if guard is not None else c.length
        inside = [v for v in mine if v[1] == "main" and v[0] < reach - 100]
        dropped["too close to the one that guards the switch"] += sum(v[1] == "main" for v in mine) - len(inside) - (guard is not None and put[0][2] is not None)
        for m, _, g in inside:
            if block in (AUTOMATIC, WITH_DISTANTS):
                put.append((m, "block", g))
            elif any(0 <= m - b < 100 for _, b, _ in c.platforms):
                put.append((m, "starting", g))
            else:
                dropped["between stations, on a line with one block from each to the next"] += 1
        # The blocks in between.
        if c.length >= LINE and (block == AUTOMATIC or block == WITH_DISTANTS and not inside):
            marks = [0.0, *(v[0] for v in inside), reach]
            for a, b in zip(marks, marks[1:]):
                n = round((b - a) / (SLOW_BLOCK if posted((a + b) / 2) <= FAST else FAST_BLOCK)) if block == AUTOMATIC else 2
                for k in range(1, n):
                    m = a + (b - a) * k / n
                    halt = next((e for f, e, _ in c.platforms if f - 20 < m < e + PAST), None)
                    if halt is not None:                        # past the platform, so that a train that calls there is out of the block behind
                        m = halt + PAST
                    if m < b - 150 and all(abs(m - v[0]) > 100 for v in put):
                        put.append((m, "block", None))
        for a, b, stop in c.platforms:
            if stop in halts and a > home and b + PAST < reach:
                put += [(a - home, "home", None), (b + PAST, "starting", None)]
        # A distant on open line, where no main signal stands to say what the next one shows.
        put.sort(key=lambda v: v[0])
        # On the simplified ones the board at the station never changes, so there is nothing to tell.
        if block not in (AUTOMATIC, SIMPLIFIED, UNSIGNED) and c.length >= LINE:
            before = -START
            for m, what, _ in list(put):
                if block == SPECIAL and not (what == "home" and leads(t, c.spot(t, m)) & set(distants)):
                    before = m
                    continue
                far = m - braking(posted(max(m - 600, 0)))
                own = [v for v in mine if v[1] == "distant" and before + 100 < v[0] < m - 200]
                if own:
                    put.append((own[-1][0], "distant", own[-1][2]))
                elif far > max(before, 0) + 200:
                    put.append((far, "distant", None))
                before = m
        for m, what, g in sorted(put, key=lambda v: v[0]):
            spot = c.spot(t, m) if g is None else {k: g[k] for k in ("section", "at", "facing")}
            out.append({**spot, "kind": what, "system": (block, protection), **({"bay": True} if what == "home" and {b for _, b in leads(t, spot)} & set(bays) else {}),
                        **({"name": g["ref"]} if g and g.get("ref") else {}), **({"assumed": True} if g is None else {})})
    faces = set(at) - {i for c in chain_list for i in c.sections}
    dropped["on track, or facing a way, that no train here takes"] = sum(len(at[i]) for i in faces)
    dropped["the map does not say which way it faces"] = sum(not g["facing"] for g in t.mapped)
    return sorted(out, key=lambda g: (g["section"], g["facing"], g["at"])), dropped


# ── The files ─────────────────────────────────────────────────────────────
def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--network", type=Path, default=Path(__file__).resolve().parent.parent / "network")
    ap.add_argument("--out", type=Path, help="where to write, if not beside the network")
    a = ap.parse_args()
    build(a.network, a.out or a.network)


def build(network, out, lines=None, places=None, rules=None, signs=(), source="Infraestruturas de Portugal, Diretório da Rede 2027, 1.ª Adenda, Anexos 2.3.10 e 2.3.13", tool="tools/signals.py", who="CP"):
    """Both files. `lines` and `places` are as `systems` has them, `rules` as `place`, `signs` stand beside the track besides the signals, and `source` is where the lines come from."""
    t = Track(network)
    ways = ways_round(t)
    add_platforms(t, ways)
    chain_list, switch = chains(t, ways)
    system, missing = systems(t, ways, lines, places)
    signals, dropped = place(t, chain_list, system, **(rules or {}))
    over = sorted({abs(i) for c in chain_list for i in c.sections})
    loops = []
    for w in ways:
        way = w[1:-1]
        halts = [{"stop": s, "from": round(lo, 1), "to": round(hi, 1), **({"assumed": True} if any((abs(i), s) in t.guessed for i in way) else {})}
                 for s, (lo, hi) in stands(t, way).items() if hi - lo > PLATFORM]
        loops.append({**({"after": w[0]} if w[0] else {}), "over": list(way), **({"before": w[-1]} if w[-1] else {}), **({"platforms": sorted(halts, key=lambda h: h["stop"])} if halts else {})})
    kinds = sorted({g["system"] for g in signals}, key=str)
    data = {
        "source": {"map": "© OpenStreetMap contributors, ODbL 1.0", "asOf": t.net.index["source"]["asOf"], "tool": tool, "systems": source},
        "sections": [{"id": i, "lengthM": round(t.length(i), 3), "joints": t.s[i]["joints"], "ends": np.round(t.s[i]["p"][[0, -1]]).astype(int).ravel().tolist(), **({"limits": t.s[i]["limits"]} if "limits" in t.s[i] else {})} for i in over],
        "switches": sorted(switch),
        "systems": [{"block": b, **({"protection": p} if p else {})} for b, p in kinds],
        "signals": [{**g, "system": kinds.index(g["system"])} for g in signals],
        "loops": loops,
        **({"signs": list(signs)} if signs else {}),
    }
    (out / "signals.json").write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")) + "\n")
    names = {i: t.s[i]["name"].split(" - ")[0] for i in sorted(abs(v) for v in t.taken) if t.s[i]["name"]}
    text = report(t, signals, dropped, loops, system, missing, spread(t, ways, names), who)
    (out / "signals.txt").write_text(text + "\n")
    print(text)


def stands(t, sections):
    """Where along some track there are platforms: {stop: [from, to]}, the longest where one stop has several."""
    out, m = {}, 0.0
    for i in sections:
        for lo, hi, stop in t.platforms(i):
            had = out.get(stop)
            if had and m + lo < had[1] + 25:
                out[stop] = [min(m + lo, had[0]), max(m + hi, had[1])]
            elif not had or hi - lo > had[1] - had[0]:
                out[stop] = [m + lo, m + hi]
        m += t.length(i)
    return out


def report(t, signals, dropped, loops, system, missing, lines, who):
    line = lines.__getitem__
    say = []
    real = sum(not g.get("assumed") for g in signals)
    say.append(f"{len(signals)} signals for the trains of {who}'s timetable: {real} where the map has them, {len(signals) - real} ASSUMED by rule")
    say.append("")
    kinds = ("home", "starting", "block", "distant")
    say.append(f"{'line':34}{'km':>6}{'mapped':>8}{'assumed':>9}   " + "".join(f"{k:>10}" for k in kinds))
    rows = collections.defaultdict(list)
    for g in signals:
        rows[line(g["section"])].append(g)
    km = collections.Counter()
    for i in t.taken:
        if i > 0 or -i not in t.taken:
            km[line(abs(i))] += t.length(i) / 1000
    for name in sorted(rows, key=lambda k: -km[k]):
        g = rows[name]
        count = collections.Counter(v["kind"] for v in g)
        say.append(f"{name:34}{km[name]:6.0f}{sum(not v.get('assumed') for v in g):8}{sum(bool(v.get('assumed')) for v in g):9}   " + "".join(f"{count[k]:10}" for k in kinds))
    say.append("")
    say.append("the map's signals that are not used:")
    for why, n in dropped.most_common():
        if n:
            say.append(f"  {n:4}  {why}")
    say.append("")
    say.append("km of track by block system" + (" (IP, Network Statement 2027):" if who == "CP" else ":"))
    by = collections.Counter()
    for i in t.taken:
        if i > 0 or -i not in t.taken:
            by[system[abs(i)][0]] += t.length(i) / 1000
    for k, v in by.most_common():
        say.append(f"  {k:20}{v:6.0f}")
    if missing:
        say.append("  no path runs between: " + "; ".join(f"{a} and {b}" for a, b in missing))
    say.append("")
    through = [w for w in loops if "after" in w and "before" in w]
    say.append(f"ways round in stations: {len(through)}; other platforms to start from: {sum('after' not in w for w in loops)}; to end at: {sum('before' not in w for w in loops)}")
    held = collections.defaultdict(set)
    for w in loops:
        for p in w.get("platforms", ()):
            held[p["stop"]].add(tuple(sorted(map(abs, w["over"]))))
    none = [t.net.names[s] for s in t.net.names if s not in held]
    guess = {p["stop"] for w in loops for p in w.get("platforms", ()) if p.get("assumed")}
    say.append(f"  ASSUMED: that a loop beside a platform has one too, where the map shows none (IP's Annex 2.3.3 has one on both tracks of a crossing station): at {len(guess)} stops")
    say.append(f"stops with one track each way, and no other to send a train over: {len(none)}")
    return "\n".join(say)


if __name__ == "__main__":
    main()
