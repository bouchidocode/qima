# Coverage findings — what share of cars traded in Morocco can Qima value, and how do we prove it?

Checked 2026-11-03. Every number below comes from a command in this repo or from the cited source. **Assumptions are marked ⚠️.**

## Answer today

| Question | Today | Command |
| --- | --- | --- |
| Share of registered cars valuable within ±12 % | **Unmeasurable**: no registry by make/model exists in the open, and no real transaction has been backtested yet | `pnpm backtest` |
| Acceptance verdict | **INSUFFICIENT_DATA** (0 / 200 real transactions) | `pnpm backtest` |
| Share of 2026 new-car flow (top 50, Jan–Sep) whose model has a priced version | **53.4 %** ⚠️ proxy, not the parc | `pnpm priority` |
| Same, after pricing the 20 models on the priority list | **89.4 %** ⚠️ same proxy | `pnpm priority` |
| Error of the new-price model on a model it has never seen | **8.6 % MAPE**, 6.8 % median (leave-one-model-out, 15 models) | `pnpm hedonic` |
| Price rows whose carte-grise key identifies exactly one catalog version | **47.6 %**, and **67.2 %** with the gearbox asked in the form | `pnpm version-key` |

## 1. Coverage denominator: sources

No source publishes registered cars by make, model, energy, fiscal hp and year. The data exists in the national registration file, so it has to be requested.

| Source | What exists | Access | Terms | Make / model / energy / CV / year |
| --- | --- | --- | --- | --- |
| **NARSA on data.gov.ma** | "Statistiques des immatriculations et permis de conduire délivrés" 2021, 2022, 2023 (XLSX): fleet at 31 Dec by category (2012, 2019–2023); registrations by category, by registration centre (~80) and by origin (new made in Morocco / new imported / used from abroad / auction). No 2024–2025 file. | Open download | Dataset pages list **ODbL** (commercial use allowed, attribution + share-alike on derived databases) ⚠️ portal-wide licence to confirm | No / no / no / no / no |
| NARSA website | Accident studies 2020–2025 only | Open | "© 2026", no licence | No |
| Ministry of Transport and Logistics | Source of NARSA's figures; holds the registration file | **Formal request** (Law 31-13, chafafiya.ma) | — | All fields exist in the file |
| HCP "Le Maroc en chiffres 2025" | Fleet 31 Dec 2024: 4,747,215 total, 3,112,040 passenger cars (press-cited, PDF not opened) ⚠️ | Open | Not checked | Category only |
| **AIVAM** | Annual totals 2007–2020 on its site; monthly press releases by brand and top models (2025: 235,372 units); data platform behind login | Membership / written licence | Reuse beyond private use needs written authorisation (aivam.ma/fr/mentions-legales) | New cars only: make yes, model partial |
| ADII (customs) | Yearly cleared cars (2024: 151,755 passenger cars; 2025: 17,547 used cars cleared, press) | Formal request | Not verified | No |
| Used-car transfers | 2024: 775,121 mutations, 537,299 passenger cars (FNH, no official source named) ⚠️ | Underlying data at NARSA | — | Category only |
| Insurers (ACAPS / FMSAR) | No public market-value grid; car damage settled by expert valuation | B2B partnership | — | No |

Open figures usable now (NARSA 2023 file, ODbL): fleet 4,518,116 vehicles at end 2023 (≈ 2.97 M passenger cars ⚠️ non-integer cells, look estimated); 135,990 passenger-car registrations in 2023, of which 13,046 used cars from abroad.

**Path to the real denominator.**
1. Access-to-information request (Law 31-13, chafafiya.ma) to NARSA for an anonymised aggregate of fleet, registrations and **mutations** (the used transactions) by make × model/type × energy × fiscal hp × first-registration year × region, with a reuse licence (ODbL or Licence Ouverte).
2. In parallel, ask Opendata@add.gov.ma to publish it on data.gov.ma.
3. If refused or slow: B2B licence with NARSA, and AIVAM for new sales by version.

When obtained, save it as `data/market/registry.csv` (`make_slug,model_slug,energy,cv_fiscaux,first_registration_year,count,source`): `pnpm backtest` then computes the coverage metric.

## 2. Vehicle identity: the carte grise key

Fields on the Moroccan carte grise (arrêté n° 2711-10 of 29 Sept. 2010, art. 3, amended by 2132-17; read on a secondary reproduction ⚠️, official BO PDF not checked):

- **Recto**: registration number, *première date de mise en circulation*, *mise en circulation au Maroc* (a separate date, which flags imports), date of transfer, usage, and the owner's name and address (personal data: never stored).
- **Verso**: *marque, type, genre, modèle*, *type carburant*, *numéro du châssis* (VIN), number of cylinders, *puissance fiscale*, seats, weights.
- **Not on the card**: gearbox, engine size (cc), colour, trim. ⚠️ Whether *modèle* is a commercial name or a year must be checked on real cards (3–5 samples, personal fields masked).

**Key** (`scripts/src/version-key.ts`): `make | model | energy | CV fiscaux | first-registration year`. The importer can also use *mise en circulation au Maroc* vs first registration to set `origin`.

**Match rate on our 189 (version, year) price rows** (`pnpm version-key`):

| Scenario | Resolves to its own version alone |
| --- | --- |
| Card without CV | 47.6 % |
| Card with CV (the catalog knows CV for only **7 / 35** versions) | 47.6 % |
| Card with CV + gearbox asked in the form | **67.2 %** |

Causes of the remaining ambiguity, with fixes:
1. **CV fiscaux missing in the catalog** (28 versions). Fill it; it separates Duster 85 / 110, Logan II / III in 2021–22, Accent 1.5 / 1.6, Golf 1.6 / 2.0 TDI.
2. **The gearbox is not on the card.** Keep asking it in the form (manual vs DSG/CVT/EAT).
3. **Body variant not in the key** (Sandero vs Stepway). Check whether the card's *type* field carries it; otherwise ask it.
4. **Generation overlap years** (Clio IV/V 2020–21, 208 I/II 2019–20). CV usually differs; otherwise ask the generation.

All 731 reference models can be keyed at model level (make | model | energy | year), but without a version they cannot be valued.

## 3. New-price gap: hedonic model

`pnpm hedonic` (`scripts/src/hedonic.ts`): ridge regression of log(new price) on brand tier, size class, body, fuel, gearbox, log(power), engine displacement and year, fitted on our 189 prices (35 versions, 15 models). It is validated by **leave-one-model-out** CV: each model is predicted without any of its own prices, which is exactly the case of a model we have never priced.

| λ | 0.1 | 0.3 | 1 | **3** | 10 | 30 |
| --- | --- | --- | --- | --- | --- | --- |
| MAPE | 9.6 % | 9.4 % | 9.0 % | **8.6 %** | 8.8 % | 10.0 % |

Median APE 6.8 % at λ = 3. Worst models: BYD Seal U 22.7 % (single price, only PHEV), Renault Kangoo 18.7 % (only van/LCV), Peugeot 2008 17.3 % (single hybrid price), VW Golf 12.5 %. Best: Peugeot 301 2.6 %, Sandero 4.3 %, Logan 5.0 %. Effects (≈ % on price): SUV body +14 %, size C vs B +12 %, mainstream vs budget +19 %, manual −7 %, year ≈ +2 %/year.

⚠️ Limits:
- λ was chosen on the same CV, so the error is slightly optimistic.
- Power is parsed from version names, and 9 versions don't state it.
- 2026 official prices are mixed with archive prices.
- The model has **only seen** budget/mainstream brands, size classes B and C, and diesel/petrol/hybrid/PHEV. It has never seen premium/luxury, size A, D, E, F or S, electric, or mpv/estate/coupe/pickup bodies. **Predictions there are extrapolations with unknown error. Do not use them without at least one real price in that cell.**

**Prices that would most reduce the error** (from `pnpm priority`, "hedonic gaps" column): one or two real prices per unseen cell among high-volume models:
- **tier premium**: Audi Q3, Cupra Formentor;
- **size A**: Hyundai i10 / Grand i10, Kia Picanto;
- **size D**: Skoda Kodiaq, Jetour T2;
- **size E**: VW Touareg;
- **body mpv**: Dacia Jogger;
- **fuel electric**: Opel Corsa-e.

Then more prices for the weakest existing cells: PHEV (Seal U) and LCV (Kangoo, Berlingo).

## 4. Priority list

`pnpm priority` ranks models without a price by **volume × used-market activity**.

⚠️ Volume is a proxy: 2026 Jan–Sep new registrations, top 50 (`data/market/registrations-2026-01-09.csv`, Autonews citing AIVAM). It covers new-car flow, not the parc, so old models (Logan I, 206, Clio II…) are absent. Used-market activity weight = 1 for every model until partner/listing data exists. Replace both inputs when the registry and partner files arrive; the code does not change.

| # | Model | Units | Cumulative coverage | Ask | Hedonic gap |
| --- | --- | --- | --- | --- | --- |
| 1 | Renault Kardian | 8,118 | 60.4 % | Renault Maroc | — |
| 2 | VW Tiguan | 4,418 | 64.2 % | CAC | — |
| 3 | Opel Corsa | 4,033 | 67.7 % | SMAA | fuel electric |
| 4 | Kia Sportage | 2,465 | 69.9 % | Bamotors | — |
| 5 | VW T-Roc | 2,288 | 71.8 % | CAC | — |
| 6 | Dacia Jogger | 2,179 | 73.7 % | Renault Maroc | body mpv |
| 7 | Hyundai i10 / Grand i10 | 1,833 | 75.3 % | Global Engines | size A |
| 8 | Audi Q3 | 1,815 | 76.9 % | CAC | tier premium |
| 9 | Hyundai i20 | 1,578 | 78.3 % | Global Engines | — |
| 10 | VW Touareg | 1,571 | 79.6 % | CAC | size E |
| 11 | Skoda Kodiaq | 1,487 | 80.9 % | CAC | size D |
| 12 | Kia Picanto | 1,393 | 82.1 % | Bamotors | size A |
| 13 | Seat Ateca | 1,382 | 83.3 % | CAC | — |
| 14 | Seat Ibiza | 1,138 | 84.3 % | CAC | — |
| 15 | Jetour T2 | 1,057 | 85.2 % | importer unknown | size D |
| 16 | MG3 | 1,041 | 86.1 % | Jameel Motors | — |
| 17 | Toyota Yaris Cross | 973 | 87.0 % | Toyota du Maroc | — |
| 18 | Hyundai Creta | 940 | 87.8 % | Global Engines | — |
| 19 | Cupra Formentor | 931 | 88.6 % | CAC | tier premium |
| 20 | Toyota Corolla Cross | 931 | 89.4 % | Toyota du Maroc | — |

8 of the 20 are imported by **CAC**: one licence covers 15,030 of the 115,468 proxy units (17,451 counting every unpriced CAC model in the top 50).

## 5. Proof: the acceptance test (wired into `pnpm backtest`)

Criteria fixed before any real data (`scripts/src/acceptance.ts`, `ACCEPTANCE`):

| Check | Rule |
| --- | --- |
| Enough evidence | ≥ **200** real transaction-level prices (partner dealer sales converted with the margins, "sold at X" answers); a segment is judged with ≥ 30 |
| Accuracy | **MAPE < 12 %** for v2 on transactions, overall and per judged segment (SPEC §5) |
| Calibrated range | the private-sale range contains **75–85 %** of real sales (target 80 %, as for a P10–P90 band) |
| Out-of-time | `pnpm backtest --cutoff YYYY-MM-DD`: comps only before the cutoff, tests on/after it |
| Independent benchmark | `data/benchmarks/*.csv` (insurer total-loss values, auction results, Argus Maroc): MAPE and signed bias per source |
| Rule-of-thumb baseline | the "Remark Auto" TikTok formula (`scripts/src/baselines.ts`: −5 % year 1, −2.5 %/year after, −0.2 MAD/km) is scored on the same points; `pnpm backtest` warns if Qima v2 does not beat it |
| Coverage | **% of registered cars valuable within ±12 %** = registered cars whose model is priced and whose segment passes, ÷ all registered cars (`data/market/registry.csv`) |

Current output: **INSUFFICIENT_DATA**, coverage unavailable, no benchmark.

⚠️ Age curve (2026-11-08): for a Seat Leon 2015, 139 000 km, 270 000 MAD new, coefficients v2.1 gave ~110 000 MAD (age −63 %), while the Remark formula gives 161 200 and the market in the video asks 150–185k. **v2.2-assumptions** roughly halves the annual rates, and Qima now gives ~162 000 (range 140–185k). This is still an assumption based on one model's asking prices, not a calibration. `pnpm calibrate` and the baseline comparison settle it once transactions exist.

⚠️ Thresholds 200 / 30 / 75–85 % are our choice. ⚠️ Today's range is fair × (1 ± spread(confidence)), a rule and not a fitted quantile: the coverage check will tell whether it is too narrow or too wide.

## Next actions (owner: you)

1. File the **Law 31-13 request to NARSA** (registry + mutations by make/model/energy/CV/year).
2. Send the **CAC** and **Renault Maroc** licence requests (`docs/partners/demandes-licence.md`): they cover 10 of the top 20.
3. Get **real transactions**: first partner dealer export (`pnpm listings:import --dry-run`) and the "sold at X" form.
4. Obtain **one benchmark** (an insurer's total-loss values or auction results) under a written agreement.
5. Fill **CV fiscaux** for the 28 catalog versions without it.
6. Check 3–5 real cartes grises (masked) to confirm *type* / *modèle* wording.
