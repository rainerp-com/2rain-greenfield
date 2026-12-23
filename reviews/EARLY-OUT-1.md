Verdict: REVISE
3b99c061beff385832c55dae8d2eec72fd78b86f

Round 2. Read: the packet's own commits after 895846d5e up to 4368ace3e, then 3b99c061b (record, one test sentence, two random tests made smaller; no code). The merge of BATCH-256 was not reviewed again. The pure functions of this SHA were run with node in a folder of my own; no pnpm, no database. The record still says STOP with GATES_HERE and CONTROLS_HERE; that is not counted.

Round 1's two defects are closed at the cause: billed time keeps its price however often the start moves (B1), and the sentence stands before the yes (B2). The fix brought one new silent money defect: a month that was NEVER billed can take the old price. It is one line in `moved-start.ts`.

## Blocking

**B1. After a start is moved to an earlier day, a new month can keep the old price. Silent, both ways, and only new since the prices are carried.**
`movedTermPins`, `nearestPin` (`packages/domain/src/billing/moved-start.ts`): a pricing month that holds no billed time takes the prices of the NEAREST opening on an earlier start, however far away. The months of the earlier start are only listed up to this moment. In the days between the new month's opening and the old one's, the nearest listed opening is the month BEFORE, which is billed, so the new month gets its price. The next bill keeps it for the whole month.
Example, a rule older than this packet ("ask"), 100.00 a day, billed every 7 days, unit out on 4 May and still out. Only the record's agreed start is edited, an ordinary edit:
1. Start 4 May, bill; start changed to 1 May, bills to 8 June; start changed to 24 April, bill.
2. A new price is published, "Applies from" 10 June.
3. Weekly bills until 25 July: price halved to 50.00, **8,100.00 is billed instead of 6,600.00**: the customer pays 1,500.00 too much for 24 June to 24 July. Price doubled: 8,100.00 instead of 11,100.00.
4. The same hire billed in ONE press on 25 July gives the right 6,600.00 and 11,100.00. So the amount depends on when somebody presses. Without the carried prices every order of presses gives the right amount.
- "Charge from the hand-over", the hand-over corrected once by ten days: 9,100.00 for 12,100.00 (and 9,100.00 for 7,600.00); returned on 30 June in one bill: 6,700.00 for 7,300.00. "Charge from the agreed start", moved 3 days later and then 7 days before 4 May: 9,100.00 for 7,600.00. Month by month: 3,000.00 for 4,000.00.
- Weekly bills and any return meet it most often; 28-day bills too when a period ends in those days (seen at random). "Charged so far" shows the same wrong figure.
- The same rule, without the time of the press: a start typed a month late (4 June, meant 4 May) and corrected gives May, never billed, the price billed for June instead of one published since.
- It contradicts the ADR and the record ("one never priced before chooses its own"), and it is not the listed limit, which is about a month that HOLDS billed days.
Fix: the nearest opening counts only when it is less than a day away (`Math.abs(nearest - opening) < DAY`); a longer move is decided by the billed time a month holds, as now. I tried exactly that: all numbers above come right, the lane's eight generated tests stay green, and in 1,400 random histories only the listed limit (N1) is left.
Tests: the example above, both prices, all three choices, weekly, pressed each week and in one press: the same sum; a return inside those days; the start typed a month late. A control that takes the limit away. The lane's own test missed it because its price-each-month test moves starts by hours only and bills by 28 days.

**B2. A price list that starts between the old and the new start stops the hire with a sentence whose way out does not work.** (Loud, not silent; the ruling asks for a true way out. Same function.)
The carried list is read at the NEW opening (`terms`, `quote.ts`), and `selectTable` refuses it when its "Applies from" is later than that. 150.00 a day "Applies from" 1 May, start 4 May, 8,400.00 billed; the start is edited to 24 April. Every later Generate: "no published price applies on the date it needs one". One does apply, and publishing one from 1 April does not help, because the month is tied to the first list. An hour is enough when a list starts inside that hour.
Before this packet billing went on (and priced billed time anew). The two ways that work, put the start back or void the invoices, are not said.
Fix: read a carried list as of the opening it was first used at, as one stretch does with `pricedAt`; then 24 April is priced by the billed list and nothing stops. Or refuse it by name in the words of `movedAcrossPrices`. Test with "Applies from" between the two starts, for hours and for days: every list in the lane's tests applies "since ever". Same for a customer's price list with a first or last day.

## Money, with my own model
- A daily price followed day by day: each day keeps the price of the bill that first charged it. About 5,000 random hires at this SHA, starts moved up to seven times by 10 minutes to 10 days and put back, three choices, three schedules, five start days (month ends among them) and both clock changes, lists published with an earlier, a present or a later "Applies from", bills left as drafts, issued, voided singly or all: **no billed day was priced again.** The few sums that differed were one day at the edge of a month, moves of 10 to 23 hours, as the ADR says ("only the bounds shift"), and six others; the five I worked out by hand were right in the engine and wrong in my model.
- Refused aloud: two prices in one month (about one hire in four of these rough histories), or a credit when the start moved later. Putting the start back frees it, voiding too.
- Every hire that ran to its return (about 2,700) was billed for each of its days once, whatever happened between: nothing lost, nothing twice.
- A credit note leaves its line live, so it is compared at the billed amount: nothing is billed twice. Read, not run.
- Company, currency and customer: coverage is kept per record, company and rule, prices of another customer are never carried, and the new function sees nothing else. Read.

## One function
- `reviewArrearsCharges` calls `movedTermPins` once for all three kinds of rule; one stretch also keeps `pricedAt`. Generate, its preview, the charge so far (page and list) and what warns before Close all come through `reviewChargeBinding`. No second price rule was found. `mergedPins`, now letting the review win, is the one function both use.
- `movedPeriodStart` is only for rules on the actual time. Harmless: the others need one press more.

## Old records, older programs, speed
- Nothing moved: same bytes, identities and amounts (300 of the lane's hires again; 180 presses of mine on invoices without the new key, units out up to 62 days late, prices changing: 0 differences).
- `agreedAt` is an extra key in stored JSON. An older program ignores it and prices as it always did; reader 154 still refuses the choice itself.
- 60 weekly bills and 20 different starts: 17 ms for a press with one price, 29 ms for one stretch, 166 ms month by month (468 ms with no move). Fine.

## Words and permissions
- The note names hours, never an amount, and reads the record's start from what this person may read; without it there is no note. A one-press action stops at the review only when there is something to say. A direct request and the assistant do not get it (listed).
- "Its start was moved by a day or more" is untrue in one corner: a start moved by two hours across the spring clock change (01:00 to 04:00) with two prices is refused in these words. Say "was moved".

## Controls
- All 16 of this packet, and those of RATE-START-1 and COST-MANY-1, name a text that occurs once. eo2 (both), eo5, eo9, eo11 to eo15 remove what they claim; eo9 now says that it proves a refusal.
- `rs1-other-form-billed-anew`: honest. Without the check nothing is drafted in its cases any more, and it says so. It would prove the money again with a unit handed over some days AFTER its agreed start: one stretch opens there, where no price is carried. Better, not required.
- Missing: B1 (nearest opening) and B2.
- 900 random hires became 600 and 250 became 150 in the last commit. The counters still demand 100 of each kind. Acceptable; the new cases of B1 matter more.

## Not blocking
- N1. The listed limit ("a month that holds billed days keeps their price") goes further than it reads: ONE billed day, after a move of one day, or even one billed HOUR, after a move of five days and an hour, decides the price of the whole new month (3,100.00 instead of 6,200.00). Give the owner this example, or let a part below one day not count.
- N2. N3, N4, N5, N7 and N9 of round 1 are listed. Fine.

## Join notes. EARLY-OUT-1 should wait for BATCH-259
- Not now: it is REVISE, and BATCH-258 (seen at fa2fb21e9, newer than 938225d38) already holds BILL-AT-CAP-1 and runs its last gates. The join is a hand join in the money code. Let this lane bring its branch onto the FINAL 258, as MERGE-RECORDS-1 does. Until then 258 keeps the older behaviour (an edited agreed start prices billed time again); its record says so.
- Against 938225d38 fourteen files conflict and `arrears.ts` merges by itself. Against today's 258 `arrears.ts`, `quote.ts`, `render.ts` and `rate-price-words.ts` conflict too, beside `billing-charge-set.ts`, `billing.ts`, `billing-generate.ts`, `billing-quote.ts`, `surface-composition.ts` and the list files.
- **The one billing truth after the join**, in `reviewArrearsCharges`, in this order: the start (`startService`), refusals, the service end, back before the start, `movedPeriodStart` (not with `orWhen`), `movedTermPins`; only THEN BILL-AT-CAP-1's `const now = structuredClone(evidence)`, its review and `overBilledOf`. The conflict marks put `movedTermPins` inside `reviewCharges`, after that copy: wrong place, "billed too much so far" would be worked out from other evidence than the bill.
- The two refusals after a corrected hand-over: the `handOver` words go into BILL-AT-CAP-1's inner `rate` AND the catches of `overBilledOf` and `reachedPeriod`.
- **28-day periods from the hand-over.** I joined the pure files by hand: out an hour early, 1,000.00 on day 29, corrected to 12 hours late, days 58 to 200: 7,000.00, the same as one bill; 200 random hires with moved starts: all equal one bill. Round 1's "nothing is ever billed again" no longer shows at BILL-AT-CAP-1's final tip, with or without moving the checkpoint (its `unbilledPeriod` cures it). Still leave the checkpoint alone with `orWhen`, and keep the test and control on PostgreSQL.
- "Billed too much so far": a start moved 10 days later is not refused under `orWhen`, it is said and the next bills take it off; under other rules it is refused. Both are right; test one of each.
- **Fence of a line:** `pricedAt`, `reached`, `startedAt` or `agreedAt`, and `quantity`, all kept. `otherFormLines` with `reached`, then `countedFromOtherStart`; `refuseStoppedCharge` stays first. `chargeSetOf`: `service`, then `overBilled`.
- **BOOKED-STAGES-1.** `hoursNotBillable` looks at every rule, so with a choice made the page would say "can be billed only after the contract is changed" AND "is charged from 08:00". Leave out rules with `earlyHandOver` from its `early` part only, never from its `other` part. The notice stands in both sides of the conflict in `surface-composition.ts`.
- "After this nothing more can be billed" stays true. The new refusals say "Put the start back": add `billing.movedAcrossPrices` and `billing.returnedBeforeStart` to `EDITS_RECORD` (void as way out: `ELSEWHERE`), or a contracted record is told to do what its stage forbids. Cancel on such a hire must show the reason, not zero.
- **Readers, silent:** 154 is `STOCK_NUMBERS_SURFACE_READER` there, 161 and 162 are taken: 163, once, and "54 !== 154" in eo6. RATE-START-1's stays 161. Shards from 266. `rate-remade-world.ts` there is `billing-remade-world.ts` here.
- Controls to run after the join: all `eo`, `rs1`, BILL-AT-CAP-1's and `bs1-hours-not-warned`.

## Not verified
PostgreSQL files, controls and clicked pages (read, not run); typecheck, build, full CI; the joined pages (only the joined calculation was run, conflicts in `billing-generate.ts` and the pages were read); recurring fees and meters with moved starts beyond the lane's tests; two units on one booking.
