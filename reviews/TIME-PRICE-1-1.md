Verdict: REVISE
88e770dcc69ba6bdb7b7fe4d748fff1015d300c7

Read by git only, `b20d36da9c..88e770dcc6`; no suite was run by the reader. The money itself is right where I followed it; two musts, both small.

## Musts

**1. An end by return makes the "not billed yet" reader fail, and it fails quietly.**
`billing-generate.ts` (`headerFenceOf`) now keeps a cell `$ends:firstBack` or `$ends:allBack` in `header_fence` of each charge line. Issue knows such a cell (`endCellNow`), but `packages/postgres-provider/src/unbilled-lines-read.ts` does not: `asDrafted` gives every key to `storedNow`, which looks for a column of that name and throws "The release has no such field". `billedNow` also finds charge lines (`open_item_supplied_by_source` asks for no supplier), so one open draft with such a charge is enough. The callers catch it, so nobody sees an error:
- a record that also bills lines (rent and parts on one order): "Ready to bill" and the question before a move lose the amount that is not billed yet;
- the warning "after this it can never be issued" for that record's drafts is left out, or becomes the general sentence where a button names stages;
- after a refused Issue the page no longer says which record moved, which is exactly the case this work makes ("a return put right after the draft").

Cure: in `asDrafted` take the end cells out of the column read and compare them with `endCellNow` (without `hold`), or leave them out of the comparison if that is said in a comment. `billedFrom` may stay: the cell names the billed record. A PostgreSQL test on a made-up type with a bill button AND a rule `allBack`: with the charge on a draft, the amount not billed yet is still told, and a refused Issue still names the record. A control that is red without the cure.

**2. `staff_member_closed_part` is stated whole from an older text.**
Migration 0447 restates it from 0445. The order (GAPS-1230) says: changed in place from the text that stands in the database, never stated anew. On `packet/BATCH-301` at a7c40bb549 that function has been stated again by 0456 and 0458. This migration has to come after them, and would then take five closed parts out: `documentKind reportRow`, `kind row`, `kind company`, `papers`, and `declareStartingValue … guess` (words of a record go to the AI service). Nothing goes red by itself in the migration.

Cure: the same `DO` block as this migration already has for `staff_part_waits`: read `pg_get_functiondef`, refuse unless the row `('addRatePlanVersion','$.**.orWith'),` stands there exactly once, put the four rows after it. That works on this base and after the join.

## Shoulds

1. **A lost thing is told as "back" on the customer's bill.** A loss closes the use (0347), so `billing_things_back` counts it as returned. That the amount ends there fits the rule for losses, but the bill then says "Ended on …, when it was back". And with `firstBack` one lost thing ends the amount for all the others that are still out. Say "back or lost" (or tell losses apart with `booking_lost`), say it in `serviceEndSentences` too, and test one loss for each of the two choices. No test and no word of the record speaks of a loss.
2. **A booking by quantity is one thing.** Six chairs booked as one amount, two of them returned: the use is closed and opened again, so `firstBack` ends only when all six are back. Say so in the sentence the approver reads and under "limits" in the record, or count a part that came back.
3. **An amount for each hour names no currency.** "2.50" is taken in whatever currency the draft has. With the currencies of BATCH-299 the same button bills 2.50 CAD and 2.50 USD. Let the sentence of the rule say "in the currency of the bill".
4. **Goods that came back, with a line worked out from them,** go through the changed `planCredit` too (an empty quantity on the added line). By reading it is right; no test presses it. One case beside `time-price-corrected` is enough.

## Looked at and found right

- **RULE ZERO:** the three choices belong to the price rule and to the bill button of any record type; no trade, page or type is named in code; the tests make up their types.
- **Block of hours:** always charged whole; counted in hours that really passed, so a change of clocks neither adds nor takes one; the way-dropping in `continuousCover` stays sound with a block over midnight into a month of another length, since hour blocks can be moved behind the month. By its sources the test compares it with a slow search that drops nothing.
- **End of an amount that repeats:** nothing starts after the end; the day on the record is itself charged, to the next local midnight; an exchange is no return; Issue asks again under a lock on the booking owner; "nothing handed over" and an empty day fall back to the agreed end.
- **A raise of a repeating amount** is not in this work, although the note on the board says "the end and the raise". The row in GAPS-1230 asks only for the end, so nothing is missing.
- **Worked-out line:** counts only the live lines of one draft, never itself; one rounding, half to even; settled in the same transaction as the press; Issue refuses it when a counted line, the typed line, the number or the rule changed; an issued bill is filtered out and never touched; its own tax code, on the credit too; credits add up to exactly the whole in any order, and a credit without its part is refused.
- **Rights:** amounts are told only to who may read the bill, its lines and, where it counts, the clocked time; the refusal of a credit has a plain wording for the others.
- **Version:** v6 only for a plan with one of the two keys; other plans keep version and digest.
- **New in the database:** one function, for `north_star_runtime` alone; the record's list is complete against the migration and the schema picture.
- A button with a customer on each line refuses rules already, so a worked-out line cannot get there.

## For the joiner (merge-tree against packet/BATCH-301 at a7c40bb549)

- Conflicts: `.github/workflows/ci.yml`, `db/schema.snapshot.json`, `package.json`, `scripts/run-matrix.sh`, `test/helpers/reachability-producers.ts`, `test/helpers/unit-part-seconds.json`.
- 0447 is taken there (`0447_home_currency`), numbers go to 0465: this one goes AFTER 0456, 0457 and 0458. Both places its `staff_part_waits` block looks for stand once in 0457, so that block works there as it is.
- Surface readers 324 and 325 are taken (`WORKFLOW_PAPERS`, `FILE_TRIGGER`): two new numbers. Suites 910 to 914 are provisional too.
- `open-item-capability-executor.ts` and `staff-review-kinds.ts` merge without a conflict, and both sides changed them: look that Issue still asks `staleWorked`, `#workedCredited` and `endCellNow`, and that `onNoForm` has the parts of both.
- Important tests: `time-price*` (5 files), `closed-parts-in-sets`, `staff-review-kinds`, `docgen-bill`, `credit-ahead-press`, `return-credit`, and the currency tests of 299 that issue a bill.

## The owner's list

Nothing opens. Three choices stay closed, each by its own word: a price for a block of hours, what ends an amount that repeats, a line worked out from the others. New: one function that tells how many handed-over things of named records are back, and when the first and last came back. No new right, login, table or setting.
