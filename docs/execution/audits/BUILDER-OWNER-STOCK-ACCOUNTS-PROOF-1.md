# BUILDER-OWNER-STOCK-ACCOUNTS-PROOF-1 — boundary note

Baseline: `origin/main` `9e57e223d17a08a7933434f49cf1ca279296b921`.
Outcome: **no patch.** A signed-in designation of existing inventory and
cost-of-sales accounts cannot be exercised on this baseline without bypassing a
check, so `test/helpers/staff-owner-stock-accounts.ts` was not drafted.

## Starter accounts versus designation

| Step | Signed-in owner today | Evidence |
| --- | --- | --- |
| Start books, put account | Yes, company page, `books_configure` | `workspace.ts:109-110`, `0074:413`, `0074:620` |
| Starter chart (creates inventory, accrued liability, cost of sales accounts) | Yes, `bookkeeping_chart_setup` | `workspace.ts:196-230`, `0074:548`, `0074:622` |
| Designate asset + clearing for stock | **No** | `stock_enrol_company`, `0170:4`, revoked `0104:295` |
| Designate cost of sales | **No** | `stock_designate_cost_of_sales`, `0164:17`, revoked `0164:33-34` |
| Enable a released operation's route | **No** | `stock_enable_document_books`, `0169:12`, revoked `0165:37-38` |

The starter only adds accounts (`workspace.ts:190-194`). An account's core role
is not a stock designation: posting reads `platform.stock_*` mappings that only
the three functions above write.

The three functions are revoked from `PUBLIC`, `north_star_runtime` and
`north_star_module_runtime`, and no later migration grants them. No
application or provider code calls them. Only test fixtures do, over the owner
connection (`test/helpers/actual-receipt-books.ts:69-91`,
`test/helpers/builder-stock-books.ts:88-101`). The bookkeeping workspace has
no designation action.

## "Missing binding stops, explicit choice resolves"

- **Stop: exists, internal.** `stock_enable_document_books` refuses an issue
  or return route with `stockAccounting.unavailable` until cost of sales is
  designated (`0169:20-28`). `previewStockBooksChoices` reports
  `waitsFor: 'stock_enrol_company'` before enrolment.
- **Explicit choice: review only.** `reviewStockBooksSelection` validates
  explicit choices. Nothing turns a valid review into an assignment.

So a signed-in proof would reach the stop and could not resolve it. Resolving
it would need the private fixture, which is excluded here.

## Smallest missing control

One confirmed ledger apply function, in the pattern of
`platform.ledger_apply_account_put` (`0074:475`, granted at `0074:620`):

1. Check `ledger_may(company, <permission>, …)` and the fence.
2. Consume the confirmed grant once.
3. Call `stock_enrol_company`, `stock_designate_cost_of_sales` and
   `stock_enable_document_books` with exactly the accounts and operation the
   owner selected, after `reviewStockBooksSelection` is valid.

It also needs one `LedgerAction` in `ledger-capability-executor.ts` beside
`ledger_chart_setup` (`:42`, `:148`), and one company-page action whose review
shows the planner's slots.

**Authority decision:** whether `books_configure` covers designation is still
open. The facts and choices reads are owner-only too, so the review would need
the same company-scoped check. That needs a migration and production code,
which are outside this packet.

## Not run

Nothing ran. This note comes from reading the baseline.
