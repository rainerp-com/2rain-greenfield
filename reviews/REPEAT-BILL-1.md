Verdict: ACCEPT
98b2b60a8f8f1b7071dc1f4c69da77d61061db4d

# REPEAT-BILL-1, code review round 3 (only the packet's own changes since 09a8d28f2)

Read, not run. Amounts are worked out from the code and compared with the lane's tests as written. Round 2 is kept in REPEAT-BILL-1.r2.md. The code is accepted; the packet record (R1) is still to be written before the join.

## M1, units added: closed, by the second way of the ruling (it stops in words)
The engine does not count each unit from its own first day. It refuses with `billing.quantityAdded`, in the calculation every way uses, and names the way out. The ruling allows this.
- **Replay:** 100 a day, 400 a week, 1,000 for 28 days, billed weekly. One unit: 400, 400, 200 invoiced (21 days have reached 1,000). Then 3 units: week 4 would add 0 for one unit; the window is still running and there are several rates, so nothing is billed: "invoiced for 1 until 21 Jan and has 3 now ... Put its quantity back to 1, and make a record of its own for the added ones".
- **The way out, replayed:** the first record at 1 unit: week 4 = 0.00. The new record, 2 units from 22 January: 2 x 400 = **800.00**. The PostgreSQL test holds both, and the refusal by the run, by "Prepare what is due" and by Generate charges, with nothing drafted.
- Fewer units: 3 units 1,200 and 1,200, then 1 unit 200 and 0. Those that stay keep their count.
- Still billed after a raise: one rate where a day costs the same whatever came before (7 days at 10.00, then 3 units: 210.00), a fee for each unit, and several rates counted anew each month, when the raise falls on a new month. Refused: a raise inside a block that is paid already, and any least or most amount inside a running window. No path found that bills added units 0.00 or too little without a word.
- Weeks that cost nothing and were never invoiced are passed over, so they cause no false stop. A last period that costs nothing after a raise does stop.
- Units added BEFORE the first invoice are charged from the first day, as the ruling says (first day not yet invoiced).

## A price agreed in mid-hire (789.00): not in this packet, and not disturbed by it
That case lives in PRICE-KIND-1. Replay with 90 / 330 / 840 and 10 % off after week 1: 330.00 + (756.00 - 297.00) = **789.00**. Here an unchanged quantity leaves the new evidence out before the calculation, so no stretch is made and no refusal is asked: the hire stays one stretch. See the join for the one place where the two meet.

## The other open points
- N7 closed: a record that was billed before and moved to an unbilled stage with something open is listed, and its step says why. One never billed stays unnamed.
- S2 closed: the filter on the record's quantity is gone; only the quantity the engine charges decides. Unchanged services keep their input bytes, because `otherQuantities` still drops the key.
- S1 (invoiced lines with no recorded quantity, old test data) and S3 (included usage per unit) are unchanged in the code. List both as limits in the record.
- Controls: 21 of 21 mutated texts stand exactly once and each names an existing test; `rb1-added-units-ride` dies on the sentence about riding on the first unit's price. `rb1-invoiced-months-again` names two kills fewer, rightly: those cases now stop.

## Before the join
- **R1, open:** docs/execution/packets/REPEAT-BILL-1.md is not changed by this commit. It must say which way of M1 was built, 21 controls, gates and digests at this SHA, and no longer "the run stops in words" for a plain monthly price.
- **S4, small and loud:** one single time price "per 4 weeks" is counted in windows of a service month, not of 28 days. By reading, a raise at a 28-day border that is not a month border can fall inside a paid block and be refused, where the ruling wants it billed. Try 2, 2, then 3 units at that rule; list it, or cure it later.

## What the join must know
- **Migration 0272** is taken by this packet, by PAUSE-RENT-1 and by PRICE-KIND-1. Renumber. ci.yml: keep one form of the split evidence download, the one of FEE-28-1.
- **FEE-28-1 (25cdc30fa):** billing-generate.ts now conflicts too. In `chargeReasons` keep BOTH: this packet's `lead`, its `continue` for time invoiced at another quantity, and its longer early return; then FEE's `billed` and its percentage words. Taking one side loses either the word on the quantity or the word on the fee. Other conflicts: billing.ts, booked-record-draft.ts, component-registry.ts, staff-design-screen.ts, ci.yml, package.json, reachability-producers.ts, line-host.test.ts. The percentage is taken from the time line, so it should follow by itself. Test: a 28-day hire with a percentage, invoiced at 3 units, then 1; and raised (time AND fee stop).
- **PAUSE-RENT-1 (1cb8d4074):** the same `chargeReasons`, with three things to keep: its early return must also ask `paused.size`, and `paused` words go into the lead, also before this packet's `continue`, or a line with a changed quantity loses its pause. `byQuantity`/`invoicedForOther` and `refuseUnreadPauses` stand at the same place: keep both. In quote.ts and billing-refusals.ts only names collide. Test: 3 units invoiced, a pause entered for those days, then 1 unit: what is taken off counts at 3.
- **PRICE-KIND-1 (93a4f3ad4), the dangerous one:** its quote.ts changes the main loop (`pricedInside`, `offered`). This packet's `unitThrough` rates the same time a second time and must follow it, with only the changes before its own end; otherwise an invoiced stretch is rated at the first price. Example: weeks 1 to 3 cost 840.00 at the old prices, but 789.00 as invoiced after the discount; a unit taken away after that would then be billed 51.00 a unit wrong. git shows a conflict in quote.ts, but not at this meaning. Test: the 789.00 hire at 2 units, then 1, and at an unchanged quantity.

## Not verified
Nothing was run here. The full run, the browser, and the speed of the second read for stopped records on a long list.
