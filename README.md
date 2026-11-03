# Qima — used-car valuation for Morocco

Spec: [docs/SPEC.md](docs/SPEC.md) · Rules: [CLAUDE.md](CLAUDE.md)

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
pnpm lint          # ESLint + tsc in every package
pnpm test          # Vitest in every package
pnpm seed:check    # validate data/seed CSVs
docker compose up -d && pnpm --filter @qima/db db:migrate   # local Postgres (needs DATABASE_URL, see .env.example)
```
