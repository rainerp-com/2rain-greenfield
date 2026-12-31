# NEW-YEAR-1 — no test turns red only because the year turns

Status: BUILDING (the full run with the clock at 2 January is asked of the desk)
CI tier: pending
Branch `packet/NEW-YEAR-1` on `packet/BATCH-301`. Tests, test helpers and the evidence workflow only: no program, migration, permission or dependency. **RULE ZERO:** no page, block or engine is touched.

## What was wrong
- Red from 1 January 2027: `tax-boxes-cases`, `tax-boxes-part`, `tax-boxes-sides`. A void is of today, and the boxes were read through 2026-12-31. They are read through today.
- Red from 1 February: `workflow-proposals-design`, `workflow-company-query`, `workflow-query-told`. A workflow waited for 2027-02-01, "a day to come". The day is 40 days from today.
- Red on 1 April: `tax-boxes`, where "a day to come" was 2027-03-31.
- Wrong on 29 to 31 January: the next month in `tasks-making-frames.ts`. A short month ends earlier.
- No fault of the program was found.

## How it is seen
`evidence.yml`, mode `files`, has one more input, `day`, such as `2027-01-02T12:00Z`. The clock of the runner stands there when a file starts, and the database with it, for the containers share it; it goes back before the upload. The database image is fetched first: at 10 April the certificate of its registry is over. A named database test also loads `use-books-design.ts` as its suite does; without it some were red in a file run alone.

## Gates
- With the cures, on GitHub: 155 suspected database files at 2 January, 20 about months at 31 January, 18 that wait for a day at 10 April, 8 of the changed ones today. Green, but for `document-templates`, which needs a build that a file run does not make.
- `evidence-on-demand` (the day is pinned, and anything but one moment is refused).

## Left
- 75 rows of `first-party-names.baseline.json` end on 2027-03-31, and the architecture test is red the day after. That is a deadline somebody meant: board note `open-old-names-end-31-march`.
- What stands only in batches 298 and 303 is listed for them on the board.

## Test it yourself
Actions, "Evidence on demand", Run workflow on this branch: mode `files`, files `test/postgres/tax-boxes-sides.test.ts`, day `2027-01-02T12:00Z`. It is green; at the commit before this packet it is red.
