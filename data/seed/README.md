# Seed catalog (public sample)

The priced catalog that the engine values from:

| File                   | Content                                                                                                                                                                           |
| ---------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `catalog_versions.csv` | 35 versions (engine + gearbox) of 15 models sold in Morocco, by generation.                                                                                                       |
| `new_prices.csv`       | Moroccan **public new prices** (MAD) per version and model year: the engine's `base`. Only 6 are filled, from brand sites whose terms allow reuse. The other rows are left empty. |

A version with no filled price cannot be valued yet (the API returns `422 NO_NEW_PRICE`).

## Using your own prices

Put your own `catalog_versions.csv` and `new_prices.csv` in **`data/seed-local/`** (gitignored). When that folder
exists, `pnpm seed:check` and `pnpm seed:import` use it instead of this sample. Only use prices you have the right
to use: brand price lists that allow reuse, a licence, or your own records.

## Rules

- `price_mad`: integer MAD, no spaces (e.g. `142900`). Always fill `source`, `source_url` and `checked_at` (`YYYY-MM-DD`).
- One price per version and model year: the **cheapest trim** of that engine + gearbox, at the original price (not a
  temporary promotion), excluding registration fees and metallic paint.
- Leave a missing year empty. The API then uses the nearest year and marks the estimate as less certain.

```bash
pnpm seed:check
pnpm seed:import   # needs DATABASE_URL
```
