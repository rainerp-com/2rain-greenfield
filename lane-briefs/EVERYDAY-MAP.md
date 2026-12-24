# Everyday map

What a company does every day, and what 2rain can do today. Track F, and what is left of track E.

Written 2026-12-23. Read at `origin/packet/BATCH-263` (`088454c485`). That branch joins three batches that are **not on main yet** (main has 260). Rows that need them say so. Nothing was run: this is read from code, tests and packet records.

## The short answer

| State | Abilities |
|---|---|
| Works in the real sign-in | 36 |
| Works in the demo only | 17 |
| On an unmerged branch | 10 |
| Needs setup only | 4 |
| Really missing | 31 |
| **Together** | **98** |

- **The quickest win is a closed door, not missing code.** The abilities in the demo row are built. A signed-in owner cannot set them up, because the real sign-in admits four kinds of change. Three lanes are building the door (SIGNIN-KINDS-1, SIGNIN-PAGE-1, SIGNIN-CARE-1). It stays shut until the owner says yes.
- **The books are nearly complete.** What is left: spreading prepaid costs, repeating journals, the budget comparison, cash flow, opening balances, and a bill with another price.
- **Seven answers from the owner (questions 1 to 7) decide about a third of the missing abilities.** They are at the end.

## How the states are used

- **Works in the real sign-in:** the page is served to signed-in staff, and the owner can set it up there. Usually a test clicks it. Where I found no click test, the row says so.
- **Works in the demo only:** a signed-in owner cannot set it up. Some of these do run on the staff pages when we install the design, as in THREE-IN-ONE-1.
- **On an unmerged branch:** code exists; the row names the branch. A branch can also be stopped on a question.
- **Needs setup only:** the open forms are enough; nobody has proven this use.
- **Really missing:** the general part is not there. The number leads to the table of parts.

Left out because it is already being built: pausing rent, percentage fees with 28-day billing, delivery that hands over a unit, waiting for every linked record, several buttons to one kind of record, credit for time billed ahead, email with a fake sender, repeating invoices, finishing what was made into stock, number and money fields on built-in records, calendar month in the form, company rules.

## The map


### Sell

| Ability | State | Evidence |
|---|---|---|
| Keep a customer or a lead with contacts and notes | Works in the real sign-in | `test/postgres/owner-clicks-sale.test.ts`; `test/postgres/owner-clicks-merge-customer.test.ts` |
| Merge two records of the same customer or item | Works in the real sign-in | `test/postgres/owner-clicks-merge-customer.test.ts`, `test/postgres/owner-clicks-merge-part.test.ts` |
| Quote with stages, approval and a signed contract, for a booked thing | Works in the real sign-in | `test/postgres/owner-clicks-booked-stages.test.ts`, `test/postgres/owner-clicks-contract.test.ts` |
| Lead stages with a board (new, talking, won, lost) | Works in the demo only | Boards and own stages: `packages/customization/src/apply/board.ts`, `packages/customization/src/apply/lifecycle.ts`; not in the four kinds of `packages/postgres-provider/src/customization-service.ts:551` |
| Turn a quote into an order with one press | Works in the demo only | `packages/customization/src/apply/document-generation.ts`; ORDER-ACTIONS-1; not open in the real sign-in |
| Take an order, ship it in parts, see what is still owed | Works in the real sign-in | `test/postgres/owner-clicks-distribution.test.ts`; `test/postgres/owner-clicks-sale.test.ts` |
| Bill only what was shipped or taken | Works in the real sign-in | BILL-TAKEN-1 (BATCH-263, not on main) |
| Issue an invoice, take a payment, use it on several invoices, void | Works in the real sign-in | `test/postgres/owner-clicks-sale.test.ts`, `test/postgres/owner-clicks-distribution.test.ts` |
| Goods come back, all or in part, with a credit and a refund | Works in the real sign-in | `test/postgres/owner-clicks-return-credit.test.ts` (BATCH-263), `test/postgres/owner-clicks-put-back.test.ts`; RETURN-PART-2 |
| Take a deposit, use it, give back the rest | Works in the real sign-in | `test/postgres/owner-clicks-deposit.test.ts`; CREDIT-PART-1 |
| Mark an invoice as sent, and see what was issued but not sent | Works in the real sign-in | MARK-SENT-1, `apps/web/src/document-send.ts` |
| Prices by day, week and 28 days; bill when the 28-day price is reached | Works in the real sign-in | `test/postgres/owner-clicks-rate-card.test.ts`, `test/postgres/owner-clicks-bill-at-cap.test.ts` |
| Own hire price for one customer or price list | Works in the real sign-in | PRICE-FORMS-2 |
| Price lists and quantity prices for goods on an own order | Works in the demo only | `packages/customization/src/apply/priced-record.ts`; the built-in order has them (`packages/domain/src/catalog/price-source.ts`) |
| Clock time on a job with a note | Works in the real sign-in | `test/postgres/owner-clicks-repair.test.ts`; TIME-NOTES-1 |
| Bill clocked hours with one press | Works in the demo only | HOURS-TO-BILL-1; the button runs on staff pages, but only we can set it up |
| Enter or correct a time entry by hand | Really missing | Only clock in, clock out and set a rate: `packages/canonical-model/src/time-clock.ts`; TIME-NOTES-1. Part 5 |
| Print an own invoice, quote or slip in the company's own layout | On an unmerged branch | OWNER-PRINT-1, not merged. A contract PDF works: `test/postgres/owner-clicks-contract.test.ts` |
| Stop an order when a customer is over the credit limit | Really missing | Only on the built-in order: `packages/postgres-provider/src/settlement-capability-executor.ts:1581`. Part 26; on the owner's hold |
| Supplier sends the goods straight to our customer | Really missing | No code found for it. Part 27 |
| Customer sees own quotes and bills behind a link | On an unmerged branch | PORTAL-S1, not merged; needs the right to share (question 9) |

### Buy

| Ability | State | Evidence |
|---|---|---|
| Ask for goods and have the request approved | Needs setup only | A record made with the open form plus "Approval of a move": `test/postgres/owner-clicks-approval-form.test.ts`. Not proven for a request |
| Ask several suppliers for a price and compare | Needs setup only | A record with lines and links; no test found |
| Purchase order, arrivals in parts, still to come | Works in the real sign-in | `test/postgres/owner-clicks-part-purchase.test.ts`, `test/postgres/owner-clicks-purchase.test.ts` |
| Order a part for one job or order | Works in the real sign-in | `test/postgres/owner-clicks-part-for-record.test.ts`; PART-FOR-JOB-1 |
| Match the bill to what arrived; one bill for several arrivals; pay | Works in the real sign-in | `test/postgres/owner-clicks-part-purchase.test.ts`; `packages/postgres-provider/src/receipt-issue-review.ts:72` |
| A bill whose price differs from the order | Really missing | Refused: `db/migrations/0181_bill_issue_exact.sql:312`. Part 1 |
| Limits for how far a bill may differ | Works in the demo only | `packages/customization/src/apply/document-match.ts`; not open |
| Send goods back to the supplier and take the credit | Works in the real sign-in | SUPPLIER-RETURN-1, SUPPLIER-CREDIT-1; `test/postgres/owner-clicks-part-purchase.test.ts` |
| Freight and other costs become part of what goods cost | Works in the real sign-in | `test/postgres/owner-clicks-carriage.test.ts`; FREIGHT-COST-1 (BATCH-263, not on main) |
| A cost that is not goods: rent, fuel, a tool | Works in the real sign-in | Supplier bill with an expense, prepaid or equipment account: `packages/customization/src/open-item-posting.ts:19` |
| See what must be bought (reorder point, on hand, on the way) | Works in the real sign-in | `packages/domain/src/app/list-declarations.ts:1016`; REPLENISHMENT |
| Make the purchase order from that list | Really missing | The list has no button; only from a record's short lines (ORDER-ACTIONS-1). Part 7 |
| Pay many bills in one go | Really missing | No code found. One payment can cover several bills of one supplier. Part 21 |

### Stock

| Ability | State | Evidence |
|---|---|---|
| Items, units, places inside places, moves between places | Works in the real sign-in | `packages/domain/src/inventory/workspace.ts`; `db/migrations/0164_stock_books_ship.sql:377` |
| Stock value and cost of sales in the books, to the cent | Works in the real sign-in | `test/postgres/owner-clicks-distribution.test.ts`; STOCK-BOOKS-CARRY-2 |
| Take parts to a job and put some back | Works in the real sign-in | `test/postgres/owner-clicks-put-back.test.ts`, `test/postgres/owner-clicks-repair.test.ts` |
| Lot and serial numbers, and where a number went | Works in the real sign-in | LOT-SERIAL-2; `apps/web/src/stock-number-page.ts` |
| Count stock, in a company without stock in its books | Works in the real sign-in | STOCK-COUNTS-2 |
| Count, scrap and correct, with stock in the books | On an unmerged branch | Refused today: `db/migrations/0164_stock_books_ship.sql:436`. OWNER-COUNT-1, stopped on its branch. Part 2 |
| Bring in opening stock at its value | Really missing | Opening stock is an adjustment (`packages/domain/src/app/order-entry.ts:684`), refused with stock in the books. Part 20 |
| Expiry date on a lot; oldest first | Really missing | LOT-SERIAL-2 lists it as not built. Part 22 |
| Pick list for the day's orders | Really missing | No code found. Part 8 |
| Enter stock more than 7 days late | Really missing | Refused with a code: THREE-IN-ONE-1, row N12. Part 8 |
| A unit that is stock and is also booked | Works in the real sign-in | `test/postgres/owner-clicks-unit-stock.test.ts`, `test/postgres/owner-clicks-unit-exchange.test.ts` |

### Making (left of track E)

| Ability | State | Evidence |
|---|---|---|
| Parts list with levels; order lines filled from it | Works in the demo only | BOM-1, BOM-2, BOM-3a, BOM-5; `packages/customization/src/apply/line-fill.ts`, `packages/customization/src/apply/structure.ts` |
| Take material to a work order at cost | Needs setup only | The form of repair jobs: `test/postgres/owner-clicks-repair.test.ts` |
| What to buy and make for the open orders, with lead times | Really missing | BOM-6a holds the fields only. The design is unmerged (BOM-PLANNING-DESIGN). Part 12 |
| Work in progress as a value in the books; own hours in the cost | Really missing | The sums exist and nothing uses them: `packages/domain/src/inventory/costing/wip.ts`. Part 13 |
| Overhead in the cost of a product | Really missing | No code found. Part 13 |
| A finished or bought unit becomes own equipment or fleet | Really missing | An asset can only start from a posted purchase line: `packages/domain/src/bookkeeping/fixed-assets.ts:117`. Part 11 |
| Planned against actual cost of an order | Really missing | Actual cost per record works (COST-MANY-1); nothing holds the plan. Part 23 |

### Books

| Ability | State | Evidence |
|---|---|---|
| Chart of accounts, start of the books, journals, corrections | Works in the real sign-in | ACCOUNTING-WIRING-1; `packages/domain/src/bookkeeping/workspace.ts` |
| Income statement and balance sheet, beside the period before | Works in the real sign-in | `packages/postgres-provider/src/ledger-report-read-model.ts:302` (no click test found) |
| Close and reopen a month | Works in the real sign-in | CLOSE-1; `packages/domain/src/bookkeeping/close.ts` (no click test found) |
| A journal that reverses on a date | On an unmerged branch | Can be entered, but nothing posts it in the real sign-in, and then the close is refused: `db/migrations/0152_ledger_books_close.sql:251`. SIGNIN-CARE-1 has started; no branch yet |
| Who owes what on a day, and statements, tied to the books | Works in the real sign-in | AGEING-STATEMENTS-1 |
| A statement frozen as a PDF for a customer | Works in the demo only | X38-STATEMENTS-S2 |
| Bank the money received | Works in the real sign-in | `test/postgres/owner-clicks-bank-receipt.test.ts`; MONEY-TO-BANK-1 |
| Paste a bank file, match, post the fee, complete | Works in the real sign-in | BANK-RECONCILIATION-1; `packages/domain/src/bookkeeping/bank.ts` (no click test found in the real sign-in) |
| Equipment with monthly depreciation and sale | Works in the real sign-in | FIXED-ASSETS-WIRING-1 (no click test found in the real sign-in) |
| Income over time from a bill paid ahead | Works in the demo only | The run and its undo work; the choice on the bill is made in the demo: DEFERRED-REVENUE-1 |
| Prepaid costs spread over their months | Really missing | The bill can go to Prepaid; nothing spreads it. The sums exist: `packages/domain/src/schedules/spread.ts`. Part 9 |
| A journal that repeats each month | Really missing | The calendar rule exists (`packages/canonical-model/src/calendar-recurrence.ts`), no kind of work uses it. Part 18 |
| Budget against what happened | On an unmerged branch | BUDGET-1 holds the budget only, stopped on its branch. Part 10 |
| Cash flow statement | Really missing | No code found. Part 24 |
| Result per shop, department or place | Really missing | Only per record (COST-MANY-1); a journal line carries no department. Part 25 |
| Opening balances of customers and suppliers | Really missing | The core is built (OO-1, OO-2a); nobody can start it yet (OO-2b). Part 19 |
| Choose between two bank or cash accounts for a refund | On an unmerged branch | ACCOUNT-MAP-1, stopped on a right. Today one is switched off: `test/postgres/owner-clicks-deposit.test.ts` |

### Control

| Ability | State | Evidence |
|---|---|---|
| Roles by company and by kind of work | Works in the real sign-in | `test/postgres/owner-clicks-repair.test.ts`; `apps/web/src/staff-role-screen.ts` |
| See names of shared items and customers without more rights | Works in the real sign-in | `test/postgres/owner-clicks-shared-names.test.ts` |
| Approval by one role before a step | Works in the real sign-in | `test/postgres/owner-clicks-approval-form.test.ts`, `test/postgres/owner-clicks-second-approver.test.ts`; `packages/canonical-model/src/move-approval.ts:38` |
| Approval by amount, in steps, with a stand-in | Really missing | `packages/customization/src/apply/approval.ts` has one role and no amount. Part 4 |
| Hide one field from a role | Really missing | Only costs (COST-HIDDEN-1) and pay rates. Part 6 |
| Who changed what, and when, on a record | Really missing | Changes are stored; no page shows them. Part 3 |
| A person sees only own records | Really missing | No code found (BLOCK-GAPS-1). A question, not a part (question 7) |
| Give a colleague the right to files and photos | Really missing | Only the owner has it: DOC-GRANTS-1. Question 6 |
| Import customers, items and suppliers from a file | On an unmerged branch | Demo: ONBOARDING-IMPORT-1. Real sign-in: AI-IMPORT-S1, second review round open |
| Export a list to a file | Works in the real sign-in | `apps/web/src/surface-runtime.ts:5542` |
| Choose which built-in lists the menu shows | On an unmerged branch | MENU-VISIBILITY-1, in review |
| Several changes in one approval | On an unmerged branch | STAFF-PUBLISH-SET-1, in review |
| Find a name with a typing mistake | On an unmerged branch | LIST-SEARCH-TYPO-T1, built and green, not merged |

### Projects

| Ability | State | Evidence |
|---|---|---|
| Project with phases, costs and hours on one page | Works in the demo only | `packages/customization/src/apply/progress.ts`, `packages/customization/src/apply/derived-value.ts`; TOTALS-SHOWN-1, COST-MANY-1 |
| Plan people and places on a timeline | Works in the demo only | TIMELINE-VIEW-S1; `packages/customization/src/apply/resource-rows.ts` |
| Bill a project by percent | Works in the demo only | PROGRESS-CUSTOMIZE-1; `packages/customization/src/apply/progress.ts` |
| See what is billed so far and what is left | Really missing | No total over records made by the record's own button. Part 14 |
| Profit of a job or project | Works in the demo only | JOB-PROFITABILITY-2, COST-MANY-1; parts cost on a job works in the real sign-in (`test/postgres/owner-clicks-repair.test.ts`) |

### Support cases

| Ability | State | Evidence |
|---|---|---|
| A list of cases with customer, story and Draft, Open, Closed | Needs setup only | The open form "New record with lines": `apps/web/src/component-registry.ts:4500`; no test found |
| Own stages, queues and a board for cases | Works in the demo only | `packages/customization/src/apply/board.ts`, `packages/customization/src/apply/lifecycle.ts` |
| Time limits and a warning when a case is late | Really missing | Scheduled work does not run in the real sign-in (`apps/api/src/composition-root.ts:296`). Part 17 |
| Service due by meter or date | Works in the demo only | SERVICE-DUE-1 (BATCH-263); `packages/customization/src/apply/declare-due.ts` |
| A customer's email becomes a case | Really missing | No code found. An outside service (question 8) |

### Reports, charts, dashboards

| Ability | State | Evidence |
|---|---|---|
| Own report with groups, columns and totals | Works in the demo only | REPORTS-1, RB-1, RB-3a; `packages/customization/src/apply/report.ts` |
| Give a role the right to report figures | Really missing | No staff role gets it, the owner included: AGEING-STATEMENTS-1. Question 5 |
| Charts | Really missing | No code; DASH-1 is a design. Part 15 |
| Number cards on the first page | Works in the demo only | `packages/customization/src/apply/metric-card.ts` |
| A first page for each role | Really missing | REPORTS-HOME is a design. Part 16 |
| Saved views of a list, calendar, map | Works in the demo only | `packages/customization/src/apply/list-view.ts`, `packages/customization/src/apply/calendar.ts`, `packages/customization/src/apply/map.ts` |

## The missing parts

Each is one small general part, useful in at least two trades, with no word of a trade in the code. "Ask" says whether it needs a new account, a right, tax or an outside service. Parts 2 and 10 finish a stopped branch. The file lists are where I expect the edit; a builder checks them first.

| No. | Part | Size | Used by | Smallest version | Files | Ask |
|---|---|---|---|---|---|---|
| 1 | Bill with another price | Medium | fabrication (steel), repair (parts) | On issue, show received, billed and difference; after a yes post the difference to one account. No limits yet. | `db/migrations/` (new, over 0181), `packages/postgres-provider/src/receipt-issue-review.ts`, `packages/postgres-provider/src/open-item-capability-executor.ts` | Account 5100 exists, approved for returns only. Question 2 |
| 2 | Count and scrap with stock in the books | Medium | all: rental parts, repair parts, steel | Finish OWNER-COUNT-1: value the difference at its cost and post it with a reason. | its branch: `packages/postgres-provider/src/stock-count-route.ts`, `packages/postgres-provider/src/inventory-posting-capability-executor.ts`, `packages/domain/src/inventory/valuation.ts` | An account. Question 1 |
| 3 | Change history | Medium | rental (changed dates), fabrication (changed orders) | A read-only list on a record: who, when, which field, from, to. Fields a person may not read stay hidden. | a new read model in `packages/postgres-provider/src/`, one section in `apps/web/src/surface-runtime.ts` | No, if whoever reads the record may read it |
| 4 | Approval by amount and in steps | Medium | repair (large estimates), fabrication (large purchases) | An amount on the existing approval; then up to three steps; then a stand-in. A changed amount asks again. | `packages/canonical-model/src/move-approval.ts`, `packages/customization/src/apply/approval.ts`, `packages/postgres-provider/src/move-approval-service.ts`, one migration | No new right |
| 5 | Time by hand | Medium | repair (technicians), fabrication (shop floor) | Enter or correct one time entry with a reason; the old one stays readable; billed time is refused. | `packages/canonical-model/src/time-clock.ts`, `packages/postgres-provider/src/time-clock.ts`, `apps/web/src/time-clock.ts`, one migration over 0133 | Who may correct somebody else's time: use the right that sets pay rates, or ask. Question 7 |
| 6 | Hide a field from a role | Large | rental (purchase price), repair (margin) | One mark "only for these roles" on any field; hidden on pages, lists, search, export, reports and prints. | `packages/runtime/src/semantic-query-gateway.ts`, `apps/web/src/withheld-fields.ts`, `packages/customization/src/apply/declare-permission-by-name.ts` | A right. Question 7 |
| 7 | Order from the buying list | Medium | rental (filters), fabrication (steel) | Tick rows; one draft order per supplier with the proposed amounts. Uses the function that makes orders from short lines. | `packages/domain/src/app/list-declarations.ts`, `apps/web/src/list-runtime.ts`, the order executor behind ORDER-ACTIONS-1 | No |
| 8 | Pick list, and stock typed in late | Small | rental (hires of the day), fabrication (kits) | One printable list by place of what is taken next, from open lines. A sentence instead of a code for the 7 days. | `apps/web/src/stock-numbers.ts`, `apps/web/src/plain-refusals.ts`, a read model beside `packages/postgres-provider/src/line-stock-position-read.ts` | No. A longer limit than 7 days is a question for later |
| 9 | Prepaid costs spread | Medium | rental (insurance), fabrication (licences) | The mirror of income over time: choose start and months on the bill line; a monthly run a person confirms; undo. | `packages/domain/src/bookkeeping/recognition.ts`, `packages/postgres-provider/src/ledger-capability-executor.ts`, one migration | No new account: 1400 exists |
| 10 | Budget and its comparison | Medium | all three | Finish BUDGET-1, then one column Budget and one Difference on the income statement. | its branch: `packages/domain/src/bookkeeping/budget.ts`, `packages/domain/src/app/list-declarations.ts`; `packages/postgres-provider/src/ledger-report-read-model.ts` | No |
| 11 | From stock to own equipment | Medium | fabrication (own machine), rental (new loader) | One confirmed act: take a unit out of stock at its cost, put it on an equipment account, put it in service; undo. | `packages/postgres-provider/src/fixed-asset-service.ts`, `packages/domain/src/bookkeeping/fixed-assets.ts`, one migration | Which use of accounts. Question 4 |
| 12 | Plan for made parts | Large | fabrication, repair (rebuilt units) | One page: needed, on hand, on the way, missing, latest day to order. Then draft orders. BOM-6b and BOM-7a of the design. | `packages/canonical-model/src/structure.ts`, a new read model in `packages/postgres-provider/src/`, `packages/domain/src/app/list-declarations.ts` | No |
| 13 | Work in progress, own hours and overhead | Large | fabrication, repair (long jobs) | After MAKE-STOCK-1: open orders have a value on the balance sheet; then hours at a rate; then a percentage. | `packages/domain/src/inventory/costing/wip.ts`, `packages/domain/src/bookkeeping/definition.ts`, one migration | New accounts. Question 3 |
| 14 | Totals over records made from this one | Medium | fabrication (project billed so far), repair (all visits of a unit) | Let a total read the records that the record's own button made. | `packages/customization/src/apply/derived-value.ts`, `packages/customization/src/apply/document-generation.ts`, `packages/postgres-provider/src/derived-value-admission.ts` | No |
| 15 | Charts in reports | Medium | rental (income by machine), repair (hours by person) | Bars and lines from the rows a report already has, with the same rights; no new library. | `apps/web/src/grouped-report.ts`, `apps/web/src/customize-report.ts`, `packages/canonical-model/src/declared-report-v2.ts` | No new right beyond question 5 |
| 16 | First page per role | Large | all three | One first page per role, made of lists, cards and reports that exist. | `packages/customization/src/apply/metric-card.ts`, `apps/web/src/surface-launcher.ts` | No |
| 17 | Time limits and late warnings | Medium | repair (cases), rental (late returns) | A date by which a step must be done, a list Late, a note to the person. | `packages/canonical-model/src/workflow-schedule.ts`, `packages/domain/src/communication/reminder-deadline.ts`, `apps/api/src/staff-sweeps.ts` | The yes to scheduled work (already on the sign-in page) |
| 18 | Journal that repeats | Small | all three (rent, loan) | A draft journal on its day, confirmed by a person. Reuse the part of REPEAT-BILL-1. | `packages/domain/src/bookkeeping/draft.ts` and the files of REPEAT-BILL-1 | No |
| 19 | Opening balances of customers and suppliers | Medium | every business that moves over | OO-2b: enter or paste open bills at the start day against account 3900. | `packages/postgres-provider/src/open-item-capability-executor.ts`, `packages/domain/src/bookkeeping/workspace.ts` | No new account |
| 20 | Opening stock at its value | Medium | fabrication (steel), repair (parts) | An opening count with a cost per item against account 3900, before the first movement. | the files of part 2 | No new account; the same yes as question 1 |
| 21 | Payment run | Medium | rental, fabrication | List of due bills, tick, one review with totals per supplier, one payment each. | `packages/postgres-provider/src/settlement-capability-executor.ts`, `apps/web/src/list-runtime.ts` | No. A bank file is an outside service, later |
| 22 | Expiry on lots | Medium | repair (sealants, oils), fabrication (paint, resins) | A date on the lot, a warning on taking an old one, the oldest offered first. | `packages/canonical-model/src/stock-tracking.ts`, `packages/postgres-provider/src/stock-numbers-read.ts`, one migration | No |
| 23 | Planned against actual cost | Small | fabrication, repair | Keep the plan of the parts list when the order opens and show both. | `packages/postgres-provider/src/ledger-cost-object-read.ts`, `packages/customization/src/apply/ledger-cost-object.ts` | No |
| 24 | Cash flow statement | Medium | all three | Money in and out by kind, from the bank accounts' own entries. | `packages/postgres-provider/src/ledger-statement-read.ts`, `packages/domain/src/bookkeeping/reports.ts` | No |
| 25 | Result per shop | Large | all three in one company | One optional mark on a journal line, taken from the place or the record; a column per shop. | the one writer of entries (migration), `packages/postgres-provider/src/ledger-report-read-model.ts` | No |
| 26 | Credit limit on own orders | Medium | rental, fabrication | CREDIT-LIMIT-1 as written. | `packages/postgres-provider/src/settlement-capability-executor.ts`, `packages/customization/src/patch.ts` | On the owner's hold until the trial is judged |
| 27 | Straight from supplier to customer | Medium | fabrication (bought parts), repair (parts to a site) | An order line that arrives at the customer: cost and delivery in one confirmed act, never on hand. | `packages/customization/src/apply/line-stock.ts`, `packages/postgres-provider/src/document-stock-executor.ts` | No |

## The order to build

**First, before anything new.** Merge 261 to 263. Build the door: SIGNIN-KINDS-1, SIGNIN-PAGE-1 and SIGNIN-CARE-1 (briefed today, no branch yet). Finish OWNER-PRINT-1, AI-IMPORT-S1, STAFF-PUBLISH-SET-1, MENU-VISIBILITY-1, LIST-SEARCH-TYPO-T1 and ACCOUNT-MAP-1. This opens more everyday work than any part below.

Then waves. Inside a wave the lanes do not edit the same source files, so they run side by side. Generated files (the release files, the test shards) are shared by all and are rebuilt when a batch is joined. Each lane with a migration reserves its number first.

| Wave | Lane | Parts | Size | Main place it edits |
|---|---|---|---|---|
| 1 | Bills | 1 Bill with another price | Medium | bill issue |
| 1 | Counts | 2 Count and scrap | Medium | stock counts, inventory posting |
| 1 | Control | 4 Approval by amount | Medium | approvals |
| 1 | Time | 5 Time by hand | Medium | time clock |
| 1 | Books | 9 Prepaid costs spread | Medium | recognition, ledger executor |
| 1 | History | 3 Change history | Medium | new read model, record page |
| 1 | Buying | 7 Order from the buying list | Medium | item lists, list page |
| 2 | Counts | 20 Opening stock at its value | Medium | stock counts, inventory posting |
| 2 | Bills | 19 Opening balances | Medium | open items |
| 2 | Books | 10 Budget comparison | Medium | budget, income statement |
| 2 | Projects | 14 Totals over records made | Medium | derived values, generation |
| 2 | Charts | 15 Charts in reports | Medium | report pages |
| 2 | Repeating | 18 Journal that repeats | Small | after REPEAT-BILL-1 |
| 3 | Equipment | 11 From stock to own equipment | Medium | fixed assets, after MAKE-STOCK-1 |
| 3 | Planning | 12 Plan for made parts | Large | structure, item lists |
| 3 | Payments | 21 Payment run | Medium | settlements, list page |
| 3 | Lots | 22 Expiry on lots | Medium | stock numbers |
| 3 | Picking | 8 Pick list, late stock | Small | new page, refusal words |
| 3 | Warnings | 17 Time limits | Medium | scheduled work |
| 3 | Statements | 24 Cash flow statement | Medium | ledger statements |
| 4 | Costing | 13 Work in progress, hours, overhead | Large | the ledger's rules |
| 4 | Rights | 6 Hide a field from a role | Large | the one place that checks reads |
| 4 | First page | 16 First page per role | Large | first page |
| 4 | Costs | 23 Planned against actual | Small | cost of a record |
| 4 | Delivery | 27 Straight from supplier to customer | Medium | line stock |
| 5 | Shops | 25 Result per shop | Large | the one writer of entries; alone, after 13 |
| Hold | | 26 Credit limit on own orders | Medium | waits for the owner's trial |

Why this order: wave 1 removes refusals that stop a normal month. Wave 2 lets a running business move over and see its figures. Wave 3 makes the shop faster. Waves 4 and 5 change shared cores, so they come when little else moves. Parts 19 and 1 both touch open items, 2 and 20 the counts, 10 and 25 the income statement, and 7, 10 and 12 the list file; that is why they are in different waves.

If the owner's answers are late: 3, 4, 7 and 9 need none. Parts 1 and 2 can be built up to the posting and stop there.

## Questions for the owner

1. **Lost or found stock.** Which account takes a count difference and scrap? *Recommended:* one new account, Stock differences, among the costs. It then shows by itself how much is lost.
2. **A bill that is higher or lower than the order.** You approved the account Price difference (5100) for returns to a supplier. May ordinary bill differences go there too, after a person reads the amount and says yes? *Recommended:* yes.
3. **Work in progress and own hours.** Should an open fabrication order count as a value on the balance sheet, and should your own people's hours be part of what a product costs? That needs one account for work in progress, and one for hours put into products. *Recommended:* work in progress yes; hours second, after your accountant agrees; overhead last.
4. **A made machine that we keep.** May its cost move from stock to Equipment, without income? *Recommended:* yes, at cost, with a person's yes.
5. **Figures in reports.** Today no staff role may read report figures, not even the owner. May the owner get that right, and may the owner give it to a role? *Recommended:* yes, only for fields the role may read already.
6. **Photos and files.** Only the owner may add or open them. May the owner give that right to a role, such as a technician? *Recommended:* yes, per role.
7. **Three rules about people.** May the owner hide a single field from a role? May a role see only its own records? Who may correct somebody else's hours? *Recommended:* hide a field: yes. Own records only: later. Hours: the owner, and a role the owner names.
8. **Outside services.** Which mail service sends bills, and may emails from customers come in as cases? Which AI service reads imported files? *Recommended:* first sending, then reading files, then incoming mail.
9. **Customer pages.** May a person share a link where a customer sees own quotes and bills (PORTAL-S1)? *Recommended:* yes, one record for each link.
10. **One database right for choosing an account** (ACCOUNT-MAP-1): with two cash accounts, a refund is refused until this is allowed. *Recommended:* yes.
11. **Tax.** Which provinces, and the accountant's sheet of rates. The program can hold the rates, but there is no page to enter them, so every bill is without tax until then.

The yes to open the door in the real sign-in and to scheduled work are on their own page already (SIGNIN-PAGE-FOR-OWNER.md) and are not repeated.

## What I inferred and could not prove

- Every "works" rests on reading a test or a page's code. I ran nothing, and the full checks for 262 and 263 were still pending.
- I found no click test in the real sign-in for closing a month, the income statement, matching the bank and depreciation. The pages and rights are there.
- "Needs setup only" was judged from the boxes the forms offer.
- "No code found" means that searches for the usual words found nothing. A part under an unusual name could have been missed.
- That own reports need a new right after the opening is written for statements (AGEING-STATEMENTS-1). For grouped reports I conclude it from the same rule.
- Sizes are guesses: small is one part in one place, medium has a migration or three places, large has several slices.
- The older lists of gaps are out of date. Fixed assets, bank matching, statements, parts lists, lots and serials, and ledger reports are no longer missing.
