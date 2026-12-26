# BATCH-275 — accepted pieces joined, and their crossings with batches 271 to 274

Status: BUILDING (pieces are still being joined)
CI tier: pending full
Branch `packet/BATCH-275` from `packet/BATCH-274` `fa483090e`, with 274 merged up to `3fbac7a9d`. Integrator lane: no new feature.

## Pieces
| Piece | Accepted, joined | Migration, reader | For the owner |
|---|---|---|---|
| SHOP-RESULT-1B | `4cd59cf47`, `f6d46ba55` | 0327, none | The income statement can show a column for each shop, department or place. A click on an amount opens the entries behind it. |
| PROOF-3 | `fed57069a`, `3603691cd` | none | Nothing new on a page: one company was run from blank through hiring, repairing and building. It names four things that are wrong today; batch 276 cures them. |
| RECORD-FOLLOWS-2 | `eade228d1`, `34ebdb025` | 0328, operation 240 | Delivery and collection stand in one list of jobs, and each follows its own day. "Change dates" of a booking moves the right one with one yes. |
| RHYTHM-CUSTOMER-1 | `073dd8026`, `cc592f236` | 0329, surface 240 | How often a hire is billed can follow the hire, its order, or its customer. A change never bills a day twice or leaves one out. |
| SHOP-RESULT-2 | `e91edda58`, `fc9599777` | 0330, operation 241 | Goods sold, used, returned, counted or finished stand in the result of their shop. They keep the shop they had when they went. |

## Where they meet
1. **Two units, four jobs (owed).** Two units of one order, each with its delivery and its collection in one list: four jobs, never five. Another last day moves that unit's collection alone; a unit taken off calls off its own two. `batch-275-unit-pairs`.
2. **The report and the goods.** The income statement by shop (1B) shows the goods of SHOP-RESULT-2 in their shops, adds up to the whole, and each amount opens entries of the same sum. In `goods-marks-taken`.
3. **One lock order.** RECORD-FOLLOWS-2 makes "Change dates" a press with locks of its own; batch 274 had split what a removed line takes. Both stand: keys, bookings (the changed one among them), coverage, company, draft, rows.
4. **Two functions, stated by two pieces.** `staff_member_closed_part` and `staff_part_waits`: 0329 holds the parts of 0328 too, so `mark`, `moments`, `rhythm` and `closingDay` are all closed in the real sign-in.
5. **SHOP-RESULT-2 stood on an older base.** Nothing on this branch had restated any of its functions (both database pictures compared), so its text stands whole.

## Found on the way
- **An invoice that Generate drafts cannot get a shop by hand.** The edit of a saved record takes no link (PROOF-3, row 10), so 1A's "Not marked until a person fills it" has no button yet. No amount is wrong; for the orchestrator.

## The general rule: does a compile check become stricter for something that could be live?
No, for all joined so far: each new refusal needs the piece's own new choice (a choice a button writes, a rhythm, a closing day, a link of goods). RECORD-FOLLOWS-2 refuses a date with a time outside its new list, but such a copy was refused before too.
