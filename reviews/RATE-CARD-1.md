Verdict: REVISE
d4175e954fe25a86c06aaffd4eb60ed2571e1d3a

Diff read: a970f63e3..d4175e954 (merge-base with BATCH-253 is 3fe4ec9f6, with older-controls-254 a970f63e3). I ran only pure functions of this SHA in a folder of my own: the unit file (11/11), my own prices, an independent hour-by-hour search, and a before/after comparison.
The owner's own four prices are charged correctly in every length I tried. Three things a person reads are untrue, and the first one costs a customer money.

## Blocking

B1. "The cheapest combination of them is charged" is false after the first month when a set has no month price, or has a 4-week price.
- Where: the promise is at `component-registry.ts:2259`, `booked-record-draft.ts:784` and in the drafter text of `ai-draft-kinds.ts`. The cause is `pricePlan` (`booked-record-draft.ts:388`): it states no `pricingWindow`, so the engine prices each calendar month from the hand-over on its own and cuts weeks and 4-week blocks at the month's edge.
- Day 100 / week 400, out 35 days from 4 May (exactly five weeks): charged 2,300.00 (4 weeks + 3 days, then 4 days as a week). Five weeks cost 2,000.00.
- The same with 4 weeks 900, out 56 days (exactly two 4-week periods): charged 2,100.00, not 1,800.00. Billed every 28 days, the bills are 900.00 and then 1,200.00.
- All five ticks (25/100/400/900/1000), out 56 days: 1,900.00, not 1,800.00.
- Over lengths of 1 to 120 days, day/week is dearer than its cheapest combination on 80 of them (worst 400.00), with 4 weeks on 84 (worst 800.00), all five on 40 (worst 300.00). The owner's four prices: never dearer than days and weeks alone.
- The approver reads other words: "Best price across ... in each month window" (`render.ts:519`). The form and the preview never mention the window, and the record does not name the extra cost.
- ADR-0083 line 65 calls this result intended for the engine (36 days, 590), so the arithmetic is not the defect. The promise and the plan this new form writes are.
- Fix: (a) for a rule of SEVERAL prices without a month price, write the existing setting `pricingWindow: 'fourWeek'`. No engine change: with it both sets above equal the cheapest combination on all 120 lengths. One-price rules keep their bytes. The words "N earlier months" (`rate-price-words.ts:197`) must then follow the window. (b) For a set with a month price, say it on the form, in the preview and in the drafter text, for example: "Each month from the hand-over is priced on its own; what is left of a week or 4 weeks does not carry into the next month." If the orchestrator does not want (a) because of ADR-0083, (b) is needed for every set, with the 35-day figure in the record for the owner.
- Tests: 35 and 56 days for day/week, day/week/4 weeks and all five, billed at the end and every 28 days; one control that removes the window.

B2. The invoice line says a longer rate "took over" when it did not, and compares with an invented amount.
- `rate-price-words.ts:177-187` only asks whether the longest rate is used once and something is billed in this month. It never asks whether that rate was already used in the earlier bills.
- Owner's prices, billed every 7 days, back after 9 days. Bill 1 is 400.00 (the week). Bill 2 reads: "The weekly rate took over: 400.00 is billed already, so this bill is 200.00 instead of 500.00." The week was used in bill 1; the 200.00 is two plain days, and nobody would ever have been charged 500.00. After 10 days: "300.00 instead of 600.00".
- 4 weeks at 900 billed every 28 days, back after 30 days: bill 2 for two days says "200.00 instead of 900.00".
- This is an ordinary return, and the sentence is stored on the invoice the customer gets. The amounts are right.
- Fix: say it only when the engine's winning blocks for the time already billed did not contain that rate; otherwise only "... of it is billed already". The tests cover 14, 21 and 37 days, which all miss this.
- Tests: 9, 10 and 30 days as above, and 21 days still says it; a control that removes the new condition.

B3. The record page says money "is billed already" when nothing is billed.
- `charge-so-far.ts:187` collects the reasons of bills it only imagines. For three weeks out, billed weekly, before any Generate, the page shows "Already on an invoice, drafts included: CAD 0.00" and below it "400.00 of it is billed already" and "800.00 is billed already, so this bill is 200.00". `rate-card.test.ts:601` pins these sentences on the page.
- A clerk may believe two bills went out.
- Fix: on this page say what the earlier bills WILL take ("after the bills before it, 800.00"), or give one reason for the whole unbilled time. "Billed already" only for what stored lines hold. Change the pinned text with it.

## My own cases (4 May 2026, 25/100/400/1000 unless said)
| Case | Charge | Right? |
|---|---|---|
| 6 hours / 23 hours | 100.00 / 100.00 | yes |
| 1 day 1 minute | 125.00 | yes |
| 5 days / 8 days | 400.00 / 500.00 | yes |
| 3 weeks; 27, 28, 29, 30, 31 days | 1,000.00 each | yes |
| 32 / 38 days; 38 from 1 April | 1,100.00 / 1,400.00; 1,500.00 | yes |
| two months (61 days) | 2,000.00 | yes |
| no week price: 5 days / 3 weeks | 500.00 / 1,000.00 | yes |
| week 750 (dearer than 7 days), 7 days | 700.00, with a warning | yes |
| hour 0.00, 3 weeks | 0.00; warned that day, week and month are never used | yes |
| back after 9 days, billed every 7 days | 400.00 + 200.00 = 600.00 | amount yes, words no (B2) |
| every 7 or 28 days, 9 to 56 days, three price sets | bills always add up to the whole hire, none negative | yes |
| 31 January + 28 / 29 days | 1,000.00 / 1,100.00 | yes |
| Toronto, 23 h / 24 h over the spring change | 100.00 / 125.00 | as ADR-0083: a day ends at the same clock time |
| Toronto, 25 h over the autumn change | 100.00 | yes |
| dearer prices from 10 May, 45 days | 1,000.00 + 2 x 500.00 = 2,000.00 | yes: a price is fixed at the start of each month |
| no month price, 35 days | 2,300.00 | NO, 2,000.00 (B1) |
| 4 weeks 900, 56 days | 2,100.00 | NO, 1,800.00 (B1) |
Within one month, 320 random price sets and lengths against my own search: 0 differences.

## Non-blocking
- "Day" and "month" are never defined on the form or preview. One sentence: a day ends at the same clock time the next day, a month on the same date of the next month, both from the hand-over. The record's "a day is 24 hours" is untrue on the two clock-change days.
- One price per week alone has the same edge as B1 and is older than this packet: five weeks at 400 are charged 2,400.00. It must keep replaying, so it needs the owner's word.
- The reason goes into the FIRST optional text field of an existing invoice's lines, whatever it is for; the preview does not name it, only the approver's text does. Name it in the preview.
- A price change in mid-hire is not said: the second month just shows other rates.
- A customer with an own price for one rate must type the whole set; a missing one is refused in words. Say so in the record.
- "1 earlier months"; all prices 0.00 gives no note at all.

## Holds
- One-price rules: 28 drafts (7 units x 4 schedules) and their sentences are byte-identical before and after. `timeWindows` is outside the quote digest and absent for one price.
- No hour is billed twice or left out: each bill is the whole price so far less what live lines hold; that code is untouched, and a negative rest is refused.
- No migration, grant or permission; no industry word in runtime code; no older test, control or limit weakened; test lists only grow.

## Controls
The five `original` texts occur once and remove what they name. All 271 control edits that point at touched files still match once. None covers a time past the first month, the "took over" sentence or the record page (B1 to B3).

## Join notes
- Reader 145 is also taken by BATCH-254 (STOCK_PART_RETURN), CREDIT-PART-1, HOURS-TO-BILL-1 and BOOKING-EDGES-1: renumber.
- THREE-IN-ONE-1 already carries this packet: it needs the fixed tip.
- BILLING-FOLLOWUPS-1 changes `charge-so-far.ts`, `billing-generate.ts` and `billing-quote.ts` too; B3's fix sits at the conflict the record names.

## Not verified
PostgreSQL files, the clicked journey, the controls' red runs, typecheck and full CI: read, not run. The B3 text comes from the code and from the packet's own pinned test.
