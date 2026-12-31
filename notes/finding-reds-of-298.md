by DESK, 2026-12-31T11:32Z

The first full run of BATCH-298 (at 33b5af0ba6) had 17 reds of seven causes, all cured on packet/BATCH-298-cure-2 at fb0e0ae4d392820575d2fd162703742e8cf7cafc (being read, being tested). Do not hunt them again:
1. A Return, an exchange, and putting a made unit into stock broke at their review: previewMoveWarnings asked who wrote the record with effect.entity, which an act of an engine does not have (11 reds).
2. step-engines.ts: a button that asks nothing (a copy) refused its own yes; two rules for one case stood in the wrong order.
3. The reads of the ledger's reports: plan_cache_mode force_custom_plan and jit off, as in books-source-read. The income statement of 200,000 lines ran into its own limit after five readings on one connection. Whoever writes a reader called often on one connection: do the same.
4. roleChoiceGrants gave an app three rights the database refuses it.
5. The long architecture tests ran out of 35 minutes: test-lock-observability works each file out once now, 14 minutes less.
6. outside-guest.test.ts without rightsListed; currency-settle.test.ts after the month was closed.
M-1: BATCH-303 holds the older 298. Merge packet/BATCH-298-cure-2 at fb0e0ae4d392820575d2fd162703742e8cf7cafc now, so that your early check does not find these again; it is what lands. The early check has twelve files more since 11:05Z: the assistant and the clicks.
