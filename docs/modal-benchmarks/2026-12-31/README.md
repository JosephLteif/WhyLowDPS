# Modal benchmark, 2026-12-31

Raw output for the table in the [Modal handoff](../../modal-simulation-handoff.md). Each configuration ran once.

- `bench.py` ran 1 × 32, 4 × 8 and 8 × 32. `balance.py` ran 4 × 16 and 8 × 8.
- Each `<workers>x<cores>.json` holds the end-to-end time, the seconds per worker and every candidate per stage.
- `final-rankings.csv` holds the High stage of all five. `compare.py` rebuilds it.

The billed costs came from Modal and are not in these files. For 1 × 32, core-seconds at list price
($0.0000131 per core-second plus $0.00000222 per GiB-second) give the billed $0.1623.

**Known mistake:** both scripts remove the whole `omnium_talents` line. The saved local run kept four of its five
choices, because the app only removes the ones it does not know. Do not compare DPS from these files with that run.
