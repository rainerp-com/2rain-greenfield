Verdict: REVISE
0a127bd54ef5e48fc8f2d16a0f131cc0e412da37
Code review round 3: only commit 0a127bd54, against P1 and the small points of round 2 (PRICE-KIND-1.r2.md). By reading only; amounts worked out by hand. The merge with BATCH-266 is not in it and is not judged.

**P1 as written is closed. One case is left where the page does not ask what the bill asks (P2). It is one line, and I missed it in rounds 1 and 2. Fix it in the same push as the merge and have both read together: no round of its own is needed.**

## Does the page ask the bill's question?
| Case | Page | Bill | |
|---|---|---|---|
| Out on 3 May at 330.00, the kind rises to 350.00 on 5 May | "this record is charged 330.00"; 350.00 stands apart, for "a record like this one" | 330.00 | right |
| A price agreed on the record, or taken back | only the days an agreed price changes | the same days (`agreedChanges`) | right |
| Bill 2 voided, 10 % from day 15 stands, billed through day 7 | "keeps it too, until another agreed price counts. From 2026-05-17 on ... 81.00" | the same | right |
| Not handed over yet | may still name a later day | its start can still move | right |
| **Handed over before the agreed start, rule "Charge from the agreed start", a new price in between** | **the price of the hand-over** | **the price of the agreed start** | **wrong: P2** |

## Blocker
**P2. An early hand-over: the page and "percentage off" use the price of the wrong moment.** `opens` in `forCustomer` (`rate-prices.ts`) is the hand-over whenever there is one. The bill of a rule that charges from the agreed start opens there (`serviceUseStart`; the hours before it are not charged), and takes the price of that moment.
Example: week price 330.00, from 1 January 350.00, published in November. Agreed start 1 January 09:00, collected on 31 December at 16:00. The bill charges **350.00**. The page says "this record is charged 330.00". Until this commit a second sentence gave the 350.00 from 1 January; `begun` now takes it out and calls it a price for others.
It is also money: before the first bill "10 % off" is taken off 330.00, so **297.00** is agreed and billed where **315.00** is meant. That part was there before this commit.
Wanted: `opens` is the hand-over only for a rule that charges from the hand-over; else the later of the hand-over and the agreed start. Everything else follows from it. One test with these amounts (page, bill, 10 % off), one control.

## The rest of the commit
- The new control breaks a line that stands once at this head, and its kill names an existing test. The test asserts both sentences and the bill.
- Rules without `pricedBy` get no new sentence and no `begun`.
- `@@CONTROLS@@` and `@@GATES@@` still stand in the record; the brief puts the record after the merge.

## When the lane merges packet/BATCH-266 (read at e68e79f8f)
1. **`quote.ts`, `charge-so-far.ts`, `rate-price-words.ts` and `surface-runtime.ts` merge without a conflict.** Read them by hand: git will not stop anybody there. Conflicts come in `arrears.ts`, `billing-generate.ts`, `billing-quote.ts`, `billing-charge-set.ts`, `billing.ts` and others.
2. **`cost()` in `pricedInside`:** the key must hold ALL spans. CREDIT-AHEAD-1 gives a third kind of charged time (`used`), so `own` must be the `active` chosen there, never `band.active`.
3. **Confirm's figures (`timeSoFar`, `untilNow`, `comesTo`):** they must see pauses, and the credits CREDIT-AHEAD-1 counts (`aheadCredits`). Today `billed` is the sum of the issued lines and `next` leaves out every negative line: after time was given back, Confirm would name another next bill than Generate makes.
4. **The percentage of FEE-28-1 with an agreed price:** `parts` must also hold when a period is billed early. Test: 12 % fee, 10 % off after the first 28 days, the second 28 days billed early: 756.00 and 90.72.
5. **`frozen_at` must not move:** it is the first recording of the earliest use not voided. Test that a pause, a pause taken back, a charge stop (0278) and a hand-over made by a delivery step (0277) leave the unit, its kind and the prices found as they were.
6. **Line fences:** a line keeps `agreed` (compared) and `percentages` (not compared); both must survive in `sameFence` and `otherFormLines`. Every new way to draft or issue must carry the agreed-price fence.
7. **Migration:** BATCH-266 uses 0272 to 0278, so this one becomes 0279, and the controls that name the file must follow. BATCH-266 restates none of the four functions this one restates.
8. **To the cent:** 789.00 without a pause stays; a pause entered later inside billed time; a pause across the day the price changes; time billed ahead, a price agreed, then an early return.
