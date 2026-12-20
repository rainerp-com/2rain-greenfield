# FIXED-ASSETS-WIRING-1 — Fixed assets kept, depreciated, corrected and disposed of from the company page

Status: BUILT (review fixes done; gates green in lane; full CI rides the orchestrator batch)
CI tier: pending full
Branch `packet/FIXED-ASSETS-WIRING-1` from `origin/packet/ACCOUNTING-WIRING-2` at `b6a15e206` (in its own fix round: not merged). Migration **0201** (provisional). Critical: `db/migrations/**`. Slice 4 (an owner-built record or bill line as an asset's source through Customize, and its drafter twin) is a later packet, FIXED-ASSETS-3 (ruling A).

## Today, missing, slice
- Existed: the 0191 engine with no product caller, no role able to hold `assets_*`, no audit rows.
- Built: four company-page Tasks (`domain/bookkeeping/fixed-assets.ts`) over four gateway capabilities (`0201`, `ledger-capability-executor.ts`): accounts; put in service (or withdraw); depreciation run (or reverse one asset's month); dispose. Each apply consumes the person's grant (its trust invocation is the audit row). The review (`fixed-asset-review.ts`) shows the register and, for a run, every asset, amount and account, binding their digest.

## Claims
1. A run posts only what its review showed (digest recomputed under every asset lock, else `fixedAsset.reviewChanged`), each line only at the schedule's amount (the engine's `previewChanged`), and a disposal only the gain the review showed.
2. Depreciation is never posted twice for a month, and a confirmation never re-posts a month reversed after it: each run line names the generation it posts and is spent once a row of it exists; a replay then posts nothing.
3. Each run line posts in its own transaction, only by the person who confirmed the run, while the company is live and the confirmed release active. Every line is attempted; a refused or failed one stays open, is shown on the run review and stops Close of its month (`ledger.closeDepreciationUnfinished`, naming the run) until a replay or a new run posts it.
4. No asset is left impossible to depreciate or dispose of by its in-service date: a closed or pre-books month is refused, naming the first open month. A withdrawn asset is never depreciated or disposed of; an asset with live depreciation is never withdrawn.
5. Account codes, asset numbers and cost lines resolve only in the company doing the step.
6. No "all" role (Admin included) holds a fixed-asset permission (four explicit-only engine grants); the owner seat does; the demo manager does not by default (ruling F).
7. No posting math added. Kernel and 0191 bodies changed (each one predicate, for withdrawal, ruling C): `fixed_asset_guard` (withdrawal columns set once, never with a disposal), `fixed_asset_register` (the cost-line check skips withdrawn assets), `fixed_asset_source_guard` (a withdrawn asset no longer holds its purchase against a void); the 0191 one-asset-per-line UNIQUE becomes a partial unique index over assets not withdrawn. `ledger_write_entry` untouched.

## Review items -> what changed
- 1 replay re-posts a reversed month -> `fixed_asset_run_lines.generation`; `fixed_asset_open_lines` lists a line only while no row of its generation exists; `fixed_asset_run_post` refuses `reviewChanged` when the next generation is not the line's (no clock compared); test and controls `fa-wiring-replay-generation`, `fa-wiring-replay-spent`.
- 2 no failure-path evidence -> subtests: a refused line (inactive expense account) named `runIncomplete`, the other posted; another person refused `runUnavailable` (control `fa-wiring-run-principal`); replay resumes once; an injected unexpected fault on the first line, the next still posts; a stopped process's run; a line at another amount refused by the engine (`fa-wiring-engine-amount`); disposal gain control `fa-wiring-dispose-gain`. Claim 3/4 sentence corrected.
- 3 unfinished run invisible -> run review lists confirmed runs of the month with lines open (when, by whom, which assets; "confirming this review posts them"); the loop records every error and goes on; Close refuses (ruling D, trigger `fixed_asset_close_guard`, control `fa-wiring-close-unfinished`).
- 4 free-text record inputs -> removed (ruling B); the asset is its own record.
- 5 run_post head checks -> `ledger_company_live` and the run's stored release and fence (`FOR SHARE`).
- 6 put review leaks journal lines -> needs `journal_read` and shows only debits on fixed-asset accounts.
- 7 dispose review -> applies the engine's order rules, resolves and shows the proceeds account, plain words for `periodSkipped`, `laterPeriodPosted`, `invalidDisposal` and more; the run review shows each asset's accounts.
- 8 company controls -> their claims say they certify the first of two guards.
- 9 direct EXECUTE on 0191 -> unchanged, follow-up 2.  10 "five Tasks" -> four.
- Ruling C withdraw -> the register Task with only an asset number (shares `assets_configure`; page holds 24 Tasks); controls `fa-wiring-withdrawn-depreciation`, `fa-wiring-withdraw-live`. Ruling E -> `fixed_asset_in_service_open` in the review and apply; control `fa-wiring-in-service-open`. Ruling F -> first subtest uses the full role only; `localDemoOwnerWithheld: true` on the four actions (inert here, read by batch 246).

## GRANT lines (Critical read)
- `0201`: EXECUTE on `fixed_asset_review`, the four `ledger_apply_fixed_asset_*`, `fixed_asset_run_pending`, `fixed_asset_run_post` to `north_star_runtime`; every new function `REVOKE ALL ... FROM PUBLIC` (definers also from `north_star_module_runtime`). Four `capability_engine_grants` rows, `explicit_only = true`. No grant added in the fix.

## Controls (`test/evidence/FIXED-ASSETS-WIRING-1.expected-red.json`, 14)
- Earlier five plus the nine above. Direct calls that could post run in rolled-back probes and a few checks run last, so each red stays in its subtest. FIXED-ASSETS-1's `fa-source-void-guard` and `fa-accumulated-not-cost` now point at 0201 (their functions moved).
- `expected-red.mjs run`: all 14 plus the two moved ones reproduced red with exactly their declared kills and restored (`fa-wiring-close-unfinished` kills 2 subtests, each named): the first six at `d9bfae5b`, the other ten at `5ab8ecc1` (only the manifest changed between: four texts re-pointed off `$$`, which the runner's `String.replace` reads as `$`).

## Gates (lane; Node 22.23.5; pins re-checked on 22.22.2: same bytes)
- PostgreSQL 16 (sandbox): `fixed-assets-product` 16/16 (15 subtests, ~96 s), `fixed-assets` 22/22, `ledger-close` 23/23, `staff-owner-seat-boundaries` 2/2 (engine-grant parity). `check:schema` PASS (201 migrations); schema snapshot regenerated.
- typecheck exit 0; eslint and prettier clean on touched files; `regen-shared --check` current; `expected-red validate` OK (4188 entries); `compile-app-release --check` OK. Unit 63/63 (`fixed-asset-review` 6, `inventory-definition` 15 with the X9 pin re-recorded, `fixed-asset-depreciation`, `staff-role-selection`, `learn-tour`, `learn-guide`, `bank-completion-review`, `intercompany-review`). Architecture: `expected-red-live-target` 13/13 (CLASSIFIED 1379), `tenant-completeness` 8/8, `test-reachability` + `repository-hygiene` 35/36 (the matrix-lock wait case: root in the sandbox, same on base).
- NOT verified: full CI (no dispatch); Playwright; the fresh-tenant full-replay snapshot; `bank-reconciliation-product` and `ledger-intercompany-gateway` not re-run (their executor paths are unchanged).

## Test it yourself
1. Sandbox PostgreSQL as in the brief, then `PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/fixed-assets-product.test.ts` (15 subtests).
2. As the owner (the owner seat holds the three permissions), on a company page: accounts 1500 fixed asset, 1590 accumulated depreciation, 6100 expense, 6900 other expense; post a purchase of a machine.
3. "Set fixed asset accounts" 1590, 6100, 6900. "Put asset in service": the entry number, line 1, an in-service day in an open month, 12 months. A day in a closed month is refused, naming the month to use.
4. Put it in service again with a wrong life, then the same Task with only "asset number": it is taken back and the line can be used again.
5. "Depreciate fixed assets", month only: Review lists every asset, amount and account; Confirm; the same month again says "Nothing is due". With an asset number it undoes that month.
6. "Dispose of asset" with proceeds and the proceeds account: the review shows the loss; Confirm.

## Follow-ups (one line each)
1. FIXED-ASSETS-3: an owner-built record or bill line as the asset's source (Customize and drafter), with liveness and company checks.
2. Revoke the direct EXECUTE on 0191's register, depreciate, reverse and dispose from `north_star_runtime`.
3. Close also waits while an asset has a month due with no run at all (today Reopen is the exit for such an asset).
4. A long run posts line by line in one web request: move to a worker before large registers.
5. COMPANY-PAGE-CAP (24 of 24 Tasks); FIXED-ASSETS-REGISTER-PAGE; FIXED-ASSETS-5 unchanged.

## Decisions (one line each)
- Withdrawal and reversal share Tasks (page cap); the register Task's inputs are optional on the page and required by the apply.
- An unexpected line error is rethrown after every line ran (the gateway's fault path hides its text); the line stays open and visible.
- Shard: the product test moves to `postgres-116` (260 + 110 s here and on batch-246).
- Edits in other topics' files: `assert-composed-inventory.ts`, `inventory-definition.test.ts` (X9 pin), `expected-red-live-target.test.ts` (CLASSIFIED), `fixed-assets-1.expected-red.json` (two files moved).

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"FIXED-ASSETS-WIRING-1","base":"b6a15e2061f6f39b8506f84dd993e224dfb26251","head":"5ab8ecc1bedbfa3d3c8dec73829c28c4f226a699","changedPaths":["apps/api/src/pilot-composition-root.ts","apps/web/release/app.authored.json","apps/web/release/app.compiled/ec081736c8782d895b181af9816570aa74e449f2db4623be746e23fd4ec4854d.json","apps/web/release/app.compiled/index.json","apps/web/release/current-policy-bindings.json","db/migrations/0201_fixed_asset_gateway.sql","db/schema.snapshot.json","docs/architecture/posting-kernel-guarantees.md","package.json","packages/canonical-model/src/capability-engine-grants.ts","packages/domain/src/app/capability-children.ts","packages/domain/src/bookkeeping/definition.ts","packages/domain/src/bookkeeping/fixed-assets.ts","packages/domain/src/bookkeeping/index.ts","packages/domain/src/bookkeeping/workspace.ts","packages/postgres-provider/src/composed-application-runtime.ts","packages/postgres-provider/src/fixed-asset-review.ts","packages/postgres-provider/src/ledger-capability-executor.ts","test/architecture/expected-red-live-target.test.ts","test/architecture/repository-hygiene.test.ts","test/architecture/tenant-completeness.manifest.json","test/evidence/FIXED-ASSETS-WIRING-1.expected-red.json","test/evidence/fixed-assets-1.expected-red.json","test/helpers/assert-composed-inventory.ts","test/helpers/reachability-producers.ts","test/postgres/fixed-assets-product.test.ts","test/unit/fixed-asset-review.test.ts","test/unit/inventory-definition.test.ts"],"symbols":[{"path":"packages/domain/src/bookkeeping/fixed-assets.ts","name":"bookkeepingFixedAssetActions"},{"path":"packages/domain/src/bookkeeping/fixed-assets.ts","name":"bookkeepingFixedAssetIds"},{"path":"packages/postgres-provider/src/fixed-asset-review.ts","name":"fixedAssetTaskInputReview"},{"path":"packages/postgres-provider/src/fixed-asset-review.ts","name":"shownRun"},{"path":"packages/postgres-provider/src/fixed-asset-review.ts","name":"shownUnfinished"},{"path":"packages/postgres-provider/src/ledger-capability-executor.ts","name":"postFixedAssetRun"},{"path":"packages/postgres-provider/src/ledger-capability-executor.ts","name":"LEDGER_ASSETS_DEPRECIATE_GRANT"}]}
```
