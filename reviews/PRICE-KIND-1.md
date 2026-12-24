Verdict: ACCEPT
7259cc66d249126a93fbf72b1e10e33347b09ac5

# PRICE-KIND-1, code review round 4 (P2, and the merge of PAUSE-RENT-1 and BATCH-266)

By reading only: no test, no database. The amounts below are worked out by hand from the code. The lane's new PostgreSQL tests still have to be green in CI.

## Blockers
None.

## P2 is closed
Collected 31 December, agreed start 1 January, 330.00 rising to 350.00 in between. `opens` in `forCustomer` is now:
- One stretch, charged from the agreed start: the later of the start and the hand-over, so 1 January. Page 350.00, bill 350.00, "10 % off" 315.00.
- One stretch, charged from an earlier hand-over: that hand-over.
- One stretch, handed over late: the hand-over, as the bill does.
- Priced by period, or billed ahead: where the count starts, as the bill does. (Before, a hand-over on day 5 after a rise on day 3 showed a price the first period is not billed at.)
A test holds page, bill and percentage together; its control puts the hand-over back.

## The merge, against the list of round 3
Both hand-made merges (f3fbf5c9e8 PAUSE-RENT-1, 7259cc66d BATCH-266) read as remerge diffs, and the four files that merge quietly read at the head.
1. `cost()` remembers by ALL spans; a control puts the old key back.
2. `own` is `active`, which is CREDIT-AHEAD-1's `used` when a rule gives time back.
3. Confirm and Generate agree. `timeSoFar` takes its use, pauses included, from the same calculation; `billed` is the coverage after the credits for unused time. Too much billed is said in words.
4. `frozen_at` is the first recording of the earliest hand-over not voided. Down time and a stopped charge are rows of another kind (`pause`), and a delivery step writes the ordinary hand-over row. None of them moves it. A test covers down time, down time taken back and a stopped charge.
5. `agreed` is compared, `percentages` is kept and not compared; the issue fence is still on every line Generate drafts.
6. The two refusals of PAUSE-RENT-1 that vanish from `bindRatePlan` in the merge were moved by BATCH-266 inside the same file (lines 811 and 818), not lost.
7. Migration 0279 is the next free number. No migration from 0269 to 0278 restates one of its functions. All 6,472 control entries of the repository find their text exactly once; the 26 of this packet name tests that exist.
8. "10 % off" beside a percentage fee is now off the prices only. Before, such an agreement was always refused.

## To the cent (90.00 / 330.00 / 840.00; 10 % off 81.00 / 297.00 / 756.00)
- No pause, 10 % off from day 8: 330 + 756 - 297 = 789.00.
- 12 % fee, 10 % off after the first 28 days, second 28 days billed early: 840 + 1,512 - 756 - 840 = 756.00, and 12 % of it 90.72.
- My own, a pause across the day the price changes. Week 1 issued at 330.00, 10 % off from day 8, then entered later: down from the end of day 3 to the end of day 12.
  - After 14 days: 3 days before the change cost 270.00. All 5 days at the new prices are 297.00, less 243.00 for the first 3: 54.00. Together 324.00. Billed is 330.00, so 6.00 too much is said and nothing more is billed.
  - After 21 days: 270 + (594 - 243) = 621.00, so the next bill is 291.00, and 330 + 291 = 621.00.
- Billed ahead, returned on day 30: 1,900.00 billed, 1,180.00 used, 720.00 and 12 % = 806.40 named.

## Small points (no new round)
- S1. A rule priced by period, handed over more than one period late, with a rise in between. Start 1 January at 90.00 a day, 100.00 from 1 February, handed over 10 February. "10 % off" before the first bill is worked out from January, so 81.00, where 90.00 is meant. The person reads 81.00 before saying yes and is billed 81.00, so nothing false is shown. Repair: in `pricedRecord`, `from` is at least the hand-over; `openedAt` then finds February.

## The join into packet/BATCH-268
**All:** `price-kind-paused`, `price-kind-agreed` and `price-kind` must be run on the joined tree. PRICE-KIND-1's migration, REPEAT-BILL-1's `0272_prepared_bills` and HIRE-CORRECT-1's `0273_booking_corrections` need new numbers, and the controls follow.

**REPEAT-BILL-1**
1. `unitThrough` and `mayAddUnits` (quote.ts, a conflict) rate at the prices of the opening only. With a price agreed inside the stretch they give 840.00 at day 21 where one unit came to less, and a step below nothing. They must rate with the changes before `end`, by `pricedInside(...).comes`, and with `offered(...)` where a price is left out. Two units throughout: 1,578.00.
2. The `parts` of a percentage are multiplied by the quantity of their own stretch.
3. Its rewritten drafting has `useFences: supply.reviewed.use ? [supply.reviewed.use] : []`. The agreed-price fence must be put back there, also for bills prepared or issued by themselves, or a bill at the price before the last agreement can go out. The control `RETURN true` in `billing_agreed_stands` must still turn red.
4. Invoice lines take `lineReasons`, the page takes `reasons`.

**HIRE-CORRECT-1**
1. `quote.ts`, `billing-generate.ts` and `billing-quote.ts` merge WITHOUT a conflict: read them by hand. `arrears.ts` and `charge-so-far.ts` conflict: `soFar` is asked before `whole` returns.
2. Its `useFences: reviewed.use ? [reviewed.use] : []` must become the list with the agreed-price fence. `sendable` compares without `agreed`.
3. A corrected hand-over time keeps its row, so `frozen_at` stays. A hand-over taken back and done again is a new row, so `frozen_at` moves: a list price raised in between then counts for time not billed. Test it, with an invoice that stands: that invoice and its pins stay.
4. `wholePrice` prices the whole service in one quote: with 10 % off from day 8 it must say 789.00, not 840.00 or 756.00.

## Not checked
No test was run by me. HIRE-CORRECT-1 and REPEAT-BILL-1 were read only where they meet this packet.
The branch moved while this was written: 92ee1f3ca adds two commits that touch only `test/unit/price-kind.test.ts` and the control file of this packet, no product code. The verdict is for 7259cc66d.
