# PROOF-3 — one company, one database, one long run: what the scenarios of PROOF-2 left untried

Status: BUILDING
CI tier: pending full
Branch `packet/PROOF-3` from `packet/BATCH-274` 2d55460ef. Tests and records only: no product file, migration, reader, role, permission, account or tax rule. No question so far.

## Exists and is reused
- `proof-world.ts`: a blank company, each change drafted by the function of its Customize form, saved, approved and made live; records and presses by the operations of the pages; the clock is the test's.
- The steps and days of `proof2-*`, `proof-repair-days` and `whole-shops`: jobs with parts, hours and bills; hires of stocked units with their check, repair and exchange; sections with prices, tasks and work orders; the plan of `work-plan-shop.ts`; orders with several units (`several-units`), days to pay (`customer-terms-world`), followers (`record-follows`).

## New
- `test/helpers/proof3-*`: the one company (all of the above in one application) and its days (a) to (i).
- `test/postgres/proof3-long-run.test.ts`: one database, one run, a subtest for each step.
- `test/postgres/proof3-cured.test.ts`: the rows of `PROOF-2-list.md` that batch 274 cures (HIRE S40, S5's days to pay, linked jobs, the fixed day in the plan), then those rows put right.
- Here at the end: a table of every step, right, a gap or wrong, with the figure, and the smallest generic part that would cure each wrong one.

## How a red one is kept
Nothing is repaired. A step that is wrong is a test named TODAY WRONG that asserts what the program does today beside what was expected; a step that cannot be set up asserts the refusal word for word. Neither is skipped.

## Doors and functions that change
None. Only test files, the generated lists and shards of new files, this record and `PROOF-2-list.md`.
