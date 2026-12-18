# STOCK-ACCOUNT-SETUP-1 — The owner chooses the stock accounts and enables each stock action

Status: BUILT (review fixes done; gates green in lane; full CI rides the orchestrator batch)
Branch: `packet/STOCK-ACCOUNT-SETUP-1` from `claude/batch-239` at `357561176`.
Ruling APPROVED by the owner (2026-12-18): a separate `stock_setup` permission. Money and grants: merge after the orchestrator's read of these fixes.

## Built

- Migration `0184_stock_account_setup.sql` (provisional number). `platform.ledger_apply_stock_setup` follows Close: an AI employee is refused outright (`stockSetup.personOnly`); then grant consumption, the release fence, policy epoch and `ledger_may` with `stock_setup`. Each account arrives as the one the person reviewed: a token of its id, code and name (`stock_setup_confirmed`). The apply resolves it by id only and refuses it when its code or name changed (`stockSetup.accountChanged`), checks the kind by name, then calls the three internal `stock_*` functions (still revoked from runtime roles). Lock order is now the same as enrolment: release pointer, period-lock row, ledger company row. `platform.ledger_stock_setup_read(released, fence, company)` has no caller-chosen roles: it lists only accounts of the three stock kinds, the chosen accounts' codes and names, the catalog and the posted documents' labels.
- `stock-setup-review.ts`: the review step. The task offers each released stock action by a plain name ("Post (Goods receipt)"; repeated names add what the action does). The typed codes resolve to one account each; the existing read-only stock account review runs on exactly those accounts; the review page shows each of the three roles by code, name and kind ("Not used by this action" when it is not). The confirmed input binds the tokens. A slot the action does not use refuses its account (`stockSetup.notNeeded`), so cost of sales named with a receipt is reviewed and refused, never designated unreviewed.
- The executor runs the same review again inside the write transaction over the confirmed tokens. Values are taken as sent: the task trims once, the review resolves, the database refuses anything else (`ledger.invalidOperation`), so trimming lives in one place.
- Generic Task hook (`surface-composition.ts`): an optional `taskInputReview` gateway may review typed inputs at the review step, bind what it resolved and show it, or refuse in plain words with an "Edit inputs" button; it may offer values for a text input (a `datalist`). Wired in the staff pilot root and the local runtime.
- Permission: the capability is marked `explicitRoleOnly`, so the local demo full role (granted every binding at once) no longer receives `bookkeeping_stock_setup`, and so not `stock_setup`, with its bookkeeping permissions; the manager (owner) keeps it. A published staff role gets it only by naming it or by "all" (Admin). The staff owner still receives the engine grant from the test fixture `grantStockSetupForTest` until OWNER-SEAT-1.

## Review findings -> what changed

1. Re-code steering: confirmed tokens (id, code, name), review shows code, name and kind per role, apply refuses a changed account. Test and control `stock-setup-recode`.
2. AI pin: refused outright in the apply and the read. Test and control `stock-setup-person-only`.
3. Who receives it: excluded from the full demo role; test that the full role (books_configure through its role) is refused through the gateway and the apply.
4. Read narrowed to the three stock kinds; `roles[]` removed.
5. Every named account is reviewed; cost with a receipt is refused. Control `stock-setup-review-every-account`.
6. Controls rewritten: account kind (by-name refusal, apply called directly), release key (route lookup without the release, fail-open), plus read gate, already-chosen pair, permanence, grant consumption.
7. Comment and lock order fixed; trimming in one place; schema snapshot is the base plus additions only; the action is offered by its plain name.

## Decisions (one line each)

- A refused review re-renders with "Edit inputs" (keeps the typed values); it is a page, not an alert-only step.
- The plain name is the action's label and its document's label, from the release's app definition.
- Inventory and clearing stay required inputs on re-enable; the review checks they are the accounts already set.
- The variance ledger role and tax treatment are not chosen (ADR-0093:431-451).

## Gates (local sandbox, real counts)

- `tsc` typecheck clean; eslint and prettier clean on touched files; `node scripts/regen-shared.mjs --check` current; `check-expected-red.sh` validates every manifest.
- PostgreSQL: `stock-account-setup.test.ts` 2/2; purchase journey `staff-receipt-payable.test.ts` 1/1; sale journey `staff-stock-cycle.test.ts` 1/1.
- Unit and architecture: inventory-definition, learn-tour, published-stock-books facts and selection, purchasing-definition, report-field-bindings, ledger-journal-core 103/103; module-press-law 75/75; expected-red-live-target 13/13 (classified 1232 -> 1238).
- Re-pinned: composed fixture release root (task wording), shell button inventory (the refusal's "Edit inputs").
- Schema snapshot: base plus 102 added lines, no reordering. Local `check:schema` disagrees only on the order of the two existing `attest_booking_approval` overloads: this sandbox's glibc collation orders `human uuid` and `human_id` the other way from the checked-in (CI) order.
- Controls: all ten in `test/evidence/STOCK-ACCOUNT-SETUP-1.expected-red.json` red and restored (own permission, read gate, account kind by name, re-code, permanence, already-chosen pair, grant consumption, person-only, review of every named account, release key on the receipt route lookup in 0166).

## Not verified

- `staff-return-refund`, `staff-stock-planning` and `builder-line-billing` were not run here; they share the changed helpers.
- A full CI run, and `check:schema` under CI's collation.
- A Chromium run with scripts enabled: the journeys drive the forms over signed-in HTTP and read the offered list and review values from the HTML.
- One calculated-display test and the logical-field file (as with the 10 customization tests before) call `git show <historical sha>`, which fails in this shallow clone.
- The AI refusal is tested on the apply and the read directly, not through an AI employee's own request path.

## Test it yourself

1. Install PostgreSQL as described in the brief, then run `PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/stock-account-setup.test.ts`. Both tests should pass in about two minutes.
2. In the app, open a company and choose "Set up stock accounting". Pick the receipt from the offered list, type 1200 and 2100, type `yes`, and press Review. The review lists each account by code, name and kind. Confirm. Run it again with 1210: it is refused because the accounts are permanent.
3. Rename or re-code account 1200 after the review and before Confirm: the confirmation is refused and asks you to review again.
4. Publish any design change and receive stock: refused until you run the task again with the same accounts.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"STOCK-ACCOUNT-SETUP-1","base":"357561176e49d9221cf1c4949e28b3ce22f8dc66","head":"b89ba212bb47df9d917e756ae882ab4fe64194b9","changedPaths":["apps/api/src/composition-root.ts","apps/api/src/pilot-composition-root.ts","apps/web/release/app.authored.json","apps/web/release/app.compiled.json","apps/web/release/current-policy-bindings.json","apps/web/src/surface-composition.ts","apps/web/src/surface-runtime.ts","db/migrations/0184_stock_account_setup.sql","db/schema.snapshot.json","packages/canonical-model/src/capability-inserts.ts","packages/domain/src/app/capability-children.ts","packages/domain/src/bookkeeping/definition.ts","packages/domain/src/bookkeeping/workspace.ts","packages/postgres-provider/src/capability-operation-executor-factory.ts","packages/postgres-provider/src/composed-application-runtime.ts","packages/postgres-provider/src/ledger-capability-executor.ts","packages/postgres-provider/src/published-stock-books-choices.ts","packages/postgres-provider/src/published-stock-books-facts.ts","packages/postgres-provider/src/published-stock-books-selection.ts","packages/postgres-provider/src/stock-setup-review.ts","test/architecture/engines.manifest.json","test/architecture/expected-red-live-target.test.ts","test/evidence/STOCK-ACCOUNT-SETUP-1.expected-red.json","test/helpers/actual-receipt-books.ts","test/helpers/assert-composed-inventory.ts","test/helpers/builder-stock-books.ts","test/helpers/document-stock-world.ts","test/helpers/staff-books-form.ts","test/helpers/staff-fulfilled-sale.ts","test/helpers/staff-stock-setup.ts","test/helpers/staff-stored-receipt.ts","test/helpers/stock-setup-fixture.ts","test/postgres/stock-account-setup.test.ts","test/unit/inventory-definition.test.ts","test/unit/learn-tour.test.ts"],"symbols":[]}
```
