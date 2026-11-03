# Listings (market comparables)

Listings feed engine v2 (comparables) and the backtest. Import them with:

```bash
pnpm listings:import data/listings/my-file.csv --source <slug> --dry-run   # check first, stores nothing
pnpm listings:import data/listings/my-file.csv --source <slug> [--price-type trade_in] [--seen-on YYYY-MM-DD]
```

- Partner exports: see [the partner guide (FR)](../../docs/partners/guide-donnees-partenaire.md). Excel CSV with `;` or `,`, French headers (`Marque`, `Kilométrage`, `Prix (DH)`, `Type prix`, `Date vente`…) and French values (`Diesel`, `Manuelle`, `Reprise`, `85 000 DH`, `15/10/2026`) are accepted. Our own format is `TEMPLATE.csv`.
- **Price types**: `asking` (listing price), `dealer_sale` (price a dealer actually sold at), `trade_in` (price a dealer paid). The engine brings each to private-sale level with the coefficients (`comps.listingToTransactionDiscount`, `retailMargin`, `dealerMargin`). Use `--price-type` when the whole file is one type.
- **No personal data.** A file with a column about a person (name, phone, e-mail, CIN, address…), free text, links, or a **plate / VIN** is refused as a whole (Law 09-08).
- Every import with rejected or unmatched rows writes `reports/import-<source>-<date>.csv` to send back to the partner.
- `source` is a stable slug per origin (e.g. `partner-garage-x`, `manual-2026-11`). Re-importing the same `external_id` updates the listing.
- Rows that cannot be matched to a catalog version are stored but not used as comps (the importer prints why: `unknown-model`, `ambiguous`…).
- ⚠️ Collecting listings from a website requires checking its terms of use and robots.txt first, and explicit approval (CLAUDE.md). Prefer partner exports and data licences.

Real files placed here are not committed (see `.gitignore`); only the template and this README are.
