Verdict: REVISE
895846d5ec554870f5b25241b3d9da14ce3b9bdd

First round. Read: the packet's five own commits up to 55c2cab88, then 895846d5e (the lane's merge of RATE-START-1 48c013864, which moved this packet's "made again" check in front of the quote). Batch 256 and RATE-START-1 themselves were not reviewed. The pure functions of this SHA were run with node in a folder of my own; no pnpm, no database. "Running" and "STOP (work in progress)" in the record are not counted.

The main path is right. An early hire is billed while it is out, from the start the rule names, and adds up. Two things block: billed time is priced again after a second change of the start, and nobody tells the person at the counter that early hours cost money.

## Blocking

**B1. The second time the start moves, time that is already billed is priced again.** (Money, silent.)
`coverageEvidence` keeps ONE start, that of the first live line (`billing-charge-set.ts`, `kept('startedAt')`), and `movedTermPins` (`moved-start.ts`) carries only the prices pinned under that one start. A bill made after a first correction was counted from another start; its prices are not carried.
Rule "Charge from the hand-over", one price of 100.00 a day, billed every 28 days, unit still out:
1. Out 60 minutes early. Bill 1: 2,800.00, issued.
2. Hand-over corrected to 70 minutes early. Bill 2: 2,800.00, issued.
3. 200.00 a day is published with an earlier "Applies from".
4. Corrected to 80 minutes early, or simply put back to 60. Generate charges asks **2,500.00 more for the same 56 days**.
Four prices, month by month: 2,000.00 billed, 1,000.00 more. An hourly price, prices tripled: 36,625.00 billed, 36,000.00 more. One stretch: nothing (its own key, `pricedAt`, holds).
- It does not need a corrected hand-over, which no page offers today. Under this rule the AGREED start is the start when the unit went out on time or late, and that is an ordinary edit of the record: 09:00, bill, 08:00, bill, 07:00 (or back to 09:00) gives the same 2,500.00.
- At random, two changes with a bill between, prices raised in step 3, every change at most 2 days: 33 of 57 finished hires were asked for more than the first prices give. With one change of at most 2 days, as the lane tests it, billed time kept its price; one of 10 days priced 7 billed days anew (one price, 100 to 200).
- It contradicts claim 3, "billed time keeps its price" in the record, and the ADR.
Fix: carry the pins from EVERY start a live line was counted from, the oldest issued line first; a new opening takes the first pinned one it meets. I tried this in my copy: all 20 fixed sequences ask nothing more, and so did every random one with changes up to 2 days. Changes of a week or more can still miss a part of a pricing month: list that or refuse it aloud.
Tests: the sequence above and "put back", for one price and month by month, pure; one through PostgreSQL by editing the agreed start; a control that goes back to one start.

**B2. Under "Charge from the hand-over" the person who hands over is not told, before the yes, that the early time is charged.**
The approver reads it once, when the rule is made. Hold, Change hours and Hand over say nothing, and the first words about it are on the bill. The join note makes it worse: BOOKED-STAGES-1's `hoursNotBillable` is today the only sentence there, and the record says to skip it for every rule with `earlyHandOver`. A clerk then hands over at 08:00 under a contract signed for 09:00 and reads nothing.
Fix: do not skip, say the true thing. From the hand-over: "The contract starts at 09:00. This time is charged from 08:00." From the agreed start: "Charged from the agreed 09:00; the time before is free." The same reader and the same three places. If it cannot stand on this base, write it as an ORDER for the join (text, places, test, control), not as "must skip".

## The money, with my own model (constant prices)
- Oracle: the old, reviewed path. An early hire "from the hand-over" must equal, line by line (cents, dates, days covered), a hire of today's rule whose record starts at the hand-over; "from the agreed start" one handed over exactly on time. 732 random hires, 5 minutes to 40 days early, ten price sets, weekly, 28 days, monthly, once, one to three units, a pause, minimum term, one-off, recurring and advance fees, billed to the return or the agreed end, both clock changes, pressed at four random moments: **0 differences**.
- About 2,000 random histories (corrected both ways, extended, paused, early, late, returned): the bills equal one bill of the whole hire every time they finish. What did not finish was refused aloud: a credit is needed, or the listed recurring fee.
- 1,954 presses at random moments: never less billed than a fresh hire would have been. Nothing waits longer than the schedule.
- "A billed period moved past this moment keeps its checkpoint": right. The amount never rests on the checkpoint. With every bill voided, or only a stale draft, the start and the prices are chosen anew, as the ruling says. A credited line stays live and is compared.

## Live records and rules
- A rule without the choice keeps its bytes, words and refusal. `startedAt` is written only under "from the hand-over", never compared, and is no migration. Reader 154 refuses older programs. An older form still posts "ask".
- Two people at once, a closed month, tax, terms and the booking are untouched: the coverage lock and the write path are the same. The charge so far, the preview and the line come from the one review; `coverageAfter` keeps the new key.

## Not blocking
- N1. **"Roll it back and make it again to choose" stops hires that are out now.** The choice is part of the price list's identity, so the remade rule has no prices until they are entered again, and EVERY hire already billed under the old one, also those that went out on time, is refused at its next bill until its invoices are voided. Refused aloud, but it is the opposite of the 28-day rule. Say it in the owner note, as RATE-START-1's point 3 does. A hire stuck today has no bill and is freed by it.
- N2. The refusal then says the old rule "priced it another way". Here it counted from another start. Use BATCH-256's `voidingWords` and "or put the earlier billing rules back".
- N3. "There is no time to charge" also stops a once-only fee on the same record: one Generate, all or nothing. Under "from the agreed start" the fee can then be billed only by changing the start, which charges the time too. List it or let the fee through.
- N4. Back before the agreed start, and asked before that hour has come: "not due yet", without the reason. The record says "never a silent nothing to charge".
- N5. "Out since 4 May" stands on the last bill too, when the unit is back. "Out from" is true both times.
- N6. A minimum term and a start fee also count from the hand-over under that choice. The approver's sentence names only the billing periods.
- N7. A once-only price rule shows the sentence about time as well.
- N8. Older than this packet and not to be fixed here: an edited AGREED start prices billed time again under one price or month by month for the other two choices (RATE-START-1's review says the same). "From the agreed start" is offered first, so it will be the common case. B1's fix, with the start kept on every line, would close it; `countedFromOtherStart` must then compare something other than "has the key".

- N9. Older too, found on the way: hour/day/week prices month by month, unit out between 02:00 and 03:00, the spring clock change inside the hire: "Billing cover state limit exceeded", under today's rule as well, and no sentence words it. One stretch is fine.

## Controls
All ten `original` texts occur once. Eight are genuine as they stand.
- `eo2-hour-before-start-left-out` removes two protections at once (the start AND every refusal). Removing `startService` alone is refused aloud. Say so in the claim.
- `eo9-start-not-kept-with-line` proves that the missing key is refused, not that time would be priced again. Honest in the text; fine.
- Missing: nothing goes red when `movedPeriodStart` is taken out, which is the whole of 5fa599eb2. Missing: a second correction (B1).

## Join notes for BATCH-258 (on packet/BATCH-257, seen at cf1686bb8)
- **Order:** this packet (it holds RATE-START-1's last tip and the hand join with 256), then BILL-AT-CAP-1, then BOOKED-STAGES-1.
- **BATCH-257:** conflicts only in `ci.yml`, `package.json`, `run-matrix.sh`, `repository-hygiene.test.ts`, `reachability-producers.ts` and `rate-card.test.ts` (take this packet's side there).
- **Readers, no conflict shown by git:** surface 154 is `STOCK_NUMBERS_SURFACE_READER` and `BILLING_EARLY_START_SURFACE_READER`; the module then refuses to load ("taken twice"). 153 is also `DOCUMENT_SENDING_OPERATION_READER` (another family). Start at 157, each once, and correct "54 !== 154" in `eo6` and "30 !== 153".
- **GENERATE-POOL-1:** merges by itself; `reviewChargeBinding` runs inside `readsOnHeldConnection` and this packet asks for no connection. Never bring `withinHeldStaffSession` back.
- **`otherFormLines`, `usablePins`:** already joined here, in the right places (before the quote; around the coverage). Add one case where both choices change at once.
- **BILL-AT-CAP-1 (a9f2c57a6): they do NOT fit as they are, and it is silent.** I joined the domain files by hand and ran them. `movedPeriodStart` looks for the billed period among the plain 28-day periods; under "as soon as the price is reached" the periods end with blocks of charged time (`reached-periods.ts`). After a correction the checkpoint falls back to the same place at every press and **nothing is ever billed again**: out an hour early, 1,000.00 billed on day 29, corrected to 12 hours late, pressed on days 58, 90, 120 and 200: nothing, 1,000.00 in all instead of 6,800.00. With `orWhen` set, leave the checkpoint where it is (never before the start): then 6,800.00, and my random hires end right; one in about 80 waited one press longer. Without a correction the two agree: 1,822 random hires, 0 differences. The lane's note ("tried") does not have this. It needs a test and a control.
  - Second place, git shows nothing: BILL-AT-CAP-1 returns early for a reached price and never sets 256's `options.owed`; set it there too, or the line counts for every day of its total.
  - `quote.ts`: keep `explained &&` around its `why`. `rate`: keep the "from the hand-over" branch in BOTH catches. Words: `lead`, then its `early`, both also when nothing else fits. `billing.ts` conflicts cut through function ends. Its press for several periods still uses `withinHeldStaffSession`.
- **BOOKED-STAGES-1 (3c44f35f0):** conflicts in `package.json`, `run-matrix.sh`, `booked-record-draft.ts`, `billing-generate.ts`. B2 above replaces "must skip". `billing.returnedBeforeStart` goes into `EDITS_RECORD`, but with charges issued its way out is to void: give it `ELSEWHERE` then. Its limit "not billed until the unit is back" goes only for rules that made the choice.
- **BOOKED-NUMBER-1:** list files only. **BOOKED-STOCK-1:** already in the base.
- **DAILY-STEP:** what is due must be asked of the review, never read from the record's agreed start: under "from the hand-over" a bill can be due before it. `billing.returnedBeforeStart` and the "made again" refusals are a reason in words on the item, not a failure to retry. A corrected hand-over moves the due day, so the day is no part of the item's key.
- After the join run: `early-out*`, `rate-start-corrections`, `rate-rule-remade`, `bill-at-cap*`, `billing-binding-possession`, `charge-so-far*`, all `eo` and `rs1` controls.

## Not verified
PostgreSQL files, controls and clicked journeys (read, not run); typecheck, build, full CI; the pages of BILL-AT-CAP-1 after a join (only its calculation was run); a customer with a price list of his own; more than one hand-over leg in the random hires.
