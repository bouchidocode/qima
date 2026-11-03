# Market volume data

| File                           | What                                                                                            | Source                                           | Limits                                                                                                                                                                                                                                             |
| ------------------------------ | ----------------------------------------------------------------------------------------------- | ------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `registrations-2026-01-09.csv` | Top 50 passenger-car **new** registrations, Jan–Sep 2026 (147,814 cars in total, top 50 listed) | Autonews, citing AIVAM figures (URL in each row) | **Proxy only**: new-car flow of one year, not the registered parc nor used-car transactions. Old models (Logan I, 206, Clio II…) are absent by construction. Grand i10 sedan and i10 are summed under the reference model `hyundai/i10-grand-i10`. |

Expected later (see `docs/research/coverage-findings.md`):

- `registry.csv` — registered cars by make, model, energy, fiscal hp and first-registration year (the real coverage denominator). Columns: `make_slug,model_slug,energy,cv_fiscaux,first_registration_year,count,source`.
- `used-activity.csv` — used-market activity per model (partner transactions, listings). Until it exists, every model gets activity weight 1.
