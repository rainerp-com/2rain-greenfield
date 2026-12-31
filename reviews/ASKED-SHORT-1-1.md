Verdict: REVISE
8753af04b54c0a922e4597b8ca698be55fceccb7

ASKED-SHORT-1, first read: b20d36da9c..8753af04b5 against row ASKED-SHORT-1 of GAPS-1230. Read by git only, nothing was run. The musts below are read from the code, not reproduced.

The way it is built holds: general, closed, and it moves no stock. What is wrong is what three columns of the list say, and to whom.

## Musts

1. **"Would have been worth" counts the whole record for each line that is short.** For stock, the type that asks is the record with the lines (`binding.host.entity`), and `askedWorths` offers its own amounts, so the total of a job. `asked_short_keep` takes `worth * short / asked` of ONE line. A job of 1,000.00 with twenty lines, one small one wholly short: 1,000.00 not earned. Its next line short: another row, another 1,000.00, and the ready list and any report add them up. Customize even fills the amount in by itself where a type has only one. The same happens with bookings: one record that books several things, or that tries three rooms or three hours for one evening, counts its fee each time. The record's known limits do not say it; the tests have one thing for each record.
   Cure: (a) for a type that takes stock for its lines, do not offer an amount of the whole record; take an amount of the line, or leave it empty. (b) The amount of one record stands on one row only, whatever else is asked on it; the others stay empty, never 0.00. (c) Say it in `explains` and in the sentence for the approver. Tests: a job with two short lines and a total; one evening that tries two rooms; the sum is never more than the record's amount. A control for it.

2. **How many are short is told to people who may not read the thing.** The columns "Asked for" and "How many short" rest on nothing (`quantity` in `asked-short-source.ts`), while "What" and "Where" rest on the names. Whoever may open the job but not the items or rooms reads "12 asked, 2 short", so that 10 are there, for 400 days and also where somebody else pressed. For bookings the number comes from the availability read as the person who pressed, and is then told to others. Binding in GAPS-1230: "Whoever may not read a figure is not told it." The stock lists that exist rest such a figure on the list of the items or more (`What is still to be taken from stock`).
   Cure: both columns rest on the lists of the things (and of the places, for stock), as a right to the list and not to the name alone. Test: a person who has the job and not the thing reads the row without the two numbers. `one list away` does not see it, for it compares values and not whether they are still told. A control for it.

3. **Goods a slip takes are told in the wrong unit.** `enforceNegativeStock` says no unit, the row keeps none, and the list writes `COALESCE(a.unit, 'each')`. Five metres that a slip could not take read "5 each". The stock test compares the unit where a move holds, and leaves it out for the slip.
   Cure: the keeper takes the base unit of the item where the engine did not say one, or the engine says it; "each" only for bookings. Test it with an item that is not counted by the piece, on the slip.

## Looked at above all, and in order

- **Stock.** Nothing is promised and no count moves: the engines only hand back the same refusal with a note beside it (`toldShort`), and what keeps the ask writes `platform.asked_short` alone, after the press was undone, on a connection of its own. An error in it cannot reach the person.
- **Companies apart.** The company is the record's own; table and both functions are bound to tenant, environment and company; the rows are joined again to the record in that company, with "own records only". No login reaches the table.
- **The amount** is told only to who may see the field, in every type that has one; a sum or a report rests on the same.
- **Two at the same moment.** One person's asks wait for each other by a lock, so the same ask is one row and the 60 hold. The 2,000 of a company can be passed by a few when many press at once; that does no harm.
- **RULE ZERO.** One more source of the shared catalogue; the engines know nobody who listens, the keeper knows no engine. No type, trade or page is named. Widening the existing kind of change is right.
- **Closed** in `STAFF_PARTS_CLOSED`, `onNoForm`, `staff_member_closed_part` and `staff_part_waits`; both functions go on from the text that stands. Without the choice nothing is kept, and no projection changes.
- **The record's list** of new things is complete against the migration: one table, two functions a login may call, two inside, two guards on the table, no login, role or right. (The second guard, never a standing authority, is not in the list; add half a sentence.)

## Shoulds (none holds it up)

1. "Two seconds at most each" is true of the two transactions, not of the availability read between them (`missing`), which has no end of its own. One slow read holds all that wait, and `close()` waits for up to fifty of them. Give it the same end, and `settled()` at close an end as well.
2. The record says `asked_short_keep` checks "the person's right to that record". It checks the right to the type, not "own records only", nor that the record is there. No harm (only the program calls it, and the read joins the record), but the sentence for the owner must be true.
3. Somebody who looks at three rooms before the yes and books the fourth leaves three asks. It is said ("an ask that was met later is still here"), but a list of what was missed cannot leave them out. A yes-or-no column "has it by now" would let a company do so.

## For the owner

- From the day a company chooses it, the name of each person who asked and was refused is kept, also of one who only looked and did not press. Everybody who may see such a record reads it for 400 days, and nothing in the table is ever deleted.
- Nothing opens: no login, no role, no right. The choice stays closed in the real sign-in.

## For the joiner (BATCH-301 at a7c40bb549)

- `git merge-tree` finds conflicts in 13 files: `ci.yml`, `schema.snapshot.json`, `package.json`, `composed-application-runtime.ts`, `serving-gateways.ts`, `run-matrix.sh`, `expected-red-live-target`, `record-names`, `tenant-completeness.manifest.json`, `company-rule-pins.json`, `reachability-producers`, `staff-kind-fields.json`, `unit-part-seconds.json`. In the two of the program, `askedShort` and `papers` both stay, three places in all.
- Git joins `surface-composition.ts`, `inventory-posting-service.ts` and `staff-review-kinds.ts` by itself: look at them by meaning. BATCH-303 also changes `booking-capability-executor.ts`.
- `#naming` in `serving-gateways.ts` takes a function here, not a promise that already runs. Every caller that comes in must hand over `() => ...`, or the press is not heard and no test of the other piece says so.
- **Migration 0447 is taken** (301 goes to 0465, 303 to 0487; GOODS-ODD-1, TIME-PRICE-1 and SHOP-PLAN-3 have an 0447 too). It must come after the last migration that states `staff_member_closed_part` or `staff_part_waits` whole (0456, 0457, 0458 in 301), or its two lines are lost without a word. Its own check (the `bankMatched` line stands once) holds on the texts of 301.
- Reader 324 is also asked for by RECORD-TREE-1. Suites 910 to 914 are taken in 301, which goes to 929. The digests of `company-rule-pins.json` are taken anew.

Not verified by me: that any suite is green, the speeds in the record, the pages in a browser.
