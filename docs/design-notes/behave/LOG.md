# BEHAVE-1 clock (written as it happens, `date -u`)

| section | begin | end |
|---|---|---|
| 1 set-up and reading | 2026-12-30 16:02:56 | 2026-12-30 16:10:05 |
| 5.1 list of refusals (`refusals.mjs`), both acts | 2026-12-30 16:10:05 | 2026-12-30 16:16:14 |
| 3+4 the contract and the check | 2026-12-30 16:16:14 | 2026-12-30 16:28:18 |
| 5.3-5.6 booking: blocks against PostgreSQL (both acts were written as blocks during 3+4) | 2026-12-30 16:28:18 | 2026-12-30 16:35:46 |
| 5.3-5.6 stock: blocks against PostgreSQL | 2026-12-30 16:35:46 | 2026-12-30 16:45:59 |
| 5.6 the back door, 6 measurements over all engines | 2026-12-30 16:45:59 | 2026-12-30 16:51:50 |
| 7 writing PROOF.md, running the existing tests beside it | 2026-12-30 16:51:50 | 2026-12-30 17:04:48 |

One lane, no other agents. The row "3+4" holds the writing of both acts too; the rows after it are the proof on PostgreSQL. Waiting for tests is inside each row.
