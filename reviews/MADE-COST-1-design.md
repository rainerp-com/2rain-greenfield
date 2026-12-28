Verdict: REVISE
68206342b47f179adfb8e85a8a03cc37bfe057aa

Read with git only, nothing run. Not read: the TypeScript of the hand-over and the server code of the register's pages. The cash basis lane was read on `origin/packet/CASH-BASIS-1` (3d516a3b6), which is not in the base. Examples A to E are right to the cent; the faults are in what happens after them.

## Points, by weight

**1. "Being built" can keep an amount for ever once goods took part of it.** The only way out of waiting is the exact mirror, newest first, "only while no goods took of it".
- a) Job stops. 5 planned, 100.00 waits, 3 finished take 60.00, planned is lowered to 3. The finish says all done, the take-back is refused: 40.00 stays an asset for good. Today those 40.00 stay in cost, which is right.
- b) Hours corrected down after goods. 100.00 of hours wait, all 5 finished, the hours are corrected to 80.00. The difference is -20.00; the next press credits Being built, which then stands at -20.00 for good. With 3 of 5 finished (60.00), hours the only cost and corrected to 50.00, the line holds -10.00, and the last 2 pieces are refused: `stock_finish_plan` refuses `held<=0` or `amount<0` as `stockFinish.noCost`.
- c) Wrong bill. Two bills wait, 200.00 right and 40.00 wrong; 3 of 5 finished took 144.00 and are sold, 96.00 waits. "Take the waiting back, void, press again" cannot be done: goods took of it. Without waiting, today, `stock_finish_held_guard` (0288:456) lets this void through, because 96.00 covers 40.00.
- d) A bill of 30.00 after the last piece: the design says it stays in cost, but the difference rule of the press would put it on Being built, where nothing is left to take it.
- Place: sections 2, "Undo"; `stock_finish_plan` 0348:768-830. The unused model has the missing step (`costing/wip.ts`, `close`).
- Smallest cure, one rule: what waits now may go back at any time to the accounts it came from, whole or in part, never more than waits there; what goods already took is named, not booked (b first case: 0.00 given back, 20.00 named). The press never adds once nothing is left to finish. A void or credit passes while what waits covers it, and the same transaction gives that much back. The last pieces may be finished at 0.00.

**2. The job's margin counts the hours a second time.** Example A after the finish: posted cost of the job 0.00, yet its page still adds "Labour (not posted)" 247.00, so all cost 247.00 and margin -247.00, while the two carts carry the same 247.00 in their 900.00. "The job's result never shows a minus" holds for the ledger's result only. During waiting: "an unfinished job shows no cost", but the page shows 247.00.
- Place: `labour_cost_for_record` (0220:98), `marginWords` (`apps/web/src/record-invoiced.ts:200`), also used by `engine-answers/costing.ts:460`.
- Cure: hours that wait or that goods took leave that figure and are named beside it ("6.00 hours are in finished goods"). Mind the right: the note gives hours, not money. Name the function as widened.

**3. The month's end has no cut-off day.** 653.00 of parts and 247.00 of hours up to 31 May; 120.00 of parts on 2 June; the button is pressed on 3 June. Dated 31 May it takes 1,020.00, so May shows June's 120.00 on Being built and -120.00 in cost of sales. Dated 3 June, May shows 900.00 of cost for an unfinished job. The review never asks a day, and "on the day of the press" points to the second.
- Place: section 2 "Month's end"; `stock_finish_plan` has only `day<latest` = `beforeCost`, which would refuse 31 May outright.
- Cure: the press asks a day. Only entries and hours dated up to it count. A day before the newest waiting or finish of that record is refused. The finish uses the same cut-off for the hours it takes.

**4. The guard that keeps a bill's cost from being taken back after goods took it no longer sees it.** A bill of 653.00 with the job waits on Being built, and the finish of both carts takes it from there. Then the bill is voided. "The void of a bill whose cost waits is refused" does not apply: nothing waits any more. The guard that refuses this today (`stock_finish_held_guard`, 0288:456) asks what the job holds on cost of sales by `stock_finish_lines` (0376:126), which counts only stock postings, additions and bills. The waiting entry counts 0, and the finish took nothing from cost of sales, so it sees 653.00, then 0.00 after the void, and lets it pass. The carts stay in stock at 900.00 and cost of sales stands at -653.00.
- Same place, same reason: the figure "goods took" of the difference rule has to be per line, wherever the goods took it from; today it is per account.
- `stock_finish_unbook` (0376:322) finds the stock leg `INTO STRICT ... dimension_set_id IS NULL`. Lines on Being built and Wages have no set either, so undoing one line of a press with several lines fails. `stock_books_reconcile` (0376:166) compares the sources with lines that have a set, so 247.00 from Wages would be reported as a difference. `stock_finish_sources.members` is NOT NULL (0288:67), and these lines have none.
- Cure: the lines a finish counts include the waiting entry and its undo, so the guard, the plan and the page read one figure. Name `stock_finish_lines`, `_plan`, `_book`, `_unbook`, `_held_guard` and `stock_books_reconcile` as restated. Tests: wait, finish all, void = refused; wait, finish two lines in one press, undo one, reconcile = 0.

**5. A person's rate still gets out through a link.** "Only a rate that names no person" looks at the person column. A rate line with the person empty and `matches` = "Mechanic on the record is Sam", 40.00, names no person there and is Sam's rate; 2.00 hours book 80.00, open to every reader of journals.
- Place: section 3 `matches`, "a choice or link of the record".
- Cure: a match on a link to the clock's worker type, or to a type that stands for a person who signs in, counts as naming a person: used for the job's figure, never booked. Refused or marked by the link's target, not by a word. What stays: "Welding" done by one person tells that rate; the design says so openly, and that is the company's own choice.

**6. Own equipment is still counted as stock by the bookings.** Function 7 only says that no stock moves; three places decide otherwise.
- The hand-over: `booking_stock_paired` (0347:59) raises `booking.stockTransferRequired` when a unit linked to stock goes out without a transfer. An own cart could never be rented out.
- The shelf: `booking_stock_booked` (0347:114) holds a booked unit at the item and place on its own record. One new cart in stock, one own cart booked: 1 on hand, 1 held, and the sale of the new cart is refused with `stock.heldByBooking` (0352, `booking_stock_keep`).
- The lists: `unit_place_counts` (0347:974) counts it with the units of that item.
- Cure: all three leave out a unit that is own equipment now, by function 7, and stand in the list of restated functions. Refuse `becomeEquipment` while the piece is held for a sale. A unit with a coming booking may change; the booking then needs no stock.

**7. The journal's rules refuse the equipment entry as written.**
- The register refuses an asset whose source entry has a reason `stock.%` (`fixed_asset_entry_stands`, 0212:70). An entry that credits stock 450.00 needs a stock claim. One entry in a transaction is the rule, so the two cannot be split.
- A stock movement at cost against an account that is not cost of sales is unknown to `stock_books_reconcile_movements`: 450.00 would be reported. 0384 (`stock_company_moves`) had to restate it and to write its own claim and outcome.
- The way back is one entry with stock 390.00, accumulated 60.00, equipment 450.00. The register must close the asset by it with proceeds 0.00 and gain 0.00, not book a loss of 390.00.
- Cure: say which reason codes, which claim, that 0212's function admits exactly that one, that the reconcile is restated as in 0384, and what the closed asset row holds. Asset number and description are needed by 0206 and must be asked or derived.

**8. Two gates are missing.** Functions 3 and 4 name no right at all; 3 tells a job's cost and 4 books. Function 5 tells the average cost of a piece (450.00) to someone who may move stock and configure assets but may not see cost.
- Place: section 4 "Rights", functions 3 to 5; the finish asks `stock_finish_may` (0288:161).
- Cure: 3 and 4 ask what the finish of that type asks, with the right to see stock cost; 5 and 6 ask that cost right too. Function 1 says who may read it.

**9. A shop loses its credit.** Hours 247.00 of a job of shop North: the wage was booked with the mark North, the credit on Wages carries nothing. The shop report (0327, `ledger_result_page`) shows North 247.00 too high and "no shop" -247.00. The same for overhead. Parts of two shops on one record: `cost_waits` keeps record, line and account, no mark, so an undo or a give-back cannot tell them apart.
- Cure: the credit carries the marks of the record the hours ran on, without the job (income and expense lines may carry them). `cost_waits` keeps the marks as one more part of its key. If the company books its wages without marks, that is its own choice and is said in the offer.

**10. The cash basis reads the new entries wrongly.** 900.00 of parts, paid in May, put on Being built in May, finished in July. "When paid" today: 900.00 of cost in May, and a finish changes nothing because stock against cost of sales is left out. With an "other current asset" between them the lines are no longer opposite: May shows 0.00 and July 900.00. That asset is, by its own rule, "no such place". In "when sold or used" the waiting entry shows as goods instead of "Costs moved into stock".
- Place: `origin/packet/CASH-BASIS-1`, 0402_when_paid.sql:150-225. Its test `when-paid-ways` fails on any new way of posting, so it will be found, but not answered.
- Cure: this lane, landing second, gives the answer: waiting and its undo are left out when "paid", "Costs moved into stock" when "sold"; a finish out of Being built likewise. Equipment: say whether the 450.00 leaves the goods.

**11. "Each the other's undo" is not true, and a mistaken press has no way back.** The cart goes out at 450.00 and comes back at 390.00 beside one at 450.00: each is 420.00, and becoming equipment again books 420.00. That is right for a real change. For a mistake the same day it means a new movement instead of a return of the first, and the finish that made the cart can no longer be undone (`stockLeft`: stock that left later must be back by a reversal of that movement).
- Cure: with no wear posted and nothing since, the way back is the exact mirror, linked as a return. Otherwise the review says "it comes back at 390.00; each of the 2 will then stand at 420.00". The average itself is right and agrees with every issue of numbered pieces today.

**12. The register's own "withdraw" strands a piece.** Withdraw posts nothing and frees the entry (0191, 0344). On an asset made from stock: 450.00 stays on Equipment, no asset, no piece in stock, and `backToStock` says "This is not own equipment".
- Cure: withdraw refuses an asset that `own_equipment_moves` made and names the way back. An ordinary disposal (sold as equipment) stays allowed and ends the standing.

**13. One lock is missing.** A hand-over and "becomes equipment" pressed together: both read "in stock", one moves the unit out, the other takes it out of stock and registers it. The booking row of the unit is not in the order.
- Cure: take the unit's booking resource first, as the hand-over does, then stock keys, item, asset row, period, books row, accounts. No other cycle found: finish, waiting, bill and void meet on the whole books row; `stock_cost_lock` (0261:499) takes items, then books; wear and disposal take asset, then books. The plan must be read again after the BOOKS row, not only after the new record lock, because a bill does not take that lock.

**14. Unsaid, and the builder would invent it.**
- A rate in USD on a job with parts in CAD: 247.00 USD of hours. Refused, or left out and named?
- Hours that people of another company clocked on this record (0220 counts them all in the job's figure). Taking them books a cost the company never paid. Proposed: only the company's own hours, the rest named.
- "Used for" (4 of 10 parts are for this lot): does the waiting ask it too? Proposed: no, it waits whole.
- The company changes its wage account in July; hours that waited in June go back to which account? Proposed: the one they left.
- A money field at -50.00, and a percentage of a line that is itself a percentage. Proposed: refuse both, the second when designed.
- A hand journal of 100.00 on Being built: it is not in `cost_waits`. Proposed: name the difference between account and table.
- A piece that stands at 0.00, or whose movements are not booked yet: the register needs a cost above 0.00. Proposed: refuse in words.

## Right as it stands
- A 900.00 / 450.00; B 427.00 and 1,080.00 / 540.00; C 105.00; D 450.00, 60.00, 390.00; thirds 33.33, 33.34, 33.33; 60.00 and 40.00.
- A second press books nothing; hours corrected down before any goods took part give the cost back; a bill or credit between waiting and finish follows by the difference; a bill after part of the goods goes to the rest; "Add cost to stock" beside it comes right by the same difference.
- Several accounts, each shared by itself with the last piece taking the rest; more than one currency in the entries refused; closed months.
- No job on the wage credit: the ledger's job result shows no minus.
- A person's own rate stays out of the books. A shop of one person has a plain general way out: a rate for all work that names nobody.
- Closest match, with old lines unchanged. Moving average for numbered pieces, with the other method listed.
- Part 5, with the guards of BOOKS-GAPS-1. A percentage and a money field as cost lines need no new function.
- Rule zero: no type, page or form is known by name; "Kiln loads" is the right proof. "Being built" and "Overhead" in messages must be the company's own names of the account and the line.

## The seven functions
| | Ask the owner as it stands? |
|---|---|
| 1 `cost_ways_read` | Yes, once it says who may read it |
| 2 `cost_ways_apply` | Yes |
| 3 `cost_wait_review` | No: no right is named, and it needs the day (points 3, 8) |
| 4 `cost_wait_apply` | No: no right is named, and its take-back rule changes (points 1, 3, 8) |
| 5 `own_equipment_review` | Yes, once it asks the right to see cost (point 8) |
| 6 `own_equipment_apply` | Not yet: the sentence is right, the entry behind it is refused today (points 7, 11, 13) |
| 7 `own_equipment_stands` | Yes: only yes or no; it must check the company inside, and it does not work without point 6 |

None can be replaced by what exists. The list for the owner should also name what existing functions will tell more of: `stock_finish_review` and `stock_finish_standing` (hours and overhead in the finish), `labour_cost_for_record` (hours left out), the register (assets that came from stock).
