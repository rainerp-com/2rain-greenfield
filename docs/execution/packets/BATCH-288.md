# BATCH-288 — the accounting batch: what goods cost, the paper that comes first, faster lists, one count once

Status: BUILT (gates green in the lane; the join read ACCEPTED 069322b818, `claude/review-BATCH-288-join`; CI-GATE-1 is in, ACCEPTED at 4ceeb09915; the full run is GitHub's)
CI tier: pull request
Branch `packet/BATCH-288` from `packet/BUILT-IN-OUT-1`; its BUILT head `2db8f127c` is merged and what came after it (`a41513f10`, all cures of its full run), with batch 287 and main with 286. Integrator lane: no new feature. Critical: money, stock, rights, migrations. It lands after batch 287 and BUILT-IN-OUT-1 (PR 382). **RULE ZERO. Which blocks make this, and can a company build the same in Customize without us?** Each piece widens what exists (its own record says how); the join adds no page, block, button or right.

**One landing with batch 287 and BUILT-IN-OUT-1.** Pull request 382 was green whole, but against an old branch below it instead of main, so the queue would have tested the same files a second time. This branch holds both; one full run answers for the three. Not cured here: a count that finds goods before their supplier's paper is booked is not told of the arrival dated after it (read of the join, point 5); it is ordered.

## For the owner: what each piece means
| Piece, taken at | Migration | In plain words |
|---|---|---|
| TAX-IN-COST-1 `fd2e6a3ea5` | 0405 | Sales tax on a supplier's bill that you cannot claim back becomes part of what the goods cost. |
| MADE-COST-1 `f8624e8a5` | 0406 | What you make costs its hours and overhead too; an unfinished job can stand as an asset; a piece from stock can become your own equipment and go back. |
| LIST-SPEED-1 `607ee39dba`, ENTRY-SPEED-1 `2c71015dbe` | none | Long lists with worked-out figures open in a fraction of a second, and opening one no longer reads all of it. |
| Two cures of REPORT-TWO-1 (`3c41781a8`, `077239b74`) | none | A report over clocked time was offered and then stopped; it answers now, and says how far back it goes. |
| BILL-FIRST-1 `977c38b4e` | 0407 | A supplier's bill that comes before anything else is entered once, and one press books the order, the goods and the bill; the same paper is never taken twice. |
| COUNT-ORDER-1 `0789f6b881` (ordered on 29 December) | none | Two counts of one shelf never take the same missing piece off twice. |

**New functions and rights.** The owner's yes of 28 December 2026 covers all that is opened to a login. MADE-COST-1's seven, six of them ask the person's rights again, the seventh only tells the program yes or no: `cost_ways_read` tells how a company gathers a cost; `cost_ways_apply` writes a new dated choice of it; `cost_wait_review` tells what an unfinished job would put on its account; `cost_wait_apply` books that, once; `own_equipment_review` tells what a piece costs that becomes equipment, or comes back; `own_equipment_apply` books that; `own_equipment_stands` says yes or no, is it own equipment now. The tax that is not claimed (TAX-IN-COST-1) opens no function to anybody.
**Two older functions allow slightly more, nobody new may press anything:** `unit_place_rests` lets the place of own equipment change without a piece of stock lying there; `require_record_archivable` lets a record be merged once its asset was withdrawn.
**NOT approved yet:** nothing opens a right without a yes. To know: BILL-FIRST-1 adds one column, `bill_clearing_claims.movements` (which arrivals a bill clears, IDs only), and a bill may be booked in the same press as its goods.

## The join, by meaning
- **The check of stock against the books** (`stock_books_reconcile_movements`, 0406) holds both clauses: a cent of rounding on the last goods (TAX) and own equipment (MADE). One test with both in one company: `batch-288-check`.
- **Tax not claimed on a job's bill:** MADE-COST-1 refused such a job in two places of its own (`stock_finish_plan`, `cost_wait_plan`), as before the owner's yes. Both are out. Proved: 172.50 waits, goes into goods, out and back; and 3.36 for goods a job took before their bill comes with the next press.
- **Income and costs when paid (batch 287) with MADE-COST-1.** Five new ways to post had no answer, and wages that wait would have counted twice when goods count when paid for. Now they are left out there and are "Costs moved into stock" when goods count when sold; a piece that becomes equipment leaves the goods on its day and comes back into them. `ledger_cash_parts` is stated again for it in 0406: 0404's text and two lines. Worked out by hand in `when-paid-cases`, and among its drawn cases.
- **BILL-FIRST-1 with OWN-NAMES-1:** another person's paper is named through the one shared place, or not at all; its own copy of that question is gone. `automation-read` is no file of this tree any more, so nothing had to go on the list for it. Reader 285 was taken twice: MADE-COST-1 keeps 285 and 286, BILL-FIRST-1 has 287 to 289.
- **`own-equipment-step.ts` and `gathered-cost-step.ts`** are on the list of those who may mint a yes (`link-set-later`): each spends it at the person's own press, over the amounts they read.
- **COST-FOLLOW-1's list with the new steps:** a day that BILL-FIRST-1's step copies was written down there as a value of the design, so a day kept from somebody could be read after the copy. It is followed now like every other copy (`design-writes.ts`). Each new step, part and kind of change of the pieces has its answer there and in the lists of `posted-amounts`, merges and closed fields.
- **BILL-FIRST-1's step "moves goods" also offered a finish of goods, and taking one back.** MAKE-STOCK-1 refuses that in a list: a finish is one entry, confirmed by itself. It is refused again (`linked-step.ts`).
- **COUNT-ORDER-1:** two counts pressed at once have two true refusals, by who was first; `count-books-together` knew one and would have been red by chance. `count-order-books` rested on the built-in receipt; it stands on the company of this batch now, claims unchanged. In the one company two counts miss the same made frame and the same filter: 102.10 leaves the stock once.
- **Names:** three files of the pieces named the engine that ships goods only to read a table or a quantity. `exact-quantity.ts` holds that under a general name, as batch 285 did with `record-table.ts`.

### Functions that two pieces state in full: the last text, compared with each piece's own
| Function, its last text | Pieces | What differs from each |
|---|---|---|
| `bill_issue_exact_review`, 0407 | TAX, BILL | BILL's, less the refusal of a part of an arrival on a taxed bill (TAX) |
| `open_item_post_claimed`, 0407 | TAX, BILL | TAX's, with BILL's column `movements` |
| `staff_member_closed_part`, 0407 | batch 286, BILL | both lists of closed parts |
| `stock_books_reconcile_movements`, 0406 | TAX, MADE | TAX's, with MADE's two lines |
| `stock_finish_plan`, `ledger_mark_copied`, 0406 | TAX, MADE | TAX's text goes on under another name, MADE's stands before it |
| `ledger_cash_parts`, 0406 | batch 287, the join | 0404's, with the two lines above |

### What rested on a built-in record
`tax-in-cost-rights` and `made-cost-corrections`: who may not see what goods cost is asked by the right to the company's own arrivals. `figure-lists` runs on the application as it ships; what it asks of the retired orders and their own list went to `figure-lists-orders` on the frozen design, because only that design has them (459 to 460 names in the list, this is the one). `bill-first-waiting` takes the starter in the order the shipped application asks for. After the full run of BUILT-IN-OUT-1 its nine cures are merged; the frozen design is held by one list again (464 names), and the meter of the billing fixture takes a moment that ships, so the two `readings` tests left it. No test of the pieces needs the built-in orders through a helper: all 43 database files they add or change are green on the shipped application, or stand on that list.

## By hand, all in ONE company of its own types (`batch-288-one-company`)
A supplier's bill of 10 at 12.00 comes first, 4.20 of its tax cannot be claimed: stock 124.20. Eight go into two frames with two hours at 40.00: 179.36 waits, then stands in stock at 89.68 each. One is sold for 200.00, one of the ten goes back. Left: stock 102.10, the books balance, the stock check is quiet, supplier and customer are at nothing. When paid: 8.22 of profit when goods count once paid for, 110.32 when they count once sold, as in the books; nothing is left unexplained.

## Measured (sandbox, 4 cores)
- **The check of the books** over 300 returns of the last goods, each a cent off its bill: 0.7 s, and it stays quiet. Before it took 8 to 11 s from a hundred on, with the text that is on main too: PostgreSQL compiled the statement each time. `jit` is off for it now, as in 0404.
- **Limit, not cured here:** opening a list for a person who sees only their own records and has none reads every record of the company: 60 ms among 10,000 kilns, 204 ms among 200,000 (who has some: 77 ms, who sees all: 25 ms).
- **Limit of ENTRY-SPEED-1:** a request made in that very moment in another company may be missing on the page of what waits for a yes until the next load.

## Checked in the lane (no GitHub run was started)
- Green on the joined tree: both type projects, eslint, prettier, boundaries, the shipped release as compiled, `new-document-names` against main with batch 286, `check-expected-red`, regen and shards, the schema picture of 407 migrations.
- Every PostgreSQL file of the pieces and their neighbours, and the unit, architecture, compiler and integration files the joined code reaches. Files that ran out of time beside others passed when run again alone. `repository-hygiene` is red here for want of Docker only and is left to the required check.
- The unit files found two more lists without an answer for the new steps, and the gates one rule stated twice: which link of an order or an arrival says who supplies it. It is one function now (`deliveryAccounts`).
- Controls run red and restored: two of the join (`b288-…`), three of CASH-BASIS-1, two of TAX-IN-COST-1, and one each of LIST-SPEED-1, ENTRY-SPEED-1, BILL-FIRST-1 and MADE-COST-1.
- After the cures of BUILT-IN-OUT-1's full run: the tests they touch, 33 more neighbours that reach the joined code only through a helper (supplier tax, posting of bills, company moves, finished goods, counts, starters), and the unit files that pair parts with each other. Not run here: some 400 further files that share only a helper with the pieces; the full run has them.
- A second pass, on the tree with all cures: the 43 database files the pieces add or change once more (the supplier link was the last change of the program), the two `readings` tests, and all 763 unit, compiler, integration and architecture files. Green but for ten cases of five files, none of them the program: `determinism` and `zone-data-entries` want Node 22.22.2 and are green on it; `repository-hygiene` (1) and `dependency-boundaries` (3) want a real Docker; `test-lock-observability` (2) wants a user who is not root. The last three are left to the required checks. Schema picture (407), release, demo release, lineage, boundaries, regen and controls green again.
- No test comes above 85 percent of its own time limit.

## The full run (52618715403)
- `owner-clicks-purchase`, `owner-clicks-part-purchase`: BILL-FIRST-1 gave a field of Customize new words; the shared helper asks by them now.
- `standing-authority`: `cost_waits.principal_id` (MADE-COST-1) stood in neither list. It says who carried the press out; the press uses up a person's signed yes before it writes. Named in the list with that reason; no program text changed.
- `batch-272-direct`: it expected the refusal of tax that is not claimed back on goods delivered straight to the customer. TAX-IN-COST-1 took that refusal away (the owner's yes): such tax is a cost of the goods. The test now holds the figures, worked out by hand: 80.00 and 3.20 of tax make the job cost 83.20, 91.20 is owed, stock and books agree, and the bill taken back leaves 80.00. No program text changed.
