# Listings (market comparables)

Listings feed engine v2 (comparables) and the backtest. Import them with:

```bash
pnpm listings:import data/listings/my-file.csv --source <slug> [--seen-on YYYY-MM-DD]
```

- Use `TEMPLATE.csv`. Values can be in French (`Diesel`, `Manuelle`, `Dédouanée`, `85 000 DH`, `Fès`).
- **No personal data.** A file with a name, phone, e-mail, address, description or URL column is refused as a whole (Law 09-08).
- `source` is a stable slug per origin (e.g. `partner-garage-x`, `manual-2026-11`). Re-importing the same `external_id` updates the listing.
- Rows that cannot be matched to a catalog version are stored but not used as comps (the importer prints why: `unknown-model`, `ambiguous`…).
- ⚠️ Collecting listings from a website requires checking its terms of use and robots.txt first, and explicit approval (CLAUDE.md). Prefer partner exports and data licences.

Real files placed here are not committed (see `.gitignore`); only the template and this README are.
