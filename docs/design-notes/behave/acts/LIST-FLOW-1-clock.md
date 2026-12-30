# LIST-FLOW-1 clock (written as it happens, `date -u`)

| section | begin | end |
|---|---|---|
| reading the orders, READ.md, PLAN.md, the script | 2026-12-30 20:32:48 | 2026-12-30 20:33:13 |
| workflow: its code read, ten act files, every refusal opened (with the proof of two faults beside it) | 2026-12-30 20:33:13 | 2026-12-30 20:45:27 |
| docgen: its code read, six act files, every refusal opened (with the proof of two faults beside it) | 2026-12-30 20:45:27 | 2026-12-30 20:52:38 |
| the draws, the comparison with the tests, the two texts, corrections | 2026-12-30 20:52:38 | 2026-12-30 20:58:08 |

**Minutes for each act were asked for and are not here.** The acts of an engine share most of their refusals, so I opened them engine by engine, and a time for one act would be made up. Measured: ten acts of workflow together 12 minutes, six of docgen together the row above. The four faults ran on PostgreSQL beside the reading (34 seconds to about 3 minutes each).
Nothing of the product was changed. Node was 22.24.0. `flow-list.mjs` is a helper of these lists; `refusals.mjs` is unchanged.
`scripts/check-records.sh` could not be run here: the copy of the repository is shallow and lacks an old commit it asks for. NOT CHECKED.
