# BUILDER-STOCK-BOOKS-READ-PATH-1 — boundary note

Baseline: `origin/main` `7c66da8b5a042ad1c4ff635e81169dc0ec477c7f`. No migration
or stock-books reader changed since `9e57e223d`.

Outcome: **no existing signed-in read can serve the review screen.** No API
reader was drafted. This note names the missing read authority, which is
separate from any assignment authority.

## What the readers touch, and who may read it

`previewStockBooksChoices` and `reviewStockBooksSelection` share the facts,
catalog and candidate reads. They run as the calling role, not as security
definers.

| Input | Object | `north_star_runtime` access |
| --- | --- | --- |
| Scope: tenant, environment | `north_star_internal.trusted_tenant_id()`, `trusted_environment_id()` | Executable only by `north_star_module_runtime` (0007:16-18) |
| Company | the caller's `ask.companyId` | Not validated by the readers; the caller owns it |
| Operation and roles | `north_star_internal.ledger_release_projection` (0079:53) reading `tenant_release_projection_links` | Links readable (0003:542); the active release is not checked by the reader |
| Existing designations | `platform.stock_accounting_companies` (0104:35-40), `stock_cost_of_sales_accounts` (0164:13), `stock_document_routes` (0165:12) | Revoked |
| Account eligibility | `platform.ledger_accounts`, `ledger_balances`, `ledger_lines` (0071:462-468), `ledger_origin_accounts` (0103:11), `open_item_post_dispositions` (0083:147) | Revoked or never granted |
| Currency | `platform.ledger_currencies` (0071:463) | Never granted |

Under a runtime role, the facts reader catches the `42501` permission error
and returns `unavailable` with a restriction
(`published-stock-books-facts.ts:130-135`). FACTS-LIVE-1 showed this live.
Today's only trusted caller is the database owner connection in test
fixtures.

## Existing signed-in reads, and why none fits

| Function | Check | Exposes |
| --- | --- | --- |
| `platform.ledger_read_lines`, `ledger_read_balances` (0071:433-482) | `ledger_may_read` (`journal_read`, 0157:34-38) | Lines and balances, with no stock mappings |
| `platform.ledger_report_access` and `ledger_report_page` (0106:28-205) | `ledger_may_read` plus active release pointer and current policy epoch | Report rows |
| `platform.ledger_apply_*` (0074) | `books_configure`, consumed grant | Writes |

None reads the stock designations, routes, origin accounts or open-item
dispositions. None evaluates the operation catalog for a release checked as
active. Calling these, or adding grants on the tables, would widen access
beyond this screen.

## Smallest change to allow the read without assignment authority

Add one migration with one `STABLE SECURITY DEFINER` read function, granted
only to `north_star_runtime`, for example
`platform.stock_books_choices_read(company, released, pinned_fence, epoch, operation, currency)`:

1. **Gate** it exactly as `ledger_report_access` does. That means
   `ledger_may_read(company)`, then `released` is the company's active
   release pointer at `pinned_fence`, then `epoch` equals the current policy
   epoch. It uses the trusted tenant and environment, never caller values.
2. **Return** the facts and candidate rows the existing readers select: the
   operation's catalog entry, enrolment, cost of sales, route, accounts,
   currencies and per-candidate flags. Return no other company's rows. The
   TypeScript planner, preview and review then run on these rows unchanged.
3. **Write nothing.** It grants no designation, consumes no approval grant,
   and does not touch `stock_enrol_company`, `stock_designate_cost_of_sales`
   or `stock_enable_document_books`.

**Authority decision.** The proposal uses the existing `journal_read` gate
because the screen reveals only account facts that `ledger_read_balances`
already shows, plus configuration.

- If the owner wants this review limited to people who may set up books,
  gate it on `ledger_may(company, books_configure, books)` instead (0074:413).
  Either way it uses an existing permission. This note doesn't decide which.
- Assignment stays a separate decision (BUILDER-OWNER-STOCK-ACCOUNTS-PROOF-1).

After that migration, the API reader would be one call in a signed-in
transaction, plus a test asserting a refusal without `journal_read`, for
another company, and for a non-active release.

## Not run

Nothing ran. This note comes from reading the baseline.
