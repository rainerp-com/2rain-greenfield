Verdict: REVISE
0a76e755b8fc823aa47f48fd447d544d32b14460

Code read, once, by git reads against base d1387751165. Nothing was run, so "red" and speeds below are the lane's word unless I say what I read. IPS = packages/postgres-provider/src/inventory-posting-service.ts, P = packages/postgres-provider/src, M = db/migrations/0403_stock_holds.sql.

**The stop is sound.** I found no way for held stock to leave. The four points below are in the trace and in one figure. All cures are small; no second full read is needed, only a look at these four.

## Blocking

1. **A long trace loses products and customers without saying so, and is then held as "everything found".**
   P/stock-trace.ts:138 reads at most 4,001 movements a step, oldest first. `ofRecords` (line 261, 280) never says that it hit that limit, and its caller (389) does not ask. `ofGoods` is asked at line 369, but after `told` has taken undone rows out, so one undone taking hides that the limit was hit.
   - By hand: lot COIL-7 went into 300 jobs, each took 14 parts and finished one numbered frame. That is 300 x 15 = 4,500 movements; about 500 of the newest are not read, with the frames of the last 33 jobs or so. The list has under 1,000 rows, so the limit of 2,000 rows is not reached: `cut` stays false. No sentence says it is not all. "Hold", "everything found" holds about 267 frames; the other 33 ship tomorrow, and their customers are never named. The second look behind the lock makes the same mistake, so it agrees.
   - It also makes false what the button, the record and the control `a-part-is-never-held-as-the-whole` promise.
   - Cure: `read` says whether the database gave more than the limit, counted before `told`; both callers set `cut` from it. Better still: `ofRecords` asks only for the kind it needs (what came in on the way forward, what was taken on the way back). Tests: a record with more movements than the limit, whose finish is the newest; and a step over the limit with one undone taking.

2. **The buying list buys too little when the held lot was reserved by its number.**
   P/held-stock.ts:334: `unheldBalanceSql` takes off only what no reservation of that number keeps. That is right for "Available", which takes reservations off after it. "Usable" and "Projected" (packages/domain/src/app/list-declarations.ts:1196-1203) do not: Projected is Usable plus incoming less open demand.
   - By hand: 6 of lot X and 4 of lot Y. An order for 4 has X reserved by number. X is then held. Usable reads 10 - (6 - 4) = 8; only the 4 of Y can be used. Projected reads 8 - 4 = 4; it is 0. "Up to 20" suggests 16; it is 20. With a reorder point of 3 nothing is bought at all. The plan for made parts reads the same figure.
   - The ruling says these two must be right, because they decide what is ordered. The figures test reserves only lot Y, so it does not see this.
   - Cure: as for a held place: take the whole held number off the stock in `unheldBalanceSql`, and leave reservations that name a held number out in `reservedElsewhereSql`. Then Usable 4, Available 4, Projected 0. `heldOffFree` is right as it is. Test: these figures.

3. **A customer who had the goods and brought them back is not named.**
   P/stock-trace.ts:210-213 and `taken_back` in M:185-204 treat a customer's return like an undone press: put back whole, the row is gone; in part, only the rest is shown.
   - Case: Kay buys 5 of paint C-1, opens them, returns all 5 a week later. From the bad lot the trace names Lou and not Kay. 5 bought and 2 returned reads "3". The only word on it is a general one inside the folded "How this is worked out". For a hired unit both rows stay, so the same recall answers differently for hire and for sale.
   - Stock cannot tell a return from an undone slip, so do not guess. Smallest cure: a sentence above the rows, in the file and in the review of the hold: "2 takings were put back, whole or in part. Whole ones are not listed." Better: keep the row, with "Came back" beside it. Test: sold, returned whole, followed.

4. **"Seven cures, all built, each with its test" is not true for two of them.** Both are the ones a recall rests on.
   - "Also came in for this record; whether it was made there is not recorded" (a company without stock books): no test makes such a row, in either direction. The words `also_came` and `part_maybe` stand in no test.
   - "Compared again behind the lock" (`still`, P/stock-hold-action.ts): no test changes the trace between the review and the yes, so taking the comparison out turns nothing red.
   - I read both codes and found them right. Cure: one test each.

## Small (none of them stops the merge)

- The two seconds count for each of two waits, first the policy lock and then the company's (M:69-72): up to about four. Say so, or share one limit.
- A corrected hand-over time writes extra transfers. `stock_trace_facts` does not look whether a transfer is a correction, so the trace shows "Handed over" twice and a "Came back" that never happened. Same customer, wrong story.
- A held place without the supplier's yes, and in it a number held with that yes: somebody who may hold moves the number out, and it may then go back to the supplier.
- On the way back: if a record is reached first by goods that only came in for it, and in a later step by goods made on it, its parts keep "whether it is in it is not recorded" and are not followed. Counted among the ways that end, so not silent.
- "Who still counts on it" reads at most 5,000 reservations and does not say when there are more (P/held-needed.ts:46).
- An order with a held lot reserved still reads as covered on its own page and list. The hold's review and "Held stock" name the order; the order does not name the hold.
- "What to take" says "kept for something else" of a held number. "On hold" would be true.
- An own company that got goods is not told on the row or in the review of the hold; it stands only in the folded text. One sentence in the review would do.

## For the owner, corrected

**Two rights, each a tick on a role, off for everybody, also Admin and the owner's own role.**

| Right | What it lets somebody do |
|---|---|
| May hold stock | Stop a lot, a serial number or a whole place, with a reason. Move held goods to where they stay held. |
| May release held stock | Let go of what is held, with a reason. It can be given while anything is held in the business, also when the part is closed again. |

Each counts in the company of the role; a role given for all companies counts in all of them. An assistant can do it only as far as its own role and the person who asks both have the tick. The reason is read by everybody who tries to take the goods: do not write a customer's name in it.

| Function | In plain words | Can it do more than that? |
|---|---|---|
| `stock_hold_may` | which of the two this person may do, and where | No |
| `stock_hold_set` | holds, once for each form; the tick is asked again behind the lock | No. It does not check that the item or place exists; the button does |
| `stock_hold_release` | lets go of holds of that one company, all named or none | No |
| `stock_hold_form_did` | what my own form did | No, own forms only |
| `stock_holds_of` | the holds of one company, with reasons and names | It trusts the server to ask first who may see the stock. Every page I read does |
| `stock_hold_check` | refuses a posting that takes held goods | No |
| `stock_trace_facts` | for which record goods were taken or finished | As `stock_holds_of` |

Three older functions are written anew: what is open now, what a tick gives, what waits for a yes. I compared each with the text before it: only the new lines were added.

## What I looked for and found, in order

1. **Seven cures.** 1 (a held unit comes back), 5 (busy), 6 (undone finish) and 7 (release tick) are in the code with a test that would go red. 2 is there but for Blocking 1 and 4. 3 is there, half untested. 4 is there but for Blocking 2.
2. **0403.** Definer where needed, a fixed search path, nothing left to PUBLIC, tenant, environment and company in every question. Both tables without a grant, forced row security, no change or removal of rows.
3. **Ways out.** The only place that writes a movement is reached through `#post`, and every `#post` passes IPS:3084 in its own transaction, after its stock locks and before it writes: shipments, slips, finish and undo, transfer, count, adjustment, both halves of an exchange, corrections, moves to another company, merges, return to a supplier, imports, bulk. A company's own code goes the same way. Reserving asks by itself. The one that is not asked is a booked unit coming back, which is right. Holding stock for a line of an own record does not ask, but sees no free stock there and takes nothing away. A booked unit that is not stock writes no movement; the review of a place says so. None passes that should not.
4. **Locks.** The hold takes no item or place row, so no lasting circle. Several postings in one transaction can meet a waiting hold; the database lets them by, and the hold gives up after its limit. A steady stream of postings does not keep a hold out, one very long one does: the person reads "Stock is being booked right now. Press again."
5. **Rights.** Another company's tick, a tick taken away while waiting, a hold of the other company: refused. "Hidden" tells a number, never who. A refusal tells the reason, the day and the goods the person named.
6. **Closed.** The two lines in `staff-open-kinds.ts` are the title of the part `stockHold`; the other file adds its name to what can be opened. Nothing opens at the merge. New for everybody at once: the sentence on a place that is marked, and the same in the review of what leaves it. Lists over an engine and their buttons stay closed in the real sign-in as before.
7. **Figures.** Nothing held: the statement of the lists is the old one, and the code takes nothing off. On hand, value and books are never touched. Second example, right: 6 of X held, 4 of Y, an order for 2 not reserved: usable 4, free 4, to buy 20 - 4 + 2 = 18. A held place with a reservation: 0, never below.
8. **The trace.** Loops end, two items with one number are kept apart, undone finishes go, "before it was taken" and "maybe" are said. Faults: Blocking 1, 3 and 4.
9. **Older controls.** Every control that points at 0403 finds its text there exactly once; only the file name changed. The count went from 2,622 to 2,626. The four digests are said to be additions only; I did not recount them. ADR-0069 says what the code does.
10. **Rule zero.** Kept. Lists, buttons and ticks are general blocks; no page, type or trade is named in an engine.

## For the join

- **Numbers.** BATCH-286 has its own 0403; MADE-COST-1, TAX-IN-COST-1 and BILL-FIRST-1 each have a 0402. When this file gets a new number, move all controls that name 0403 with it. MADE-COST-1 and BILL-FIRST-1 also use test suites 853 and up. Reader number 290 is provisional.
- **BILL-FIRST-1 writes `staff_part_waits` anew too.** Whichever comes last must have both: `billArrivalAlone`, and `stockHold` with `stockRelease`. Lose the last two and a tick to hold could be given while the part is closed. None of the five restates `staff_choice_grants` or `staff_open_change_kinds`.
- **BATCH-286** changed `stock-sources.ts`, `stock-source-read.ts`, `step-catalog.ts` and `staff-review-kinds.ts`: take both sides, compute the digests and the control count again.
- **MADE-COST-1** lets a piece leave stock as own equipment, by the same `#post`: it is asked. Keep IPS:3084 above that branch, give it one test with a held piece, and look what the trace calls it.
- **BILL-FIRST-1** posts goods inside a list of steps and sends them back there: one test that a held lot stops the whole list.
- **BUY-ENOUGH-1** plans from the same "Usable": Blocking 2 must be cured before it is joined, or it plans with the wrong figure. Both change `engine-source-list.ts`.
- **TAX-IN-COST-1**: no function in common; IPS and the guarantees table only.

## Not read

The whole schema snapshot (only that the new functions are in it), the four digests one by one, the split of the test suites, the measured speeds, the clicks in a browser, and the bodies of the neighbouring branches beyond their functions, files and changes to the posting.
