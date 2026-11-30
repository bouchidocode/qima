# Contributing to Qima

Thanks for helping. This is a small project, so the process is light.

## Set up

Requirements: Node.js ≥ 20, pnpm 10 (`corepack enable`), Docker.

```bash
pnpm install
docker compose up -d                           # local Postgres
cp apps/web/.env.example apps/web/.env.local   # then set ADMIN_PASSWORD
pnpm --filter @qima/db db:migrate
pnpm seed:import
pnpm --filter @qima/web dev                    # http://localhost:3000/fr
```

## Before you open a pull request

```bash
pnpm lint && pnpm test
```

- Engine changes: run `pnpm backtest` too.
- If you change coefficients or engine logic on purpose, regenerate the golden cases and explain the change in the PR. Instructions are in `packages/engine/src/__golden__/reference.py`.
- Keep valuation constants in the coefficients (`packages/engine/src/coefficients/defaults.ts`), never in logic.
- User-facing text goes in `packages/shared/src/i18n/fr.json` **and** `ar.json`, never hard-coded in components.
- Money is stored as integer MAD.
- Validate API input with the zod schemas in `packages/shared`.
- Never add personal data from listings (names, phone numbers, plates) to the repo or the database.
- Do not add a scraper or other data source without first checking that site's terms of use and robots.txt.

## Pull requests

1. Fork the repo and create a branch from `main`.
2. Keep each PR focused on one change, with small commits and clear messages (`feat(engine): …`, `fix(web): …`).
3. Describe what changed and how you tested it. Link the issue if there is one.
4. CI is not set up yet, so make sure `pnpm lint && pnpm test` pass locally.

## Reporting bugs and ideas

Use the issue templates: **Bug report** or **Feature request**. For a wrong valuation, include the inputs (make, model, version, year, mileage, condition) and the price you expected and why.
