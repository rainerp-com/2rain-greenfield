# FIXED-ASSETS-1 — Fixed assets and straight-line depreciation on the shared journal

Status: STOP (review fixes done, gates green in lane; the product wiring (gateway, audit rows, role catalog, Customize and AI drafter) is not built: it needs the release mount chain and a Customize design decision, see Stop)
Branch `packet/FIXED-ASSETS-1` from `claude/batch-240` at `3071170a5`. Migration `0184_fixed_asset_register.sql` (renumber at merge: collides with INTERCOMPANY-1's 0184; `CLASSIFIED` and `expectedTableCount` collide too). Critical path: `db/migrations/**`.
Merge: only after owner approves the rulings below

## Scope
- Exists: core roles (0071), THE writer `ledger_write_entry` (0155), `ledger_may` (0157). Built: `platform.fixed_asset_register/preview/depreciate/reverse_depreciation/dispose/read` (SQL, all through the writer), canonical arithmetic `fixed-asset-depreciation.ts`, provider `fixed-asset-service.ts`. Registration posts nothing: the cost is an already posted, still-standing debit on a `fixed_asset` account.
- NOT met from the brief: "expose through Customize and the drafter". Nothing in the product calls the provider; no role can hold the permissions; postings write attribution columns, no trust (audit) rows.

## Stop (what the orchestrator's "also finish the capability" needs, and why it stopped)
- Gateway + audit rows: `platform.ledger_apply_fixed_asset_*` (8-argument apply, `ledger_consume_grant`, returning trust facts) and `LedgerCapabilityExecutor` factories exist as a pattern (CLOSE-1), but an executor is only created for an operation in the compiled release: that is `packages/domain` operations + regenerated `apps/web/release/*` (the mount chain, AGENTS §3: serializes with every vertical).
- Role catalog: an owner-only permission is the local-demo filter in `composed-application-runtime.ts` and the staff catalog (0118) — files the brief assigns to the role and grant topic.
- Customize + drafter: no Customize kind declares ledger dimensions yet (ME-4 owns it); the closest is `declareJournalCostObject`. Whether "depreciable" widens that kind or the ME-4 dimension declaration is a product-visible design fork (STOP d). Liveness of the record (L5) waits on the same declaration.

## Review items -> what changed
- S1 proceeds on the asset's own accounts -> proceeds only to cash, undeposited-funds or currency-clearing accounts (ruling 2); a disposal never carries two lines on one account (backstop). Tests: "disposal proceeds never land on an asset account". Control `fa-proceeds-kind`.
- S2a voided or reversed source -> `fixed_asset_entry_stands`: refuses a mirror, a stock or fixed-asset posting, an entry reversed (`reverses_entry_id`) or an open-item issue voided (void on the same source record, as `open_item_post` records it). No general mirror link exists: the three producers are enumerated and a unit test fails on a new mirror reason code. Controls `fa-voided-source`, `fa-reversed-source`.
- S2b accumulated line as cost -> new core role `accumulated_depreciation` (ruling 1); source must be `fixed_asset`, accumulated must be `accumulated_depreciation`. Control `fa-accumulated-not-cost`. The `fixed_asset_*` rule refusal is a backstop no entry reaches while ruling 1 holds (no control).
- S2c void after registration -> built: the journal refuses a mirror of an undisposed asset's source (`fixedAsset.sourceCapitalized`, trigger on `ledger_entries`, advisory lock shared with the register). Control `fa-source-void-guard`.
- L1 disposed net book value -> '0'. L2 disposal replay compares proceeds account and gain (stored). L3 months after the current business month refuse (`fixedAsset.futurePeriod`, preview `future`); disposal dated after today refuses. L4 in service before the cost's date refuses. L6 a zero period in a closed month refuses. L5 -> Stop (above).
- Raw unique violation -> `fixedAsset.recordRegistered` / `fixedAsset.costLineRegistered` (existing test expects the named refusal).
- Control `fa-cost-line-company` (not genuine) -> replaced: drops the company from the composite foreign key; killed by a direct insert of a cross-company link. The register's company-scoped lookups refuse first with a named error; they are backstops.
- `fa-disposal-clears` kept; S1 controlled separately. `fa-never-below-residual`: the guard `fixedAsset.belowResidual` itself has no control (deleting it alone stays green); accepted.
- Kernel doc: one row added (rules, generation/period columns, no trust rows).

## Rulings for the owner
1. (Orchestrator, taken) Accumulated depreciation is its own contra-asset account kind, never a cost account.
2. (Orchestrator, taken) Sale proceeds go only to cash, undeposited funds or a clearing account; never an asset's cost or accumulated account, never two lines on one account. A trade-in (proceeds to another fixed-asset account) is refused; a customer receivable is refused because only an invoice may post it (FIXED-ASSETS-5).
3. (Orchestrator, taken; built: refusal) A voided or reversed purchase cannot be registered; voiding a registered asset's purchase is refused until the asset is disposed. Open question: a void after disposal is then accepted and leaves the void's credit on the asset account; recommended follow-up, void through the asset.
4. First month: recommended, a full month in the in-service month; rejected, next month or by days.
5. Disposal month: recommended, no depreciation in the disposal month and every earlier month posted first; rejected, a partial month.
6. Undoing a month: recommended, the reversal is dated as the original and refused if that month is closed; rejected, post it in the open month.
7. Missed months: recommended, a run posts only the month asked and shows assets behind; rejected, automatic catch-up.
8. Gain or loss: recommended, one chosen income or expense account (credit = gain, debit = loss); rejected, two accounts.
9. Rounding: half-even each month, the last month takes the remainder, tiny amounts post zero months.
10. Future months: recommended, nothing after the current business month; rejected, post ahead.
No tax treatment and no variance role are chosen.

## Follow-ups
FIXED-ASSETS-2 gateway, trust rows and owner-only permission; FIXED-ASSETS-3 Customize/drafter declaration and record liveness; FIXED-ASSETS-4 declining balance, split lines; FIXED-ASSETS-5 sale by invoice, reversing a disposal, void through the asset; FIXED-ASSETS-6 carry-in of assets older than books start with opening accumulated depreciation.

## Gates
CI tier: pending full. Lane at `2c48827`: typecheck 0 errors; eslint and prettier clean on touched files; `fixed-assets` 22/22; unit `fixed-asset-depreciation` 8/8; `expected-red-live-target` 13/13; expected-red 11/11 red and restored; `regen-shared --check` current; neighbours (journal core 41, books by hand 50, close 23, document post 23, carry-in 11, open-item posting 9, builder payable 1, bill clearing 1) green. Local `migrations.test.ts` reds 3 snapshot checks on this machine's collation, identically on the base; the regenerated snapshot equals the committed one as a set.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"FIXED-ASSETS-1","base":"3071170a5acda7a1bd0b53bcec4081c6be1a32cc","head":"2c4882725e6b1960448f6837747a5765e77854f2","changedPaths":["db/migrations/0184_fixed_asset_register.sql","db/schema.snapshot.json","docs/architecture/posting-kernel-guarantees.md","docs/execution/packets/FIXED-ASSETS-1.md","package.json","packages/canonical-model/src/fixed-asset-depreciation.ts","packages/postgres-provider/src/fixed-asset-service.ts","test/architecture/expected-red-live-target.test.ts","test/architecture/repository-hygiene.test.ts","test/architecture/tenant-completeness.manifest.json","test/evidence/fixed-assets-1.expected-red.json","test/helpers/reachability-producers.ts","test/postgres/fixed-assets.test.ts","test/unit/fixed-asset-depreciation.test.ts"],"symbols":[]}
```

## Test it yourself
```
node --import tsx --test test/unit/fixed-asset-depreciation.test.ts
node --import tsx --test test/postgres/fixed-assets.test.ts
node test/helpers/expected-red.mjs run --manifest test/evidence/fixed-assets-1.expected-red.json
```
In plain terms: buy a 1,000.00 machine, register it with a 3-month life; March 333.33, April 333.33, May 333.34; book value 0. Try to sell a machine and put the money on the equipment account: refused. Void the machine's bill before selling it: refused.
