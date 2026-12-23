# PART-FOR-JOB-1 — Buy something for a record: ordered for its line, held when it arrives, its cost on that record

Status: BUILDING (review round 1: code and tests are in; last gates running)
CI tier: pending full
Branch `packet/PART-FOR-JOB-1` from `packet/BATCH-257` (merged again at `15daf03ac`, BUILT). Critical: purchasing, stock, cost, one migration. No permission, grant, role, change kind or AI exception. Provisional: migration **0248** (the loader takes no gap; next free at the join), operation reader **164**, shards **269 to 272**.

## What existed, what was missing, the slice
- **Existed:** an owner-built order whose lines count as On order and an arrival matched to it line by line; "Lines take stock" with its hold (the supplied reservation row); the cost of a take on the record; a bill line that names a record as its cost.
- **Missing:** nothing tied an order's line to the record's line it is bought for. What arrived was free for anybody.
- **Slice:** one optional setting, `orderedOn`, on "Lines take stock": a link "For ..." on the order's lines and a date "Expected on". The compiler derives where an arrival is held and which moves let go. Owner-built documents (Customize, "Add to") only; not the built-in purchase screens.

## What a person sees
| Wanted | Now |
|---|---|
| 1 Order | "Order for this" opens the order's own form, filled with what is short; or adds to a draft, so one order serves several records. |
| 2 Both pages | The record: ordered, on which order, expected, received, held. The order: what each line is for and **how much of it will be held**. |
| 3 Arrival | A confirmed receipt holds what came for the line in its own transaction, never more than it needs. |
| 4 Cost, 5 Service | Through the take, once; a bill line that names the record is its cost, once (existing block). |
| 6 Need gone | Ending or cancelling lets go, a lowered line holds less, "Let go" frees one hold. The order's line stays and says what is free stock. |

**Still to order** = needed − taken − held − still coming (only what still fits) − free on the shelf (after reservations and bookings).

## Review round 1 (REVISE at `e341e0e57`): found, and what changed
- **B1, true.** The review's order, red on the reviewed code: "a slip took what is still held for a lowered line" (3 on hand, 3 taken, 2 still held). Now one UPDATE of the same hold and its coverage, under the stock locks every slip takes first, before the request key. The hold's reason names what it is ("Held when it arrived"); the line's change document says who lowered it.
- **B2, true.** No design that would strand such a hold is entered, by rollback or by a change: refused in words with the number of holds and records and the way out, and again inside the pointer write (0248, read-only). Where the design before holds by its own moves, only what arrived counts. Taken or let go, the rollback works; made again, nothing is left over.
- **B3, true.** The form asks before it writes anything: "Job 14, line 1 · Pump: still needs 3, with 3 already coming on PO-7. 3 of the 3 on this order would be free stock." The yes is to exactly these figures. The write works it out again under the line's row lock; other ways in (a line's own form, the assistant, an import) are refused once, in a sentence without figures, and saved when sent again. A workflow is not asked. Both orders then say how much of each is held; the bounds are proved over every order of arrival.
- **B4, true.** An order counts only while item, unit and place fit; else the record names it and is short again. Booked units are not free, by the bookings' own read; who may not read them is told no shelf.
- **Notes.** 1: a way back does not stop Cancel from letting go, and the approver reads it (`keptReleases`). 2: "Let go" on the record's page opens the hold, whose own Release does it; where a move holds, that move lets go and Release still refuses. 3: the place and archive refusals name what there is. 4: a step between draft and On order is no "order closed". 6: set reads, below. 7: filled. Note 5 is a follow-up.
- **Speed** (`test/performance/ordered-for-lines.ts`, 10,000 other open orders, median and slowest of 7): a record of 40 lines 102 and 138 ms, an order of 100 lines for 61 records 84 and 88, the filled form 94 and 98, the question at save 78 and 81. These are this packet's reads, not the whole page.

## Proof
- Cost, own arithmetic (moving average): opening 20.00; arrival for the record 32.00, stock 52.00, record 0; its two taken at 13.00, stock 26.00, record 26.00; bill of that arrival, record 26.00; outside service 45.00, record 71.00.
- PostgreSQL: `part-for-record-hold` 5, `-pages` 6, `-races` 5 (two connections, forced order), `-rollback` 2 (through Customize), `-booked` 1, `-cost` 1, `-clicks` 1 (Chromium: the question, the yes, "Let go"), `owner-clicks-part-for-record` 1 (ordinary owner, Customize to the last page). Unit `part-for-record` 12.
- **New controls, 12:** `lowered-hold-outside-stock-lock`, `ordered-twice-without-a-word`, `ordered-for-line-lock`, `rollback-strands-arrivals`, `rollback-not-refused-in-words`, `rollback-counts-every-hold`, `let-go-beside-the-move`, `both-orders-say-held`, `order-of-another-part-counts`, `booked-unit-free-on-shelf`, `way-back-keeps-arrival`, `extra-saved-before-the-yes`.
- **First build's, 10, run again:** `arrival-never-over-need`, `arrival-held-when-cancelled`, `lowered-line-keeps-arrival`, `arrival-of-another-item-held`, `same-shelf-offered-twice`, `ordered-again-what-is-coming`, `unread-hold-shown`, `ending-move-keeps-arrival`, `ordering-link-required` (was `ordering-comes-with-a-right`), `arrival-record-lock`.
@@CTL@@

## Gates
@@GATES@@

## Not verified
- Hosted CI, the other owner journeys and the browser suites, a real model call. Two receipts for one line at one moment. The whole page's time.

## For the join
- **SUPPLIER-CREDIT-1** (not built here: BATCH-258 is not BUILT yet). Sent back = still to come while the order stays open for it: take it off `received` in `ordered-for-facts.ts`, or the record asks to buy it twice. Taken in again = held again: that posting is no `receive`, so `planLineStockArrivals` must be asked for it. A held part sent back = its hold goes with it, in the same posting.
- BILL-TAKEN-1: warn when a bill's line comes from an order line that names a record's line. MERGE-RECORDS-1: a live hold and an order line that names a line are open business. FREIGHT-COST-1: a later cost reaches the record through the take. BOOKED-NUMBER-1: keep the exemption for goods that came in within the same transaction.
- `db/schema.snapshot.json`: `attest_booking_approval` stands as on main and in BATCH-257; an en_US.UTF-8 cluster here turns its two rows round, as BATCH-258's file has them.

## Test it yourself
1. Customize → Add to → a type whose lines take stock → "Order what its lines are short of on" → your order type. Preview, approve, go live.
2. A job needs 3 of a part you do not have: press "Order for this" in two tabs. Save both: the second asks. Say yes: both orders say how much will be held.
3. Receive one. The job says it is here and held; another job is refused it. Try to roll the change back: refused, with the way out.
4. "Let go" on the job, then Release: the part is free. Or take it: its cost shows once.

## Decisions, and what the owner may change (built: what changes nothing today)
- The hold is the reservation that exists; its Release is the "Let go". An order for more than is needed is never refused for good. Nothing covers the line yet: ordering more is not asked about.
- Owner: switched on for every new business? Recommended no. Should freed stock go to the next record waiting? Recommended no.

## Follow-ups and limits
- One order type and one table of lines per record type. A part put back is held again only where a move holds. While something is held the record's place cannot change. Two records short of the same free stock both read "nothing to order" (note 5). The hold's page shows IDs, not names. The yes is remembered for 15 minutes by the server that asked.
- A bill typed by hand for the same part and naming the record counts beside the take.
