Verdict: ACCEPT
3ccebbb163a545a2877438266db645211ee5ba8b

Read: the difference 68206342b..3ccebbb163, the rulings, and the code named below. Git only, nothing run. The seven names and their rights are right, so the owner can be asked. Four cures leave a gap that would give a wrong amount or a dead end (T1 to T4). Each has one plain cure that adds no granted function, so no third read of the design is needed. They belong in the design's text before code, and the read of the code checks them by the tests named.

## The fourteen

| Point | State |
|---|---|
| 1a 40.00 back to cost; 1d 30.00 never added | closed |
| 1b 0.00 back, 20.00 named; b2 40.00 back, 10.00 named | closed by the press; not when somebody finishes without it: T1 |
| 1c 96.00 waits, 40.00 back | the amounts are right; "one press, two entries of one plan" is not possible: T2; and T1 |
| 2 the job's figure | closed |
| 3 the day: 900.00 in May, 120.00 stays in June | closed |
| 4 the void of 653.00 refused, undo of one line, reconcile | closed; one word on the guard in T2 |
| 5 a rate through a link | closed as ruled |
| 6 own equipment in bookings | by name, shelf and lists closed; by kind not: T3 |
| 7 reasons, claim, register, closed row 0.00 / 0.00 | closed; two sentences missing: T5, T6 |
| 8 rights; 9 marks; 12 withdraw; 13 locks; 14 | closed as ruled |
| 10 paid basis | closed. 900.00 paid in May counts in May when paid; when sold it moves out with the waiting and counts with the goods. A cart: 450.00 out, 60.00 wear, 390.00 back, together 450.00 |
| 11 the exact mirror | closed for a mistake of the same month; later it skips wear: T4 |

## Take along: these four change an amount or end in a dead end

**T1. A finish without the press takes too much.** "The finish takes what waits first, then what does not wait yet" has no upper limit.
- 1c after the void: the good bill is 200.00, goods took 144.00, 96.00 still waits, so 56.00 is open. The last 2 finished directly take 96.00: goods 240.00 for a cost of 200.00, and cost of sales stays at -40.00. b2 the same: the last 2 take 40.00 instead of 0.00.
- Cure: a line gives goods at most what it comes to less what goods took, never below 0.00. If more waits on it than that, the finish is refused with the way out: "40.00 more waits there than this record cost. Give it back first." Then waiting stays no condition of finishing; only a correction asks for the press.
- Test: c and b2, finished directly = refused; after the give-back 56.00 and 0.00.

**T2. The void and the give-back cannot be one press.** The journal lets a second entry into a transaction only by a plan. A plan with an undo in it accepts nothing but undos, of a customer's invoice or a slip; a supplier's bill is refused by name (`ledger_plan_mirrors`, 0273; `ledger_entry_planned`, 0311:60). Changing that would widen two functions the list does not name, with locks of their own. It would also stop a person who may void bills but not see stock cost.
- Cure: two presses, in either order. The void stands alone as today. The next press gives back 40.00: 200.00 less 96.00 waiting less 144.00 taken = -40.00. Until then T1 holds the finish.
- So the guard compares the line less what goods TOOK, and leaves out what waits: 200.00 - 144.00 = 56.00, the void passes; 0.00 - 653.00, refused. With "the one figure" (waiting taken off too) it would refuse this void, and every supplier credit, once goods took part. The same goes for a credit of 40.00.
- Test: void first, then press; press first (40.00 of the 96.00), then void; the same with a credit; each ends at cost of sales 0.00 and 56.00 waiting.

**T3. Own equipment cannot be booked by kind.** `booking_kind_unstocked` (0352:140) gives every thing at a place one of the pieces that lie there in stock, and blocks the rest.
- One own cart of the kind "Cart", no cart in stock: it is blocked, and the kind shows 0 free. Beside one new cart in stock: selling the new one can be refused as `stock.askedByKind`, though the own cart covers the booking.
- `stock_units_gone` (0299:1180) calls a unit gone when its number left by an adjustment. If the movement of `becomeEquipment` is one (as in 0384), the cart cannot be booked by name either.
- Cure: both ask function 7. Own equipment needs no piece, takes none from others, and is not gone. Add both to the list of functions stated again; they are closed and tell nobody more.
- Test: one own cart and one new one in a kind, one booking by kind: 1 of 2 free, and the new one can be sold.

**T4. The exact mirror lets wear be skipped.** "Nothing posted since" is also true when nobody ran the wear. Ready 1 May, 10.00 a month, back on 10 August, none posted: it returns at 450.00 instead of 420.00, and three months of use cost nothing.
- Cure: both ways back first ask what a disposal asks today: wear up to the month before is posted (`fixedAsset.periodSkipped`, 0191:546). The mirror then applies only where none was due, or none was above 0.00. The refusal is already written: "Post its wear up to July first."
- Test: back in the same month = mirror 450.00; in August without wear = refused; after three months posted = 420.00.

## Take along: small

- **T5. The second time.** The register refuses a record that ever had an asset (`fixedAsset.recordRegistered`, 0344:102, and the UNIQUE of 0191), withdrawn and disposed ones too. The sentence "one that stands at a time (partial index)" fell out of the design. Without it a cart that came back can never become equipment again. Put it back, with a test of twice there and back.
- **T6. Function 6 before and after the movement.** 0384 needed one call before the kernel's movement (locks, plan read again) and one after it (the entry). Say that function 6 is called in two steps under its one name, or name the existing function that holds the yes. Should a further granted name be needed, the owner is asked for it before it is built.
- **T7. A cost after the day.** Today a finish dated before the newest cost is refused (`beforeCost`). With a day it leaves that cost out. The review names it: "120.00 of 2 June is not in this figure." Without a choice of cost lines the refusal of today stays.

## The list for the owner

New functions: complete, seven, each with its right (T6 is the one condition). Existing functions stated again: complete with `booking_kind_unstocked` and `stock_units_gone` added (T3); nothing is needed for the journal's plan if T2 is taken.

| Function | What it lets happen | Who | Reach |
|---|---|---|---|
| 1 `cost_ways_read` | see which costs go into goods, on which accounts, from when | who may set it up or press that finish | narrow: no amounts |
| 2 `cost_ways_apply` | change that choice from a day on | who sets up stock in the books | narrow: nothing booked moves |
| 3 `cost_wait_review` | see what would move to or from "Being built" for one job | who may finish that type, with the right to see stock cost | narrow: one record |
| 4 `cost_wait_apply` | book exactly that | the same people | narrow: only a reviewed amount |
| 5 `own_equipment_review` | see what a unit would be worth as equipment or back in stock | who may move that stock and see stock cost, plus the register's right for that direction | narrow: one unit |
| 6 `own_equipment_apply` | book exactly that | the same people | narrow, with T6 |
| 7 `own_equipment_stands` | answer yes or no: is this unit own equipment | only the program itself | narrowest: no amount |

Existing functions that tell more, which the owner should hear:
- `stock_finish_review`, `stock_finish_standing`: people who may finish goods and see stock cost now also see what the hours cost at the rates of work, even without the right to see pay rates. Never a person's own rate. Say this openly; it is the only real widening.
- `labour_cost_for_record`, `labour_rate_apply`, `labour_rates_for_record`: same people, same rights.
- The register's list: one word more, that an asset came from stock.
- `ledger_cash_lines`, `ledger_cash_steps`: same people, an answer for the new entries.
- The others are closed; nobody is told more.
