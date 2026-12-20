# FIXED-ASSETS-WIRING-1 — Fixed assets kept, depreciated, corrected and disposed of from the company page

Status: STOP (slice 4 not built: declaring an owner-built record or bill line as an asset's source through Customize, and its AI-drafter twin, needs a record-page target the ledger executor lacks and a choice of which Customize kind to widen, a product-visible fork FIXED-ASSETS-1 already named; slices 1 to 3 built, gates green in lane)
CI tier: pending full
Branch `packet/FIXED-ASSETS-WIRING-1` from `origin/packet/ACCOUNTING-WIRING-2` at `b6a15e206`. Migration **0201** (next free; provisional). Critical: `db/migrations/**`. Grants: four explicit-only engine-grant rows and EXECUTE on the new definers to `north_star_runtime` (below).

## Today, missing, slice (file evidence)
- Existed: the engine (0191 `fixed_asset_register/preview/depreciate/reverse_depreciation/dispose/read`, `fixed-asset-service.ts`) with no caller in the product, no role able to hold `assets_*`, no audit rows.
- Built (1): four ledger capabilities through the gateway (`ledger-capability-executor.ts`, `0201`): accounts, put in service, depreciation run (also reverses one asset's month), dispose. Each apply consumes the person's grant (its trust invocation is the audit row), pins release, epoch, permission and a live company, then calls the 0191 function.
- Built (2): four company-page Tasks (`domain/bookkeeping/fixed-assets.ts`) with a review step (`fixed-asset-review.ts`) that shows the register (number, description, cost, depreciation to date, net, status) and, for a run, every asset and amount, binding their digest.
- Built (3): account choice is the confirmed "Set fixed asset accounts" Task (company data, versioned, `fixed_asset_account_settings`); every role it needs is ratified (`fixed_asset`, `accumulated_depreciation` ruling 1, expense class, income-or-expense disposal). No tax treatment.
- Not built (4): see Stop. The register Task already takes any record (entity ID and record ID), or makes the asset its own record.

## Claims
1. A run posts only what its review showed: the apply recomputes the engine's preview under every asset row's lock and refuses `fixedAsset.reviewChanged` on any change (a new asset, a period posted or reversed, a disposal).
2. Depreciation is never posted twice for a month: a second run of the month is refused `fixedAsset.nothingDue` and keeps no run; a replayed confirmation posts nothing (the engine's live index and replay stand behind it).
3. Each run line is posted in its own transaction (the writer's one entry, R4) by the person who confirmed the run, at the confirmed amount (`fixed_asset_run_post`; the engine refuses `previewChanged` otherwise). A refused line is named (`fixedAsset.runIncomplete`); nothing posts in its place.
4. A disposal posts the gain or loss the review showed (the engine refuses `previewChanged`); a closed month or one before the books is refused before anything is kept (`ledger.closedBooks`); nothing moves to another month.
5. Account codes and asset numbers resolve only in the company doing the step; another company's purchase line is refused.
6. No "all" role (the shipped Admin included) holds a fixed-asset permission: the four engine grants are explicit-only (0201, mirrored in `capability-engine-grants.ts` and the factories); the owner seat and a role naming one do.
7. No posting math added or changed; no kernel function body changed (`ledger_write_entry`, 0191 untouched).

## GRANT lines (Critical read)
- `0201`: EXECUTE on `fixed_asset_review`, the four `ledger_apply_fixed_asset_*`, `fixed_asset_run_pending`, `fixed_asset_run_post` to `north_star_runtime`; all `REVOKE ALL ... FROM PUBLIC` and from `north_star_module_runtime`. Four `capability_engine_grants` rows, `explicit_only = true`.

## Controls (`test/evidence/FIXED-ASSETS-WIRING-1.expected-red.json`)
- `fa-wiring-second-run-refused` (claim 2), `fa-wiring-review-bound` (claim 1), `fa-wiring-company-account` and `fa-wiring-company-asset` (claim 5), `fa-wiring-explicit-only` (claim 6; pinned unclassified: an INSERT row no later migration rewrites). `expected-red.mjs run`: `OK`, each reproduced red and restored (10 passing), all five measured at `df78f3a41`.
- Claim 3 and 4 rest on the engine's own refusals (`previewChanged`, the live index, `ledger.closedBooks`), already controlled by FIXED-ASSETS-1; no new control.

## Gates (lane; Node 22.23.5, pins re-checked on the repo pin 22.22.2: same bytes)
- PostgreSQL 16 (sandbox): `fixed-assets-product` 10/10 (new: 9 subtests), `fixed-assets` 22/22, `ledger-intercompany-gateway` 9/9, `bank-reconciliation-product` 6/6, `stock-account-setup` 2/2, `staff-owner-seat-boundaries` 2/2 (engine-grant parity), `learn-guide` 1/1, `page-budget` 1/1, `tenant-completeness` 8/8. `check:schema` PASS (201 migrations); schema snapshot regenerated (additions only).
- typecheck exit 0; eslint and prettier clean on touched files; `regen-shared --check` current; `expected-red validate` OK; `compile-app-release --check` OK (also on 22.22.2). Unit: `fixed-asset-review` 3/3 (new), `inventory-definition` 15/15 (X9 pin re-recorded, same on 22.22.2), `learn-tour` 8/8, `learn-guide` 9/9, `staff-role-selection` 10/10, `report-field-bindings` 4/4, `fixed-asset-depreciation` 8/8, `bank-completion-review` 5/5, `intercompany-review` 2/2. Architecture: `expected-red-live-target` 13/13, `test-reachability` 23/23 (shard moved), `repository-hygiene` all but the matrix-lock wait case (root in the sandbox; same on base).
- NOT verified: full CI (no dispatch); Playwright; the fresh-tenant full-replay snapshot; other PostgreSQL files that load the release.

## Test it yourself
1. Sandbox PostgreSQL as in the brief, then `PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/fixed-assets-product.test.ts` (9 subtests).
2. As the owner (the owner seat holds the three permissions; in the local demo name them on a role first, like stock setup), on a company page: Put account 1500 fixed asset, 1590 accumulated depreciation, 6100 expense, 6900 other expense. Post a purchase of a machine.
3. "Set fixed asset accounts" 1590, 6100, 6900; Review shows each account; Confirm.
4. "Put asset in service": the purchase's entry number, line 1, an in-service day a few months back, 12 months, residual 100.00. Review shows the cost line and the register.
5. "Depreciate fixed assets", month only, Review: every asset with its amount. Confirm. Run the same month again: "Nothing is due".
6. Same Task with an asset number: undoes that month; run it again to re-post. "Dispose of asset" with proceeds: the review shows the loss; Confirm.

## Follow-ups (one line each)
1. FIXED-ASSETS-3: "put in service from this record" on an owner-built record or bill line through Customize and the drafter. Missing: an executor target that reads the company from the record's scope; a choice between widening `declareJournalCostObject` or ME-4's dimension declaration; drafter guidance and a parity-matrix row.
2. COMPANY-PAGE-CAP: the company page now holds the v6 maximum of 24 Tasks; the next Task needs a second page or a wider schema.
3. FIXED-ASSETS-REGISTER-PAGE: a read-only register page of its own (today it is shown on every fixed-asset Task's review).
4. FIXED-ASSETS-5 unchanged (sale by invoice, reversing a disposal, void through the asset).

## Decisions (one line each)
- Reversal shares the run's Task and capability (both `assets_depreciate`), because the page holds at most 24 Tasks; no schema widened.
- Three app permissions named for the engine's three (`bookkeeping_fixed_asset_configure/depreciate/dispose`).
- Asset numbers (`fixed_asset_numbers`) are assigned at registration under a per-company lock; assets registered outside the gateway have none.
- Without entity and record IDs the asset is its own record (`northstar.ledger:source.fixed_asset`).
- A confirmed run's lines are posted after the confirmation commits; the run's invocation is their audit row (kernel note row updated).
- Shard: the product test is in `postgres-119` (postgres-6 was over budget).
- Edits in other topics' files: `assert-composed-inventory.ts` (company commands list), `inventory-definition.test.ts` (X9 pin), `expected-red-live-target.test.ts` (one pinned INSERT control).

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"FIXED-ASSETS-WIRING-1","base":"b6a15e2061f6f39b8506f84dd993e224dfb26251","head":"e3cba4ae25788f0911766460ffb50abe1b755295","changedPaths":["apps/api/src/pilot-composition-root.ts","apps/web/release/app.authored.json","apps/web/release/app.compiled/ec081736c8782d895b181af9816570aa74e449f2db4623be746e23fd4ec4854d.json","apps/web/release/app.compiled/index.json","apps/web/release/current-policy-bindings.json","db/migrations/0201_fixed_asset_gateway.sql","db/schema.snapshot.json","docs/architecture/posting-kernel-guarantees.md","package.json","packages/canonical-model/src/capability-engine-grants.ts","packages/domain/src/app/capability-children.ts","packages/domain/src/bookkeeping/definition.ts","packages/domain/src/bookkeeping/fixed-assets.ts","packages/domain/src/bookkeeping/index.ts","packages/domain/src/bookkeeping/workspace.ts","packages/postgres-provider/src/composed-application-runtime.ts","packages/postgres-provider/src/fixed-asset-review.ts","packages/postgres-provider/src/ledger-capability-executor.ts","test/architecture/expected-red-live-target.test.ts","test/architecture/repository-hygiene.test.ts","test/architecture/tenant-completeness.manifest.json","test/evidence/FIXED-ASSETS-WIRING-1.expected-red.json","test/helpers/assert-composed-inventory.ts","test/helpers/reachability-producers.ts","test/postgres/fixed-assets-product.test.ts","test/unit/fixed-asset-review.test.ts","test/unit/inventory-definition.test.ts"],"symbols":[{"path":"packages/domain/src/bookkeeping/fixed-assets.ts","name":"bookkeepingFixedAssetActions"},{"path":"packages/domain/src/bookkeeping/fixed-assets.ts","name":"bookkeepingFixedAssetIds"},{"path":"packages/postgres-provider/src/fixed-asset-review.ts","name":"fixedAssetTaskInputReview"},{"path":"packages/postgres-provider/src/fixed-asset-review.ts","name":"shownRun"},{"path":"packages/postgres-provider/src/ledger-capability-executor.ts","name":"LEDGER_ASSETS_DEPRECIATE_GRANT"}]}
```
