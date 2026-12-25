Verdict: REVISE
dcc805b932b729bda1118c5bfec5a582f8fd92a7

# MONEY-ASKS-1, full review (Critical: money)

Read only, 50bda0f31..dcc805b93. No test or control was run. Paths are under `packages/postgres-provider/src` unless said otherwise; line numbers are at dcc805b93.

The deposit limit, the two-holds race, the restated SQL, the grants and the ledger reversal look right. What fails is the second half of Void: "Do not bill it again". The packet says that every button, the time engine and the rent engine go on reading the kept lines as billed. That is true for "do not bill it twice". But the same readers also act on "too much was billed" and "goods came back". They now treat an invoice that is void, and that nobody owes, as money the customer was charged. That invoice can be neither credited (0241:134, `creditInvoiceUnavailable`) nor voided again, so the advice given cannot be followed or is wrong.

## Blocking

One cause, four places. One shared question cures it: is this issued, unreleased line on a VOID invoice? (`open_item_lines_let_go` in 0304 already answers it.) A "yes" means: billed for the purpose of not billing again, 0.00 for the purpose of giving back.

**B1. Clocked time corrected down: the person is told to credit money that nobody owes.**
- `docgen-time.ts:681-689`; `corrected-time-plan.ts:204-222` (`standingTimeLines` reads issued and not released), `:388-392` and `:427-430`, words at `:477-483`.
- Example: 2 h at 91.00 = 182.00 on B-1. B-1 is voided with "not billed again". The clock entry is then corrected to 1 h. The time button says "CAD 91.00 was billed too much" and to press the credit button, or to credit it by hand on that invoice. The credit button says "CAD 91.00 was billed on another type of invoice and is not credited here. Credit it by hand there." That is false: it is the same type, and void. Whoever makes a credit note on its own gives 91.00 to a customer who paid nothing.
- Repair: chains whose lines are let go give nothing back in either file, and neither sentence is said.
- Test: after that void and correction, the time button's notes hold no amount too much, and the credit button answers "nothing to credit".

**B2. Taken parts: one return after such a void blocks the rest of the line, and the only way out bills the waived parts.**
- `docgen-bill.ts:1290-1327` and `:1546-1551`; the database says the same in `db/migrations/0280_supplied_shares.sql:176-185` (`supplyReturnedUnsettled`: any claim not released).
- Example: 10 parts at 20.00 = 200.00 on B-1, voided "not billed again". 3 come back, then 5 more are taken (100.00). The press is refused: 3 on B-1 came back, "so no more of this line is billed yet", credit them or void B-1. B-1 is void already and cannot be credited. The one thing that works is "Bill it again" on B-1, which the refusal does not name. It makes the 7 parts still out due again: the next bill is 7 x 20.00 + 100.00 = 240.00 instead of 100.00. The choice is 100.00 never billed or 140.00 billed against the owner's word.
- Repair: a let-go claim is settled in rule 3 (one more condition on `c`, restated in 0304 from its LAST text) and in the `returned` branch.
- Test: that sequence bills exactly 100.00; the same without the void is still refused.

**B3. Rent: after a correction the page asks for the waived rent by hand.**
- `billing-corrected.ts:263,280,289` counts only invoices in open, partly settled or settled; the engine's own lines still count the period as billed, so the next charge is 0.00. Words: `packages/canonical-model/src/charge-balance.ts:162-174`; shown by `billing-generate.ts` (`afterCorrections`) and `charge-so-far.ts` (`balancesOf`).
- Example: month 1 = 600.00, voided "not billed again"; month 2 = 600.00, issued. The hire's dates or use are then corrected with no change of price. The page says: "It costs CAD 1,200.00, and CAD 600.00 stands billed. No charge bills what was credited again: bill CAD 600.00 by hand." That is the 600.00 the owner just said not to bill. (If no other invoice stands, nothing is said.)
- Repair: the let-go lines of the record come off the cost side, or count as settled, in `standingOf`/`chargeBalance`.
- Test: this example says "Nothing more is owed" and names the 600.00 as not to be billed.
- To check with it: a prepaid bill let go and then an early return. The unused-time review sees too much billed, while `unused-time-plan.ts:424` drops the void invoice.

**B4. An agreed deposit is shown against a void bill.**
- `billed-shares-read.ts:190-204` reads no stage; words in `packages/canonical-model/src/bill-share.ts:264-275`.
- Example: line 1,000.00, deposit 300.00, 40 % on B-1 = 400.00 with 120.00 of the deposit. B-1 voided "not billed again". The page still says "B-1: deposit to take off this bill 120.00 ... choose B-1", which has no open balance. The later shares take only 180.00, so nothing tells the person where the customer's other 120.00 goes.
- Repair, smallest: for a void bill do not say to take it off; say that 120.00 of the deposit is free, to be used on another bill or given back.
- Test: the words for such a bill name no step on B-1 and name the 120.00.

**B5. The claim has almost no test.** Only the button for agreed lines is pressed after "not billed again" (`test/helpers/money-asks-world.ts` sets up no time, rent, taken parts or shares). The record claims "every button, the time and rent engines and Ready to bill" (`MONEY-ASKS-1.md:18`). Expected: for time, taken parts, rent, shares and a collected charge, one test each with amounts: void not billed (next press 0.00), "Bill it again" (exactly the old amount, once). The tests of B1 to B4 come on top.

## Smaller points

1. `held-worth.ts` `heldWorth`: work that was let go still counts as worth. 182.00 waived still lets 182.00 be held for it. Too wide only, never blocks.
2. `held-worth.ts:325`: `company` is asked for and never used. If a linked record could stand in another company, its amounts would count and be told. Filter by company, or remove the field and say why it cannot happen.
3. `docgen-invoiced-guard.ts:215-223` and `:455-466`: a record with one let-go line and one issued line is told "Void all of them first", including the bill that is void already.
4. 0282 `booking_time_invoiced`: pauses and dates of a hire whose bill was let go stay locked as invoiced (`booking.stopInvoiced`), and nothing names "Bill it again" there.
5. A second Void with "not billed again" on a voided, released invoice is refused with "nothing would be billed again", not with "not open": the lines are asked before the stage. Harmless, but the wrong reason.
6. A record type that hands nothing over is refused a security above its price (a 150.00 repair with 300.00 held for a lent unit). A job still being filled in (first line 500.00) refuses 2,000.00. Both follow from the brief and the first is stated by type. The refusal should say the way out: add the line first.
7. An invoice type with sales tax gets no limit at all, so most companies that charge tax get none. Declared in the record; it belongs in the report to the owner in plain words.
8. Several holds in one confirmed list take the ledger lock and the per-record lock alternately; two such lists crossing can deadlock. Rolled back, rare.
9. `MONEY-ASKS-1.md:3` still says BUILDING.

## Checked and found right, by reading

- **Limit at every door.** The check is in the only place that writes a hold (`#issueTarget`), so page, assistant, API and steps share it. It is asked again under the lock for that record, so two holds of 100.00 against 150.00 left cannot both pass. No other writer of holds was found; bank matching makes none.
- **Ordinary business.** Something handed over that comes back is not limited (500.00 security on a 300.00 hire passes). Several deposits add up; money used or voided is not counted twice; another currency is not compared, and the review says so.
- **0304.** `open_item_mark_supplied` equals its last text (0262) plus one branch; no guard is lost. New tables are append-only, with forced row security and nothing for PUBLIC; functions are for the runtime role. "Bill it again" checks Void's own right in the document's own company, the revision and the stage, and works once (row lock and primary key).
- **Books.** The reversal does not depend on the answer, so both answers post the same.
- **Older callers.** `{}` still bills again, as before. The page's yes is bound to the exact answer shown.
- **Rights.** Nothing wider. Refusals give no figure to a person who may not read those types.
- **Return credits, margin, merge** treat a let-go line correctly.
- **Controls.** All 10 are aimed at the named rule; the three older ones moved to 0304 keep the same change.
- **One shop's habit.** None: no new switch, type name or fixed word of a trade.

## For the join

- **BILLED-STANDS-1** (at 4cb200fa6): `billed-stands.ts` `billedLines` takes every issued, unreleased line and never reads the invoice's stage. With this packet: (a) a job whose 182.00 was let go cannot be cancelled; (b) `laterSharesStand`: if 33.01 is voided "not billed again" first, it still "stands", so the 33.00 before it can never be voided. It must leave out lines on a VOID invoice. Both edit `#void` and `docgen-invoiced-guard.ts`; its shares check must also run for the "not billed again" answer.
- That file's question ("issued and not credited") is the natural single home for the repair of B1 to B4.
- **SECTIONS-ONE-BILL-1** also has a migration 0304 (`0304_raised_over.sql`): one must be renumbered and the schema snapshot remade. It moves code in `docgen-bill.ts` and `docgen-capability-executor.ts`, which `held-worth.ts` leans on.
- `open_item_mark_supplied` must be carried from here. CI shards, CLASSIFIED and the table count will clash.
- PROOF-2: MAKE 32 and REPAIR S38 are to be turned at the join, as the record says.

## Not verified

Nothing was run, so amounts in the examples come from reading the code. Not settled: whether a link may point to a record of another company (point 2), whether the database's default isolation (read committed, which the hold's second check under the lock relies on) is ever changed, and what the unused-time button says after a let-go prepaid bill (B3, last line).
