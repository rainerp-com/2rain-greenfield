# STOCK-SPEED-1 — every stock step fast: why it was slow, repaired at the cause

Status: BUILDING (findings first; the repair follows)
CI tier: pending full
Branch `packet/STOCK-SPEED-1` from `2d55460ef` (batch 274), `packet/BATCH-272` `ae2f49e2e` merged first.

## What was found (measured, before any change)
Sandbox, PostgreSQL 16 in the project's own image; five presses each of the direct delivery of `batch-272-direct`. Small: that design (57 record types, 1,266 rights in the store). Large: the same steps on the hire proof company (`RULE_STEPS`, 66 record types, 1,565 rights). Nested statements by `pg_stat_statements.track=all`, functions by `track_functions=all`, one call by nested `auto_explain`.

| Statement | Small | Large | of which rights | of which reading the design |
|---|---|---|---|---|
| read of the stock book | 310 ms | 452 ms | 267 / 419 ms | 24 / 27 ms |
| `stock_check_document` | 295 ms | 448 ms | 268 / 420 ms | 24 / 27 ms |
| `inventory_finish_document` | 283 ms | 418 ms | in 3 of 4 calls 251 / 390 ms | 24 ms, twice |
| the read over `inventory_return_basis` | 315 ms | 394 ms | 267 / 360 ms | 25 / 27 ms |

1. **The cause: a guard that works once for each right in the store.** `stock_read_held` (0301) asks whether the person may read one record type the action needs. It compares every live right with `staff_record_mark(...)`, and that function was called again FOR EACH RIGHT, though its answer hangs only on the question. It is not inlined (it carries a `search_path`), it calls a second function, and each is planned anew. 20 presses: 2,980 questions, 3,027,688 calls (large 4,459,024), 20.6 ms a question (large 30.1), 61 of about 107 seconds. An action asks 12 to 15 such questions. It grows with rights times needs, so with the design twice over.
2. **The design is unpacked twice for each reading.** `inventory_stock_plan` turns 1.06 MB of text into JSON once to see whether it is the right piece and once to answer: 23 to 26 ms, 34 times a press, about 0.8 s. One unpacking is 8.6 ms.
3. **Not the cause:** a missing index (the rights are read whole in 0.1 ms), a bad plan on a new table, the movement guards (0.2 ms each).
4. **Beside them:** the program asks its policy question about 200 times a press, 2.1 ms each, 1.0 of it planning (0.4 s a press). `labour_cost_for_record` with the finish and the plan of a job's page: 46 ms.
