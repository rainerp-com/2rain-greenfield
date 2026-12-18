# STOCK-ACCOUNT-SETUP-1 — The owner chooses the stock accounts and enables each stock action

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
Branch: `packet/STOCK-ACCOUNT-SETUP-1` from `claude/batch-239` at `357561176`.
BUILD ONLY: money and grants. Merge only after the owner approves the ruling below (a separate `stock_setup` permission).

## Ruling built (Fable read of 2026-12-18; every citation checked against the code)

- A new ledger permission `northstar.ledger:permission.stock_setup` (app permission `bookkeeping_stock_setup`), never a widening of `books_configure`. The read is right: books_configure's powers are reversible or versioned; designation is write-once (`immutable` triggers 0104, 0164:14, 0165:13); close and reopen have their own permissions (0152:222, 0152:299).
- Enabling stays keyed to the release (0165:1-9, 0169:29). Nothing carries a route forward; the same task enables it again.
- The starter chart chooses nothing. Every account is named by its code on the company task, and the task requires the word "yes" to confirm the choice is permanent.

## Claims

- Migration `0184_stock_account_setup.sql` (provisional number). `platform.ledger_apply_stock_setup` follows Close: it consumes the grant, then checks the release fence, policy epoch and `ledger_may` with `stock_setup` through `ledger_boundary_access`. It checks each account's kind by name, then calls the three internal `stock_*` functions, which stay revoked from runtime roles. A different pair or cost account is refused (`stockSetup.alreadyChosen`), and so is a confirmation that changes nothing. `platform.ledger_stock_setup_read` gives the review the facts, catalog and candidates, but only to a holder of the same permission on the verified release.
- `ledger-capability-executor.ts`: new capability, grant and action. `reviewStockBooksSelection` runs inside the write transaction through that authorised read, before the apply. Its refusal names the slot.
- Released operation and company task "Set up stock accounting" beside "Set up chart" (`definition.ts`, `workspace.ts`).
- The journeys now use the signed-in task in place of the operator steps: the owner's purchase receipt (`staff-stored-receipt.ts`) and the owner's sale and return (`builder-stock-books.ts`, via `staff-fulfilled-sale.ts`). The installed and legacy fixtures keep the operator path.

## Decisions (one line each)

- Accounts are typed as codes, not chosen from a list. The action to enable is typed as its identifier, because the generic task has only text inputs.
- "Mount the review form": the existing read-only review runs as the check inside the confirmed write. A separate rendered review page was not built.
- On the first action it enables, the task also enrols the company and designates cost of sales. Later runs only add routes.
- The demo install grants `stock_setup` to the demo manager and full roles through the existing `engineGrants` pass, the same way as close and reopen. The staff owner receives it from the test fixture `grantStockSetupForTest`. `staff-identity.ts`, the 0118 objects and the role catalog are unchanged.
- The variance ledger role and tax treatment are not chosen (ADR-0093:431-451).

## Gates (local sandbox, real counts)

- `tsc` typecheck clean; eslint and prettier clean on every touched file; `node scripts/regen-shared.mjs --check` current.
- `test/postgres/stock-account-setup.test.ts` 2/2. Purchase journey `staff-receipt-payable.test.ts` 1/1. Sale journey `staff-stock-cycle.test.ts` 1/1.
- Unit: inventory-definition 15/15 (release root re-pinned), learn-tour 8/8 (task count 55/177), published-stock-books facts, selection and requirements 22/22. `module-press-law` 75/75; `ledger-journal-core` 4/4.
- Schema snapshot regenerated on sandbox PostgreSQL (184 migrations); `check:schema` passes. The fresh-tenant replay snapshot was regenerated with no diff.
- Not passing here: 10 customization unit tests call `git show <historical sha>`, which fails in this shallow clone. One hygiene lock test failed because a test that was running at the same time held the matrix lock. `scripts/check-records.sh` stops on the clone's missing root parent.

## Controls (test/evidence/STOCK-ACCOUNT-SETUP-1.expected-red.json, all three red, then restored)

1. `stock-setup-own-permission`: the wrapper asks for `books_configure` in place of `stock_setup`. Red: the wrapper admitted a books_configure-only holder. This check calls the apply directly as the runtime role, because the review read refuses that holder before the apply runs.
2. `stock-setup-account-kind`: the ledger's kind check is dropped. Red: a clearing account named as cost of sales is no longer refused by name. The setup functions behind this check still refuse it.
3. `stock-setup-release-key`: the route check ignores the release. Red: re-enabling after republish fails, so the new design's route stays absent.

## Proven in the PostgreSQL test

Refused, with nothing stored: a books_configure-only holder (apply, read and gateway), a grant scoped to another company, a revoked membership, swapped account kinds, an unconfirmed permanence, a second different pair, and setup after a stock movement (`stockAccounting.nonEmpty`). A retry replays with one approval spent. After a new design is published, the receipt is refused until the holder enables it again. Receiving 5 at CAD 4 posts CAD 20 to the chosen inventory and clearing accounts.

## Not verified

- `staff-return-refund`, `staff-stock-planning` and `builder-line-billing` were not run here. They share the changed helpers.
- A full CI run.
- A Chromium run of the task with scripts enabled. The journeys read the forms over signed-in HTTP.
- An AI employee holding the permission. `ledger_may` already intersects its grants with the person's, as 0157 does.

## Test it yourself

1. Install PostgreSQL as described in the brief, then run `PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/stock-account-setup.test.ts`. Both tests should pass in about two minutes.
2. In the app, open a company, choose "Set up stock accounting", and enter the receipt action, 1200, 2100 and `yes`. Confirm. Then run the same task with 1210. It is refused because the accounts are permanent.
3. Publish any design change and receive stock. The receipt is refused until you run the task again with the same accounts.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"STOCK-ACCOUNT-SETUP-1","base":"357561176e49d9221cf1c4949e28b3ce22f8dc66","head":"c2a7abdc633587f3b2e461c632701ce2d92b6486","changedPaths":["apps/web/release/app.authored.json","apps/web/release/app.compiled.json","apps/web/release/current-policy-bindings.json","db/migrations/0184_stock_account_setup.sql","db/schema.snapshot.json","packages/canonical-model/src/capability-inserts.ts","packages/domain/src/app/capability-children.ts","packages/domain/src/bookkeeping/definition.ts","packages/domain/src/bookkeeping/workspace.ts","packages/postgres-provider/src/ledger-capability-executor.ts","packages/postgres-provider/src/published-stock-books-choices.ts","packages/postgres-provider/src/published-stock-books-facts.ts","packages/postgres-provider/src/published-stock-books-selection.ts","test/architecture/engines.manifest.json","test/architecture/expected-red-live-target.test.ts","test/evidence/STOCK-ACCOUNT-SETUP-1.expected-red.json","test/helpers/actual-receipt-books.ts","test/helpers/assert-composed-inventory.ts","test/helpers/builder-stock-books.ts","test/helpers/document-stock-world.ts","test/helpers/staff-fulfilled-sale.ts","test/helpers/staff-stock-setup.ts","test/helpers/staff-stored-receipt.ts","test/helpers/stock-setup-fixture.ts","test/postgres/stock-account-setup.test.ts","test/unit/inventory-definition.test.ts","test/unit/learn-tour.test.ts"],"symbols":[]}
```
