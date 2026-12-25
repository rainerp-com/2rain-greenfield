Verdict: REVISE
4bd64944dde0545fd6a02c3ae32e334a4339cd12

# MONEY-ASKS-1, round 2 (Critical: money)

Read only, dcc805b93..4bd64944d; nothing was run. Paths are under `packages/postgres-provider/src` unless said otherwise.

B1, B2, B4 and B5 are cured. B3's own example is cured, but a neighbour of it still gives waived rent back in real money (R1). Rule J, new since round 1, hits the refusal of a deposit (R2).

## Round 1, point by point

- **B1 time: gone.** Both the time button and the credit button ask `letGoLines`. 182.00 let go, 2 h to 1 h: nothing to credit. Up to 3 h: 91.00. Billed again: 91.00 / 182.00. With a live correction line beside the waived one, only the live 91.00 goes back.
- **B2 parts: gone.** 10 at 20.00 let go, 3 back, 5 more: 100.00. Billed again: 140.00, once. Rule 3 in 0304 is 0280's text plus one condition (compared line by line). The same without the void is still refused, and a test says so. The stock pages use the same rule.
- **B3 rent: the example is gone** (two months of 600.00, first waived: nothing by hand). Rent billed ahead and let go is no longer given back. What is left is R1.
- **B4 deposit: gone.** The void bill asks for nothing, and 120.00 is named as free.
- **B5 tests: there.** Time, parts, rent, rent billed ahead, shares and a collected charge, each with amounts and with "Bill it again".
- **Smaller points 1, 2, 3, 5 and 6 (words) are done;** 4 now names the way out; 7 is said in the review of a hold and put to the owner; 9 is open (line 3 still says BUILDING); 8 stays, rare.
- **Doors.** Page, assistant, API and spread run the same executors, so they get the same answer. No unchanged reader of billed lines was found that gives money back for goods, time, shares or charges. A lost unit was judged only as a collected charge; the LOST-UNIT branches were not read.
- **Controls.** All 15 match their file exactly once. So do the 508 checked in all: this packet's own, and those of others that point at files it changed.

## Blocking

**R1. Rent: days taken off INSIDE the waived period are given back out of bills the customer does pay.**
- `packages/canonical-model/src/let-go.ts:29-42` (`overOnLetGo`) lays what is too much on the newest line first. That is right when the hire ends sooner. It is wrong when the change lies in the waived days: down time entered later, or a later start. While the hire goes on it is not asked at all: `billing-generate.ts:1346-1358`, last branch, passes the sum on untouched.
- Example A, hire goes on. 30.00 a day, days 1 to 7 = 210.00 on B-1, voided "not billed again". Down time for days 3 and 4 is entered afterwards. The page says "Billed 60.00 more than the time costs so far ... The next bills are smaller by it" (`packages/customization/src/pause-words.ts:89`). Days 8 to 14 are used in full, 210.00, but the bill is 12 x 30.00 - 210.00 = 150.00. The customer gets 60.00 off for days nobody charged him for.
- Example B, hire is over. The same with days 8 to 14 already issued on B-2 = 210.00: 60.00 is too much, it is laid on B-2, and the person is told to credit 60.00 there.
- Example C, 28-day bills. Period 1 = 600.00 waived, period 2 = 600.00 issued, start corrected so that period 1 costs 300.00: 300.00 is asked back from B-2. The record lists this result as a decision (`MONEY-ASKS-1.md`, "newest line first"). It is against its own claim 6: a waived line is 0.00 for whatever gives back. Goods already do it right: `stillBilled` counts such a line as at most what is still out.
- Repair: the same rule for rent. A waived line counts as billed for at most what its OWN days cost now, both in what the engine takes off the next bill and in the ended sum. Where that cannot be told, name no amount: "look at it by hand", never "credit" or "the next bills are smaller".
- Tests: A bills 210.00; B and C ask for no credit; a hire that ends sooner still credits the live bill (the existing 30.00 case). The control `waived-before-invoiced` then has to be aimed at that last case.

**R2. Rule J: the refusal of a deposit rests on a guess.**
- `held-worth.ts:184-196`, `:249-262` and `:510-524`. That money is part of the price, and no security, is concluded from the record type having no Return. The code says so itself ("a hold itself does not say which", file head), and so does the record ("so the type of record decides"). That the lines are complete is guessed too.
- Example: a repair of 150.00 for which 300.00 is held as security for a unit lent by hand: refused, and "add the missing line first" would be a false line. A job whose first line of 500.00 is in and the rest is still being priced: 2,000.00 is refused.
- Repair: where the design does not say that this kind of held money is part of the price, do not refuse. Show the same words before the yes ("comes to 150.00; this is 150.00 more") and let the person decide. Refuse only where the company's design says it plainly, as a mark on the kind of held money.
- Note for the orchestrator: the lane's brief asked for the refusal (MAKE 32) before Rule J. If you rule that the brief stands here, R2 falls away; R1 does not.

## Smaller points

1. `charge-so-far.ts:230`: a sum that is too high with only drafts, none issued, now reads "nothing" where it read "credit". Probably harmless; one line in the record would do.
2. The rent tests hold no down time and no later start, which is why R1 was not seen.
3. The control for B3 is a unit test of the sum only. The PostgreSQL rent test would also turn red with it; name it there.

## For the join

As in round 1, and the record now carries it: BILLED-STANDS-1 must leave out lines on a VOID invoice and run its shares check for "not billed again" too; two migrations are called 0304; `open_item_supply_lines` and `open_item_mark_supplied` are both to be carried from here, and eleven older controls point at 0304.

## Not verified

No test was run; R1 comes from reading the engine (`packages/domain/src/billing/arrears.ts:547-598`), its words and the down-time function in 0282, which refuses invoiced time only when a stopped charge is started again.

---

# Round 1, at dcc805b93 (for reference; its join notes and "not verified" are in the first published version)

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
