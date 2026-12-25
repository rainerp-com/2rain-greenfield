# BATCH-271 — accepted pieces joined, and the crossings between them

Status: BUILDING (seven pieces joined; the others wait for their reviews)
CI tier: pending full
Branch `packet/BATCH-271` from `packet/BATCH-270` `8622e48a0`; batch 270 merged up to `7d5a73a14`. Integrator lane: no new feature. Pieces still in review are tried on `packet/BATCH-271-try`, which is never merged.

## Pieces
| Piece | Joined | Migration | For the owner |
|---|---|---|---|
| HIRE-FAULTS-2 | `5711e2739` (accepted `b0bc1da5c`; its six points after it change product code) | 0304 | A pump whose hand-over was taken back can go out again after the agreed end. The price form says how a month is counted. |
| BUDGET-CHARTS-1 | `2cad60299` (tests only after `067f2a9db`) | 0305 | A budget stands beside the income statement. A report of your own can show bars or a line. |
| SHOP-STOCK-1 | `82af8f99a` | 0306 | A pick list says what to take where. A lot can have an expiry date, and an expired one leaves only with a reason. |
| LOOSE-ENDS-271 | `6db4dba73` (code `2f7b333ac`) | 0307 | No clock starts on a finished job. Time corrected on a closed job no longer blocks a merge of customers. |
| SECTIONS-ONE-BILL-1 | `00d525434` | 0308 | The sections of one job are billed on one draft. A job shows one margin instead of three. |
| MOVE-IN-1 | `e1a0fe7d3` | 0309 | Open bills and stock from your old system come in at the day your books start. A bill whose number is there already is refused. |
| BOOKS-MONTH-1 | `8b6a359a4` | 0310 | A journal can stand ready again each month, and several supplier bills are paid with one yes. A cash flow statement stands beside the others. |

Readers: 227 (budget, operation), 228 (chart, surface; monthly books, operation).

## Crossings found in the accepted pieces
- **HIRE-FAULTS-2 with PROOF-2.** S23 was held as wrong today. Its test now asks for 2/1 and 270.00 after the agreed end: green.
- **SECTIONS-ONE-BILL-1 with PROOF-2's cured scenarios** (batch 270). `proof2-cured.ts` read "Margin after labour", which is gone; it reads the labour figure itself. Expected amounts unchanged.
- **LOOSE-ENDS-271 with PROOF-2.** REPAIR S21 needs no choice of the owner any more for a cancelled or closed job.
- **PROOF-2's list:** five rows up (HIRE S23, MAKE 11, 27, 28, 33): 49 whole, 44 with a gap, 23 wrong, 9 cannot be set up, 1 by design.
- **`staff_member_closed_part`** (0305) starts from 0302 and adds two rows. `staff-review-kinds.test.ts` reads the last text in the stream and compares it with every closed part, both ways, so a later text that drops a row is red. Every other restated function was compared with its last text; only the pieces' own lines differ.
- **Company B's words** moved once more than each lane's own pin, because LOOSE-ENDS-271's sentence and BUDGET-CHARTS-1's and SECTIONS-ONE-BILL-1's stand together. Its release is the same bytes.

- **MOVE-IN-1 with SHOP-STOCK-1:** `inventory-posting-service.ts`. Opening stock skips the day limit, and so the late sentence too. Opening stock is not one of WAITING-STOCK-1's arrivals.
- **BOOKS-MONTH-1 with MOVE-IN-1:** both import a `MOST_BILLS` (50 each) into `surface-runtime.ts`, which merges and does not compile; MOVE-IN-1's is `MOST_OPENING_BILLS` there. With BUDGET-CHARTS-1: both took operation reader 227; the second is 228.
- **Lists that every new table, part and button must be in:** SHOP-STOCK-1's four tables and the budget had no answer in `merge-points-at.test.ts` (an item followed by lot is never merged, so no date is lost), the buttons of BUDGET-CHARTS-1 and BOOKS-MONTH-1 none in `learn-tour.test.ts`; MOVE-IN-1's unit test reached the database helper and turned the lock of unit part 1 wrong.
- **SHOP-STOCK-1 with the list of person questions:** `stock_part_person` was missing in `standing-authority.test.ts`; a robot is asked it now. Its three tables with a `principal_id` had no guard against a robot of their own; 0306 has it (the trigger of 0245). Control `b271-robot-behind-an-expired-yes`, red and restored here.

## Found early, on the try branch (nothing of it is joined)
1. **SECTIONS-ONE-BILL-1 with BILLED-STANDS-1, what belongs to a record.** `record-above.ts` `linksAbove` counts a rule that is content with none, `billed-stands.ts` `belonging` does not: two jobs for one machine would share one draft. One function, `belongingLinks`, answers both there: a rule that needs at least one, a press that makes something for each, or kept as agreed; never the customer. The press for each is new for BILLED-STANDS-1. Its control `bst-machine-held-by-old-bills` moves to `record-above.ts`. Ready there and green on PostgreSQL: `batch-271-joined.test.ts` (a section moved to another job, 800.00 and 1,700.00; two jobs for one machine, 60.00 and 100.00), with the control `b271-one-machine-one-draft`.
2. **Merges without a conflict, does not compile:** `docgen-bill.ts`, both of the same two declare `beside`; `runtime/src/bill-stages.ts` loses the import of `isCancelledEnd` that SECTIONS-ONE-BILL-1's `cancelledStagesOf` needs (it stays that rule, which the database asks too, not BILLED-STANDS-1's wider `isCalledOff`).
3. **MONEY-ASKS-1 with BILLED-STANDS-1:** `open-item-capability-executor.ts`, the list of who is told what: all four branches are kept. A line kept on a void bill holds nothing (`billedLines` reads the bill's state); BILLED-STANDS-1's test wrote that state by hand and now presses "Do not bill it again" itself.
4. **PAPERS-LINKED-1 with BUDGET-CHARTS-1, silent:** its `staff_member_closed_part` starts from 0302 and would open charts in the database again. Its text gets the two rows of 0305; `chart-closed-in-the-database` moves with it.
5. **Readers:** MADE-PLAN-1 and PAPERS-LINKED-1 took 223 and 227 to 229; the script gives the next free ones. `line-host.test.ts` lists every number once for each family.
6. **MADE-PLAN-1 with SECTIONS-ONE-BILL-1:** `component-registry.ts`, `decimalMinus` came back from the base; SECTIONS-ONE-BILL-1 had removed it with its last caller.

7. **DROP-SHIP-1 with BOOKS-MONTH-1, silent if only one is kept:** both restate `ledger_entry_planned` from 0273. The later file needs BOOKS-MONTH-1's rule for a payment to a supplier inside DROP-SHIP-1's `ELSE CASE`; the five `LEDGER-ENTRIES-1` controls that both re-point follow it, and one of them needs BOOKS-MONTH-1's longer original.
8. **DROP-SHIP-1 with WAITING-STOCK-1:** `line-stock-hold.ts` `recordStandsAt`, one asks `recordStateField`, the other `stateFieldOf` and takes a function for the stages. With MADE-PLAN-1: `line-stock.ts`, two rungs. With SHOP-STOCK-1: `line-stock-draft.ts` (one lot over all lines beside the sentence "delivered by the supplier") and the list of parts. It was tried at `dda31655a` and not kept.
9. **FIRST-PAGE-1** (tried at `511ec19eb`, not kept): twenty files, all lists where both sides stand; both its readers get new numbers. Look at one thing at the join: a report with a chart (BUDGET-CHARTS-1) as a part of a first page.

10. **SMALL-GAPS-271** (tried at `c3f78fa4f`, not kept): its `staff_member_closed_part` also starts from 0302 and has to keep the rows of BUDGET-CHARTS-1 (and of PAPERS-LINKED-1). Its "Ordered cost" and SECTIONS-ONE-BILL-1's "Still to deliver or bill" tell the same money on one page: the sums must be equal, or one of them goes. The rest are lists where both sides stand.
11. **TAKEN-LINE-1 with WAITING-STOCK-1** (tried at `3b68a810f`, not kept): `module-runtime-interpreter.ts`, after a line is written both add to `settleArrivedHolds`. The order has to be: let go what arrived, hold what the saved line itself needs (`holdSavedLine`), and only then pass the rest on (`passOn`); a create lets nothing go. `line-stock-hold.ts`: `ARRIVED` is exported by one, and `placedByMove` of the other must know every hold that WAITING-STOCK-1 makes (same reason, so it does). With SECTIONS-ONE-BILL-1: `ordered-for-read.ts`. With MONEY-ASKS-1: the two extra fields of a move's form in `surface-runtime.ts`.

## General rule: does a compile check become stricter for something that could be live?
- HIRE-FAULTS-2, SHOP-STOCK-1, SECTIONS-ONE-BILL-1: no compile check changes.
- BOOKS-MONTH-1: no; `monthlyBooksProblem` asks only about its own new block.
- BUDGET-CHARTS-1: `companyBudgetProblem` asks only about its own new block.
- **MOVE-IN-1: YES, open.** `declareOpenItemCarryIn` is not new: the assistant could draft it on the base. `apply/opening-bills.ts` `applyOpeningBills` now also asks for a due date, for a recorded change too. Compared on both trees, a bill without a due date and the same change: the base accepts it (367 fields, no due date); here it is refused ("already has a field called Due date"), or a new field is added where there is none. Either way the recorded chain no longer gives its stored bytes, and that company can save nothing more in Customize. Smallest cure, for the lane: a change that names no due date is applied as before, and the form and the assistant always say which one ("a new field" included). Closed in the real sign-in, so only demo applications can hold one.
- LOOSE-ENDS-271: no. Which stages are over became narrower in Customize, so nothing accepted before is refused.

## Controls to run on GitHub
New: all of `HIRE-FAULTS-2` (7), `BUDGET-CHARTS-1` (38), `SHOP-STOCK-1` (28), `LOOSE-ENDS-271` (9), `SECTIONS-ONE-BILL-1` (22), `MOVE-IN-1` (15), `BOOKS-MONTH-1` (22), `BATCH-271` (1). Changed or re-pointed:
`batch-256-billed-time-said-left-out`, `batch-266-shares-closed-for-staff`, `batch-268-prepared-closed-for-staff`, `batch-268-corrections-closed-for-staff`, `booking-archive-check-unscoped`, `be-merge-takes-a-held-unit`, `be-merge-forgets-a-finished-holder`, `bl2-line-unit-checked-at-the-press`, `clock-fix-stage-of-the-record`, `clock-fix-merge-asks-what-is-due`, `dfs-line-company-dropped`, `dfs-shortfall-not-subtracted`, `booking-class-archive-member`, `mm-restored-beside`, `merge-unit-still-out`, `merge-customer-link-open`, `merge-credit-still-expected`, `merge-clocked-time-lost`, `merge-asset-in-the-books`, `read-scope-together-they-tell-the-cost`, `ws1-hire-billed-too-soon`, `ws1-exchange-stock-one-way`, `ws1-billed-amount-not-taken-off`, `ws1-job-billed-wrong-amount`, `ws1-unagreed-quote-billed`, `document-books-cost`, `document-books-mirror`, `count-books-cost-right`, `count-books-figures-changed`, `count-books-mirror`, `count-books-booked-unit`, `count-books-closed`, `count-books-unread`, `count-books-ledger-line`, `books-reconcile-names-cent`, `books-reconcile-company`, `books-reconcile-entitlement-amount`, `books-reconcile-clearing-account`, `merge-live-clause-lost`, `oo-2a-carry-in-has-no-executor`, `ship-books-movement-role`, `ship-books-zeroed`, `ship-books-specific`, `x22-refuse-valued`, `receipt-books-reconcile`, `receipt-books-price`, `receipt-books-decision`, `receipt-books-rights-quantity`, `receipt-books-held-mirror`, `receipt-books-held-quantity`, `planned-credit-side`, `planned-supplier-bill`, `planned-series`, `planned-origin-key`, `planned-slip-item`, `docgen1-line-cap-cut`, `docgen1-line-link-dropped`, `docgen3-release-live`, `docgen3-restore-reraise-allowed`, `docgen3-release-table-untied`.

## Open
- **SHOP-STOCK-1 changed product code after its acceptance** (`b75889182`): the caller now names the operations that bring stock in, and the database no longer checks that they do. Not joined: the notes ask for a repair first.
- The assistant's guide to labour cost (`declare-labour-cost.ts`) still says "Margin after labour".
- **Red in the architecture suite until newer heads may be taken:** pages drawn outside the SurfaceRuntime (`daily-stock.ts`, repaired in SHOP-STOCK-1's `b75889182`; `opening-bills.ts`, repaired in MOVE-IN-1's `82c468991`), and 0306 names the inventory module's post action (repaired in `b75889182`).
- **Red in this sandbox only** (no real Docker, user root): six of `repository-hygiene` and `test-lock-observability`.
- Owed at the end: `part-pairs` and the database picture again (both are current for six pieces), the fresh-tenant picture, the shard map, the full gates.

## Test it yourself
Bill two sections of one job in shares: both stand on one draft. Open the job: one table "Margin". Close the job: no clock is offered, and the page says why.
