# Reference catalog (makes, models, generations)

Every make and model a user may own in Morocco, **with or without a price**. It complements `data/seed/` (versions + new prices), which is what the engine can actually value.

| File              | Rows | Content                                                                                                           |
| ----------------- | ---- | ----------------------------------------------------------------------------------------------------------------- |
| `makes.csv`       | 81   | country, tier (`budget` · `mainstream` · `premium` · `luxury`), `ma_status` (`current` · `left` · `not_official`) |
| `models.csv`      | 731  | body, size class (A–F, S), global production years, fuels, `ma_new` (`yes` · `no` · `unverified`)                 |
| `generations.csv` | 182  | generations of the ~50 most common used models, with chassis codes                                                |

## Provenance

- Written by hand from general knowledge (model names, body types, production years) in the `qima-starter` package (2026-11-03). Not copied from any website or database.
- Added on import: Renault Kardian, Nissan Magnite, Soueast S05 (top-50 sellers in 2026 missing from the starter).

## Known limits

- `year_start` / `year_end` are **global** and approximate, not Moroccan launch dates.
- `ma_new = yes` was inferred, not checked model by model; `unverified` must be checked before being shown as "sold new".
- No versions and no prices: a model here without a version in `data/seed/` shows "pas encore disponible" in the form.

## How it merges with `data/seed/` (`pnpm seed:import`)

- Vocabulary is mapped to Qima's: `city`/`hatch` → `hatchback`, `wagon` → `estate`, `essence` → `petrol`, `hybride` → `hybrid`, `electrique` → `electric`, `erev` → `phev`; tier `luxury` → `premium` for the engine (kept as is in `makes.reference_tier`).
- For models that have priced versions, **the priced catalog's generations win** (Moroccan years). A reference generation is only added if it does not overlap them (e.g. Logan I, Golf I–VI).
- Aliases: `dacia/sandero-stepway` is folded into `dacia/sandero` (Stepway versions live there); `byd/seal-u-dm-i-sealion-6` is `byd/seal-u`.
