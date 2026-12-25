Verdict: ACCEPT
6db97bf02801e2f486587c15a37093b0386a76d3

REREAD of SEVERAL-UNITS-1 after 4389400679: the lane's own commits and the crossings in its merges of BATCH-273 (cc216395a0, then d977a47d0). After code 88eea45b4 only the record changed. Read only: no test or database was run here; test results are the lane's claims. BATCH-273 itself was not read again.

1. **Locks: right.** Generate takes every line by ID, then the order last, also when the order has a charge of its own (`billing-generate.ts`, `for (const parent of [false, true])`, `sources.delete(key)`). Issue takes everything that is above nothing first, by ID, then what lies above it, over all its rows (`open-item-capability-executor.ts`, `above`). That is the order of Hold, Return, line edits with totals, steps and direct delivery. Proof 5 is turned round. A new test runs the real Return and the real line edit beside the real Generate and Issue, and asserts that PostgreSQL ended none of them. It also stops a third connection at the order, so both doors are truly waiting.
2. **Daily run: right.** A page may take 10 s; then its orders are looked at one by one, 12 s each. One that is too slow is listed by name ("takes too long to work out", with the day) and the list goes on behind it. Its own step has its own 60 s. The items are unique for each day, so it is looked at again the next day. The longest path (20 + 14 + 12 + 12 s) stays inside the 60 s. Tested with a slow order before a normal one; both were billed.
3. **More than 25 lines: right.** The "not handed over" pass runs once, after all groups were read. A line that stops the press therefore says its reason first, and no unit is named twice. No test has over 25 lines with a unit that is not out; the code is plain enough.
4. **The ten join points.**
   - 1 Migration: 0325. Compared as text: `staff_member_closed_part` is 0324's and `staff_part_waits` is 0320's, their last ones, each plus only this lane's `within` lines. Nothing closed in 271 to 273 opens again. The lists in TypeScript agree.
   - 2 Reader 227: another catalog, listed in its rung table.
   - 3 and 4 "Do not bill it again": kept for each unit, on the page and in Generate. Tested: 720.00 voided and let go, then only the third unit at 180.00, page and draft equal; billed again later, once each. A let-go unit whose hand-over is then taken back stops no other.
   - 5 Refusals name the voided invoice and "Bill it again", never "void it first". Tested.
   - 6 Closing asks once. Tested on the page.
   - 7 Steps: no step can remove a line, agree a price or generate charges; a unit test holds the list of steps, so a new one must be decided.
   - 8 Shares beside units: 400.00 and 920.00 on two drafts, neither takes the other's lines, through issue, both ways of voiding and billing again. Tested.
   - 9 Tax kind and "goes on from": given the lines of one unit only. Tested.
   - 10 Income over months: neither answered in the record nor tested. By reading, each line carries its own period; see Filed.

## Filed (no round)
- Point 10: one test of an order with two units whose income is booked over months, in the batch that joins this.
- `withinLimit` in `prepared-bills.ts` looks at its time only when the read throws. The one-record read turns a timeout into "cannot be worked out", so on a very slow database such orders are listed too many, never too few; their own step decides.
- `packet/BATCH-273` has moved past d977a47d0 (d42f5db7b6 now); the joiner merges the rest.

---

# Earlier: the CODE review at 4389400679f093ed2f3fbe58ac1a31ae2f104cd6 (ACCEPT)

CODE review of SEVERAL-UNITS-1, slices 1, 2a and 2b (merge base 7d5a73a14). Read only: no test, database or build was run, so every "holds" below is from reading. Not read in full: `packages/customization/src/render.ts`. Invented numbers.
Short names: BG = `packages/postgres-provider/src/billing-generate.ts`, EX = `packages/postgres-provider/src/open-item-capability-executor.ts`, SF = `packages/postgres-provider/src/charge-so-far.ts`, MR = `packages/postgres-provider/src/module-runtime-interpreter.ts`.

No wrong amount, no unit billed twice and no unit passed over in silence was found. One thing is the wrong way round (the row locks, next section). It heals itself today, so it does not cost a round, but turn it round when joining: two loops and one test.

## To put right at the join: rows are locked in the opposite order to the rest of the product
**This was my mistake.** My design review said "the order first, then lines by id". The product's one order is the other way: a line, then what it belongs to.
- Now: Generate locks the order's row, then the lines (BG:3313, `for (const parent of [true, false])`). Issue does the same (EX:3500, `for (const own of [false, true])`).
- Everybody else takes the line first: Hold, Hand over, Return, Exchange (`db/migrations/0056_booking_lock_order.sql:1-7`, `0059_booking_fulfilment.sql:308`); an edit, archive or move of a line on an order with totals (`lockTotalledParents`, MR about 9262); every press with steps (`step-locks.ts:321`); ADR-0094 point 9: "No writer takes a header and then an existing line row".
- Example: Generate holds the order and walks 60 lines. Unit 40 comes back: the return holds line 40 and waits for the order; Generate reaches line 40 and waits for the return. PostgreSQL ends one of them after about a second.
- Why it is no blocker: the one that is ended is rolled back whole and tried again once by itself (`request-context.ts:74-95`; Generate, Issue and record writes through `trust/postgres-trust-service.ts:230`, bookings through `booking-capability-executor.ts:864`). Normally a person sees a delay. Two such meetings in one press would show an error; nothing would be half done. If Generate is the one ended, its whole work runs again (17 s measured at 60 units).
- Fix: in both places lock every line first, by ID, and the order (or other parent) after them. Leave the rest: coverage row, draft, rows, booking cursors in one call, agreed prices last.
- Test: `test/helpers/several-units-locks.ts:412` ("5. a line before its order: they stop each other") names the product's own order as the wrong one; turn it round. The case before it (order held, then a line waited for) is no door of the product. Add the real pair on two connections: a Return, and an edit of a line on an order with totals, each stopped between line and order, beside Generate and beside Issue.
- The record's "ALL SIX HOLD" is therefore not right for proof 5.

## The questions
1. **The 13 points of the design review: all closed**, apart from the row order in point 2. Checked in the code: left out and named (short closed list, anything else stops with the unit's name); one call for all cursors; removed line; one draft for each business day a period ends; one Generate on the order and the run's list; one row for each order in Ready to bill; 60 units (limits 120 lines and 600 periods, refused in words); not billed two ways; both stages; the order's own fees; customer kept after billing; "unused time" on a line; words and tax code for each line.
2. **Money by hand.** 3 x 90.00 = 270.00 and 5 x 90.00 = 450.00, together 720.00. The exchange stays one hire of 5 days: 450.00. Billed ahead 1,500.00 + 12 % = 1,680.00; back after 22 days, three weeks and a day = 1,300.00 + 156.00 = 1,456.00; given back 224.00, of that unit alone. Deposit 200.00 + 270.00 + 450.00 on one draft. Month and 28-day prices, down time and late units use the one-record calculation, once for each unit from its own hand-over. Removed from a draft: its charge comes off and the draft of the others can be issued. On an issued bill: refused, and the invoice is named. Void, then Generate: each unit once.
   Cents: a percentage is rounded for each unit (three units of 10.05 at 12 % give 3 x 1.21 = 3.63, not 3.62). That is right, because each unit has its own line and its own credit. Tax is still rounded once for each document (`document-tax.ts:18`), unchanged.
3. **Locks:** the section above. Also yes for batch 271: `lockDirectOrder` (direct delivery) takes line, then order. No other opposite pair was found.
4. **Rights:** the order's one sum needs the read rights of every part, otherwise it is withheld. Unit names are read with the viewer's own rights. `billing_used_units` checks company and price rights. The daily run asks its holder's rights again for each item.
5. **Left out and named** hides no unit that should be billed. A unit that was handed over is never called "not handed over". Closing adds up the units and names what is not billed.
6. **RULE J** holds: the stages of a line come only from the booking rule's named stages. Without them a line is billed in every stage, and this is said before the yes. A shortcut between stages changes nothing (tested).
7. **Without a price on a line** the design keeps its bytes: reader 227 and the new parts appear only with `within`. Closed in the real sign-in, in the form and in the database. One change touches everybody: the row order in Issue.
8. **Daily run past 60 s:** the item is rolled back whole, leased again after 5 minutes, at most 3 attempts, looks for its receipt first, then stands as "stopped" with words on the list a person sees. The listing and each item have their own 60 s, so the measured 66 s is two limits. Weak spot: an order whose own figure takes over 60 s to read stops that day's list at its place, so later orders are not listed that day. Measured: 10 s at 60 units; my estimate at the limit of 120 lines is 20 to 25 s.

## For the join with 271 to 273 (read at 69b484337, which holds 271 and 272)
Git conflicts in `billing-generate.ts`, `staff-review-kinds.ts`, `ci.yml`, `package.json`, `run-matrix.sh`, `db/schema.snapshot.json`, `reachability-producers.ts`, `expected-red-live-target.test.ts`, two PostgreSQL tests and the evidence files. What joins without a conflict and still needs a person:
1. **Migration 0304 is taken** (271 uses 0304 to 0316, 272 to 0322, 273 to 0324). Take the next free number, and restate `staff_member_closed_part` and `staff_part_waits` from their last text there (0324 is the last file that states them). This lane's copies would drop the closed parts of 271 to 273.
2. **Reader 227** is also `COMPANY_BUDGET_OPERATION_READER`. That is another catalog; check that the rung table allows it.
3. **Void "do not bill it again" (MONEY-ASKS-1)** speaks of a whole invoice, which now holds several units. In `reviewChargeBinding` keep `waived`, `untold` and `blocked` for each unit. Test: 270.00 + 450.00 issued, voided without billing again, then a third unit: only the third is drafted, and the page agrees.
4. **`leftOutWhy` and `stillIssued`** (SF about 892, BG about 2950): use `withoutLetGo` here too. A unit let go by a void counts as issued, so if its hand-over is then taken back it could stop the whole order's press.
5. **`docgen-invoiced-guard.ts`:** `invoicedWords` has a third argument now, and `requireChargedKept` must pass it and leave out let-go lines, or it tells a person to void an invoice that is void already.
6. **BILLED-STANDS-1 (`refuseBilledMove`, `workGone`):** cancel and close of an order whose units are billed, beside this lane's closing words: one question, not two.
7. **Steps in one press:** a press that already holds the order or a line and then removes a line, or publishes an agreed price, takes the coverage row after the record rows; Generate takes it before. Take coverage in `lockStepKeys`, before the rows.
8. **Shares of sections (`lockShareDraft`, `openShareDraft`):** an order billed in shares and by units. Test that neither joins or withdraws the other's draft, and that it is not billed two ways.
9. **Tax rules (`taxKind`, `goesOnFrom`):** each unit's line keeps its own kind and reason. `chargeGoesOnFrom` is given the lines of one supply; keep it one supply for each unit.
10. **Income over months and `unused-time-plan.ts`:** `earnedThrough` and the way back, for each unit.

Test together: the lock pairs above with direct delivery and one press with steps; 60 units with the readings of 273; one order with a share, a deposit and two units through issue, void both ways and bill again; company B without line prices keeps its bytes.

## Filed (no round)
- SF 1161-1185: the "not handed over" loop runs over ALL lines inside each group of 25. With more than 25 lines, a later unit that is not out is named twice, and a real refusal on such a line stays unseen on the page although Generate stops for it. Put the loop after the groups. The amount is not affected.
- `chargedTwiceProblem` also refuses a monthly fee of the order beside unit prices; in words, but wider than needed.
- "Generate its charges on the record first" is said for a line with more than 60 periods; the press is on the order.
- A line whose booking was cancelled is called "not handed over yet".

---

# Earlier: the DESIGN review at dc8a4e9ab63ae119e2356d69a24c56d567f2104b (REVISE)
Its advice on the lock order ("the order first, then lines by id") is wrong; see above.

Design read of `docs/execution/packets/SEVERAL-UNITS-1.md`. Read only: no test, build or database run. Invented numbers. Way A is right. The record is not ready to build from: "one draft, all or nothing" can block an order for good, and three of its statements do not match the code. No new way of booking is needed to fix any of it.
Short names: BG = `packages/postgres-provider/src/billing-generate.ts`, EX = `packages/postgres-provider/src/open-item-capability-executor.ts`, SF = `packages/postgres-provider/src/charge-so-far.ts`, CM = `packages/canonical-model/src`, CZ = `packages/customization/src`.
Example order: unit A 90.00 a day for 3 days = 270.00, unit B for 5 days = 450.00, together 720.00.

## The provisional rulings
1. Way A: right.
2. Slices 1 and 2 live together: right. Slice 1 alone must be refused at going live, not only agreed on paper.
3. Generate on a line bills the whole order: right, but only with 1, 5, 6 and 9 below.
4. Each unit's 28 days from its own hand-over: right. Consequence to accept or answer: the daily run then prepares several invoices for one order (4).
5. Slice 4 after 1 and 2: right. The value stands on the ORDER, so the condition must read the parent. "Never both" holds only if the field is required, or a line whose order has no value is refused in words.
6. Slice 3 waits for the lost-unit work: right.

## Must be answered before building
**1. One unit with nothing to bill blocks the whole order.** "Not handed over" is an ERROR, not "nothing due" (BG:421, 445; `packages/domain/src/billing/service-use.ts` "none has use"); a hand-over taken back always refuses (BG:912-945). Today that hurts one record.
Example: A is back (270.00), C goes out next week: Generate drafts nothing until C leaves. Or C's hand-over was taken back at the gate and nobody uses C again: B's 450.00 can never be billed.
Answer: a short closed list is "left out and named": not begun, taken back or back before its start with nothing standing billed (`leftOpen`, SF:216, decides this already), a cancelled booking. Every other refusal stops all. A unit with a live line on the shared draft is never just left out: its lines come off first. The advice at BG:937, "archive that draft, its lines first", must change: on a shared draft it throws away B's 450.00 too.
Test: A back, C not out: 270.00 and "C is not handed over yet"; then C's hand-over taken back while drafted: C's line gone, A's stays.

**2. Issue and Generate can stop each other dead.** The booking fence is built to lock ALL its cursors in one sorted call (`db/migrations/0059_booking_fulfilment.sql:1139-1163`; `booking-owner-usage.ts:138`). Both callers call it one unit at a time, in their own order (BG:2817; EX:3566, rows of `open_item_supplied_of`, 0082:114, without an ORDER BY). `billing_agreed_lock` says it is "always the last lock" (`0290_priced_by.sql:228`); with two units it is taken between two cursors. One draft for one unit hides both today.
Example: prepared drafts of period 1 and period 2 both hold A and B. Two people press Issue: one holds A and wants B, the other holds B and wants A. PostgreSQL ends one, and the callers report "the record changed", which is false. No money is lost, but at 20 units it will happen.
Answer: in both, collect every cursor into ONE call for each binding, then the agreed-price locks sorted by record, last. Lock sources once each, the order first, then lines by id (today BG:2807 would go line A, order, line B, order; a writer that holds the order FOR UPDATE and then writes its lines, as copying lines does, meets it the wrong way round).

**3. A removed line leaves its charge behind.** Archiving refuses only a live booking (`0303_clock_fix.sql:513`); `docgen-invoiced-guard.ts:51-77` knows Bill and Collect lines, not price-rule charges.
Example: A back, 720.00 on the draft, line A removed. Issue refuses (source gone). An order Generate that reads the live lines never sees A again, so A's 270.00 is never withdrawn; taking the invoice line off by hand makes Issue refuse too (EX:3469). B's 450.00 is stuck until the whole draft is archived.
Answer: Generate also reads the charge rows of lines that WERE on this order and withdraws their lines that are not issued; an issued one stays. Refusing removal while a charge stands is smaller and also acceptable. Same for archiving the order.

**4. "One draft for each order" is not true for the daily run.** `invoicePerPeriod` (BG:3175) puts lines together only when their periods end at the same instant.
Example: five units out at 09:00, 09:10 and so on: five prepared invoices every 28 days.
Answer: for lines of one order, group by the company's calendar day of the period end; units out on different days stay separate invoices, and the form says so. One draft for each press by a person holds.

**5. Whose Generate is it? "No migration expected" is not safe to say.** The compiler lets rules share a Generate only when they read ONE record type (`packages/compiler/src/billing.ts:352-376`; also BG:646). Two operations, order and line, break the prepared-bill functions: they look for `action_id = generate` and the item's own record (`0291_prepared_bills.sql:203-204`), so the run's own draft is taken for "a person's" (`refuseAnothersDraft`, BG:3258), and a failed order stays on the list up to 40 days though its lines were billed (0291:236-250).
Answer: one Generate for the order family, asked for the ORDER by page, list and run; the line's button calls the same one with its parent. Restate the 0291 functions for "this order or a line of it". Plan one migration number.

**6. Ready to bill checks the wrong amount.** The list would show lines, 270.00 for A; the press compares that with everything it drafts (BG:2580-2593).
Example: tick A: "The amount is 720.00 now, not 270.00", every time. Tick A and B: the second always fails.
Answer: one row for each ORDER with the order's sum; the run lists orders too.

**7. 60 units.** Three ceilings meet. (a) `MOST_PERIODS = 60` (`CM/billing.ts:14`) counts the WHOLE press from list and run (BG:2528-2549): 20 units with 4 periods each = 80, refused with "Generate its charges on the record first". (b) The page reads refuse more than 50 records (`0253:18`, `0227:28,63`) and "charge so far" takes 25 (`CM/surface-list.ts:185`), 120 shared periods and 2 seconds (SF:115,120), so an order of 60 shows no figure. (c) Reviewing one by one reads terms for every unit; from the timing written in 0227 I expect many seconds with 61 rows locked. Not measured.
Answer: count periods for each unit; read in pages of 50 or fewer; read the terms once a press; measure 60 before fixing the design. If a ceiling stays, bill the OLDEST periods first and say what is left, never a dead end. Show the order's sum, or "too many to show here", never a part as the whole.

**8. One way of billing for each line: a refusal that protects something now lost.** Lines could not have a time price, so nothing checks for it. `billProblem` (`CM/document-generation.ts:1352-1366`) compares Bill buttons only; the "bill it one way" check at `CZ/apply/billing-binding.ts:377-384` asks about Collect only; `billedTwiceProblem` (`CZ/billing-binding.ts:253`) looks at ONE type.
Examples: "Bill lines" on the order takes A's agreed 270.00 and Generate takes 270.00 again: 540.00. A job line that books a technician for 3 hours is billed by time while "Bill time" bills his clocked 3 hours: twice.
Answer, in slice 1, both orders of doing it: a line table has a time price OR a Bill button; record and lines are compared as one family, as the design says for agreed dates; a line that books a PERSON gets no time price while the record or line bills clocked time.

**9. The order's stage and rights are not asked.** `stageStop` (BG:790) reads the billed type only. An order that may be billed from "Agreed" on would be billed through its lines while still a quote. Closing the order loses its warning: `apps/web/src/move-unbilled-warning.ts:90` asks for the order's own price rule, finds none and says nothing, with B's 450.00 unbilled. Generate's right stands for each type, so a press on a line would also draft the order's fee.
Answer: ask the stage of the order AND the line; add up the lines in the closing warning; whoever lacks the right to one part gets nothing, by name.

**10. Deposit or fixed fee on the ORDER.** The design is silent. Such a rule sits on the order type with its own Generate and dates, so the deposit of 200.00 lands on one draft and 720.00 on another. The revision check (BG:2489-2496) compares all charges with ONE record, so they cannot simply be put together.
Answer: the order's own rules are the first member of the same press; the compiler demands the same customer field, currency and invoice type; revisions are compared for each record.

**11. The customer of the order changes.** Any charge issued to another customer refuses (`CM/billing-charge-set.ts:383`).
Example: A billed to Alder, 270.00, paid. The order moves to Birch, B is added. A's old invoice now blocks B's 450.00 for ever, unless a paid invoice is voided.
Answer: refuse changing the customer once a unit has an issued charge, in words ("make a new order for the rest"). Only drafts: they are drafted anew for the new customer, as today.

**12. "Only its PRICE is refused" is not quite so.** Credit for time billed ahead is refused on any line (`header()`, `CM/document-generation.ts:836-858`), and the compiler demands that button beside such a rule (`packages/compiler/src/billing.ts:315`). A line billed 28 days ahead and back after 10 has no way to give 18 days back.
Answer: open that one credit button for a priced line in slice 1, or refuse "in advance, with time given back" on lines in words. The rest of `header()` stays closed.

**13. Words and tax.** Invoice words are set only for some rules (`CZ/booked-record-draft.ts:1126`), so "Unit 1, P-1, 1 to 4 June" does not appear with one plain daily price: two bare amounts. Make them always on for lines. A tax code kept in a field is read from the billed record only (`draftLinesProblem`, `CM/open-item.ts`; BG:558): a code on the ORDER is refused with a sentence that does not help. Say "put the code on the line"; reading it from the order is a tax question for the orchestrator.

## What holds, checked in the code
- Customer and currency from the parent, both revisions fenced. Charges are kept by record and rule, so A's periods never cover B's.
- A unit added later joins the open draft. Void frees every unit on the invoice, each billed again once.
- Exchange, corrections, pauses, early end, minimum term, a price for each kind or customer, the agreed price, the 28-day rule and the lock of billed days all work by the billed record, so by line. A minimum for the whole ORDER does not exist. A kind is read from the line or its unit, not from the order.
- Credit limit counts by source line, not twice. Approval above an amount now sees 720.00 instead of 270.00 and 450.00: stricter, correct; say it in the form.
- Two Generates queue on the order's coverage row; `billing_coverage_lock` takes it without a migration. Generate and an agreed price: no cycle if the order's row comes first. Merging two customers does ask finished lines for unbilled time.
- Company B: with no priced line nothing it has changes, provided 5 leaves one-record rules byte for byte as they are. The changed lock order touches everybody: run the existing billing tests over it.

## To prove with two connections before building
1. Two Generates, one on the order and one on line B: one draft, two lines, 720.00.
2. Two Issues of two drafts that share A and B, under a price-by-kind rule, supply rows in opposite order: no deadlock.
3. Issue of period 1 against the daily run for period 2 of the same units.
4. Generate against the return or exchange of B: one waits; the bill has the old or the new use, never half.
5. Generate against editing the order, editing line A, copying lines in, and removing A. A line added meanwhile is left for the next press.
6. Generate against Void, and against a price agreed on A.
Each needs a control in which the lock is taken in the wrong order or left out and the test goes red.

## Slices
- Slice 1 is the right size with 8 and 12 added. Until 2b it refuses prepared bills on lines.
- Slice 2 is too big. **2a**: the one Generate, what is left out, removed lines, order fees, stage and rights, and the lock order in Generate and Issue (1, 2, 3, 5, 9, 10, 11, 13). **2b**: daily run, Ready to bill, preview, "charge so far", closing warning, 60 units (4, 6, 7). Built and reviewed apart; 1, 2a and 2b go live together.
- Slices 3 and 4: right as they are.

## Not verified
The [spike] results; the time of 60 units; merging two ORDERS that both have priced lines; where the place for tax is taken from (T3A and later are not on this base). The branch has moved on (e96da5473 adds tests); this review is of dc8a4e9ab only.
