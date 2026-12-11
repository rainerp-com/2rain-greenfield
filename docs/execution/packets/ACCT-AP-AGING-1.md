# ACCT-AP-AGING-1 — What the business owes each supplier, how overdue, and what it paid

Status: AMENDED (fix round 1; confirm read owed; full CI rides an integration train)
CI tier: full (pending)
Tier: Critical (money read) · Critical paths touched: none of the §4 pathspecs (no migration; no 0138 needed) · stops: none.
Base `origin/main` `aae9fe1a0`; design read at `origin/packet/ACCOUNTING-STATUS-1` `8e4da021c`. Brief: ACCOUNTING-STATUS §4 on `packet/ACCOUNTING-STATUS-1`; design read applied (below).

## Claims
1. Customize → "Supplier balances for <type>" (member `declareAccountBalances`, direction payable) turns on a page listing, per supplier and currency, open bills, unapplied payments and credits, net owed and overdue, with the bands not yet due / 0–30 / 31–60 / 61–90 / 91+ by due date and a drill-down to each document.
2. The same member with direction receivable turns on the customer page: one block for both directions, reachable from Customize (closes the AR reachability gap the design read found).
3. The page's population is every declared item of that direction linked to that counterparty; a receivable item never enters a payable page and back; a page that would leave a source out is refused.
4. A supplier credit or payment reduces what is owed; amounts are exact decimals per currency.
5. Per company, Σ supplier net owed equals the payables control account balance in the ledger (credits minus debits).
6. One company's page never shows another company's documents; a clerk scoped to one company cannot read another's.
7. The page is read only with its own aggregate permission (the release binds it as a report-like grant).
8. "Payments made" for a chosen period sums issued, unvoided payments (open, partially settled or settled) by payment (document) date per supplier and currency; an unapplied prepayment counts; drafts and voids do not.
9. Reading writes nothing (journal entries and lines unchanged).

## Decisions
- Page is a new contextual List beside the counterparty List (`<counterparty>_<direction>_balances`), so the plain supplier List stays.
- Bands reuse `DEFAULT_AGE_BANDS` (shared with AR): due today sits in 0–30, not "current"; changing it would move the AR page too.
- Amendment 14 check: the grouped-report member cannot filter on State (not an offered operand), so it cannot exclude voids; payments are a period read on the same block instead (`readOpenItemPayments`), no migration.
- Customer statements stay receivable-only (`statementTemplateIsBound` refuses a payable account).
- Bills, credits and payments are the open-item fixture with `tax: 'payable'`; the test seeds no first-party name (rule 17).
- Line 4 uses the orchestrator's wording; `check-record-ci-tier` expects `CI tier: pending full` and only reports pre-tenant.

## Design-read amendments applied (docs/execution/reviews/ACCOUNTING-STATUS-1-design-read.md)
- 12: one Customize member (`declareAccountBalances`) + AI draft kind for either direction; AR now reachable. The audit's AR/statement rows ("engine done, not reachable from Customize") belong to the audit packet; after this slice they read "reachable from Customize".
- 13: page and REPORTS labels follow the direction (`openItemAccountWords`; supplier: Open bills, Unapplied payments and credits, Net we owe, Overdue bills).
- 13 reds kept: receivable item in payable population (`ap-direction`); credit sign (`ap-credit-sign`).
- 14: payments by payment date, issued and unvoided, unapplied prepayment included; applications are not summed.
- 16: parallel-safe — mounts no module, no builder/rung/migration change, no posting-kernel entry.
- 17: no new operation (nothing for `capability-children.ts`); the read is a page under the same grant as a person; the AI can draft the member (Customize approval by a person as for every member). No assistant-limit preset found or needed.

## Controls (test/evidence/ACCT-AP-AGING-1.expected-red.json)
- `ap-permission` → claim 7 · `ap-company` → claim 6 · `ap-gl-reconcile` → claim 5 · `ap-payments-unvoided` → claim 8 · `ap-direction` → claim 3 · `ap-credit-sign` → claim 4.
- Fix round 1: `ap-payments-company` → claim 6 (payments read) · `ap-payments-undated` → claim 8 · `ap-payments-from-inclusive`, `ap-payments-until-exclusive` → claim 8 · `ap-balances-unvoided` → claims 3/8 (a void admitted to the balances read makes the page refuse, never a figure).

## Gates
Local at `741ac784f` (no CI dispatched, per brief): typecheck, ESLint (changed files), Prettier clean; `test:unit` 1420/1420; PostgreSQL `payable-account-balances` 5/5 parts (sandbox recipe); 6/6 expected-red controls reproduced red with exactly the declared kills and restored. Hygiene and reachability: 31 pass, 1 fail (`matrix lock … bounded deadline`), which also fails on `origin/main`, so it predates this branch. Shard: `postgres-73` (260 s → 410 s, budget 480). Full CI: pending (integration train).

## Fix round 1 gates
Local at `2cf21d84f` (no CI dispatched, per brief): typecheck, ESLint (changed files), Prettier clean; `test:unit` 1420/1420 (`record-import-task` re-run on the committed tree; it reds while the tree is dirty); PostgreSQL `payable-account-balances` 7/7 parts (sandbox recipe); 11/11 expected-red controls reproduced red with exactly the declared kills and restored. No new test file, so no registration change (`scripts/regen-shared.mjs` does not exist on this branch). Full CI: pending (integration train).

## Fix round 1 (docs/execution/reviews/ACCT-AP-AGING-1-review.md)
- Fix 1 (payments read, company isolation) → `7d5b0bdd2`: the second company issues a 7.00 Maple payment dated 2026-11-10; part "one company’s payments never reach another company’s period table" pins the first company's November table at Maple 50.00 and the second's at Maple 7.00. Control `ap-payments-company` (`bc4177125`) drops `i.legal_entity_id=$3::uuid` from `readOpenItemPayments` (`$3` kept bound) and kills it.
- Fix 2 (undated payment) → `7d5b0bdd2`: `readOpenItemPayments` counts issued, unvoided payments with no document date (company and selected supplier); any withholds the table as `{ kind: 'undated', documents }` and the page says "Payments made not available: N issued payment(s) have no document date." Part "an issued payment with no document date is counted…" nulls the stored date of the Maple payment (a non-posting type can issue undated) and asserts the refusal, with the second company unaffected. Control `ap-payments-undated` removes the refusal; the test's own message fires (deepEqual, not a rejection).
- Note (period edges) → `7d5b0bdd2`: From inclusive and Up to exclusive asserted; controls `ap-payments-from-inclusive`, `ap-payments-until-exclusive`.
- Note (void admitted to balances, review (3)) → `bc4177125`, `24577d159`, `2cf21d84f`: `ap-balances-unvoided`; the page refuses rather than miscounting.
- Undated part restores by row count, not by re-reading November, so controls kill only declared parts (`a5f17d9b4`). `ap-payments-unvoided` re-anchored on the shared `states` array and also kills the company part.
- Not taken (non-blocking a–d, 91+ band edges, receivable payments test): unchanged; filed with the review.

## Test it yourself
1. `PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/payable-account-balances.test.ts` (sandbox recipe in the brief). Expect 7 passing parts: Maple Supply owes 50.80 (82.00 open bill in 31–60, 31.20 unapplied), Birch Freight 112.00 not yet due; the payables account holds 162.80; November payments show Maple 50.00 only (second company: Maple 7.00); an undated payment withholds the table with a count.
2. `node --import tsx --test test/unit/account-balances.test.ts`: four passing tests.
3. In the app: build supplier bills, credits and payments as open items (payable), then Customize → "Supplier balances for <supplier type>" → Review → publish. Open the supplier List, then Supplier balances; pick a company; click a supplier; enter a From/Up to period under "Payments made".

## Filed
- A scored AI eval case for `declareAccountBalances` (dated exception in `build-eval-cases.ts`).

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"ACCT-AP-AGING-1","base":"aae9fe1a0a0672ab15b5ce8ef6e9083a921346d9","head":"2cf21d84f0bbfc2362c6361b8b43a45e0d5484ab","changedPaths":["apps/web/src/component-registry.ts","apps/web/src/customize-screen.ts","apps/web/src/surface-runtime.ts","package.json","packages/canonical-model/src/normalize.ts","packages/canonical-model/src/open-item-detail.ts","packages/canonical-model/src/schemas.ts","packages/compiler/src/document-templates.ts","packages/customization/src/account-balances.ts","packages/customization/src/ai-draft-kinds.ts","packages/customization/src/ai-draft.ts","packages/customization/src/apply.ts","packages/customization/src/apply/open-item.ts","packages/customization/src/patch.ts","packages/customization/src/targets.ts","packages/customization/src/upgrade-diagnostics.ts","packages/customization/src/upgrade-replay.ts","packages/postgres-provider/src/module-runtime-interpreter.ts","packages/postgres-provider/src/open-item-detail.ts","packages/runtime/src/semantic-query-gateway.ts","test/agent/build-eval-cases.ts","test/architecture/repository-hygiene.test.ts","test/evidence/ACCT-AP-AGING-1.expected-red.json","test/helpers/payable-account-fixture.ts","test/helpers/reachability-producers.ts","test/postgres/payable-account-balances.test.ts","test/unit/account-balances.test.ts","test/unit/customization-upgrade.test.ts"],"symbols":[{"path":"packages/customization/src/account-balances.ts","name":"applyDeclareAccountBalances"},{"path":"packages/postgres-provider/src/open-item-detail.ts","name":"readOpenItemPayments"},{"path":"packages/canonical-model/src/open-item-detail.ts","name":"openItemAccountWords"},{"path":"packages/canonical-model/src/open-item-detail.ts","name":"combinePayments"}]}
```
