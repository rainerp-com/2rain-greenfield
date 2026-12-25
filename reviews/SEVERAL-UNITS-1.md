Verdict: REVISE
dc8a4e9ab63ae119e2356d69a24c56d567f2104b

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
