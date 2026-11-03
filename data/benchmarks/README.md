# Independent benchmarks

Values from outside Qima, used by `pnpm backtest` to check Qima against an independent reference. Each CSV here is read automatically:

```csv
source,kind,version_key,year,mileage_km,price_mad,observed_on
```

- `kind`: `insurer_total_loss` (valeur vénale paid on a total loss), `auction` (hammer price), `argus` (a published cote, e.g. Argus Maroc), `leasing_residual`.
- `version_key` must exist in `data/seed/catalog_versions.csv`.
- Only add data you have the right to use (partnership, licence, or your own records). No personal data.

Real benchmark files are not committed (see `.gitignore`); only this README is.
