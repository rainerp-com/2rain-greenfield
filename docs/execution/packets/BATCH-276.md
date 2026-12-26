# BATCH-276 — accepted pieces joined, and their crossings with batch 275

Status: BUILDING (ten pieces joined; seven still at work, see “Still to come”)
CI tier: pending full
Branch `packet/BATCH-276` from `packet/BATCH-275` `b2635504e`, with 275 merged up to `5c234d349`. Integrator lane: no new feature.

## Pieces
| Piece | Joined | Migration, reader | For the owner |
|---|---|---|---|
| JOB-GAPS-276 | `6042bc342` | 0335, operations 246 and 247 | A ready-made list brings its prices along where both sides have the same currency. An action can ask for a line in a list, a number such as a price, or a photo first. |
| CHARGE-FAST-1 | `4bbeda804` | 0336, none | A list of 25 records shows its “charge so far” in about half the time. No amount changes. |
| APP-SIZE-1 | `f2119b52e` | 0337, none | One company can hold about 150 kinds of records of its own instead of 55. Customize opens in seconds after the first time, and a company with many saved changes can save again. |
| MADE-UNIT-1 | `e62088438` | none, operation 248 | A finished piece with a serial number becomes a record of its own, once, ready to be booked. Undoing the finish takes that record off again, or says why it cannot. |
| OPENED-FILLS-1 | `0d3b25841` | none, operations 249 and 250 | A check that Confirm opens names the machine that was booked. Time on a job goes on one of its open tasks, and the plan says when a “not before” day has passed and nothing has begun. |
| CREDIT-LINE-ACCOUNT-1 | `7bc4a1222` | 0338, none | A credit lowers the very account each of its lines was billed to, also for a supplier's bill. A line that bought a machine in the asset register is refused in words. |
| LOT-EXPIRY-1 | `8f246eb71` | 0339, none | The last day of a lot is asked when it arrives, or read from a file. The company says whether expired goods may go out with a reason, or not at all. |
| ORDERED-PARTS-1 | `abe081753` | none, page 246 | “Ordered cost” beside a job shows what is still to come when an order is billed in parts. A credit for the price alone makes nothing “ordered” again. |
| START-UNDO-1 | `cbbb5b2cd` | 0340, page 247 | One button takes back everything one press made, while nothing has happened with it. If somebody already worked on one of the records, nothing is undone and the page says on which. |
| SELL-HOME-1 | `2891660af` | 0341, operation 251 | An action such as Sell or Write off can wait until nobody has the thing. Before the yes the page says which stock slip is still needed. |

## Where they meet
1. **The parts closed in the sign-in.** `staff_member_closed_part` was stated by JOB-GAPS-276, START-UNDO-1 and SELL-HOME-1, `staff_part_waits` by START-UNDO-1: each starts from the last text before it (0334, 0332), so every row of 275 and of the pieces stands. Last texts: 0341 and 0340.
2. **“Bill it again?” (CREDIT-FREES-1) is asked of our own bills alone.** CREDIT-LINE-ACCOUNT-1 gives suppliers a credit line by line; its Issue does not ask and sets nothing free (`open-item-capability-executor.ts`, `billedByUs`). Test: a supplier's bill credited whole in `credit-line-accounts`.
3. **`ledger_mark_copied`:** 0338 renames and wraps 0331's text, so the proofs of SHOP-RESULT-2 and STOCK-SPEED-1 stay whole. A later piece must not state it again in full.
4. **PROOF-3 turned over:** more than 55 record types (APP-SIZE-1); shares onto a bill of two accounts, and 30.00 and 15.00 credited off 4000 and 4500 (CREDIT-LINE-ACCOUNT-1). JOB-GAPS-276 leaves its refusals as they are.
5. **MARKUP-1's cheaper shop:** billed 110.00 of 120.00 without a quantity is now 110.00, 10.00 and 120.00 (ORDERED-PARTS-1).
6. **A step that opens a record** keeps both new kinds: finished goods (MADE-UNIT-1) and the Confirm of a booking (OPENED-FILLS-1).
7. **A record named in words** needs the company its reads were decided in (SELL-HOME-1); the undo of a finish (MADE-UNIT-1) now gives it too.
8. **START-UNDO-1 and 275:** `line_cost_places` and `open_item_freed_lines` have their answer in `press-undo-tables`. Buttons with a choice of their own (RECORD-FOLLOWS-2) store their own ID, which `press_made` reads: read, not run.
9. **CHARGE-FAST-1 and 275:** nothing in 275 states its functions or calls the five old signatures. A plan with a customer's own rhythm is a new object, so it is worked out each time and never taken from the kept one.

## The general rule: does a compile check become stricter for something that could be live?
No, for all ten. Each new refusal needs the piece's own new choice; APP-SIZE-1 widens limits, CREDIT-LINE-ACCOUNT-1 allows what was refused, CHARGE-FAST-1 and LOT-EXPIRY-1 change no check.

## Migrations, readers, shards
0335 to 0341; operation readers 246 to 251, page readers 246 and 247. The schema picture is made on a `C.utf8` cluster. New files have shards 618 to 643 of their own.

## Still to come
SCAN-CLEAN-2, EXCHANGE-ASKS-1, MOVE-IN-BOOKS-1, PRICES-HOME-1, ASSET-VOID-GUARD-1, COST-HOME-1, LOST-UNIT-2.
