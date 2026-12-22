Verdict: ACCEPT
075a15b5aa7a1829cbefc1318706bcf8f6640be2

Round 3, by reading only: 473c867c5..075a15b5a. Round 2 is kept as BOOKED-STOCK-1.r2.md; its join notes still hold.
F1 of round 2 is fixed at the cause. No silent defect of medium or higher severity. One rare race is new (G1): low, small to fix.

## The rule `turned`, point by point
- **Can it free too much?** What is free afterwards is what was free before, plus what was let go, less what was taken, less what is held anew. `turned` asks taken + anew <= let go, so an owner-built turn never leaves less free. I also ran every small case through this sum: none got worse.
- **`let_go` sums the original quantity.** Right for these holds. An owner-built hold is never partly used: a part take releases it and writes the rest as a new hold, and a sale cannot consume it. A hold can be edited only as a draft. So quantity and remainder are the same.
- **One record releases, another takes or holds, in one transaction.** The sum stays true, whoever does it: nothing more is promised than before. The sum leaves out reservations of SALES orders made in the same transaction. I found no command that does both: Reserve, shipping and slips each open their own transaction, and only imports share one. See G1 for two transactions.
- **Released for another reason (Cancel, declined approval).** Alone it takes and holds nothing, so there is nothing to excuse. A hold released long ago whose reason is rewritten now does not count, because its coverage row is old.
- **A hold made and released in the same transaction** would count as let go although it was never judged. No press does it. Keep it in mind if moves are ever chained in one transaction.
- **The booked units themselves never go.** `booking_stock_keep` refuses `on_hand < held` before it looks at `used` or `turned`. The other caller, `reservation_stock_keep`, moves no stock. There is no third caller.
- **Savepoints.** Rows of a released savepoint have a later number than the transaction and give an age below 0, so they count; rolled-back rows are not visible.
- **Transfer and put-back.** Only negative movements count as taken. A transfer lets no hold go, so it is judged as before. A put-back only adds stock and lets nothing go.
- **More than was held.** Full take plus extra: refused by the movement check. Part take plus extra on another line: `used` skips that check, but the rest held anew is judged and refuses. The corrected limit is true.

## G1. Not blocking, fix when convenient: a release by somebody else can be taken for one's own
- Where: `0231` `booking_stock_left`, "Others are kept out by the stock locks". That is not true for releases: a Cancel, a Close or a declined approval that lets a hold go takes the record's row only (`line-stock-hold.ts`, role `release`; `lineStockHoldIdentities` covers placing moves only). Its transaction can start after mine and commit before I read, and `age(xmin)<=0` then reads as mine.
- Scenario: 5 on hand, 1 booked, a job holds 2. A sales order presses Reserve for 5 and waits a moment, for example because its order is being edited. In that moment the job is cancelled. The engine sees 5 free. At commit let go is 2, taken 0, held anew 0 (a sales reservation is not counted), so `turned` is true and the order reserves all 5, the booked unit included, without a word.
- Why low: the release must begin after Reserve has started and finish before Reserve reads the holds. No stock moves and the booked unit cannot ship; the page shows 0 free; Hand over later names the order. The same state is openly allowed when the booking comes second.
- Fix: a sales reservation is never a turned hold, so let `turned` excuse only a made row that is held for a record. To close it whole (a slip could profit in the same way), let release moves and declines take the stock locks first, as placing moves do. Correct the comment.
- Test: in the style of `turnInto`, release the job's hold and reserve for a sales order in one transaction: must be refused.

## Tests and controls
- All SQL controls' texts occur exactly once. The three new ones are genuine: `turned:=false` reds both examples; `let_go>0` alone lets a hold grow from 2 to 3 (3 + 3 + 1 against 5); without `on_hand < held` the reserved, then booked unit ships. The three re-pointed ones keep their mutation; `bs1-earlier-reservation-ships` still removes only `used`.
- Both examples use real presses (Begin, Take, Confirm), with the right figures after each: 5/1/5 to 3/1/3, and 5 to 2/1/2 with the last take refused. The grown hold is written by SQL, and the record says so.
- The shipment test goes through the real shipment with a reservation older than the booking. It closes F5. No older assertion was removed; the helper `jobFor` keeps the old refusal test whole.

## Record and speed
- Claim 6 and the limits are corrected and true. The production build is recorded as run (0 errors). Counts agree: 3 controls more, 1583 and 5109.
- The timing tool is in the repo and sensible. 1.40 s with 1 unit out and 1.86 s with 1,000 is 0.46 s by the record's own medians, just under the half second. It grows with the number of units out, so a larger fleet will want the read made once for each statement.
- It times only the case where nothing is held at the slip's own place. When something is held there, stock and reservations are read too; that is not timed.

## Join notes
- As in round 2, with ten SQL controls of its own to re-point now instead of seven, plus the four older ones. Shard 209 is estimated at 205 s: do not add to that file.
- RETURN-PART-2 and LOT-SERIAL-2 also edit `line-stock-hold.ts`; neither changes how a hold is released or held again, so `turned` stays right.

## Not verified
No test, control, timing or build was run. The race G1 is by reading, not reproduced.
