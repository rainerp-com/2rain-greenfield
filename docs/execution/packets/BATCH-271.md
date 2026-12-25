# BATCH-271 — thirteen accepted pieces joined, and the crossings between them

Status: BUILDING (all pieces joined with their crossings; gates and records follow)
CI tier: pending full
Branch `packet/BATCH-271` from `packet/BATCH-270` `8622e48a0`. Integrator lane: no new feature. The batch closed at thirteen pieces (orchestrator, 25 December 07:35Z); MONEY-ASKS-1, PAPERS-LINKED-1 and TAKEN-LINE-1 go into BATCH-273.

## Pieces
| Piece | Joined | Migration | For the owner |
|---|---|---|---|
| HIRE-FAULTS-2 | `3187e2ba6` (BUILT) | 0304 | A pump whose hand-over was taken back can go out again after the agreed end. The price form says how a month is counted. |
| BUDGET-CHARTS-1 | `d1a8a3db4` (BUILT) | 0305 | A budget stands beside the income statement. A report of your own can show bars or a line. |
| SHOP-STOCK-1 | `e90c39f5a` | 0306 | A pick list says what to take where. A lot can have an expiry date, and an expired one leaves only with a reason. |
| LOOSE-ENDS-271 | `12b8edb38` | 0307 | No clock starts on a finished job. Time corrected on a closed job no longer blocks a merge of customers. |
| SECTIONS-ONE-BILL-1 | `3be2efd71` | 0308 | The sections of one job are billed on one draft. A job shows one margin instead of three. |
| MOVE-IN-1 | `868f710a0` (BUILT) | 0309 | Open bills and stock from your old system come in at the day your books start. A bill whose number is there already is refused. |
| BOOKS-MONTH-1 | `5058c6b6e` (BUILT) | 0310 | A journal can stand ready again each month, and several supplier bills are paid with one yes. A cash flow statement stands beside the others. |
| DROP-SHIP-1 | `92aca72e4` | 0311 | A supplier can deliver straight to the customer: cost and delivery are one yes, and your shelf stays as it was. Taking it back is one yes too. |
| SMALL-GAPS-271 | `bbf79bf06` | 0312, 0313 | A list can leave out tasks of jobs still in Draft. A job shows what is ordered for it and not billed yet, beside its cost. |
| WAITING-STOCK-1 | `093672d48` | none | Parts that arrive go to the job that waits longest, if you say from which step jobs wait. Goods that must leave take the youngest job's first, named before your yes. |
| MADE-PLAN-1 | `fc8a0e40a` | 0314 to 0316 | One page says what open orders still need to be made and bought, and makes the drafts after your yes. A job shows what it was planned to cost and what it did cost. |
| BILLED-STANDS-1 | `d9720b508` | none | A job with an issued bill cannot be cancelled until that bill is taken back. Closing a job that is billed in part asks why the rest never will be. |
| FIRST-PAGE-1 | `78b9c0958` | none | Each role can have its own first page with the lists and numbers it needs. A page Late says what is past its day, the oldest first. |

Readers: operation 227 budget, 228 monthly books, 229 direct delivery, 230 lines that wait, 231 planned cost; surface 228 chart, 230 linked view, 231 ordered cost, 232 plan for made parts, 233 first page, 234 late; query 228 total of what a button made. 531 shards after one packing at the end: they need a third job, `postgres-c`, as `regen-shared` says; no limit is raised (one file, `whole-shop-rental`, is 1,040 s by itself, as in batch 270).

## Binding notes, and how each stands
1. **`staff_member_closed_part`** has one last text, 0316, with every row; `staff-review-kinds.test.ts` compares it with the worker both ways. New in it: the choice from which step lines wait (WAITING-STOCK-1 `waitsFrom`) holds stock with nobody pressing and had no answer; it is closed in the real sign-in until its own review.
2. **`ledger_entry_planned`** (0311) is BOOKS-MONTH-1's text with DROP-SHIP-1's arms. Joined test: after a direct delivery two suppliers are paid in one run, 125.00.
3. **DROP-SHIP-1 with WAITING-STOCK-1:** goods for a customer never lie free: they serve no line that waits, their undo takes from none, and a direct line never waits (`passesThrough`). What the customer brings back is free. Joined test: 1 and 0 held before, after the delivery and after its undo; then 2 and 0.
4. **MOVE-IN-1 with WAITING-STOCK-1** (ruling): opening stock is held for the oldest lines in its own transaction and named before the yes; its undo lets the youngest give way. Joined test: 6 come, 4 and 2, back to 0 and 0. An ordinary count that finds more still frees goods for nobody, as WAITING-STOCK-1 has it.
5. **One rule for "cancelled"** (ruling): `isCalledOff` in the pages, in 0308 and in the total of what a button made. The press and the way back lock the same row (new in 0308), so of the two at one moment one is refused. Joined test, six races: made again counts once, brought back counts once.
6. **SECTIONS-ONE-BILL-1 with BILLED-STANDS-1:** what belongs to a record has one answer, `belongingLinks`. Joined tests: a section moved to another job (800.00 and 1,700.00); two jobs for one machine have two drafts (60.00 and 100.00).
7. **SMALL-GAPS-271 with SECTIONS-ONE-BILL-1:** 144.00 billed, 135.00 posted, 120.00 more ordered: one margin, 9.00. With DROP-SHIP-1: a delivered line costs its job 80.00 once and is never "ordered, not billed".
8. **FIRST-PAGE-1 with SMALL-GAPS-271:** a view cut by a field of a linked record that the role does not see stood on the page by its name, without its number. It is left out now, on the list's tabs and on Today too. Joined test.
9. **MADE-PLAN-1 with DROP-SHIP-1:** the plan reads a direct line as one. Limit: such a line not ordered yet still counts as needed there, as on the Buying worklist.
10. **MOVE-IN-1 with BOOKS-MONTH-1:** both had a `MOST_BILLS`; MOVE-IN-1's is `MOST_OPENING_BILLS`. The drafts of a budget and of an ordered cost name their amount by another key, or the assistant's one tool schema is refused.
11. **SHOP-STOCK-1:** its three tables with a `principal_id` had no guard against a robot of their own; 0306 has it.
12. **PROOF-2:** its tests follow the cures: HIRE S23, MAKE 11, 27, 28, 30, 31, 33, 37 to 39, REPAIR S21, S36. MAKE 24 and REPAIR S32 stay as they are without the owner's choice from which step lines wait; `waiting-stock` runs both with it.

## General rule: does a compile check become stricter for something that could be live?
- **MOVE-IN-1: it was, repaired (FIX-271).** `applyOpeningBills` asked for a due date for a recorded change too, so a company with one could save nothing more. A change that says nothing of it is applied as before; the form and the assistant always say a date or `new`. The assistant could not draft this kind before (it was in `DRAFTER_EXCEPTIONS`): only a typed change through the service can be such a recorded one.
- **BILLED-STANDS-1: it was, repaired here.** A step that bills at a cancelled stage with a way back would have been refused by compile. Compile asks `isCancelledEnd` as before; only the press follows the new rule.
- HIRE-FAULTS-2, SHOP-STOCK-1, SECTIONS-ONE-BILL-1: no compile check changes. BUDGET-CHARTS-1, BOOKS-MONTH-1, DROP-SHIP-1, WAITING-STOCK-1, MADE-PLAN-1, FIRST-PAGE-1: only about their own new blocks. SMALL-GAPS-271: more example records are tried when the first prove nothing, so no design that compiled is refused. LOOSE-ENDS-271: which stages are over became narrower, so nothing accepted is refused.

## Repairs of the join review, parts A and B (lane FIX-271)
- **The first stage is never "called off"**, though only a cancelling action leads back to it: `isCalledOff` takes the first stage, 0308 reads it from the default of the stage column, `endedOf` of the pick list leaves it out. A page does not know it: there a stage that leads on also needs the mark Blocked, so the page may say less than the press, which decides. Not touched, same shape and older than this batch: `cancel-effects.ts`, `endedAs`, `ordered-for-facts.ts`.
- **WAITING-STOCK-1 a3905edef** is merged: the youngest gives way first; the yes to a return holds the names shown; old holds give way after the choice is taken back; the approver's sentence; two paths clicked.
- Joined tests: a direct line planned 40.00 and used 40.00, 52.00 with freight; a pick list with a held part; "billed so far" as the page's panel says it; an opening bill of 450.00 in a payment run and the cash flow (`batch-271-opening`).
- An opening count goes again once after a deadlock. The note on a draft whose section moved says so (SECTION-MOVED-NOTE-1 is not owed).
- New controls: `b271-first-stage-called-off`, `b271-first-stage-let-go`, `b271-first-stage-not-picked`, `mi1-recorded-change-asked`. Pointed anew, for GitHub: `b271-cancelled-with-a-way-back`, `bls-cancelled-lines-billed`, `bls-cancelled-time-billed`, `bls-chosen-stages-ignored`, `ws1-unagreed-quote-billed`, `le271-first-stage-not-told`, `sob-ended-is-cancelled`, `sob-room-by-any-end`, `sob-two-jobs-one-draft`, `sob-others-issued-silently`.
- @@RAN@@

## Controls to run on GitHub
Run red and restored here: `b271-robot-behind-an-expired-yes`, `b271-plan-forgets-the-payment`, `b271-recorded-step-refused`; the other six of BATCH-271 are running. All others on GitHub, on the joined tree: `BATCH-271` (12), `BILLED-STANDS-1` (25), `BOOKS-MONTH-1` (22), `BUDGET-CHARTS-1` (38), `DROP-SHIP-1` (20), `FIRST-PAGE-1` (22), `HIRE-FAULTS-2` (7), `LOOSE-ENDS-271` (10), `MADE-PLAN-1` (31), `MOVE-IN-1` (17), `SECTIONS-ONE-BILL-1` (22), `SHOP-STOCK-1` (30), `SMALL-GAPS-271` (15), `WAITING-STOCK-1` (31). Changed or re-pointed (85):
`aba-closed-database`, `arrival-record-lock`, `b270-download-without-a-limit`, `batch-256-billed-time-said-left-out`, `batch-266-shares-closed-for-staff`, `batch-268-corrections-closed-for-staff`, `batch-268-prepared-closed-for-staff`, `batch-268-price-kind-open-in-sql`, `be-merge-forgets-a-finished-holder`, `be-merge-takes-a-held-unit`, `bl2-line-unit-checked-at-the-press`, `bls-cancelled-guessed`, `bls-changed-line-stays`, `bls-issue-cancelled-unnamed`, `booking-archive-check-unscoped`, `booking-class-archive-member`, `books-reconcile-clearing-account`, `books-reconcile-company`, `books-reconcile-entitlement-amount`, `books-reconcile-names-cent`, `ci9-shard-estimate-table-drift`, `clock-fix-credit-waits-in-sql`, `clock-fix-merge-asks-what-is-due`, `clock-fix-stage-of-the-record`, `cost-hidden-saved-list`, `count-books-booked-unit`, `count-books-closed`, `count-books-cost-right`, `count-books-figures-changed`, `count-books-late-cost-undo`, `count-books-ledger-line`, `count-books-mirror`, `count-books-unread`, `dfs-line-company-dropped`, `dfs-shortfall-not-subtracted`, `docgen1-line-cap-cut`, `docgen1-line-link-dropped`, `docgen3-release-live`, `docgen3-release-table-untied`, `docgen3-restore-reraise-allowed`, `document-books-cost`, `document-books-mirror`, `gt-parts-not-asked`, `hold-relief-applied`, `invoice-words-stage-before-change`, `late-cost-follows-a-merge`, `late-cost-goods-gone`, `late-cost-rest-is-gone`, `late-cost-return-brings-back`, `lc2-formula-reads-rates`, `let-go-beside-the-move`, `link-days-closed-in-sql`, `merge-asset-in-the-books`, `merge-clocked-time-lost`, `merge-credit-still-expected`, `merge-customer-link-open`, `merge-live-clause-lost`, `merge-unit-still-out`, `mm-restored-beside`, `oo-2a-carry-in-has-no-executor`, `planned-credit-side`, `planned-origin-key`, `planned-series`, `planned-slip-item`, `planned-supplier-bill`, `prepaid-open-in-sql`, `read-scope-together-they-tell-the-cost`, `receipt-books-decision`, `receipt-books-held-mirror`, `receipt-books-held-quantity`, `receipt-books-price`, `receipt-books-reconcile`, `receipt-books-rights-quantity`, `role-choices-wait-in-sql`, `ship-books-movement-role`, `ship-books-specific`, `ship-books-zeroed`, `unit-stock-slip-lock-order`, `ws1-billed-amount-not-taken-off`, `ws1-exchange-stock-one-way`, `ws1-hire-billed-too-soon`, `ws1-job-billed-wrong-amount`, `ws1-unagreed-quote-billed`, `x22-refuse-uncosted-issue`, `x22-refuse-valued`.

## Gates on the joined tree
Typecheck 0; pins 18; expected-red validate and `regen-shared --check` clean. The PostgreSQL files, the full unit list, the architecture suite and the production build are running on this tree; their counts stand here in the last commit.

## Not verified, and open
- The full run on GitHub, and every control named above but those run here.
- Red in this sandbox only: no real Docker and user root in the architecture suite; `migrations` and the picture of the schema need a C.UTF-8 cluster (green on one).
- Two buttons that bill one line in shares from two amount fields; a section in an unmarked stage its button does not name, beside a billed one, is neither asked for nor told at Close (BILLED-STANDS-1).
- The assistant's guide to labour cost still says "Margin after labour".
- For BATCH-273, tried here: `packet/BATCH-271-try` (never merged) holds the joins of MONEY-ASKS-1 (all four branches of who is told what in `open-item-capability-executor.ts`) and PAPERS-LINKED-1 (its `staff_member_closed_part` starts from 0302: take 0316). TAKEN-LINE-1: after a saved line the order is `settleArrivedHolds`, `holdSavedLine`, `passOn`, and `direct` is needed in `line-stock-out.ts` and `holdSavedLine`.

## Test it yourself
Bill two sections of one job in shares: both stand on one draft. Order a part for one job, receive two for nobody: the arrival names which jobs got them. Cancel a job with an issued bill: it is refused by the bill's number.
