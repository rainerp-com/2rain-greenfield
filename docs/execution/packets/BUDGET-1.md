# BUDGET-1 · A company keeps budgets per account and period, exact to the cent, that never post

Status: STOP (c) — surface-grammar debt ratchet red (Books 23 -> 43); everything else BUILT (review owed; full CI rides a train)
CI tier: full (pending)

Record half only (GL-CLOSE-FX design note §4 M-BUDGET; design read amendments 1-3 and 21; orchestrator ruling 2026-12-11).
Branch `packet/BUDGET-1` from `origin/packet/TRAIN-3` `5ea65f0fd`. No migration, no rung, no kernel slot, no Critical path
(`db/migrations/**`, the names baseline and engines manifest untouched). Composed release: one additive lineage entry.

## Stop (one, on the STOP list (c): a red the lane cannot make green honestly)

`test/architecture/surface-grammar-conformance.test.ts` "compiled production modules match the reviewed surface-grammar
debt baseline" (and its two ratchet reds) read Books 43 against baseline 23. The +20 are all SG003/SG009 on the budget's
six generic surfaces: `childTables` and `activity` missing on detail and form, `savedViews` on the two lists — the same
debt the journal draft's surfaces carry. Raising the baseline is raising a limit; the lane did not do it.
Options: A) the orchestrator re-measures the Books baseline to 43, as DOCUMENT-POSTING did 6 -> 23 (recommended: the
debt is the generic surface shape, burned down by G2-P5d for every module at once); B) a lane adds the three slots to
Books' surfaces, which changes runtime rendering (activity/contact access, child tables) for both Books records.

## Claims

1. A budget (name, fiscal year, scenario, currency) and its lines (account code, optional cost object, period 1-12,
   amount) are declared Books records (`packages/domain/src/bookkeeping/budget.ts`), each owned by one company (G2 lists
   in `conformance.ts` and `inventory/contracts.ts`; line -> budget `sameEntity`); every read is scoped to one company.
2. Amounts are exact to the cent: exact decimal 18,2; `10.005` is refused by the field contract, never rounded;
   `1200.55` and `-0.01` store exactly (PostgreSQL test).
3. Budgets never post (I13): all ten budget operations are generic record or transition effects, none a registered
   capability or a `documentPosting` block; the journal row counts are unchanged after every budget action.
4. Draft -> Approved -> Superseded (terminal). Approved and Superseded are frozen: header create/update/archive/restore
   are guarded not(Approved) and not(Superseded); line create/update/archive are refused through the parent-scoped
   relation (PostgreSQL test); a superseded budget cannot be approved again.
5. Seeing, editing and approving are separate grants: read, create/update/archive/restore per record, Approve and
   Supersede each their own transition permission, all bound in `current-policy-bindings.json`; revoking read hides
   budgets, revoking line create refuses entry, revoking approve refuses Approve (PostgreSQL test).
6. A tenant can require approval on Approve with the X30 block (`requireApproval` applies and compiles).
7. The assistant reaches every budget operation and query (AI-COVERAGE rows; `capability-children.ts` reads a budget's
   lines on Approve and Supersede); the agent's create is the person's create under the same grant (amendment 3).

## Decisions

- Period is a 12-option choice relative to the fiscal year (the integer year it starts; the company's fiscal start
  month places period 1): bounded and exact, no free date to validate.
- Currency is a header field (3 letters, as the journal draft's); the "actual" reader that ties it to home currency is
  the read half (amendment 21). Scale 2 is the minor unit of every catalog currency (CAD, EUR, USD).
- Amounts are signed (a planned credit is negative); duplicate (account, cost object, period) lines are allowed and sum.
- Revision is a new Draft budget; the old one is Superseded by hand. Copy-on-revise and import are not built: DocGen
  copies tenant-built types only and record import is a surface binding no first-party record uses yet; each would raise
  a reader rung on the composed release. Filed below.
- Helpers duplicated from `draft.ts` rather than shared, so REVERSE-1 (which owns `draft.ts`) never collides.
- `budget.ts` registered in the predicate-dispatch tripwire beside `draft.ts` (it builds guards, evaluates none).
- Re-pinned measurements: composed-app digests (booking-slot v1/v2 fixtures, X9 release root), machine list, census
  184 operations / 226 plain edits / classes, inventory-contract golden, surfaces 128, navigation destinations 25.
- AI limits (amendment 3): budget approval by the assistant follows the generic rules (Approve is o0/none); an owner
  setting waits for AI-EMPLOYEE `ai_settings`. Filed.

## Controls (`test/evidence/BUDGET-1.expected-red.json`, all four killed and restored locally)

- budget-amount-cent -> claim 2 · budget-approved-frozen -> claim 4 · budget-never-posts -> claim 3 ·
  budget-approve-permission -> claim 5.

## Gates (local, this sandbox)

- typecheck, eslint, prettier: green. test:unit: green (1458 + 6 new; the 21 shallow-clone `git show` reds cleared
  after unshallow). test:compiler: green except `determinism` (sandbox Node 22.23.5 vs pinned 22.22.2).
- test:architecture: red only on the stop above, plus four matrix/lease tests that fail identically on the base here.
- PostgreSQL: `ledger-budget` 5/5 in 49 s (tag postgres-64, estimate 120 s; shard 270 -> 390 of 480);
  `composed-application-verification` 18/18. Fresh-tenant schema snapshot regenerated (no migration).
- regen-shared: current. rental-customize-discovery: 52/52, slowest step 43.4 s (90 s limit unchanged); app release
  compile 2.8 s at head vs 2.5-3.3 s at base. Browser suites not run (composed nav "Books" may now hold two lists).

## Test it yourself

1. `PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/ledger-budget.test.ts` — 5 passing.
2. `node --import tsx --test test/unit/bookkeeping-budget.test.ts` — 6 passing.
3. `node test/helpers/expected-red.mjs run --manifest test/evidence/BUDGET-1.expected-red.json` — 4 killed, restored.
4. In the app: Books -> Budgets -> New: name, fiscal year 2026, CAD; add a line 5100, Period 1, 1200.55; try 10.005
   (refused); Approve; editing the name or a line is now refused.

## Filed

- Revise-by-copy and budget import (amendment 21) need a first-party copy and import binding; not built here.
- Budget approval by the assistant as an owner setting waits for AI-EMPLOYEE `ai_settings` (amendment 3).
- Plan vs actual (the read half) waits for ACCT-STATEMENTS-1's general report form (amendment 21).

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BUDGET-1","base":"5ea65f0fd7e49eeb23b5e5fc263450df9d069964","head":"f7b1979facfa35a6ffc04143d145516ce398b036","changedPaths":["apps/web/release/app.authored.json","apps/web/release/app.compiled.json","apps/web/release/current-policy-bindings.json","docs/execution/audits/AI-COVERAGE.md","package.json","packages/compiler/src/conformance.ts","packages/dev-tooling/src/predicate-dispatch-tripwire/index.ts","packages/domain/src/app/capability-children.ts","packages/domain/src/app/order-entry.ts","packages/domain/src/bookkeeping/budget.ts","packages/domain/src/bookkeeping/definition.ts","packages/domain/src/bookkeeping/index.ts","packages/domain/src/inventory/contracts.ts","test/architecture/repository-hygiene.test.ts","test/architecture/surface-grammar-conformance.test.ts","test/compiler/inventory-contract.release.golden.json","test/compiler/reversibility-census.test.ts","test/evidence/BUDGET-1.expected-red.json","test/fixtures/booking-slot/v1-rental-chain.base-79fdcdac3.json","test/fixtures/booking-slot/v2-rental-chain.base-79fdcdac3.json","test/helpers/composed-application-suite.ts","test/helpers/reachability-producers.ts","test/postgres/fresh-tenant-full-replay-schema.snapshot.json","test/postgres/ledger-budget.test.ts","test/unit/bookkeeping-budget.test.ts","test/unit/inventory-definition.test.ts","test/unit/purchasing-definition.test.ts"],"symbols":[{"path":"packages/domain/src/bookkeeping/budget.ts","name":"bookkeepingBudgetDeclarations"},{"path":"packages/domain/src/bookkeeping/budget.ts","name":"bookkeepingBudgetIds"}]}
```
