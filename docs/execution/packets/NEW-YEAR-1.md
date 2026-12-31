# NEW-YEAR-1 — no test turns red only because the year turns

Status: BUILT
CI tier: pull request
Branch `packet/NEW-YEAR-1` on `packet/BATCH-301`. Tests, test helpers and the evidence workflow only: no program, migration, permission or dependency. **RULE ZERO:** no page, block or engine is touched.

## What was wrong
- Red from 1 January 2027: `tax-boxes-cases`, `tax-boxes-part`, `tax-boxes-sides`. A void is of today, and the boxes were read through 2026-12-31. They are read through today.
- Red from 1 February: `workflow-proposals-design`, `workflow-company-query`, `workflow-query-told`. A workflow waited for 2027-02-01, "a day to come". The day is 40 days from today.
- Red on 1 April: `tax-boxes`, where "a day to come" was 2027-03-31.
- Wrong on 29 to 31 January: the next month in `tasks-making-frames.ts`. A short month ends earlier.
- Found by the full run, red from 1 January: `bank-lines-pages` (a day in April, before books that begin eight months ago) and `no-bill-yet-done` (cents not rounded, in the test's own sum).
- Red from 1 March: `odd-entries-exam`. The books of the exam begin on 1 April 2026 now, whenever it runs.
- No fault of the program was found.

## How it is seen
`evidence.yml`, mode `files`, has one more input, `day`, such as `2027-01-02T12:00Z`. The clock of the runner stands there when a file starts, and the database with it, for the containers share it; it goes back before the upload. The database image is fetched first: at 10 April the certificate of its registry is over. A named database test also loads `use-books-design.ts` as its suite does; without it some were red in a file run alone.

## Gates
- **One full run with the clock at 2 January 2027** (52945832869, on batch 301): 980 jobs; red were the two database shards of the two tests above, and the two jobs that sum up. Both tests are cured and green at 2 January (52952069530) and today (52952065009).
- 21 files with books that begin some months ago beside fixed days, at 15 December 2027: green, but `odd-entries-exam`; after its cure the three files of the exam are green there and today (52957169724, 52957172614).
- With the cures, on GitHub: 155 suspected database files at 2 January, 20 about months at 31 January, 18 that wait for a day at 10 April, 8 of the changed ones today. Green, but for `document-templates`, which needs a build that a file run does not make.
- `evidence-on-demand` (the day is pinned, and anything but one moment is refused).

## Left
- 75 rows of `first-party-names.baseline.json` end on 2027-03-31, and the architecture test is red the day after. That is a deadline somebody meant: board note `open-old-names-end-31-march`.
- What stands only in batches 298 and 303 is listed for them on the board.

## Test it yourself
Actions, "Evidence on demand", Run workflow on this branch: mode `files`, files `test/postgres/tax-boxes-sides.test.ts`, day `2027-01-02T12:00Z`. It is green; at the commit before this packet it is red.
