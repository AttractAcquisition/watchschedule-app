# December roster corrections

## Calculation

Each filled lane-day contributes its configured watch weight to the person on duty. The same weight is shared equally as expected service among the people available for that lane and block, including a fixed assignee. A person available in two lanes receives a share in each but only one recorded date. Empty lanes carry no burden. Signed balance in points equals actual minus expected. A negative balance increases selection priority. The displayed percentage reflects distance from zero, so it cannot distinguish underwork from overwork on its own.

Before ranking a block, replay the history before the window and the retained suffix. Honour fixed duties, availability, hard rest and capacity first. Maximise coverage, then minimise the sum of the selected balances. Rotation and tie preferences decide equal costs. This is a deterministic block-by-block decision and does not guarantee a globally optimal month. Review any gaps before circulating the roster.

A new member has zero opening balance and earns their first share when available. Legacy aggregate openings use their recorded opportunity proportions. Old daily records may only identify a vessel-wide pool. Single-assignee imports cannot establish who else could have stood watch. Keep unknown dates visible as a discrepancy. Do not silently fill missing history.

The default minimum is two complete days between separate duties and the default rolling limit is three watch days per seven days. A configured weekend block is one duty for spacing. Each calendar day consumes a unit of capacity. These are configurable roster preferences.

## Release sequence

1. Rehearse on an isolated project. Pause generation and score-writing actions during cutover. Retain the previous Edge bundles and schema backup.
2. Apply 20261215010000_rota_integrity.sql. This preserves current score rows as version 2. Subsequent scoring inserts use version 3. The schedule storage schema remains engine_version 2.
3. Deploy generate-schedule, override-assignment, restore-rota, import-watch-history, seed-fairness and suggest-generation-horizon together with shared dependencies.
4. Build and release the app only after the backend is ready. Confirm the date preview matches the run and Settings retains its previous range. Check leave, fixed and manual watches, independent warnings, sign-off and return on a synthetic vessel.
5. Pilot before general rollout. Existing schedules stay in place until the captain explicitly changes them. Compare any proposed roster with the existing version before use.

If rolling back, pause writes, revert the UI and Edge bundles together and set the default calculation_version back to 2. Retain existing version tags, service breaks and deletion protections. The previous generator does not recognise sign-off or rest limits. Keep generation disabled for affected vessels until those rules can be honoured. Never restore by deleting crew or overwriting dated service.
