Verdict: ACCEPT
d50bf3ec26d3f65a2b620f1d02e7b86081a972d8

The difference after the first read (`claude/review-TIME-PRICE-1-1`, REVISE at 88e770dcc6): the merge commit 80ad81f2a against both its parents, then `80ad81f2a..d50bf3ec26`. Read by git only; no suite was run by the reader, so "green" and "red" below are what the record says.

## Musts

None is left.

**Must 1 is cured in code.** `asDrafted` in `unbilled-lines-read.ts` no longer asks for `$ends:…` as a column. It compares such a cell with `endCellsNow`, the same function that Issue asks through `endCellNow`, here without a lock. Both ways the reader is used are pressed in `time-price-lost.test.ts`: the 9,400.00 of the loss is told before and after the charges stand on the draft, and after a refused Issue the record is named as changed. Two controls: with the cell put back among the columns the reader throws and the page says `withheld`; with the cell compared with itself the moved record is told as not changed (`false`). Each breaks the line it names, that text stands once in the file, and the test it names exists.

**Must 2 is cured in code.** Migration 0466 changes `staff_member_closed_part` in place and refuses when the row it looks for is not there exactly once. I compared both functions in `db/schema.snapshot.json` at a7c40bb549 and here: five lines are added to `staff_member_closed_part` (four rows and a comment); in `staff_part_waits` one line gets `workedOut` and four are added. Nothing is taken away, so every closed part of 0456 and 0458 stands.

## Shoulds

1. **A wrong warning, new with the cure.** `drafts` in `unbilled-lines-read.ts` (line 1601) takes any `header_fence` as a sign that the draft is held to the stages that are not called off. A charge with an end cell has a fence now. So before a person calls off a record whose draft holds only such charges, the page can say "Issue it first: after this it can never be issued". Issue itself leaves the end cell out of that question (`isEndCell`, line 5178 of `open-item-capability-executor.ts`) and lets the draft through. Before the cure the reader threw, so nobody saw it. No figure is wrong and nothing is refused, and the choice is closed; so it holds nothing up, but it should be put right before `serviceEnds` is opened. Cure: `row.header_fence?.some(({ key }) => !isEndCell(key))` in place of `row.header_fence?.length`, and one case in `time-price-lost`: a draft with only such charges, a move to a called-off stage, no such sentence.

## The shoulds of the first read

- **Lost:** the function tells whether the first and the last were lost, the bill says "was lost", the approver reads it, and both choices are tested with a loss. A loss that is taken back makes the amount go on, and the old draft is refused.
- **Several booked as one amount:** in the sentence the approver reads and under the limits in the record.
- **An amount an hour:** "in the currency of the bill", in the sentence and in the record.
- **Goods back with a worked-out line:** `time-price-goods.test.ts`, three credits that add up to all of it, and a fourth press that finds nothing.

## Looked at and found right

- **The three other bill buttons give a line the same tax code as before.** `inTaxCatalog` is the same pattern. `taxOfLine` leaves out an empty code as well as a missing one; bill and collect refuse an empty code before they come to it, and time left it out already. The kind of a line (`taxKind`) is still written beside it.
- **What a design writes and reads:** the text and the amount of a worked-out line are in `design-writes.ts`; a step can no longer set the field its tax code is read from. Both have a unit test.
- **The merge:** outside the numbers, the lists of suites and the snapshot, the merge commit changes only what the two musts and the wording needed. Issue still asks `endCellNow`, `staleWorked` and `#workedCredited`; `onNoForm` and `STAFF_PARTS_CLOSED` have the three choices.
- **RULE ZERO:** nothing new names a type, a page or a trade. `service-end.ts` and the two files of worked-out lines read tables by `record-table.ts` now and no longer by the engine that ships goods.
- **Rights:** the function still names no thing, booking or person; the two new answers are yes or no. It is granted to `north_star_runtime` alone.

## For the joiner

- Against `packet/BATCH-303` at 906769b871, by its snapshot: the three texts that 0466 looks for each stand there exactly once, so it works as it is, if it goes after 0470, which states `staff_member_closed_part` whole, and after every later one that does so.
- Conflicts there: `ci.yml`, `schema.snapshot.json`, `package.json`, `run-matrix.sh`, `staff-review-kinds.ts`, `closed-parts-in-sets.test.ts`, `line-host.test.ts`, `reachability-producers.ts`, `staff-kind-fields.json`, `unit-part-seconds.json`. In `staff-review-kinds.ts` keep the parts of both sides in `STAFF_PARTS_CLOSED` and in `onNoForm`.
- `test/helpers/last-function-text.ts` is the same file in both.
- For the early check: the seven `time-price*` files, `closed-parts-in-sets`, `staff-review-kinds`, `docgen-bill`, `time-billing`, `return-credit`, `credit-ahead-press`, `lost-of-several`.
- Numbers (migration 0466, readers 326 and 327, suites 930 to 933) are given again.

## The owner's list

Complete against the migration and the snapshot. Nothing opens. Three choices stay closed, each by its own word. New: one function that tells how many handed-over things of named records are back, when the first and the last came back, and whether those two were lost. No new right, login, table or setting.
