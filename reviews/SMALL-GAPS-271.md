Verdict: REVISE
c3f78fa4f495771f9d17e769783c640b907a24bf

Full review of SMALL-GAPS-271 against base b07ff7aaa (BATCH-270). Read only: no test, control or gate was run by me. No design read existed for this lane.

In short: all four built parts work out right by my own sums, no right or company leaks, nothing is posted or booked twice. Two things must be repaired first, both small: an older hidden-cost control no longer applies, and the ordered-cost page says something false about money when a bill covers only a part.

## Blocking

**B1. An older protection has lost its control.** `apps/web/src/withheld-fields.ts:92` now reads `whole([filters, before ?? null, linked ?? null]) &&`. The control `cost-hidden-saved-list` (`test/evidence/COST-HIDDEN-1.expected-red.json`) still looks for `whole([filters, before ?? null]) &&`: once on the base, 0 times here.
- Effect: the runner stops with EXPECTED_RED_VICTIM_ABSENT (`test/helpers/expected-red.mjs`), and nothing proves any more that a saved list cut by a hidden cost goes whole.
- Repair: original = the new line, replacement `whole([before ?? null, linked ?? null]) &&`; run it once and see it red for "dear". The protection itself is still in the code.

**B2. A part bill makes the page say that nothing more is to come.** `apps/web/src/record-ordered.ts:109-114` writes "Nothing is ordered for this record that is not billed." whenever no line is left open; `packages/postgres-provider/src/record-ordered-read.ts:338` takes a line out whole at its first standing bill.
- Example: 10 pieces ordered for a job at 12.00 = 120.00. The shop delivers 5 and bills 60.00. The page shows posted 60.00, ordered 0.00, together 60.00, and "Nothing is ordered for this record that is not billed." 60.00 is still coming; the job looks 60.00 cheaper than it will be.
- It is partly told: the approver reads "also when it bills a part", the record lists it as a limit, and the note says "60.00 less". But "less" reads as a cheaper bill (the 110.00 case), and the sentence above it is untrue. Part bills are ordinary, and the platform supports them (progress links).
- The same sentence is untrue when the open lines have no amount or are stock goods: "Nothing is ordered ... not billed. 1 ordered line has no amount and is not in it."
- Smallest repair, words only (the rule "takes its place whole" may stay): say "Nothing is ordered ..." only if no billed line is below its order and `withoutAmount` and `stocked` are 0. For a lower bill add: "If more of it is still to be billed, that is not in this figure." Do not guess from the amounts which case it is (RULE J). One unit test each for 60.00 of 120.00 and for a line without an amount.

## Smaller points (repair while in there; none blocks alone)

1. `record-ordered-read.ts:217-221` with `record-ordered.ts:75`: ordered 120.00 CAD, billed 90.00 USD. The note says "ordered 120.00, billed 0.00 CAD, 120.00 less". The totals are right, the sentence is false. Return a mark for another currency and say "billed in another currency".
2. `apps/web/src/component-registry.ts:1526` `viewIsUnfiltered` does not look at `view.linked`. A tab cut only by a linked record that is empty says "No records yet" and offers New, though records exist; "all records" (1541, 1574) may lead to that cut tab. Add `&& !view.linked?.length`.
3. `component-registry.ts:1362-1376`: from such a tab, the switch to Board, Calendar or Map carries `view=` along, and they answer with an error. Treat a linked view as not compatible there. (Viewer-bound views had this fault before.)
4. `packages/customization/src/validation-draft.ts:195`: the rule's ID uses only the first field. "Serial or plate" and then "serial or mail" is refused as "already uses that ID". Not silent. Put all fields in the ID.
5. `packages/compiler/src/formula-validation-examples.ts:27`: a rule with linked fields that cannot be proven now tries up to 4,096 rows instead of 512, each against up to 512 examples. Only the refusal gets slower. Cap the product.
6. `packages/canonical-model/src/ordered-cost.ts:110`: a standing bill that posted no cost on the record (issued before its type had a posting, or carried in as an opening bill) still takes the order away: posted 0.00, ordered 0.00. A bill type whose lines name the order but have no cost link is ignored without a note. Name both as limits.
7. A record with over 100 lines of its own is told "More is ordered ... than this page adds up" though little may be ordered.
8. Speed: up to 100 ordered lines cost several reads each (line, order, item, bill lines, bill), in small batches, at every page opening, and the same order is read again for each line. Not measured by the lane. Measure 100 lines on one order, or read each order once.
9. `linkedViewFilter` (`packages/customization/src/apply/list-view.ts`) may add the compared stage to the linked type's own list query; the approver is not told.
10. The record's Gates section holds only the word GATES and line 3 says IN PROGRESS. No control or gate result is recorded at this commit.

## The six scenarios, by my own sums
- **REPAIR S20: right.** 3 open tasks, 1 of a draft job: 2; job opened: 3; back to Draft: 2. Second trade: monthly hires, 1 of 4. Page, tab number, card and CSV share one condition.
- **REPAIR S3: right.** None of four fields filled: refused; any one filled: saved. Designs that compiled before keep their examples and bytes.
- **REPAIR S33: right for whole bills.** Draft order 0; open 120.00; draft bill 120.00; issued at 135.00: 135.00 + 0.00; void: 120.00; issued at 110.00: 10.00 less. Second trade: 80.50 + 19.50 = 100.00. Part bill: see B2. The offer of 18.00 for the next invoice (162.00 - 144.00) and the note of 12.00 are not built; the record says so.
- **MAKE 22: right.** 1.50 + 0.75 = 2.25 with 0.50 running; after clocking out 2.75. Exports keep 2.25 without a word; the record says so.
- **MAKE 41 and MAKE 12: not built**, written down with fair reasons (a second record inside a stock posting; a cost holder for each section). The brief allows that.
- No expected result was bent to fit the code. The gap in B2 is left out of the tests, not hidden by them.

## What I looked for and found in order
- **Rights:** a linked view needs the full right to the linked list; a field hidden from the role takes the view away; it is refused beside "own records only" of the linked type; the gateway refuses the question itself, so a typed address does not help. Ordered cost asks for every type it reads and for the posted cost, else shows no figure. Running time asks the total's own right, also in the database.
- **Other company:** every read is held to tenant, environment and company.
- **Money and stock:** nothing is stored or posted, so two presses, undo and issued papers cannot be harmed.
- **RULE J:** orders count by ticked stages, bills by the draft and void stages their own posting names. No label or order of stages is used.
- **Generic:** two trades for each built part; no industry word in the code.
- **Company B:** release pins unchanged; only the words of offers moved, and the record lists them.
- **Real sign-in:** `0305` against the last text (0302) adds one row, `saveListView $.**.link`; nothing lost. "Ordered cost" is closed until its own review.
- **Records and releases made before:** readers 227 and 228 are asked only by a design that uses the new parts.

## Controls
- Of 770 control changes on files this lane touched, 769 match exactly once; the one that does not is B1. The lane's 14 new controls each match once and read as genuine.
- The three re-pointed controls (BATCH-266 one, BATCH-268 two) keep their mutation, now on 0305.
- Weak: `small-gaps-271-ordered-own-only` and `-ordered-rights` run against a stand-in gateway, and no database control covers "own records only" on a linked view. One database case each would do.
- `line-host.test.ts` only moved a helper to `test/helpers/without-permission.ts`; nothing is weaker.

## For the joining lane
- **Readers 227/228:** also taken by BUDGET-CHARTS-1, FIRST-PAGE-1 and MADE-PLAN-1 (227-229), 227 by BOOKS-MONTH-1. SHOP-STOCK-1 takes none. Renumber.
- **Shards:** this lane 488, 489, 490 (and moves in 421, 451, 452, 456). BUDGET-CHARTS-1 485-488, FIRST-PAGE-1 487-489, SHOP-STOCK-1 486, MADE-PLAN-1 and WAITING-STOCK-1 487-491, SECTIONS-ONE-BILL-1 486-499, HIRE-FAULTS-2 and MOVE-IN-1 487-488. Regenerate.
- **`staff_member_closed_part`** is stated anew here (0305), in BUDGET-CHARTS-1 (0304) and in MADE-PLAN-1 (0306). The last one wins and would silently reopen the others' parts: one last text with all rows, and the BATCH-266 and BATCH-268 controls follow it.
- **Migration 0304** is also used by BUDGET-CHARTS-1, SHOP-STOCK-1, LOOSE-ENDS-271, MONEY-ASKS-1, SECTIONS-ONE-BILL-1, HIRE-FAULTS-2, MOVE-IN-1, BOOKS-MONTH-1 and MADE-PLAN-1.
- **`surface-composition.ts`:** also changed by SHOP-STOCK-1, LOOSE-ENDS-271, BILLED-STANDS-1, MADE-PLAN-1; not by BUDGET-CHARTS-1 or FIRST-PAGE-1. This lane's places (loading near 1587, `lineRemovalWords`, `clockedTotalCells`) do not overlap theirs by line.
- **FIRST-PAGE-1:** any count or card of a saved view on its page must pass `linked` on, or it shows 3 where the list shows 2.
- `record-invoiced.ts` exports `combined` here; SECTIONS-ONE-BILL-1 changes that file. `line-host.test.ts` is shared with LOOSE-ENDS-271.
- Pins, snapshot, `reader-rungs.ts`, `package.json` and `ci.yml` are to be made again, not merged by hand.

## Not verified
No test, control, browser journey or speed was run. The lane's gates are not reported. The full text of the other lanes was not read, only the places that cross.
