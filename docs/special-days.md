# Special days and holidays

Approved 7 December 2026. Engine rule: [fairness.md §3.1](fairness.md).

## What it is
A list, per vessel, of days that weigh more than an ordinary day, so the rota stays fair for whoever stands Christmas. The captain manages it in **Settings** (next to Charters and Leave). **Christmas Day (25 Dec) and New Year's Eve (31 Dec)** are there from the start and can be removed. The captain can add any day: a name, a date, "repeats every year" or this date only, and a weight.

## Weight
`1.0` is a normal weekday watch, `1.5` (default) is half as heavy again, up to `3.0`. It is added on top of the day-type weight (weekend 1.3, Friday 1.5), so a special Saturday counts `1.3 + 0.5`. If two entries cover one date the heavier applies once.

## Data
Table `special_days` (client-RW, vessel-scoped like `charter_periods`): `name`, `month`, `day`, `year` (null = every year), `weight` (`> 1`, `<= 3`). Unique per vessel on (month, day, year). Presets are inserted once, for new vessels by `handle_new_user` and for existing vessels by the migration; removing one removes it for good (nothing reseeds). `29 Feb` entries only match in leap years.

## Behaviour
- Generation, manual override, history import, restore and the horizon suggestion all read the list through `loadRotaInputs` and replay with it, so every score uses the same weights.
- **Editing the list does not change the rota already generated.** It re-prices fairness the next time scores are computed (a regenerate or a manual change). The Settings card says so.
- Calendar and print: special days are marked on the calendar and shaded like weekends in the printout.
- Existing vessels get the two presets, so their historical Christmas/NYE watches weigh slightly more at the next scoring. Deliberate; removable per vessel.

## Measured effect
Over a 120-scenario sweep (3–7 crew, 1–2 lanes, 8 and 13 weeks, weights 1.5/2/3, per-day and weekend-block structures) pricing special days in made the burden spread narrower in 88 cases, marginally wider in 9 (all tiny spreads, mostly the weekend-block structure) and level in 23; mean spread fell from 0.0208 to 0.0133. The engine is greedy, so this is a measured tendency, not a per-rota guarantee.

## Safety
No new write path to schedule or fairness tables. RLS scopes the table to the captain's vessel. The engine change is additive and gated: byte-identical output with no special days (golden fingerprint of 90 generated rotas, before = after), full engine test suite, determinism tests.
