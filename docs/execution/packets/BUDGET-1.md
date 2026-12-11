# BUDGET-1 · A company keeps budgets per account and period, exact to the cent, that never post

Status: STOP (c) — surface-grammar debt ratchet only (Books 23 -> 37); fix round done
CI tier: pending full

Record half (GL-CLOSE-FX §4 M-BUDGET; design read amendments 1-3, 21; ruling 2026-12-11). From `packet/TRAIN-3` `5ea65f0fd`.
No migration, rung, kernel slot or Critical path. Composed release: one additive lineage entry over the base (4 -> 5).
Fix round: review `docs/execution/reviews/BUDGET-1-review.md` findings 1-5 and 8, per the orchestrator ruling.

## Stop (one, on the STOP list (c)): the ratchet only
`surface-grammar-conformance` reads Books 37 against baseline 23 (was 43). The fix cleared 6 with real slots: the
budget page's `childTables` (its lines) and `savedViews` on Budgets and on a budget's lines. The remaining +14 are
SG003/SG009 `activity` on both details and forms and `childTables` on the line detail and both forms: slots with no
renderer or nothing to show (review finding 7). No lane raised the baseline; re-measuring to 37 is the owner's call.

## Claims

1. A budget (name, fiscal year, scenario) and its lines (account code, optional cost object, period 1-12, amount) are
   Books records owned by one company; every read is scoped to one company; a line under another company's budget is
   refused `MODULE_RELATION_TARGET_NOT_FOUND` (PostgreSQL test).
2. A budget's page shows its lines as a child table and adds (Add line) and removes (Remove line) them while Draft,
   through the generic line create and archive; Approve and Supersede stay its commands. Budgets lists All, Draft,
   Approved, Superseded; a budget's lines list All lines with a Period filter (unit and browser tests).
3. Amounts are exact to the cent: exact decimal 18,2; `10.005` is refused `MODULE_FIELD_VALUE_INVALID` on the amount
   field, never rounded; `1200.55` and `-0.01` store exactly.
4. A budget has no currency of its own: its amounts are in its company's home currency (design D10), so no stored
   currency can disagree with the books. The fiscal year is one of 2000-2099; 1999, 2100, `2026` (not an option) and
   `-5` are refused `MODULE_ENUM_VALUE_INVALID`.
5. Budgets never post (I13): all ten budget operations are generic record or transition effects; the journal row
   counts are unchanged after all budget actions.
6. Draft -> Approved -> Superseded (terminal). In Draft, header update, line update, archive and restore succeed.
   Approved and Superseded refuse header update and archive (`MODULE_OPERATION_PRECONDITION_REFUSED`, prior image) and
   line create, update, archive and restore (same code, parent image); an archived budget stored Approved is not
   restored; a Superseded budget is not approved again. `ledger.budgetFrozen` (design §8) is this generic refusal.
7. Seeing, editing and approving are separate grants: revoking read refuses the list `SEMANTIC_QUERY_POLICY_DENIED`;
   revoking line create or approve refuses `SEMANTIC_OPERATION_POLICY_DENIED`.
8. A tenant can require approval on Approve (X30); the assistant reaches every budget operation (AI-COVERAGE rows).

## Decisions

- Currency dropped, not checked: nothing states a company's home currency yet (the read half's "company's single
  currency" is unbuilt). Account code and cost object stay free text; the read half reconciles them with the chart.
- Fiscal year a closed choice: a precondition orders integers as text; a first-party formula rule shows as a tenant's.
- Lines entered on the budget's page, not a document editor (it needs a line number). No form `childTables`: a form
  renders child tables only beside an editor, never the editor's own lines, so the slot would be empty.
- The PostgreSQL test serves the release compiled from the checkout (pinned equal by `check:app-release`).
- Re-pinned: release, schema snapshot (budget table only), census 225, booking-slot v1/v2 and X9 digests, Lists.

## Controls (`test/evidence/BUDGET-1.expected-red.json`, all six killed and restored at the code head)
budget-amount-cent -> 3 (unit + PostgreSQL) · budget-approved-frozen -> 6 (unit + PostgreSQL) ·
budget-superseded-frozen -> 6 (unit + PostgreSQL) · budget-fiscal-year-bounded -> 4 (unit + PostgreSQL) ·
budget-never-posts -> 5 · budget-approve-permission -> 7.

## Gates (local, this sandbox)
- typecheck, eslint, prettier: green. test:unit: green after unshallow (1466; the only other red is expected-red's
  frozen-tree check before commit). test:compiler: green except `determinism` (sandbox Node 22.23.5, as on base).
- Architecture (targeted): red only on the stop and the matrix-lock test that fails identically on base.
- PostgreSQL: `ledger-budget` 6/6 (parent + 5 subtests) in 44 s (postgres-64, estimate 120 s unchanged);
  `composed-application-verification` 18/18. Schema snapshot regenerated (no migration).
- regen-shared: current. rental-customize-discovery: 52/52, slowest step 45.1 s (90 s limit unchanged). Browser:
  "navigates grouped Inventory and responsive lists" green (one worker, local Chromium).

## Test it yourself

1. `PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/ledger-budget.test.ts` — 6 passing; and
   `node --import tsx --test test/unit/bookkeeping-budget.test.ts` — 8 passing.
2. `node test/helpers/expected-red.mjs run --manifest test/evidence/BUDGET-1.expected-red.json` — 6 killed, restored.
3. In the app: Books -> Budgets -> New: name, fiscal year 2026; save; on the budget's page Add line 5100, Period 1,
   1200.55 (the Lines table shows it); try 10.005 (refused); Approve; Add line is gone and a line edit is refused.

## Filed

- BUDGET-2 (ruling): revise-by-copy, budget import and the assistant's draft from prior-year actuals.
- Budget approval by the assistant as an owner setting waits for AI-EMPLOYEE `ai_settings`.
- Plan vs actual (the read half, with the home currency) waits for ACCT-STATEMENTS-1's report form (amendment 21).

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BUDGET-1","base":"5ea65f0fd7e49eeb23b5e5fc263450df9d069964","head":"3b18b050247881be10892b0439a500344aee6098","changedPaths":["apps/web/release/app.authored.json","apps/web/release/app.compiled.json","apps/web/release/current-policy-bindings.json","apps/web/test/browser/composed-application.spec.ts","package.json","packages/compiler/src/conformance.ts","packages/dev-tooling/src/predicate-dispatch-tripwire/index.ts","packages/domain/src/app/builder.ts","packages/domain/src/app/capability-children.ts","packages/domain/src/app/list-declarations.ts","packages/domain/src/app/order-entry.ts","packages/domain/src/bookkeeping/budget-workspace.ts","packages/domain/src/bookkeeping/budget.ts","packages/domain/src/bookkeeping/definition.ts","packages/domain/src/bookkeeping/index.ts","packages/domain/src/inventory/contracts.ts","test/architecture/repository-hygiene.test.ts","test/architecture/surface-grammar-conformance.test.ts","test/compiler/inventory-contract.release.golden.json","test/compiler/reversibility-census.test.ts","test/evidence/BUDGET-1.expected-red.json","test/fixtures/booking-slot/v1-rental-chain.base-79fdcdac3.json","test/fixtures/booking-slot/v2-rental-chain.base-79fdcdac3.json","test/helpers/composed-application-suite.ts","test/helpers/reachability-producers.ts","test/postgres/fresh-tenant-full-replay-schema.snapshot.json","test/postgres/ledger-budget.test.ts","test/unit/bookkeeping-budget.test.ts","test/unit/canonical-model/surface-list.test.ts","test/unit/inventory-definition.test.ts","test/unit/purchasing-definition.test.ts"],"symbols":[{"path":"packages/domain/src/bookkeeping/budget.ts","name":"bookkeepingBudgetDeclarations"},{"path":"packages/domain/src/bookkeeping/budget.ts","name":"bookkeepingBudgetIds"},{"path":"packages/domain/src/bookkeeping/budget-workspace.ts","name":"budgetWorkspace"}]}
```
