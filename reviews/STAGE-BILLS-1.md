Verdict: ACCEPT
9a35fcac3845ddeb70b97545ca8fe15a43d245e1

J1 and J2 read on the lane's own branch, cd35628c0..9a35fcac3, -- packages apps db test. Git only, nothing run. **Both cured; no condition is left on this ACCEPT.**
- **J1, `press-steps.ts` `draftsOf` with `whatStandsOf` (`billed-stands.ts`):** the undo asks by the bill lines that the press supplied, whatever record they bill. A line that is not found stands. It goes on where the bill is void, also when that void let the work go, and where credits take all of the line; a part that is left stops it. `billedLines` uses the same function with the same text, so its other callers get the same answers. Tested: a visit bills 45.00 of its job; issued: refused by number; void: undone.
- **What the refusal tells:** the number of the bill, only to who may read that type of bill in this company; anybody else reads that something was used or credited since. It names neither the linked record nor an amount.
- **J2, `unbilled-lines-read.ts`:** units of lines that are never billed (or covered) are passed over; a unit whose line is gone still gives `withheld`. The seal kit is named with 54.00 beside a rag of 10.00. Tested in the list and in the closing words.
- Nothing is billed twice or let go by either: J1 only refuses or goes on, J2 only reads. No claim, key, migration or right changed.

**Different at the join in BATCH-279:** J1 and J2 come with the merge; do not write them again. `whatStays` must pass over EVERY step that supplied bill lines, also one that bills a linked record or the record above, and also when all its lines are released since (bill void): otherwise the visit's undo is refused as "no way back". `keysOfTakeBack().records` names the drafts and draft lines of a linked record too. The filter of units stands in 279's `billable()`, before its wrapper for lines without an item, and `waits` passes through that wrapper. The other join notes and tests below stand.

Filed: a bill whose type the application no longer has is not asked about by the undo at all (as before). "Something of this record stays on a draft bill" looks at the pressed record only, not at a linked one. The undo of a linked bill does not take that record's own total key; at one moment with its bill button somebody may have to press again.

# Earlier: the cures of the six points, read at cd35628c0 (ACCEPT with J1 and J2 to cure)
The cures of the six points, bf8a085d1..cd35628c0, -- packages apps db test. Read with git only, nothing was run. All six are cured.
**Accepted with TWO cures that the join has to make (J1, J2 below), each with its test.** Neither bills a wrong amount; both leave a bill or a line unnamed. They sit in functions that batch 279 rewrote, so they are merged by hand there anyway. Names and amounts are invented.

## The six
1. **Billed twice, several units: cured.** `#suppliedFence` asks every record of the row (fence cells, hold, all sources) and stops at the first with a total. Tests: 540.00 alone refused; 200.00 + 270.00 + 270.00 on one draft refused; the way out bills 200.00.
2. **Credit limit: cured.** `owedParts` works from the lines as they will stand; a written mark is a change; `storedLine` reads the mark. Figures right: 314.00 (14.00 over), 464.00 (164.00), 364.00 (64.00); the total written on an open job passes, 150.00 + 150.01 does not.
3. **Deposit: cured.** `billRulesProblem` refuses it on a share button without stages.
4. **0.00: cured.** `agreedPriceOf().nothing`; an empty total is still refused. Slips that wait are still asked.
5. **The undo's number: cured** (`stopNamed`), and a void that let go no longer blocks. This cure opened J1.
6. **Taken parts that wait: cured** for 54.00 alone. One way round is left: J2.

## To cure at the join (conditions of this ACCEPT)
- **J1. An issued bill of ANOTHER record is no longer seen by the undo.** `draftsOf` now asks `billedLines` of the pressed record and its lines only. A step may bill a linked record, or the record a line belongs to (`above`); a line of such a bill is not in that answer, so it counts as "nothing stands" and the undo goes on in silence. Before the cure it was refused.
  *Unit line, "Returned" bills the order's delivery 45.00; the draft is issued as B-104; "Undo returned": the stage goes back, B-104 stands, nothing is said.* It is not billed twice afterwards: the claim holds.
  Cure: ask what stands of the LINES the press supplied (by line ID), whatever record they bill; a line that cannot be found stands. Test: that 45.00, issued: refused; void: goes on.
- **J2. A part that is "never billed" hides one that waits.** `openTaken` gets lines without the never ones, but units of all of them: such a unit has "no price", the answer is `withheld`, and neither the list (earlier stage) nor the closing words say anything. It was so at bf8a085d1 too; I missed it.
  *Seal kit 54.00 waits, a rag of our own 10.00 is never billed, both taken: 54.00 is named nowhere.*
  Cure: pass over units of lines the rules leave out; a unit whose line is gone stays `withheld`. Test: those two parts.

## Join on BATCH-279 (4add99dd1)
Both state or change:
- **`press-steps.ts` `takeBackPlan` / `whatStays` / `keysOfTakeBack`.** `whatStays` stops at a step that left a receipt and has no `acts`: "Bill costs" is one, so EVERY undo of this piece would be refused. It must pass over bill steps whose lines `draftsOf` takes off, and only those. `keysOfTakeBack().records` must name the draft lines and their bills: the later locks are NOWAIT there. The digest holds both `stays` and the removals; the answer holds `stays` and `says`.
- **`unbilled-lines-read.ts`.** 279's `lines()` wraps `billable()` and builds the answer anew: with a line whose item is not chosen it DROPS `waits`. Spread the answer; amount null, `unchosen` and `waits` live together, in `ready()` and `bill-stage-words.ts` too.
- **`credit-limit-kept.ts` `lineChange`.** Keep `marked` AND `write.moved`; the moved line brings its stored mark to the new record.
- **`docgen-bill.ts`.** "Nothing new to bill" carries `nothingLeft` AND `onDraft`; the gateway's branch keeps both. A line without its item takes neither its amount nor a difference.
- **`step-locks.ts`, `record-follows-host.ts`.** 279's order (all keys, coverage, diaries, rows), every key list sorted with `billKeyOrder`; the total's key first, also for the undo.
- **Migration:** 0348 becomes 0362 (or the next free). `staff_member_closed_part` and `staff_part_waits` from 0361's text, plus `kind=rules` in each: 0361 has `moveLines`, `condition` and the rest, 0348 has not. `bookings_of_records` and `open_item_supplied_by_receipt` are new and meet nothing.
- **Readers:** operation 256 is taken, up to 266: 267. Surface 257 and 258 are taken: 259. Shards 675 to 681: 777 to 783.
- Made again: pins, staff kinds, part pairs, schema picture, reachability, `ci.yml`, controls that point at 0348.
- **LINES-MOVE-1:** its `still` asks `agreedPriceOf`, which answers for a marked total after the merge: both records are refused by themselves. No code owed, only the test.

Joined tests owed, figures by hand:
1. "Complete" with 128.00 + 54.00 on a draft, then the undo: the draft is gone; J1; an undo of a list that also holds `collect` is still refused in words.
2. A line does not leave, nor come to, a job with an agreed total of 150.00 (work 214.00 or 80.00), nor does the total itself; also with 0.00.
3. Limit 300.00: a line of 214.00 marked extra moves to another customer-equal job; and a changed customer (LINK-SET-LATER S3) on a job with 150.00 for 314.00 counts 150.00.
4. 54.00 that waits beside a line without its item: both are named; J2.
5. Rent stopped on day 9, unit home on day 14: freight 60.00 waits until day 14; the total of 200.00 covers the rent.
6. Running time under an agreed total is not billed, and the action says so.
7. After the total is issued, lowering, putting back or choosing the item of a covered line bills nothing beside it.
8. Two at one moment, both orders: the closing action against its undo, and against a line move.
9. Every row of the last closed-part text, this piece's too.

## Filed
- Of a bill credited in full and not freed, the undo goes on without a word that this work is billed no more.

# Earlier: the full code review of bf8a085d1 (REVISE)

The one full code review of STAGE-BILLS-1 (the design read of b9d0f089a is at 78d450ee8). Read with git only; nothing was run, so every
point below is from the code. All eight rulings are answered and the record names no code that is missing. Six points, all with small cures. Names and amounts are invented.

## Blocking
1. **Several units: the rent is billed beside the agreed total.** `#suppliedFence` (`open-item-capability-executor.ts`, "never both issued") asks for the total of `fence[0] ?? hold ?? sources[0]`. A charge has no header fence, and for an order with several units its `sources[0]` is the UNIT LINE (`billing-generate.ts`, `supplies`: line, then parent). A line type has no bill button, so no total is found and the rent counts as not covered. The press of the total does not catch it: `billedBeforeTotal` looks at issued bills only, and `openDraftsOf` puts the total on that very draft.
   *Hire of two pumps; 540.00 of rent was drafted by the daily run; then "The whole hire 200.00" is marked as agreed total; Close; Issue: 740.00 goes out instead of 200.00.* With one unit `sources[0]` is the order and Issue refuses.
   Cure: ask over every record the row names (fence, hold, then ALL sources) and take the one that has a total; `coveredSources` then answers rightly for a unit line. Test: two units, rent drafted before, once on the same draft and once on a draft of its own.
2. **Credit limit: a changed mark, or a total that is removed, is never asked.** `credit-limit-kept.ts` was not touched. `lineChange` returns null when only the mark is written; `ownAmount` works from the marks as stored, and passes over an amount written on a line in `notOwed`.
   *Limit 300.00. Work 314.00, agreed total 150.00, the job is opened: 150.00 counts. (a) The total line is archived: next is 0.00, nothing "rises", and 314.00 stands with no question. (b) The total becomes an extra: 464.00, not asked. (c) A covered line of 214.00 becomes an extra: 364.00, not asked.* The other way it refuses falsely: writing the total 150.00 beside 214.00 of open work is counted as 364.00 and refused, though 150.00 will be owed; so is one more covered line.
   Cure: `RecordAfter` carries the mark of the written line as well; a written mark is a change; `notOwed` is worked out from the marks as they WILL stand. Tests: these three figures, and the total written on an open job.
3. **A deposit on a button that names no stages goes wholly to the first section.** `followingDeposit.takenUp` counts a stage that a share button names, or one marked Success. `gateStateIds` is optional and `billRulesProblem` does not ask for it. The tests' button names "In work" and "Done".
   *Deposit 1,000.00, sections 4,000.00 and 6,000.00, both in work, "Bill up to" allowed in every stage: the first bill says 1,000.00 (400.00 is right), the second 0.00 (600.00). In silence.*
   Cure: `billRulesProblem` refuses a deposit on a share button without stages ("say first in which stages it bills").
4. **A goodwill job of 0.00 with parts can never be closed** (ruling 1: 0.00 covers and bills nothing). `parts-out.ts`: covered only where a bill line of the total stands; 0.00 never makes one.
   *Job with 54.00 of filters taken, "Goodwill 0.00, agreed total", File waits for "everything taken is billed": refused for ever, and it names a button that bills nothing.* The only way out is to charge the 54.00.
   Cure: a marked total of exactly 0.00 covers by itself; an EMPTY one does not. Test both.
5. **The undo tells the number of a bill to whoever may not read it.** `press-steps.ts`, `draftsOf`: "What it billed was issued since, on B-104." goes straight to `stop`, without `mayRead`, before the rights of the plan are asked. Its neighbours go through `stopNamed`, for exactly this (LOST-UNIT-2, `lu2-numbers-told-to-who-may-read`).
   Cure: pass `mayRead` and use `stopNamed` with the bill's type. In the same lines: a bill made void with "do not bill it again", or credited in full and not freed, keeps `issued` and not `released`, so the undo keeps saying "Void that bill first, or credit it" when that was done. Go on where the header is void or nothing of the line stands. Test: a person without the right to read bills; one void that let go.
6. **What was TAKEN and waits is not in "Ready to bill"** (ruling 4). `unbilled-lines-read.ts` returns `openTaken(...)` without `waits`; the list drops a record in an earlier stage without them, and the page of a closing action without this step (`bill-stage-words.ts`) reads the same answer.
   *"Seal kit 54.00", billed once the unit is back; the job is closed by an action that has no such step: nothing says that 54.00 is still to come.*
   Cure: `openTaken`'s answer carries `waitsOf` too. Test: that seal kit, in the list and in the words of the closing action.

## Checked and right
- **Total:** one shared answer (`standingOf`); extras on top; never billed left out; empty bills nothing and says so; a second one is refused at save and at the press. Generate, preview, daily run and charge so far ask the RECORD first, also with several units. Work issued before is refused by its number; a void or freed credit lets it be billed again. Mark and expected cost are held once issued.
- **Waiting:** ends however the bookings ended; never booked: billed with the rest, and said; amount lines stand in every live stage and in the closing words.
- **Difference:** only at the price of the expected cost, once, a line of its own, neutral words; lower: said only. **Deposit** where stages are named: 400.00 / 600.00, last cent, partly billed, merely offered.
- **Two people:** the total's key first, one order in lists, buttons, Generate and undo; coverage and rows after them. Issue against the total's press: the press holds the drafts FOR SHARE and reads again; Issue asks after its own locks. No circle found. ADR-0094 point 9 says so.
- **Who:** steps run only from the page (`UI`), with one yes; an automation, file or assistant is refused. The lines pass the button's own rights and company; a missing right stops all of it. No new role, permission, ledger role, account or tax rule.
- **Closed in the real sign-in:** `kind=rules` in the code and in both SQL functions; 0348 differs from 0347 by exactly those two rows; `whenNothing` and `undoes` were closed already.
- **Older releases:** a design without rules takes no new key and bills the same amounts.

## Join notes
- **277:** 0348, readers 256 and 257 collide. `staff_member_closed_part` and `staff_part_waits` start from the LAST text on the tip (0352 or later), with every row plus `kind=rules`; a merge without a conflict loses 277's rows in silence. The same with BILL-PRICE-1 and PRICE-LIST-ANY-1.
- **278:** 0349 is taken. A link set later may be the one a line waits for: ask at the press, with a test.
- **LINES-MOVE-1 (money):** `still` in `lines-moved.ts` knows only prices in shares. It must ask `standingOf` too: neither a covered line nor the total may move (150.00 billed, 214.00 freed on the other job; or 80.00 billed on both). The receiving record passes `requireOneTotal`, and both records the credit limit of point 2.
- **LINES-FOLLOW-1 (money):** lowering, putting back and choosing an item are refused on a line that a stage bill bills or an agreed total covers.
- **RENT-STOPS-1:** "back" is the booking's own state, the rent may stop earlier: collected on day 9, home on day 14, so the freight waits until day 14; one test. The undo of a list that holds a collection takes the stop back or is refused; its keys follow `billKeyOrder`.
- **CLOCKS-1:** reader 256; the time key stands second, after the total's; running time under an agreed total is not billed and the page says so.
- **FACTS-OF-DATES-1, LOST-SAYS-1:** closed-part text and reader 256; LOST-SAYS-1's undo is merged by hand with `draftsOf` in `takeBackPlan`.
- All: pins, staff kinds, part pairs, schema picture, reachability and shards 675 to 682 are made again.

## Tests owed
The cases of points 1 to 6. At the join: LINES-MOVE-1 and LINES-FOLLOW-1 as above. A second company beside it: one company with a total, the same order in the other billed as before. New controls only for points 1, 2 and 5.

## Filed
- Rent of one unit already on a draft: Generate refuses but leaves it, the total joins that draft, and Issue is refused until the rent line is removed by hand. Said, not silent.
- A bill step of an older design now joins an open rent draft (`besideCharges` in any list): same cents, one draft instead of two. Name it in the record.
- A total in another table than the one the credit limit adds up is not seen there: 314.00 of work counts, not the total of 150.00 (or of 400.00). As the limit was set up before; Customize should say it.
- A share drafted by hand up to 90 % is lowered to the stage's 50 % by the press; the review shows it.
- An option marked "never" or "waits" after a line was drafted does not stop that draft unless the line changes.
- An expired hold counts as open until it is released or swept; the line stays named.
- `billedBefore` names bills of other types under the right for this button's bill type only.
