# CANCELLED-ASKS-1 — A cancelled record asks for nothing more

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: pull request
Branch `packet/CANCELLED-ASKS-1` from `packet/BATCH-277` at `13bc904ac`. Critical: migration **0353** restates two readers of the customer's page; no permission, grant, role, account or tax rule. **Joined in BATCH-281: 0353 is `0371_cancelled_asks`.**

## Question for the owner
1. **A price by time or a recurring fee whose billing is limited to no stage goes on being billed after the record is cancelled** ("Charge so far", "Ready to bill", the daily run's draft). A button that bills lines stops there. Time really used before may be owed, so nothing is changed: the figure and the press agree today. May it stop there too, except for the days before the cancelling?

## What was wrong, what it does now
A cancelled work order said "Steel bar: 16 EA still to order." Now nothing; taken out of cancelled again, 16 and 4 are back. "Cancelled" stays the one rule, `isCalledOff`, asked through `cancelledStagesOf` and `firstStageOf`; `first-stage.ts` only brings them together (`cancelledStagesIn`, `askingStagesIn`). Only the owner's mark counts, never a name.

| Figure | Where | Cancelled: before, now | Closed | Draft |
|---|---|---|---|---|
| Still to order; "it needs", "what comes is held" | `ordered-for-read.ts` | asked; nothing, what still comes is said | asks | asks |
| "Still needs" before an order is saved | same, `beyond` | asked; "is cancelled and needs nothing" | asks | asks |
| What an order's lines are for (order cancelled) | same, `purposeOf` | "is held", "free stock"; "Nothing more comes" | nothing more | right |
| Still owed | `line-stock-position-read.ts` | asked; "0 (3 to put back)" | asks | asks |
| Left to take, and the Take press | `take-quantities.ts`, `line-stock-draft.ts` | took it where no stages are named; refused in words | as named | as named |
| Still to bill by button | `line-stock-position-read.ts` | shown though no button bills it; left out, "billed by hand" | as the button | right |
| Billed so far, "is still to bill" | `unbilled-lines-read.ts` | asked; "no button bills the other 10,000.00. Bill by hand what is still owed." | asks | right |
| Committed, On order, To buy | list figures, `buying-orders.ts` | 0 at an end, counted with a way back; 0 | 0 at an end | 0 |
| Plan for made parts, reserve for an order | `made-plan-read.ts`, `reservation-line-read.ts` | the same; 0, refused | the same | as draft |
| Open to ship, Open (to arrive), built-in orders | `fulfillment-`, `commercial-read-model.ts` | whole; 0 | 0 | whole |
| Due again, overdue | `due-again-read.ts` | asked; not due | asks | asks |
| Customer's page: approve, decline, sign | 0353, `contact-http.ts` | asked, then refused; says that nothing is asked | the same, now said | asks |
| Awaiting signature (staff) | `document-attachments.ts` | asked; "no signature is asked for" | asks | asks |
| Parts waiting, held in part, pick lists, holds | `waiting-stock.ts`, `held-in-part.ts`, `pick-*` | nothing, already | nothing | as named |
| Ready to bill (button), credit agreed, late, work plan hours, charges with a stage limit | their own files | only stages the owner named, already | as named | as named |
| Free after bookings | `booked-stock-read.ts` | a cancelling move is refused while a booking is open, already | counts | counts |
| Ordered for it, not billed; suppliers still to deliver or bill | `record-ordered-read.ts`, `ordered-for-amount.ts` | stays: the order stands and is owed | stays | - |
| Assistant | the same list and record queries | follows them; it has no figure of its own | | |

**Stays visible:** taken, put back, ordered, received, billed, credited, clocked, money held, a signature given.

## Review: ACCEPT at `73291ac91` (reviews/CANCELLED-ASKS-1.md, branch claude/review-CANCELLED-ASKS-1), no new round
Done after it: the sentence above, and its two tests: cancelled with 7 of 10 out and nobody billed them (`taken-stages`), and Take refused in a cancelled stage the owner named for it (`cancelled-asks`; the control `-take` turns both red).

## Decisions, and what the owner may change
- Finished ("Closed") records are left alone: no mark says that a finished record needs nothing (rule J).
- Take is refused on a cancelled record: else the page says "nothing more" beside a button that takes 16.
- An owner's order taken back to its first stage by an action marked as cancelling is a draft, not "order closed".
- The customer's page also says "nothing is asked" where the office answered another way; the old answer was refused there already. Taken up again, an old link says the version changed: send a new one.
- The built-in orders carry no mark; their cancelled stage is named as `SALES_SHORTAGE_STATES` names stages.

## Controls (`test/evidence/CANCELLED-ASKS-1.expected-red.json`, 10)
All run red and restored here: `-to-order`, `-still-owed`, `-take`, `-planned`, `-order-brings-nothing`, `-to-bill`, `-to-arrive`, `-to-ship`, `-an-answer`, `-a-signature`. Re-pointed, same meaning: `sign-slot-invitation-ended`, `reserve-read-state`, `x14-task-address` (its function is restated in 0353), all three red again. `customer-link-days`: a quote answered by telephone now reads 'over', not nothing; its control keeps its text.

## Gates (PostgreSQL 16 en_US.UTF-8, Node 22.24.0)
- New: `cancelled-asks` 7 (a repair, a hire, a frame to be made, a purchase; the second company unchanged), `-unmarked` 1, `-due` 1, `-billed` 1, `-link` 1, unit `cancelled-asks` 2; run again on the last code.
- 63 other PostgreSQL files, 419 tests, all green: orders for a record, waiting stock, Take, item flow, made plan, buying, direct delivery, shares, due again, returns, customer links, signatures, payables. The one that failed on the way (the plan asked for stages before rights) is cured and run again.
- Unit: all files; red only 3 tests of `zone-data-guard` and `zone-data-entries`, which need the pinned Node 22.22.2 and are as red on the base. Integration 483, 2 skipped. Compiler 248; `fresh pinned-Node processes ...` needs that Node too.
- Architecture 451; 6 need a real Docker or a user who is not root, for the orchestrator: the three `matrix pre-lock guard ...` / `matrix refuses to start ...`, `matrix lock and legacy-process waits ...`, `the matrix refuses to run when it cannot record its lease`, `the wrapper refuses when it cannot record its own lease`.
- Types, eslint, prettier, `regen-shared --check`, `pack-postgres-shards --check` (shards 729 to 733, provisional), `expected-red validate`: green. `check:schema` is red here on the base as well: this machine sorts two functions of one name the other way. Apart from that order the snapshot is what 0353 gives.

## Not verified
Hosted CI; clicking in a browser; the other PostgreSQL files that list or bill; a made product's own On order line dropped (the same figure as a purchase, tested there).

## Where it meets the neighbours
- READ-LINK-90-1 (batch 280) states `platform.contact_task` whole too: make ONE text of it and 0353, or the later one silently removes the other; the review says how.
- SHOP-PLAN-2: `made-plan-read.ts`, two lines (`open`, `states`). Its own readers should ask `askingStagesIn`.
- LINES-MOVE-1: none; a moved line follows the record it lies on.

## Filed
- The work plan says that work "waits for" a cancelled record without saying that it is cancelled, and counts cancelled ones in "stages that are not in this plan" (SHOP-PLAN-2).
- The calendar shows cancelled records, also under "Start date is missing". A link that asks for files has no stage test.
- An end marked Blocked and reached by an unmarked action is cancelled, but does not ask for its open bookings to be ended first.
- `endedOf`, `endedStatesOf`, `cancelledStates`, `cancelledOnlyStates` and `flow-stages.ts` each read "cancelled" a little differently.
- A slip made ready before the cancelling can still be confirmed after it. A formula the owner wrote goes on counting.

## Test it yourself
1. Make a work order for something you have none of, open it: "16 EA still to order". Cancel it: that line is gone, and Committed on Stock by item is 0.
2. Take 3 of 10 first, then cancel: "0 (3 to put back)", and Take is refused.
3. Give Cancelled an action "Take up again" in Customize, press it: every figure is back.
4. Send a quote to be approved, cancel it, open the link: the customer reads that nothing is asked.
