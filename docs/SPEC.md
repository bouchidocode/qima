# Qima (working name) — Used-car valuation for Morocco
Web + Android + iOS. Spec v0.1 — 2026-11-03

## 1. Product in one sentence
The user enters a used car's details (make, model, version, year, mileage, condition…) and gets a **price range in MAD**: private-sale price, dealer trade-in price, and a confidence score, with an explanation of what raised or lowered the price.

## 2. Market findings (research, Nov 2026)
**Existing competitors (all weak on transparency):**
- **Wandaloo – "Cote de l'occasion"**: free. Asks only make, model, mileage and year — **no version/trim, no condition, no city**. Says the estimate is "indicative" and gives no methodology.
- **Moteur.ma – "Cote Moteur" / "Estimation & Cote"**: owned by Frontier Digital Ventures; ~21k used-car listings (March 2026). Also runs "Bi3 LiA", a paid service: inspection plus listing management.
- **Argus Maroc (ARGUSED / lacoteargus.ma)**: built with AIVAM (the car importers' association), mostly B2B for dealers (PlanetVO). Weak with the general public.
- **Avito.ma**: biggest marketplace, so it holds the most price data. No strong public valuation tool, and it protects its data with anti-bot measures.

**What makes Morocco different (and why EU depreciation curves don't work):**
- Depreciation is **much lower than in Europe**, especially for cars under 100k MAD, because demand there is high (Argus Maroc).
- About **75% of listed used cars are under 100k MAD**. Diesel dominates. The most popular brands are Renault, Peugeot and VW, and the most listed models include Golf, Logan and Kangoo (Avito studies).
- **The registration city affects price**: Rabat-registered cars sell more easily (La Vie Éco).
- **Customs-cleared imported cars ("dédouanée") lose value more slowly** than cars first registered in Morocco (FNH). Used-car imports are limited by age (generally ≤5 years), which keeps supply tight.
- **Asking prices are above real sale prices.** Listing prices can be 5–15% above the Argus value, so listings must be discounted to estimate transaction prices.

**Our angle:** the only tool that asks for **version + condition + origin + city + number of owners**, shows a **range + confidence**, and **explains every factor in MAD**. It works in Arabic and French and has a carte grise scan to prefill the form.

## 3. Inputs (form)
Step 1 – Identification: make → model → year of first registration → version/engine (fuel, gearbox, fiscal HP (CV), body). Later: OCR of the carte grise photo to prefill.
Step 2 – History: mileage, origin (`maroc` | `dedouanee` | `ww_importee`), first owner? (première main), number of owners, city of registration, service book (carnet d'entretien) yes/no.
Step 3 – Condition: body/paint (4 levels), mechanical (4 levels), accident history (none / minor / major), tyres, key options (auto AC, GPS, leather, camera, sunroof), colour.

## 4. Outputs
```
{
  privateSale: { low, fair, high },   // between private individuals
  tradeIn:     { low, fair, high },   // what a dealer would pay
  dealerRetail:{ fair },              // what a dealer would ask
  confidence: 0..1,                   // depends on comps count + data freshness
  factors: [{ key, labelFr, labelAr, impactPct, impactMAD }],
  compsUsed: number,
  engineVersion: string
}
```
Always show this disclaimer: "estimation indicative, pas une expertise".

## 5. Valuation engine — 3 stages
**v1 – Rule-based (MVP, no data needed):**
```
base      = newPriceMA(version, yearOfRegistration)       // Moroccan public price at the time
age       = depreciationCurve(segment, brandTier, ageYears) // configurable, Morocco-tuned (lower than EU)
km        = mileageAdj(actualKm - expectedKm(ageYears, fuel)) // expected ~15k/yr petrol, ~20-25k/yr diesel
condition = Π(bodyAdj, mechAdj, accidentAdj, tyresAdj)
market    = Π(originAdj, ownersAdj, cityAdj, gearboxAdj, colourAdj, optionsAdj)
fair      = base × age × km × condition × market
range     = fair × (1 ± spread(confidence))
tradeIn   = fair × (1 - dealerMargin(segment))
```
⚠️ Every coefficient is a **starting assumption**. Keep them in a versioned config table (`coefficients`), never hard-coded, and calibrate them in v2.

**v2 – Market comparables:**
- Collect listings → normalize them to `version_id` → for a query, find the K nearest comps (same model/generation, year ±1, km ±30%, same fuel/gearbox).
- Use the median comp price × (1 − listingToTransactionDiscount, start ~8%, calibrate it).
- Blend with v1: `w = min(1, comps/20)`, `fair = w·comps + (1−w)·rules`.
- Use comps to auto-calibrate v1 coefficients (e.g. a fitted depreciation curve per segment).

**v3 – ML:**
- Gradient boosting (CatBoost or LightGBM) with quantile loss (P10/P50/P90) → the range comes directly from the model.
- Features: everything in §3 + listing age + season + regional supply.
- SHAP values → the `factors` list.
- Python FastAPI service in `services/ml`. The TS engine calls it when available and falls back to v2/v1 otherwise.

**Quality bar:** backtest script on held-out data, reporting MAPE per model. Don't call anything "launch-ready" until the top 30 models have MAPE < 12%.

## 6. Data sources (the real moat — and the main risk)
1. **New-price catalog (MAD)**: top ~40 models sold in Morocco, with versions and price history. Start with a hand-made CSV in `data/seed/`, using brand sites and public price lists.
2. **User-reported transactions**: after each valuation, ask "Did you sell / buy? At what price?" These are real transaction prices, the most valuable data.
3. **Partner feeds**: dealers, leasing companies, insurers, auction houses → B2B partnership (they get the API in exchange).
4. **Public listings**: ⚠️ check each site's terms of use and robots.txt first. Marketplaces like Avito actively block bots, and database-extraction rights apply. Prefer a partnership/data licence. **Never store personal data** (names, phones). Morocco's Law 09-08 (CNDP) applies to any personal data we collect from our own users too.
Design ingestion as pluggable `sources/*` adapters with a common `ListingRecord` schema plus a manual CSV import, so the data source can change without touching the engine.

## 7. Tech stack (monorepo)
```
qima/
  apps/web       Next.js (App Router, TS) — SEO pages + form + API routes (/api/v1/*)
  apps/mobile    Expo (React Native, Expo Router) — Android + iOS
  packages/engine   pure TS valuation engine (no I/O), Vitest, used by web API (and offline on mobile later)
  packages/shared   zod schemas, types, i18n strings (fr, ar + RTL)
  packages/db       Drizzle ORM schema + migrations (Postgres / Supabase)
  services/ml       (later) Python FastAPI + CatBoost
  data/seed         catalog CSVs
  scripts/          backtest, import CSV, calibrate
```
- Tooling: pnpm workspaces + Turborepo, TypeScript strict, ESLint/Prettier, Vitest, Playwright for web e2e.
- Backend: Supabase (Postgres + Auth + Storage). Use phone/email OTP auth; Apple requires in-app account deletion.
- SEO is the main free growth channel: generate static pages like `/fr/cote/dacia/logan/2018` and `/ar/...` from the catalog plus aggregated stats.

## 8. Database (first draft)
`makes`, `models`, `generations`, `versions` (engine, fuel, gearbox, cv_fiscaux, body, segment)
`new_prices` (version_id, year, price_mad, source)
`listings` (source, external_id, version_id?, year, km, fuel, gearbox, city, origin, price_mad, first_seen, last_seen — **no personal data**)
`transactions` (user-reported: version_id, year, km, price_mad, date, type sale/purchase)
`valuations` (input json, output json, engine_version, created_at, user_id?)
`coefficients` (key, segment?, value, version, active)
`users` (via Supabase auth)

## 9. Roadmap
- **Phase 0 (week 1):** monorepo scaffold, DB schema, seed catalog (top 10 models first), `packages/engine` v1 with unit tests and golden cases.
- **Phase 1 (weeks 2–3):** web form (FR/AR, RTL), result page with range + factors, admin page to edit coefficients, `/api/v1/valuate`.
- **Phase 2 (weeks 4–6):** sources adapters + CSV import, comps (v2), "I sold it at X" feedback, backtest script.
- **Phase 3 (weeks 6–8):** Expo app (same API), history of valuations, share result, PDF report.
- **Phase 4:** ML service, carte grise OCR, B2B API with keys + rate limits.

## 10. Monetization (to validate)
Free basic estimate → paid detailed PDF report (comps, negotiation range, inspection checklist) → B2B API (dealers, banks/credit auto, insurers, leasing) → lead generation ("sell my car" to partner dealers).

## Sources
- Wandaloo cote: https://www.wandaloo.com/occasion/voiture-occasion-maroc-argus.html
- Moteur.ma: https://moteur.ma/fr/a-propos/ · comparison: https://autoactu.ma/2026/03/24/top-sites-acheter-voiture-occasion-maroc-comparatif/
- Argus Maroc: https://www.lavieeco.com/?p=52834 · https://medias24.com/2014/03/19/largus-de-lauto-veut-profiter-de-lessor-du-marche-de-loccasion-au-maroc/
- Avito studies: https://telquel.ma/2016/05/18/voitures-occasion-plus-cote-maroc_1497606 · https://fnh.ma/article/actualite-entreprises/occasion-renault-volkswagen-et-peugeot-les-marques-les-plus-prisees-par-les-marocains-selon-avito
- Imported cars hold value: https://fnh.ma/article/actualite-economique/voitures-d-occasion-les-importations-poursuivent-leur-trend-baissier
- Listing vs Argus gap: https://wafir.ma/fr/guide/acheter-voiture-occasion-maroc-2026-credit-conditions
