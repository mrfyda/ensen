# Line-speed & departure-time sourcing

- **Pass 1 — 2026-07-22** (§1–4): first sourcing of all four Routes.
- **Pass 2 — 2026-08-02** (§5): reaching the operator-gated tables sideways,
  after pass 1's two access requests turned out to be for railway undertakings
  only. Supersedes pass 1's limits verdict for the two Portuguese routes, and
  retracts one cross-check in §3.

Per-route findings for ADR-0009's limit rules (sourced `limits` maps) and
clock rule (wall-clock schedule anchor). Method: primary sources only where they exist (infrastructure-
manager network statements, operator data books, official timetables); where only
secondary sources exist, that is stated and the confidence graded. Frame evidence
below cites timestamps in each route's local `recording.mp4` (reconstitute per
meta.json) so every claim is re-verifiable.

Cross-cutting finding: **platform clocks and departure displays in the footage are
a departure-time gold mine.** Two of the four routes were pinned to the minute from
in-frame station displays alone (Oriente PIDS, St. Moritz departure board), then
confirmed against the official timetable. Check this first on every future ingest.

---

## 1. Campolide → Alverca (CP; Linha de Cintura + Linha do Norte)

### Line-speed findings

- **The authoritative per-PK source exists but is access-gated.** IP's Diretório
  da Rede 2026 §2.3.7 states that binding per-segment maxima live in the *Tabelas
  de Velocidades Máximas* (TVM), published via the **eViriato** application
  (`https://eviriato.infraestruturasdeportugal.pt/eviriato/`) — login-only, with a
  "Pedido de Acesso" form. Source: Diretório da Rede 2026, p. 22, §2.3.7
  "Velocidades Máximas"
  ([PDF](https://servicos.infraestruturasdeportugal.pt/sites/default/files/inline-files/Diretorio-da-Rede-2026.pdf)).
  Action item: request TVM access (or the tables for L. Cintura / L. Norte) — this
  is the only public-record path to a real per-km limits map for Portugal.
- **Public official data is banded, not numeric.** DR 2026 **Anexo 2.3.7
  "Patamares de Velocidade mais Elevados"** (same PDF, p. 116) is a network map in
  six speed bands. Read off the Lisbon inset (verified by rendering the page):
  - **Linha de Cintura, Campolide–Braço de Prata: band "> 50 ≤ 90 km/h"** (red).
  - **Linha do Norte from Braço de Prata north (through Alverca): band
    "> 160 ≤ 220 km/h"** (navy) — but this is the *fastest track* of the quadruple-
    track corridor (the AP/IC vias rápidas), not the vias lentas the suburban UQEs
    use. Useless as a suburban scoring limit.
  - Braço de Prata–Lisboa Santa Apolónia (not on this route): "≤ 50 km/h" (black).
- **RINF (EU Register of Infrastructure)** carries `maximumPermittedSpeed` per
  section-of-line/track for Portugal and would be the ideal open per-segment
  source, but it is **down as of 2026-07-22**: the documented SPARQL endpoint
  `prod.virtuoso.ecdp.tech.ec.europa.eu` no longer resolves (NXDOMAIN) and the
  app proxy `data-interop.era.europa.eu/api/sparql` returns "SPARQL upstream
  returned 500" for any query. Re-try later; parameter to query is
  era:maximumPermittedSpeed on the SoL tracks between operational points.
- **Official numeric context (coarse):** APA/IP strategic-noise documents publish
  one Vmax per GIT troço, e.g. Azambuja–Entroncamento "190 km/h conventional /
  220 km/h Alfa Pendular" (APA MER,
  [PT_a_Mrail_rl00032_00048_RNT_norte.pdf](https://apambiente.pt/sites/default/files/_Ar_Ruido/Ruido/SituacaoNacional/Mapas_GITs_Ferroviario/PT_a_Mrail_rl00032_00048_RNT_norte.pdf),
  p. 17) and, for Norte I (Sta Apolónia–Azambuja), "sub-troço maxima between 100
  and 200 km/h" (IP, Plano de Ação da Linha do Norte I,
  [PA4_Norte_I_v2.pdf](https://apambiente.pt/sites/default/files/_Ar_Ruido/Ruido/SituacaoNacional/PlanosReducaoRuido_PlanosAccao/PA_GITf/PA4_Norte_I_v2.pdf),
  p. 21). Modelling-era (2017/2020) docs; corroboration only.
- **Secondary (not citable per PRODUCT.md, useful as cross-check):** pt.wikipedia
  "Linha do Norte" has an *unsourced* AP/IC speed table: C. Ribatejo–Alverca 140;
  Alverca–Moscavide 200/160 (vias rápidas) 160 (vias lentas); Moscavide–Oriente
  160; Oriente–Sta Apolónia 100. Consistent with the measured 131 km/h peak of the
  overlapping Alcântara run and with the UQE 3500's 140 km/h unit max.

### Proposed `limits` entries (engine km from Campolide, meta.json station table)

```json
"limits": [
  { "fromKm": 0.0, "toKm": 7.2, "kmh": 90,
    "source": "IP Diretório da Rede 2026, Anexo 2.3.7 (p.116): L. Cintura in band >50–90 km/h — band ceiling, not TVM" }
]
```

- Braço de Prata→Alverca (7.2–24.4): **leave unscored** (ADR-0009 coverage-gap
  rule). The only public official figure is the 160–220 band of the fast tracks;
  the suburban-track limit is not publicly published. Do NOT invent 140/160 from
  the unsourced wiki table. Revisit when TVM/RINF access lands.
- Km-datum note: official Cintura/Norte PKs are chainage-based (Norte PK 0 at
  Lisboa-SA; Alverca ≈ PK 18.4); TVM values, when obtained, must be re-based onto
  engine km via the meta.json station anchors.

### Departure time

**Synthetic anchor required.** The run is non-stop Campolide→Alverca at dawn with
2× UQE 2300 — no such passenger service exists: CP's official GTFS
(`https://publico.cp.pt/gtfs/gtfs.zip`, retrieved 2026-07-22) contains no trip
passing Campolide→Alverca without stopping (all Azambuja-line trips are
all-stations; nothing starts at Campolide). It is an empty-stock/positioning move,
pathed only in the non-public technical timetable. Video description (fetched
2026-07-22) gives no date/service. In-frame evidence is too blurred to read at
speed (Oriente PIDS/clock pass at ~80 km/h, recording t≈770–780). Dawn twilight at
Oriente (t≈776, pre-sunrise sky; upload 2026-06-13, Lisbon sunrise ≈06:11) brackets
the pass at ≈05:45–06:00 → suggested synthetic anchor **Campolide dep ≈05:35**,
flagged synthetic per ADR-0009's clock rule.

### Verdict: **partial** (Cintura segment scoreable off the official band ceiling; Norte segment unscored pending TVM/RINF; dep-time synthetic)

---

## 2. Alcântara-Terra → Castanheira do Ribatejo (CP; Alcântara ramal + Cintura + Norte)

### Line-speed findings

Same sources as route 1. Additionally, from DR 2026 Anexo 2.3.7 (Lisbon inset):
the **Alcântara-Terra–Campolide ramal is in the same "> 50 ≤ 90 km/h" band** (red)
as the Cintura. North of Alverca to Castanheira the Norte line stays in the
"> 160 ≤ 220" band (fastest track), same caveat as route 1. The unit is the
authentic pairing UQE 3500 (140 km/h max), so even the eventual TVM limits will be
clamped at 140 for scoring (ADR-0009 unit-clamp).

Cross-check: OCR GPS telemetry (exact scale) peaked at 131 km/h north of Alverca —
requires a limit ≥ ~130 there; coherent with the (unsourced) 140–160 via-lenta
figures and incompatible with any ≤120 reading of that stretch. No contradiction
with the proposed entries below.

### Proposed `limits` entries (engine km from Alcântara-Terra)

```json
"limits": [
  { "fromKm": 0.0, "toKm": 1.4, "kmh": 90,
    "source": "IP Diretório da Rede 2026, Anexo 2.3.7 (p.116): Alcântara–Campolide in band >50–90 km/h — band ceiling" },
  { "fromKm": 1.4, "toKm": 8.6, "kmh": 90,
    "source": "IP Diretório da Rede 2026, Anexo 2.3.7 (p.116): L. Cintura in band >50–90 km/h — band ceiling" }
]
```

- Braço de Prata→Castanheira (8.6–38.0): unscored for now (same rationale as
  route 1).

### Departure time

**PINNED: Alcântara-Terra dep 19:26, CP train 16454 (Linha da Azambuja), weekday.**

- Frame evidence: at Oriente the platform PIDS reads **"19:49 CASTANH.RIBATEJO"**
  on Linha 1 — our own train's departure row (recording t≈1422; the train stood at
  Oriente 1372–1418 and passes the board on departure).
- Official cross-check: CP GTFS (publico.cp.pt, retrieved 2026-07-22) trip
  `16454` = Alcântara-Terra 19:26:00 → Oriente 19:48:30 → Castanheira do Ribatejo
  20:19:00, Mon–Fri. Measured offsets match to the half-minute: video dep t=7 →
  Oriente dep t=1418 (Δ23:31 → 19:49:31 wall) and Castanheira arr t=3258
  (Δ54:11 → 20:20:11 wall vs 20:19 sched — ~1 min late). Golden-hour light at
  arrival (sunset Lisbon ≈21:03 in July) is consistent.
- Full per-station scheduled times are in the GTFS trip (16 intermediate stops) —
  usable as the §3 published schedule against the measured arr/dep.
- Caveat: exact recording date unknown (uploaded 2026-07-18; current annual
  timetable). Anchor: **dep 19:26:00 ≈ recording t=7**.

### Verdict: **partial** on limits (same as route 1); **yes** on departure time (to the minute, primary-source-confirmed)

---

## 3. St. Moritz → Tirano (RhB Bernina line)

### Line-speed findings

- **The authoritative per-km source exists but is not public.** RhB's speed tables
  (RADN/Streckentabellen) and Network Statement live in the password-protected
  Netzzugang area of rhb.ch (public page lists only the price catalogue;
  [network access page](https://www.rhb.ch/en/business-partner/network-access/),
  checked 2026-07-22 — the Leistungskatalog Infrastruktur PDF contains prices, no
  speeds). Action item: mail netzzugang@rhb.ch for the Network Statement /
  Streckentabelle — RhB is approachable and the ask is small.
- **Line-wide Vmax 65 km/h — secondary but well-corroborated.** de.wikipedia
  "[Berninabahn](https://de.wikipedia.org/wiki/Berninabahn)" infobox: V-MAX 65
  km/h (line St. Moritz–Tirano, Streckennummer 950). Corroboration: the line's
  dedicated historic fleet (ABe 4/4 II/III) is built for exactly 65 km/h
  (en.wikipedia, "Rhaetian Railway ABe 4/4 III"); the ABe 8/12 Allegra is a
  100 km/h unit but is restricted on the Bernina. Confidence: **medium-high**
  (multiple independent secondary sources, no primary contradiction).
  UNESCO nomination dossier 1276 (140 MB, grepped) carries only historical speeds
  — not usable for current Vmax.
- **Local lower limits, secondary:** the street-running passages at Sant'Antonio
  (~100 m) and Le Prese (~600 m) carry a **30 km/h** limit for rail and road
  (de.wikipedia Berninabahn, "Ortsdurchfahrten" passage). The 70‰ descents and
  45 m curves certainly carry intermediate limits (the measured trace shows
  sustained 25–40 km/h on the Alp Grüm–Poschiavo ramp) but **no public document
  publishes them per-km** — that granularity is RADN-only.
- ~~Cross-check: OCR telemetry max 70 km/h vs sourced 65~~ — **RETRACTED in pass 2
  (2026-08-02).** The shipped telemetry maxes at **78 km/h**, not 70, and 139
  samples exceed 65. But neither number is a measured speed: the trace's speed
  is the ±12 s slope of the OCR'd distance, and that distance carries the
  freeze/jump artifacts of **ensen#10**. Frame-verified: at t=3153 the overlay's
  own dial reads **29 km/h** where the telemetry says 78. So this cross-check
  cannot support the 65 ceiling in either direction until ensen#10 lands. The
  ceiling still rests on §3's sources; it just has no measured corroboration.
  See §5.3.

### Proposed `limits` entries (engine km = measured OCR distance, 0–62.3; official RhB km ≈ engine × 0.9741)

```json
"limits": [
  { "fromKm": 0.0, "toKm": 62.3, "kmh": 65,
    "source": "de.wikipedia Berninabahn (V-MAX 65 km/h, line 950); corroborated by ABe 4/4 II/III 65 km/h fleet limit — SECONDARY, pending RhB Streckentabelle" }
]
```

- Optional refinement (also secondary): 30 km/h over the Le Prese street-running
  (official km ≈47.9–48.5 → engine ≈49.2–49.8) and Sant'Antonio (~official 46.3 →
  engine ≈47.5). Hold until RADN confirms exact chainage.

### Departure time

**PINNED to the slot: St. Moritz dep 08:48 (January 2024).**

- Frame evidence: at recording t=0 the platform departure display reads
  **"08:48 Tirano"** with the R stopping pattern ("Celerina Staz, Punt Muragl,
  … Poschiavo") — the camera train departs that platform at t≈14.
- Official cross-check: Swiss official timetable (Fahrplanfelder), **field 950,
  Fahrplanjahr 2024** ([PDF](https://www.fahrplanfelder.ch/fileadmin/fap_pdf_fields/2024/950.pdf)):
  **R 4609** St. Moritz 08:48 → Tirano 11:00 (Celerina Staz 08:51, Pontresina
  08:57/09:04, Ospizio Bernina 09:33, Alp Grüm 09:42/44, Poschiavo 10:22/23,
  Tirano 11:00). Video description confirms "Drive Date: January 2024".
- **Caveat — the run does not follow the public schedule:** measured 1:56:24 vs
  scheduled 2:12; no Pontresina stop (slowed to ~15 km/h through a scheduled
  7-min connection dwell); ~25 s dwells everywhere. It ran ahead of the R path —
  i.e. a special/relief working in (or right before) the 08:48 slot, plausible for
  a sanctioned cab-ride recording. For §3 this is fine: the **wall-clock anchor is
  08:48:00 ≈ recording t≈14** (display evidence stands on its own), and per
  ADR-0008 the Service is the recording's own measured stop pattern, not R 4609's.

### Verdict: **partial** on limits (one citable line-wide ceiling, secondary grade; per-km map needs RhB's gated RADN); **yes** on departure time (to the minute via in-frame display + official timetable slot)

---

## 4. Minami-Ōtari → Itoigawa (JR West Ōito line, non-electrified)

### Line-speed findings

- **PRIMARY, exact, and better-grained than expected.** JR West's own data book
  publishes max speed *per section*: 『データで見るJR西日本2025』(Data Book 2025),
  安全 chapter, printed pp. 46–47, table **「線区別最高速度」**:
  - 大糸線 「南小谷」–中土 (Minami-Ōtari–Nakatsuchi): **65 km/h**
  - 大糸線 中土–小滝 (Nakatsuchi–Kotaki): **85 km/h**
  - 大糸線 小滝–「糸魚川」 (Kotaki–Itoigawa): **65 km/h**
  Chapter PDF: [data2025_05.pdf](https://www.westjr.co.jp/company/info/issue/data/pdf/data2025_05.pdf)
  (p. 7 of the file); full book: [data2025.pdf](https://www.westjr.co.jp/company/info/issue/data/pdf/data2025.pdf)
  (PDF p. 25). ja.wikipedia's 大糸線 route-data (65/85/65) matches this table
  exactly (the wiki text itself is uncited; the data book is the primary).
- Unit clamp: **KiHa 120 max 95 km/h** — same book, 車両 chapter pp. 122–123
  (キハ120: 最高速度 95 km/h). Does not bind (85 < 95).
- **Telemetry cross-check — flag:** the ingested telemetry was rescaled ×1.148 to
  anchor total distance, capping at 95 km/h. The sourced 85 km/h mid-section limit
  says the *raw* OCR speedo (max ≈83 ≈ 95/1.148) was closer to truth than the
  rescaled trace — exactly the ADR-0009 sanity cross-check firing. Revisit the ×1.148
  anchor (trim assumptions / line-length datum) before scoring speed on this route.

### Proposed `limits` entries (engine km = official km from Minami-Ōtari, as in meta.json)

```json
"limits": [
  { "fromKm": 0.0,  "toKm": 4.0,  "kmh": 65,
    "source": "データで見るJR西日本2025, 線区別最高速度, pp.46-47 (南小谷–中土)" },
  { "fromKm": 4.0,  "toKm": 21.7, "kmh": 85,
    "source": "データで見るJR西日本2025, 線区別最高速度, pp.46-47 (中土–小滝)" },
  { "fromKm": 21.7, "toKm": 35.3, "kmh": 65,
    "source": "データで見るJR西日本2025, 線区別最高速度, pp.46-47 (小滝–糸魚川)" }
]
```

Boundary caveat: the official table segments at station midpoints (中土 km 4.0,
小滝 km 21.7); the physical limit boards may sit slightly off the station km.

### Departure time

**PINNED: Minami-Ōtari dep 12:07 (2021-03-13 diagram), high confidence.**

- Timetable: archived ekitan station timetable for 南小谷 → 糸魚川方面 under the
  2021 diagram (snapshot 2022-02-03, "2022年1月25日現在", same timetable year as
  the spring-2021 recording): departures 07:38 / 10:04 / **12:07** / 14:43 /
  16:23 / 19:08 / 21:19
  ([Wayback](http://web.archive.org/web/20220203084557/https://ekitan.com/timetable/railway/line-station/168-32/d2)).
- Frame evidence: at recording t=0 (source 0:30) an **E353 "Azusa" limited express
  stands on the opposite track at Minami-Ōtari** — the once-daily Azusa working
  that arrives ~noon and returns to Shinjuku at 15:01. Our local departs minutes
  after its arrival = the classic 12:07 connection. Runtime matches: measured
  57:36 station-to-station ≈ the scheduled ~57 min. High midday sun at the
  Itoigawa arrival (t≈3480, short shadows) fits a ~13:04 arrival and argues
  against the 14:43 alternative (arr ~15:40, long western shadows expected).
- Confidence: high (not absolute — the E353 also idles at the platform until
  15:01, so 14:43 is not physically excluded; shadows and the Azusa-connection
  itinerary both point to 12:07). Caveat: assumes no mid-year retiming between
  spring 2021 and the 2022-01 snapshot (none known for this line; JR West's
  2021-10 cuts targeted Kansai-area frequencies). Anchor: **dep 12:07:00 ≈
  recording t=35**.

### Verdict: **yes** — full citable limits map from the operator's own data book, plus a pinned real departure

---

## Summary

Superseded for the two PT routes by pass 2 below; kept for the reasoning.

| Route | Limits map | Departure time |
|---|---|---|
| Campolide → Alverca | **Partial** — Cintura 90 (DR 2026 band ceiling); Norte unscored pending TVM/RINF | **Synthetic** (~05:35, empty-stock move; no public path) |
| Alcântara-Terra → Castanheira | **Partial** — ramal+Cintura 90 (band ceiling); Norte unscored | **Yes — 19:26**, CP 16454 (in-frame Oriente PIDS 19:49 + CP GTFS) |
| St. Moritz → Tirano | **Partial** — line-wide 65 (secondary, med-high); per-km needs gated RhB RADN | **Yes — 08:48** slot (in-frame departure display + Fahrplanfelder 950/2024, R 4609); ran ahead of schedule |
| Minami-Ōtari → Itoigawa | **Yes** — 65/85/65 per section (JR West data book, primary) | **Yes — 12:07** (archived 2021-diagram timetable + Azusa-connection frame), high conf. |

---

# Pass 2 — 2026-08-02: the gated tables, reached sideways

Pass 1 ended blocked on two operator-only documents: IP's **TVM** (behind
eViriato) and RhB's **RADN** (behind the rhb.ch Netzzugang login). Neither is
obtainable — both gates are for railway undertakings, which we are not. This
pass found a way to the numbers anyway, and in doing so found a defect in our
own telemetry.

## 5.1 The route to the TVM: OpenStreetMap, tagged with its provenance

Every one of the 585 main-line OSM ways around Lisbon carries:

```
source:maxspeed       = TVM
source:maxspeed:date  = 2021-01-27
source                = …/Diretorio da Rede 2024.pdf
```

Someone with eViriato access transcribed the *Tabelas de Velocidades Máximas*
into OSM and said so. It is tagged **per track**, which is precisely what pass 1
could not get:

```
Linha do Norte - Via Descendente Rápida   maxspeed=200  maxspeed:conditional=180 @ conventional_trains
Linha do Norte - Via Ascendente Lenta     maxspeed=160          ← the vias lentas, 17.95 km
Linha de Cintura - Via Descendente        maxspeed=60 / 70 / 80 / 90
```

**The vias lentas are 160 km/h**, uniformly, across the whole quadruple
corridor. Pass 1 refused to take 160 from pt.wikipedia's uncited table (§1) and
left Braço de Prata → Alverca unscored. That figure was right; it now has a
source that names the primary. Note the unit clamp still binds: UQE 2300/3500
top out at 140, so 160 never governs in play — but the stretch is *scored* now
instead of exempt.

Grade: **SECONDARY.** It is a transcription, five years old, not re-verifiable
without eViriato. But it cites the authoritative primary by name, which puts it
a full grade above the unsourced wiki table pass 1 correctly rejected.

## 5.2 The Diretório da Rede is public, and Anexo 2.1 validates the transcription

Read directly (243 pages, searched end to end). §2.3.7 (p.22) confirms the
deferral verbatim — the binding values "são os resultantes das Tabelas de
Velocidades Máximas (TVM) … disponíveis … através da aplicação eViriato". The DR
gives that URL as `eviriato.refer.pt` (legacy REFER domain); it and the
`infraestruturasdeportugal.pt` host both land on the same login. Gate confirmed.

Two things pass 1 missed:

- **Anexo 2.1, p.77 — "Quadro Resumo das Características da Infraestrutura".**
  Per-line kilometres in each speed band, numeric, summing exactly to line
  length. Line 8 Norte, 336,1 km = 3,7 (90–120) + 118,2 (120–160) + 214,2
  (160–220). Line 29 Cintura, 11,3 km = 1,0 (≤50) + 10,3 (50–90). Also per-line
  track typology, gauge, load class, signalling, electrification.
- **pp. 137–154 — the RTC works table**, with `PK Início / PK Fim` and
  `LIMITAÇÃO DE VELOCIDADE Valor (km/h)`. Genuinely PK-referenced, but these are
  *temporary* restrictions for planned works through 2027. Useless as line
  speed, and a trap: anything scraping "km/h near a PK" out of the DR gets these.

Anexo 2.1 is what turns the OSM data from a claim into a checked one. Reducing
OSM's Cintura ways to route-km:

| | IP Anexo 2.1 | OSM, reduced |
|---|---|---|
| Via única | 2,4 | 2.19 |
| Via dupla | 5,2 | 5.14 |
| Via múltipla | 3,7 | 3.91 |
| **Total** | **11,3** | **11.24** |

28.1 track-km across seven named tracks reduces to 11.24 route-km against IP's
published 11.3, reproducing the typology split category by category. The band
check also caught a real error on its first run: **300 m of Cintura tagged 160**,
which Anexo 2.1 says cannot exist there. Small, and it is the point — the
cross-check discriminates rather than rubber-stamps.

Caveat on what Anexo 2.1 can and cannot validate: its bands are *patamares mais
elevados*, the fastest track. Norte shows zero km below 90, which is itself the
proof. So it validates the envelope, never the vias lentas values themselves.

## 5.3 The Bernina trace, checked against ensen#10

Found while trying to validate an OSM speed profile against the measured trace.
Most of it turned out to be **ensen#10 already**, and that issue's model is the
right one — recorded here only because the sourcing conclusions depend on it.

**Confirming ensen#10's mechanism.** The committed telemetry (then
`telemetry.js`, now `telemetry.json` — ADR-0010 D3) is byte-identical to
`speed-ocr.csv`'s `v_kmh` across all 7013 samples, and `v_kmh` reproduces as the
±12 s slope of `dist_km` (mean error 2.80 km/h; ±12 s fits better than ±6/8/10/
14/16/20, matching the documented window). So the speed channel is exactly what
its header claims, and it inherits every distance artifact. The 78 km/h max is
one: at t≈2806–2825 the OCR jumps 27.9 → 28.6 km and then holds — the jump
produces an 82–105 km/h slope (emitted as a flat 78, which looks like a clamp),
the hold produces the decel-to-zero that ensen#10 documents as instance 2 at
km 28.6. Same artifact, seen from the speed end.

**One window that is NOT ensen#10, and is its inverse.** Around the Val da Pila
gallery, t≈3100–3170, our OCR is *faithful* and the **source overlay contradicts
itself**. Frame-sampled every 10 s, the source's own distance reads 30.3, 30.5,
30.7, 31.0, 31.4, 31.9, 32.0, 32.1 km — 1.8 km in 70 s, ≈92 km/h — on the Alp
Grüm horseshoe, while its own dial reads 2 km/h at t=3105 and 29 km/h at t=3153.
Our CSV matches the source at every one of those samples (e.g. t=3140: source
31.4, trace 31.367), so this is not a read failure. Two candidate explanations,
neither confirmed:

- **GPS catch-up.** Position is lost in the gallery, under-advances, then jumps
  to truth on reacquisition. Fits the location; fits "speed data is GPS-based and
  can be very inaccurate" from the video description.
- **A sped-up section in the source edit.** Distance advances ≈3.2× faster than
  the dial implies, sustained for 70 s. A ~3× time-lapse would produce exactly
  that ratio — and would breach the ingest gate's "single continuous run, no
  jump-cuts" (docs/sourcing-criteria.md), which is a bigger problem than a
  telemetry artifact.

Worth separating, because ensen#10's repair strategy assumes the source's speed
readout can be trusted to shape interpolation across a bad interval. Here the
source's two channels disagree with each other, so that rule needs a case.

Consequence for sourcing: this Route cannot carry a per-km limits map yet, no
matter how good the map is, because it would be aligned against a position
channel locally wrong by up to ~1 km. Fix the telemetry first — that is
ensen#10, already open and `ready-for-agent`.

## 5.4 Bernina: a per-segment map exists, and is deliberately not authored

OSM tags 216 of the 220 `ref=950` ways. Walked as a shortest path (not a greedy
walk — same lesson as ensen#12), St. Moritz → Tirano yields **69 limit runs,
25–65 km/h, over 60.662 km** against the official 60.69 (**0.05%**). Values cap
at exactly **65**, independently agreeing with the wiki ceiling. Its 30 km/h run
at official 47.39–48.25 km lands on the Le Prese street-running that pass 1 could
only guess at ("~47.9–48.5"), and the footage shows the train taking it at
21–28 km/h.

Not authored, for two reasons. **Provenance:** changeset 88210266 (user `mice`,
2020-07-19) cites `source = two YouTube cab rides` — lineside boards read off
video. Legitimate observation, unattributed per value, no better graded than the
ceiling it would replace. **Position:** §5.3. Both are recorded in the Route's
`limitsCoverage`.

The interesting corollary: that mapper's method is available to us. We hold 4K/60
footage of the whole line, and OSM hands us 69 chainages saying where to look.
Confirming boards in our own frames and citing frame timestamps would make it
primary observational evidence, at the same standard that pinned the departure
times. Two spot checks did not resolve a board — lower-valley conditions are good
(snow-free, sunlit at 982 m) but the high sections are deep snow at 2251 m.
Unproven, worth a targeted pass.

## 5.5 What changed in the packages

- **campolide-alverca** — now fully covered to Alverca: 60 (0–0.8), 70
  (0.8–2.5), 90 band ceiling (2.5–7.2), 160 vias lentas (7.2–24.4).
- **alcantara-castanheira** — 90 ceiling (0–1.4), 60 (1.4–2.2), 70 (2.2–3.9),
  90 ceiling (3.9–8.6), **160 vias lentas (8.6–25.8, previously unscored)**.
  Alverca–Castanheira (25.8–38.0) stays unscored: north of the quadruple
  corridor the TVM values genuinely vary (140 dominant, 120 pockets, a 220
  stretch near Vila Franca) and inter-station sampling cannot place the steps.
- **st-moritz-tirano** — unchanged at 65; `limitsCoverage` now records the OSM
  profile, its provenance, and the telemetry blocker.

Where the TVM steps mid-leg, the DR band ceiling is retained rather than picking
one value — ADR-0009's coverage-gap rule applied to *granularity*, not just
presence. The method is inter-station sampling against the meta.json station
table, so every boundary is a station and no interpolated chainage is invented.

### Open actions (highest value first)

1. **Bernina telemetry rebuild — already tracked as ensen#10** (open,
   `ready-for-agent`). Blocks the per-km limits map and distorts
   position/scoring in the galleries today. Pass 2 adds one thing to it: the
   Val da Pila window in §5.3, where the *source* overlay contradicts itself
   rather than our OCR failing — the inverse of ensen#10's two instances, and a
   case its repair strategy does not yet cover.
2. **Read the Bernina speed boards from our own frames** at the 69 OSM
   chainages → upgrades route 3 from secondary to frame-cited primary. Do it
   after (1), since it needs trustworthy positions.
3. **Ōito telemetry**: reconcile the ×1.148 rescale with the sourced 85 km/h
   ceiling before enabling speed scoring. *(carried from pass 1)*
4. **Re-check RINF** — still HTTP 500 on 2026-08-02; endpoint has moved to
   `rinf.data.era.europa.eu`. Would give per-PK PT values and retire the
   inter-station granularity compromise in §5.5.
5. ~~eViriato access request~~ / ~~netzzugang@rhb.ch~~ — both gates are for
   railway undertakings. Not pursued. Superseded by §5.1 and §5.4.
6. Future ingests: scan the first/last 60 s of footage for platform clocks and
   departure displays before any timetable archaeology — it pinned 2 of 4 routes
   here. **And check OSM `maxspeed` early**: it carried usable per-segment data
   on both networks looked at, and `source:maxspeed` tells you whether to trust
   it.

---

# Pass 3 — 2026-12-28: short limits on the network

A limit shorter than 300 m between two higher ones looks like a mistake. All of them on
the 246 paths were looked at: 155 places, each way counted by itself. Every one that is scored has a source that the
map names (`source:maxspeed`). None was corrected.

| Cause | Places | Source on the map | In the game |
|---|---|---|---|
| Crossover from one track to the other, no limit on the map | 48 | none | 30 km/h, assumed, not scored |
| The same, next to a posted limit | 6 | TVM 5, sign 1 | the posted part is scored |
| Switches of a station or junction | 39 | TVM 29, sign 6, Street View 4 | scored |
| Level crossing or footpath over the track | 34 | TVM 28, sign 6 | scored |
| Bridge | 8 | TVM 4, sign 4 | scored |
| Nothing to be seen on the map | 20 | TVM 10, sign 10 | scored |

The rule: a limit with a source stays, however short, and the Player is told of it in
time. One without a source is assumed and not scored. A wrong one needs a source against
it, in `network/limit-corrections.yaml`.

- **45 km/h for 113 m after Roma-Areeiro** (way 1208773899) is real. The northern of
  four tracks joins the main one there, over switches. The film of
  Alcântara-Terra – Castanheira shows it: the Driver holds 43 to 46 km/h from 400 m past
  the Roma-Areeiro stop, and gains speed from 1,200 m on. The 45 lies from 938 to 1,052 m,
  and the train is 107 m long, so this is where its tail is past. That Route's own `limits` still
  have IP's 90 there, as the most its line allows.
- **60 km/h for 25 m on the Cascais line** (ways 1172187233 and 1172187234) is the level
  crossing at São João do Estoril.
- 44 of the 48 crossovers are on the map's own routes for CP's trains. The others are at
  Alfarelos and Porto-Campanhã, where a train has to change sides. Some of CP's times ask
  for more than 30 over them (`pnpm drive:all` lists the legs), so the real limits are higher there.
- NOT SURE: five places between Belver and Vila Velha de Ródão (60, 60, 60, 60 and 30
  km/h) were read off signs on one day, 2021-05-15, and the map shows no cause. IP's
  network statement for 2027 has works on that line with limits of 30 km/h over 150 m, so a
  temporary limit could have been read as a lasting one.
