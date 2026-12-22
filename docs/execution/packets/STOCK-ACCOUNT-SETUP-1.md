# STOCK-ACCOUNT-SETUP-1 — The owner chooses the stock accounts and enables each stock action

Status: BUILT (review fixes done; gates green in lane; full CI rides the orchestrator batch)
Branch: `packet/STOCK-ACCOUNT-SETUP-1` from `claude/batch-239` at `357561176`.
Ruling APPROVED by the owner (2026-12-18): a separate `stock_setup` permission. Money and grants: merge after the orchestrator's read of these fixes.

## Built

- Migration `0193_stock_account_setup.sql` (provisional number). `platform.ledger_apply_stock_setup` follows Close: an AI employee is refused outright (`stockSetup.personOnly`); then grant consumption, the release fence, policy epoch and `ledger_may` with `stock_setup`. Each account arrives as the one the person reviewed: a token of its id, code and name (`stock_setup_confirmed`). The apply resolves it by id only and refuses it when its code or name changed (`stockSetup.accountChanged`), checks the kind by name, then calls the three internal `stock_*` functions (still revoked from runtime roles). Lock order is now the same as enrolment: release pointer, period-lock row, ledger company row. `platform.ledger_stock_setup_read(released, fence, company)` has no caller-chosen roles: it lists only accounts of the three stock kinds, the chosen accounts' codes and names, the catalog and the posted documents' labels.
- `stock-setup-review.ts`: the review step. The task offers each released stock action by a plain name ("Post (Goods receipt)"; repeated names add what the action does). The typed codes resolve to one account each; the existing read-only stock account review runs on exactly those accounts; the review page shows each of the three roles by code, name and kind ("Not used by this action" when it is not). The confirmed input binds the tokens. A slot the action does not use refuses its account (`stockSetup.notNeeded`), so cost of sales named with a receipt is reviewed and refused, never designated unreviewed.
- The executor runs the same review again inside the write transaction over the confirmed tokens. Values are taken as sent: the task trims once, the review resolves, the database refuses anything else (`ledger.invalidOperation`), so trimming lives in one place.
- Generic Task hook (`surface-composition.ts`): an optional `taskInputReview` gateway may review typed inputs at the review step, bind what it resolved and show it, or refuse in plain words with an "Edit inputs" button; it may offer values for a text input (a `datalist`). Wired in the staff pilot root and the local runtime.
- Permission (corrected in review round 2): at this packet's own head the `explicitRoleOnly` flag only withheld the permission from the local-demo full role; the demo manager (the local demo's stand-in for the owner, who has no install seat) and any published role with `applicationPermissions: "all"` still received the app permission. The published-role rule was owed at integration and is now built on `packet/OWNER-SEAT-1` (see below).

## Review findings -> what changed

1. Re-code steering: confirmed tokens (id, code, name), review shows code, name and kind per role, apply refuses a changed account. Test and control `stock-setup-recode`.
2. AI pin: refused outright in the apply and the read. Test and control `stock-setup-person-only`.
3. Who receives it: at this head, excluded from the full demo role only (wording corrected above); the rule for every role is round 2 below.
4. Read narrowed to the three stock kinds; `roles[]` removed.
5. Every named account is reviewed; cost with a receipt is refused. Control `stock-setup-review-every-account`.
6. Controls rewritten: account kind (by-name refusal, apply called directly), release key (route lookup without the release, fail-open), plus read gate, already-chosen pair, permanence, grant consumption.
7. Comment and lock order fixed; trimming in one place; schema snapshot is the base plus additions only; the action is offered by its plain name.

## Review round 2 (66bd4f9) -> what changed, on `packet/OWNER-SEAT-1`

- Merged into OWNER-SEAT-1 (owner rulings 2026-12-18); migration renumbered 0185. Full gates and the record-claim of the merged work are in `OWNER-SEAT-1.md`.
- BLOCKING 1 A+B: explicit-only is data (`platform.capability_engine_grants.explicit_only`, mirror `CAPABILITY_ENGINE_GRANTS`, `staffRoleGrants`); "all" skips it for every role, both demo roles included; the `ledger_stock_setup` row lands in 0185 with the exclusion. Tests through the published-role path (`staff_selected_grants` over the verified design, Admin's catalog row checked): "all" and a bookkeeping list are refused by `platform.ledger_apply_stock_setup` (`ledger.unavailable`), a role naming it is admitted. Control `stock-setup-explicit-only`. The owner holds it through the seat; `grantStockSetupForTest` no longer serves staff journeys (`staffStockSetup` asserts the seat); the local demo names it on a fixture role (`nameStockSetupForDemoManager`).
- BLOCKING 2: `send` uses the same actor as `prepare`; the buyer's refusal is asserted by name (`current policy denied operation …bookkeeping_stock_setup … SEMANTIC_OPERATION_POLICY_DENIED`).
- Harm controls replace the three message-only ones: `stock-setup-person-only` (an AI with a live issuance, confirming as the person who holds stock setup, passes `ledger_may`; without the refusal it stores the setup), `stock-setup-already-chosen` (on a new release a confirmation naming another pair would enable the action posting to the stored pair), `stock-setup-account-kind` (the last line, 0170's enrolment kind check: a swapped pair is stored without it; the wrapper's own named refusal is a redundant naming layer and stays asserted). `stock-setup-release-key` labelled as a pin on 0166.
- LOW fixed: SQL refuses a cost of sales account for an action that does not issue or return (`stockSetup.costNotUsed`, control `stock-setup-cost-not-used`); the confirmed accounts are held FOR SHARE before they are read; the read's comment says "active release (pointer and fence)"; "Edit inputs" after a refused confirmation shows the typed values (`boundInputs` carries the tokens). Recorded, not changed: the read returns the release catalog and activity flags to a holder without `journal_read` (the review needs them); only AI employees are refused outright (a workflow principal still needs a person's approval grant); a re-coded account with the same name looks alike on the review page (choosing by code); one Task input reviewer per runtime; the task is person-only and reached from the bookkeeping company workspace by design.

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
