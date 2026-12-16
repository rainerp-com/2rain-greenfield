# BUILDER-BOOKS-OWNER-PATH-1 — no signed-in route selects stock book accounts

Baseline: `origin/main` 3222d12b1. Decision note only; no code, test, role or grant changed.

## Finding

There is **no authorized signed-in route** that lets an owner choose existing ledger accounts
for a published receipt or issue. There is no operator route either. The test-only setup
(`test/helpers/builder-stock-books.ts`, `actual-receipt-books.ts`) uses the database
owner connection, so it is not proof of owner authority. No `staff-stock-books-owner` test
was written.

The selection is three owner-only SQL definers. No application, provider or script code
calls any of them (repo-wide search, excluding migrations and tests):

| Step | Definer | Execute |
|---|---|---|
| Enrol asset and clearing accounts | `north_star_internal.stock_enrol_company(c,asset,clearing)` (0104:72, replaced 0170:4) | revoked from PUBLIC (0104:295); no grant |
| Designate cost of sales | `north_star_internal.stock_designate_cost_of_sales(c,account)` (0164:17) | revoked from PUBLIC, `north_star_runtime`, `north_star_module_runtime` (0164:34) |
| Enable a route per release and operation | `north_star_internal.stock_enable_document_books(c,op)` (0165:23, replaced 0169:12) | revoked as above (0165:37) |

Each definer already holds every business check: trusted tenant and environment, an active
company period lock and a books start, the active release's stock plan, active accounts
with the exact role (`inventory_asset`, `accrued_liability`, `cost_of_sales`), distinct
accounts, no prior movements, balances or live entries, and the cutover lock. None of them
checks *who* is calling (no `ledger_may`, no grant consumption). That is safe only
because nobody but the owner connection can execute them.

The reads behave the same way. `platform.stock_accounting_companies`,
`stock_cost_of_sales_accounts` and `stock_document_routes` are revoked from the runtime roles.
`readPublishedStockBooksFacts` and `previewPublishedStockBookChoices` therefore return
`restricted` under any runtime role (`published-stock-books-facts.ts:133`,
`published-stock-books-choices.ts:158`).

## What an owner can already do (existing authority)

Through the bookkeeping workspace (`packages/domain/src/bookkeeping/workspace.ts:19`, composed
at `packages/domain/src/app/builder.ts:260`), the owner uses the ledger capability executor
(`packages/postgres-provider/src/ledger-capability-executor.ts:109-156`). Each action is a
human-confirmed operation that the approval issuer attests and an apply definer granted to
`north_star_runtime` consumes once:

- `ledger_books_start` sets the books start.
- `ledger_account_put` creates or edits an account with **any** core role. `ledger_core_roles`
  includes `inventory_asset`, `accrued_liability` and `cost_of_sales` (0071:58-68). Apply:
  `platform.ledger_apply_account_put` (0074:475, granted 0074:620).
- `ledger_chart_setup` and `ledger_map_put` set up the chart and the account map.

Each is gated by `north_star_internal.ledger_operation_access` (0074:401). That function checks
the release fence, the company and `ledger_may(company,'northstar.ledger:permission.books_configure','northstar.ledger:capability.books')`
(0074:385-395, 413), which is company-scoped through `current_policy_memberships.legal_entity_id`.

So an owner holding `books_configure` can already create every account the stock books need.
What the owner cannot do is **designate** those accounts for stock or enable a released
operation's route. Only a database owner can, by calling the three definers directly.

## Minimum missing owner action

The missing piece is one more ledger action in the existing pattern. It needs no new role,
permission or grant policy.

1. **Apply definer.** Add `platform.ledger_apply_stock_books(grant_key, released, expected_fence,
   operation, request_key, channel, policy_version, input)`, `SECURITY DEFINER`, granted to
   `north_star_runtime` like `ledger_apply_account_put`. It would:
   - call `ledger_operation_access(company, released, expected_fence, true)` for the
     existing `books_configure` check, fence and company lock;
   - consume the confirmed grant once;
   - call the existing `stock_enrol_company`, then `stock_designate_cost_of_sales` only
     when an issue or return is enabled, then `stock_enable_document_books` for each named
     operation of `released`;
   - write the trust record.

   The input is exactly the accounts the owner selected (asset, clearing, optional cost of
   sales) and operation IDs. Nothing is defaulted.
2. **Executor entry.** Add a `STOCK_BOOKS` `LedgerAction` (target `company`, engine grant
   `LEDGER_BOOKS_CONFIGURE_GRANT`) beside `ACCOUNT_PUT`.
3. **Workspace action.** Add one confirmed bookkeeping action whose review shows the planner's
   slots. The review read must run inside the same definer, or a read definer gated by the
   same `ledger_may` check, because the private tables stay revoked. It then reuses the
   choice rules in `published-stock-books-choices.ts` without exposing other companies' rows.

Once that exists, `test/postgres/staff-stock-books-owner.test.ts` can run the real signed-in
route under `books_configure`. It would show the selected accounts stored for the company, and
refusals for a missing permission, another company, a wrong-role account and a stale fence.

Shortest path: one migration (the apply definer plus its grant to `north_star_runtime`), one
`LedgerAction` and one workspace action. Authority does not increase, because the same
`books_configure` holder can already put these accounts. The definers' checks are unchanged.
This is production code and DDL, so it is outside this packet.
