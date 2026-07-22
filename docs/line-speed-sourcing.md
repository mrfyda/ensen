# Line-speed & departure-time sourcing — research pass 2026-07-22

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
- Cross-check: OCR telemetry max 70 km/h vs sourced 65 — the overlay itself
  disclaims accuracy ("speed data is GPS-based and can be very inaccurate", video
  description) and our speed is a ±12 s slope of 100 m-resolution distance;
  consistent with a true 65 ceiling.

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

| Route | Limits map | Departure time |
|---|---|---|
| Campolide → Alverca | **Partial** — Cintura 90 (DR 2026 band ceiling); Norte unscored pending TVM/RINF | **Synthetic** (~05:35, empty-stock move; no public path) |
| Alcântara-Terra → Castanheira | **Partial** — ramal+Cintura 90 (band ceiling); Norte unscored | **Yes — 19:26**, CP 16454 (in-frame Oriente PIDS 19:49 + CP GTFS) |
| St. Moritz → Tirano | **Partial** — line-wide 65 (secondary, med-high); per-km needs gated RhB RADN | **Yes — 08:48** slot (in-frame departure display + Fahrplanfelder 950/2024, R 4609); ran ahead of schedule |
| Minami-Ōtari → Itoigawa | **Yes** — 65/85/65 per section (JR West data book, primary) | **Yes — 12:07** (archived 2021-diagram timetable + Azusa-connection frame), high conf. |

### Open actions (highest value first)

1. **eViriato access request** (IP) → real TVM per-PK limits for both PT routes.
2. **netzzugang@rhb.ch** → RhB Network Statement / Streckentabelle for per-km
   Bernina limits (would upgrade route 3 to "yes").
3. **Re-check RINF** when the ERA endpoint returns — free per-section speeds for PT.
4. **Ōito telemetry**: reconcile the ×1.148 rescale with the sourced 85 km/h
   ceiling before enabling speed scoring.
5. Future ingests: scan the first/last 60 s of footage for platform clocks and
   departure displays before any timetable archaeology — it pinned 2 of 4 routes
   here.
