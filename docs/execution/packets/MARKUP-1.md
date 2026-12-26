# MARKUP-1 — Cost plus a mark-up for more than parts, and outside work at the price of its order

Status: BUILDING
CI tier: pending full
Branch `packet/MARKUP-1` from `packet/BATCH-274` 2d55460ef. Critical: money. All names and amounts are invented. No migration, role, permission, ledger role, account or tax rule; no new kind of change; no question for the owner. Closed in the real sign-in with its kind (`STAFF_KINDS_AFTER_OWN_REVIEW`), so `staff_member_closed_part` needs no new row.

## What a company can do now (Customize, "What a field starts as")
1. **A price starts from a cost on the line itself**, typed, worked out there, or itself taken from the ordered line, plus the owner's table by cost or plus so many percent (less with a minus). It may be typed over, and what was typed stays.
2. **Money in the currency its own record names** (jobs, orders) may start too. The currencies are compared at each save: two different ones leave the field empty and say so. Nothing is converted.
3. **One percentage counts for every line of a list** (ruling R1). Travel at 30 % and outside work at 20 % are two lists, each with its own rule and bill button, on one draft; or a table by cost. The form and the approver's text say it.

## The figures (by hand, in the tests)
| The line | Cost | Price |
|---|---|---|
| outside work ordered at 120.00, plus 25 % | 120.00 | 150.00 |
| travel and freight at 30 % | 31.20, 22.00 | 40.56, 28.60 |
| outside work at 20 % | 120.00 | 144.00 |
| 100 holes at 0.33 plus 25 %: 0.41 each | 33.00 | 41.00 |

REPAIR S14: one invoice of 395.16 and nobody types a price; pressed again nothing; void, and 395.16 again. REPAIR S33, one job with "Ordered cost", planned cost and margin, each amount once:

| Step | Posted | Ordered | Together | In the margin and beside the plan |
|---|---|---|---|---|
| ordered at 120.00, the customer billed 144.00 | 0.00 | 120.00 | 120.00 | nothing; the page says that what is ordered is in no margin |
| the supplier's bill of 135.00 issued | 135.00 | 0.00 | 135.00, "15.00 more" | 135.00 |
| that bill void | 0.00 | 120.00 | 120.00 | nothing |
| a bill of 110.00 instead | 110.00 | 0.00 | 110.00, "10.00 less" | 110.00 |

## When the cost changes afterwards
- **The price never moves by itself.** Its note says "Cost 120.00 plus 25 %. Since then: Cost 135.00 plus 25 %, which makes 168.75, 18.75 more than here", and that a person who empties the price and saves takes that. The same when the cost follows another order (R6), or the line works it out again because its job changed (R5).
- **Emptied by a person it is worked out again, on a drafted bill too** (B1). Before, the line came off the bill in silence. This holds for every starting value. One that was already empty is still not filled on a bill.
- On an issued bill, or once agreed, the note offers no way that is closed: "so it stays at 150.00. Now it would be 168.75, 18.75 more: put the difference on a line of its own", or for less, a credit.
- **The supplier's bill does not touch the line** (R3): the job says 135.00 and "15.00 more"; the line keeps its cost and price, and its note says nothing until a person sets the line's cost.
- 0.00 is a cost and makes 0.00, which stays; an empty cost makes no price and is filled later (R7).

## Who sees it
- A cost on a line is an ordinary field: whoever reads the line reads it. The approver reads which roles do. Hidden from a role, it takes the price, the note and every total made of them with it.
- A price shown without its cost (the tick) needs a mark-up that can be hidden. A percentage stands in the rule itself, so it is refused, by form and by hand, and so is a change from a table to a percentage while a role has the tick. The way out it names works: a table with one record gives the same price (B2 a).
- Refused as well when the role sees all that the hidden cost is worked out from, through any steps, or the ordered amount it was taken from; the fields are named (B2 b).

## The design read (`claude/review-MARKUP-1`, REVISE at 3b458f066)
B1 and B2 (a) and (b) are cured as it says, each with a test and a control. R1 to R8 are built in.

## Company B
Its release bytes, offers, prompt and approver's text are the same. `company-rule-pins.json` moved for two digests: of 95 kinds only `declareStartingValue` reads differently (the new `percent` and its words); both texts were printed and compared. A rule without the new parts keeps its bytes and its reader; the new forms ask for operation reader 240.

