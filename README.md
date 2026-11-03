# Qima — used-car valuation for Morocco

Spec: [docs/SPEC.md](docs/SPEC.md) · Rules: [CLAUDE.md](CLAUDE.md) · Coverage & proof: [docs/research/coverage-findings.md](docs/research/coverage-findings.md)

## Layout

| Path                      | What                                                                                                                                       |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `packages/engine`         | Pure TS valuation engine (v1 rules). Coefficients in `src/coefficients/v1.ts` (assumptions, versioned). Golden cases in `src/__golden__/`. |
| `packages/shared`         | zod schemas (input/output/seed rows), enums, fr/ar i18n.                                                                                   |
| `packages/db`             | Drizzle Postgres schema + migrations (`drizzle/`).                                                                                         |
| `data/seed`               | Catalog + new-price CSV templates (top 10 models).                                                                                         |
| `scripts`                 | Seed validator (later: import, backtest, calibrate).                                                                                       |
| `apps/web`, `apps/mobile` | Placeholders until Phase 1 / Phase 3.                                                                                                      |

## Commands

```bash
pnpm install
docker compose up -d                       # local Postgres (needed by db integration tests and the app)
cp apps/web/.env.example apps/web/.env.local   # then set ADMIN_PASSWORD
pnpm --filter @qima/db db:migrate          # needs DATABASE_URL
pnpm seed:import                           # catalog + filled prices + default coefficients (needs DATABASE_URL)
pnpm --filter @qima/web dev                # http://localhost:3000/fr
pnpm lint && pnpm test
pnpm seed:check                            # validate data/seed CSVs
pnpm listings:import <file.csv> --source <slug> [--dry-run]   # partner exports, listings (data/listings/README.md)
pnpm backtest                              # MAPE rules vs v2, per model → reports/
pnpm calibrate [--publish]                 # fit depreciation per segment from market data
pnpm backtest [--cutoff YYYY-MM-DD]        # + acceptance test, coverage, benchmarks
pnpm hedonic                               # new-price model, leave-one-model-out error
pnpm priority                              # which unpriced models to license/price first
pnpm version-key                           # carte grise key → catalog version match rate
pnpm catalog:coverage                      # priced vs known models
```

- Admin: `/fr/admin/coefficients`, HTTP basic auth, user `admin`, password `ADMIN_PASSWORD`. Saving creates a new coefficients version and activates it; older versions can be re-activated.
- A version with no row in `new_prices` cannot be valued yet (API returns `422 NO_NEW_PRICE`).
- `packages/db` integration tests use `TEST_DATABASE_URL` (default `postgres://qima:qima@localhost:5432/qima_test`; create that database once).

## Valuation engine

- **v1 rules** (no data needed) and **v2 comps**: listings and "I sold it at X" answers of the same generation, fuel and gearbox (year ±1, km ±30 %) are normalized to the subject's age and km, listings discounted 8 % to transaction level, and blended with the rules (`w = min(1, n / 20)`). All parameters live in the versioned coefficients (`comps.*`).
- Without market data, v2 gives exactly the v1 result (golden cases unchanged).
