# BATCH-271 — accepted pieces joined, and the crossings between them

Status: BUILDING (five pieces joined; the others wait for their reviews)
CI tier: pending full
Branch `packet/BATCH-271` from `packet/BATCH-270` `8622e48a0`; batch 270 merged up to `30ee0b805`. Integrator lane: no new feature. Pieces still in review are tried on `packet/BATCH-271-try`, which is never merged.

## Pieces
| Piece | Joined | Migration | For the owner |
|---|---|---|---|
| HIRE-FAULTS-2 | `5711e2739` (accepted `b0bc1da5c`; its six points after it change product code) | 0304 | A pump whose hand-over was taken back can go out again after the agreed end. The price form says how a month is counted. |
| BUDGET-CHARTS-1 | `655c5cc96` (tests only after `067f2a9db`) | 0305 | A budget stands beside the income statement. A report of your own can show bars or a line. |
| SHOP-STOCK-1 | `82af8f99a` | 0306 | A pick list says what to take where. A lot can have an expiry date, and an expired one leaves only with a reason. |
| LOOSE-ENDS-271 | `6db4dba73` (code `2f7b333ac`) | 0307 | No clock starts on a finished job. Time corrected on a closed job no longer blocks a merge of customers. |
| SECTIONS-ONE-BILL-1 | `00d525434` | 0308 | The sections of one job are billed on one draft. A job shows one margin instead of three. |

Readers: 227 (budget, operation), 228 (chart, surface).

## Crossings found in the accepted pieces
- **HIRE-FAULTS-2 with PROOF-2.** S23 was held as wrong today. Its test now asks for 2/1 and 270.00 after the agreed end: green.
- **SECTIONS-ONE-BILL-1 with PROOF-2's cured scenarios** (batch 270). `proof2-cured.ts` read "Margin after labour", which is gone; it reads the labour figure itself. Expected amounts unchanged.
- **LOOSE-ENDS-271 with PROOF-2.** REPAIR S21 needs no choice of the owner any more for a cancelled or closed job.
- **PROOF-2's list:** five rows up (HIRE S23, MAKE 11, 27, 28, 33): 49 whole, 44 with a gap, 23 wrong, 9 cannot be set up, 1 by design.
- **`staff_member_closed_part`** (0305) starts from 0302 and adds two rows. Every other restated function was compared with its last text; only the pieces' own lines differ.
- **Company B's words** moved once more than each lane's own pin, because LOOSE-ENDS-271's sentence and BUDGET-CHARTS-1's and SECTIONS-ONE-BILL-1's stand together. Its release is the same bytes.

## Found early, on the try branch (nothing of it is joined)
1. **SECTIONS-ONE-BILL-1 with BILLED-STANDS-1, what belongs to a record.** `record-above.ts` `linksAbove` counts a rule that is content with none, `billed-stands.ts` `belonging` does not: two jobs for one machine would share one draft. One function, `belongingLinks`, answers both there: a rule that needs at least one, a press that makes something for each, or kept as agreed; never the customer. The press for each is new for BILLED-STANDS-1. Its control `bst-machine-held-by-old-bills` moves to `record-above.ts`.
2. **Merges without a conflict, does not compile:** `docgen-bill.ts`, both of the same two declare `beside`; `runtime/src/bill-stages.ts` loses the import of `isCancelledEnd` that SECTIONS-ONE-BILL-1's `cancelledStagesOf` needs (it stays that rule, which the database asks too, not BILLED-STANDS-1's wider `isCalledOff`); `surface-runtime.ts`, BOOKS-MONTH-1 and MOVE-IN-1 both import a `MOST_BILLS`.
3. **MONEY-ASKS-1 with BILLED-STANDS-1:** `open-item-capability-executor.ts`, the list of who is told what: all four branches are kept. A line kept on a void bill holds nothing (`billedLines` reads the bill's state); BILLED-STANDS-1's test wrote that state by hand and now presses "Do not bill it again" itself.
4. **SHOP-STOCK-1 with MOVE-IN-1:** `inventory-posting-service.ts`. Opening stock skips the day limit, and so the late sentence too. With WAITING-STOCK-1: opening stock is not one of the arrivals that serve waiting lines.
5. **PAPERS-LINKED-1 with BUDGET-CHARTS-1, silent:** its `staff_member_closed_part` starts from 0302 and would open charts in the database again. Its text gets the two rows of 0305; `chart-closed-in-the-database` moves with it.
6. **Readers:** BOOKS-MONTH-1, MADE-PLAN-1 and PAPERS-LINKED-1 took 223 and 227 to 229; the script gives the next free ones. `line-host.test.ts` lists every number once for each family.
7. **MADE-PLAN-1 with SECTIONS-ONE-BILL-1:** `component-registry.ts`, `decimalMinus` came back from the base; SECTIONS-ONE-BILL-1 had removed it with its last caller.

## General rule: does a compile check become stricter for something that could be live?
- HIRE-FAULTS-2, SHOP-STOCK-1, SECTIONS-ONE-BILL-1: no compile check changes.
- BUDGET-CHARTS-1: `companyBudgetProblem` asks only about its own new block.
- LOOSE-ENDS-271: no. Which stages are over became narrower in Customize, so nothing accepted before is refused.

## Controls to run on GitHub
New: all of `HIRE-FAULTS-2` (7), `BUDGET-CHARTS-1` (38), `SHOP-STOCK-1` (28), `LOOSE-ENDS-271` (9), `SECTIONS-ONE-BILL-1` (22). Changed or re-pointed:
`batch-256-billed-time-said-left-out`, `batch-266-shares-closed-for-staff`, `batch-268-prepared-closed-for-staff`, `batch-268-corrections-closed-for-staff`, `booking-archive-check-unscoped`, `be-merge-takes-a-held-unit`, `be-merge-forgets-a-finished-holder`, `bl2-line-unit-checked-at-the-press`, `clock-fix-stage-of-the-record`, `clock-fix-merge-asks-what-is-due`, `dfs-line-company-dropped`, `dfs-shortfall-not-subtracted`, `booking-class-archive-member`, `mm-restored-beside`, `merge-unit-still-out`, `merge-customer-link-open`, `merge-credit-still-expected`, `merge-clocked-time-lost`, `merge-asset-in-the-books`, `read-scope-together-they-tell-the-cost`, `ws1-hire-billed-too-soon`, `ws1-exchange-stock-one-way`, `ws1-billed-amount-not-taken-off`, `ws1-job-billed-wrong-amount`, `ws1-unagreed-quote-billed`, `docgen1-line-cap-cut`, `docgen1-line-link-dropped`, `docgen3-release-live`, `docgen3-restore-reraise-allowed`, `docgen3-release-table-untied`.

## Open
- **SHOP-STOCK-1 changed product code after its acceptance** (`b75889182`): the caller now names the operations that bring stock in, and the database no longer checks that they do. Not joined; it is being read.
- The assistant's guide to labour cost (`declare-labour-cost.ts`) still says "Margin after labour".
- `proof2-finish-undone-while-out` points at 0288: batch 270 repairs it (its point 12).
- Owed at the end: `part-pairs`, the schema snapshots, the shard map, the full gates.

## Test it yourself
Bill two sections of one job in shares: both stand on one draft. Open the job: one table "Margin". Close the job: no clock is offered, and the page says why.
