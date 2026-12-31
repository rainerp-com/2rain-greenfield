# MAIN-CONTROLS-1231 — the controls that were red on main prove something again

Status: BUILT
CI tier: pull request
Branch `packet/MAIN-CONTROLS-1231` from main at batch 301. Manifests and two tests: no program, migration, permission or dependency. **RULE ZERO:** no page, block or engine is touched.

## What was wrong
Main's own run after batches 293 to 296 had 21 red controls. No fault of the program was found behind any of them.
- **Seven were survivors:** the planted fault turned nothing red.
  - `acct-doc-core-lead-transaction`, `late-cost-undo-waits`, `finish-used-for`, `finish-parts-wait` had been moved to the last migration that holds their words. That one is another function; the one their test runs is still the older (0153, 0299, 0405), which a later migration only renames and calls.
  - `row-asked-once`: the page asks before the index does. The control stands on `row-make-walls.test.ts`, which writes past the page.
  - `t1-right-asked-in-every-company` (rights): the list of shared lines is asked for in each company too, and hid the fault. A new case in `together-reports.test.ts`: a person who may read that list in three companies, and the books in two of them, gets the two and is told that not everything is shown. With the fault the report shows nothing at all.
  - `be-busy-books` proves nothing on the last day of a month, when whole months are added up already. Main ran it on 31 December. On 15 January it is red for its reason. Left as it is.
- **Twelve** turned one more test red, or said it in other words, since tests were added. Each was run, its message read, and declared.
- `collect-says-rights` was cut off by GitHub after 45 minutes; nothing in it is changed.

## Gates
- On GitHub, run 52960913020 at 23e8b4933b: 19 of 20 red for their declared reason and restored, all six repaired survivors among them.
- The twentieth, `bulk-rest-only-what-was-not-done`, hung on chance: a job that an earlier failed case left running was due in a later case, or not. That case in `bulk-rest.test.ts` now leaves out jobs that were there before it, and neither this control nor `bulk-owner-alone` names it any more. Both ran here after that, red for their reason and restored.
- `be-busy-books` here with the clock at 15 January 2027: red for its reason.

## Left
- After batch 301 no control ran on main: 645 were selected and one run takes 512. The lists are with the desk (`ask-controls-of-301`).
- `open_item_consume_leg` states the rule of the lead twice, in 0153 and for `issueApply/v2` in 0183. Only the first has a control.

## Test it yourself
Actions, "Evidence on demand", Run workflow on this branch: mode `controls`, controls `t1-right-asked-in-every-company`. It is green, which means that the planted fault was seen.
