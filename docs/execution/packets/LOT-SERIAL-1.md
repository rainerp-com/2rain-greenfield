# LOT-SERIAL-1 — One tracking number in stock identity (lots and serials), enforced by the posting kernel

Status: BUILT (review fixes done; gates green in lane; full CI rides the orchestrator batch)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/51266147224
Status (Part 2, generic capture): NOT BUILT. Goods receipts, shipments, stock counts, owner-built stock documents (Customize line stock: form and AI drafter) and holds still refuse tracked stock (fail-closed); only the built-in stock adjustment and transfer carry a number.
Merge hold lifted: the owner's yes of 2026-12-22 accepts ADR-0016 v2. Continued by LOT-SERIAL-2, whose record is the current one.
Branch `packet/LOT-SERIAL-1` (from `fc2b52794`, with INVENTORY-FOR-CUSTOM-APPS-1 and STOCK-DIMENSIONS-1 merged). Critical: kernel. ADR-0016 amendment v2 stays **Proposed (awaiting owner)**.
**Migration 0244** (`stock_tracking_switch`): needed for ruling d (an owner-only, one-way company setting the kernel reads). It adds one fixed platform permission ID, `northstar.runtime:permission.stock_tracking_enable`, that no release declares and no seed grants (the card-merchant and document-tolerance pattern), as the ruling requires.

## What exists, what this packet adds (≤20 lines)
- Stock identity v1 = (company, item, place); the kernel projects negative stock per identity in-transaction and locks item rows `FOR NO KEY UPDATE`.
- Added: contract `stockDimensionSet.v2` = v1 + tracking number ("Not tracked" resolved from the v1 stamp, never stored); item **Tracking** (Not tracked / By batch / By unit); movement and stock line **Tracking number** (last in their records, so positional selections keep their fields); kernel refusals of a missing, unwanted, malformed, wrong-lot or duplicated number.
- Review fixes: the company switch **Track lots and serial numbers**; one canonical form; Tracking fixed once the item has stock history, kernel fail-closed on disagreement; serial transfers; replay compares the number; holds refuse a tracked item; upgrade proof.
- Generic piece: a history-dependent write invariant in the record writer (`HistoryDependentWriteInvariant`), declared by the owning capability; the writer names no module or field.

## Review items -> what changed
| Review item | Change |
|---|---|
| D1 Tracking mode editable after stock (ruling a) | `ITEM_TRACKING_FIXED_INVARIANT` (`inventory-write-invariants.ts`): under the item row lock, refuses any Tracking change once the item has a movement in any company or a live referring record (hold, stock line, order line). Kernel `enforceTrackingHistory` refuses `INVENTORY_TRACKING_HISTORY_MISMATCH` if mode and history ever disagree. |
| D2 No canonical form (ruling b) | `canonicalStockTrackingNumber`: NFKC, `\p{Cc}\p{Cf}` and other invisibles removed, trimmed, spaces collapsed, upper-case key. The movement stores the key; the line keeps the typed form. Empty key refused. Leading/trailing spaces are now trimmed (the old `' L-17'` refusal became "same stock as L-17", per the ruling). |
| D3 Replay ignores the number | `findNaturalReplay` compares the tracking column. |
| Serial transfer always refuses (ruling c) | `compareTrackedUnitEntries`: out leg before in leg for the on-hand-once bound only; the frozen seven-key order is unchanged. |
| Conditional transfer in test | Unconditional subtest "serial transfer" (out and back). |
| No per-database switch (ruling d) | Migration 0244 + `stock-tracking-switch.ts`: owner-only, exact confirmation sentence (`STOCK_TRACKING_SETTING`), one-way. Kernel refuses `INVENTORY_TRACKING_SWITCH_OFF`; items refuse a tracking mode until a company turns it on. Screen text states that a lot or serial never goes below zero whatever the negative-stock setting says. |
| Upgrade unproven (ruling e) | `stock-tracking-upgrade.test.ts`: previous release posts stock, the deploy advances the release on the same database; every movement byte-identical (tracking empty, v1), balance and cost rows unchanged, v1 still posts, tracked posts only after the switch. |
| Hold on a tracked item (risk check) | `reserve` refuses `INVENTORY_TRACKING_NUMBER_REQUIRED` for a tracked item (holds name no number yet). |
| Positional selection ids moved | New fields declared last; `_get_6`/`_get_16` mean unit again, tracking is `_7`/`_17`. |
| Empty stored number refused | Executor and kernel read empty or blank as no number (subtest "untracked"). |
| Four missing controls + loose expectations (ruling e) | Restored unit-quantity (half-unit case first), added dial, reviewed line, partial binding; every control kills one subtest and names its refusal. |
| Status overstated | Status lines above; Part 2 listed as not built. |
| Reconciliation does not compare the number | Unchanged, still a declared limit. |
| Line-set digest after activation | Not covered: a stock transfer approved before the release activates would no longer match its approved digest (new column in `to_jsonb`) and refuse (fail-closed). |

## Claims and proof (`test/postgres/stock-tracking.test.ts`, one subtest each, own items)
door items / door postings; untracked (v1, empty field, number refused); required; stamp v2; lot (wrong or short lot); dial (allow); unit quantity (0.5, 2); serial (twice here/elsewhere, shipped twice); serial transfer; canonical (five spellings, one stock); mode fixed; history mismatch; hold; reviewed line (line edited under the header lock). Race test: two sessions, 3 rounds. Upgrade: `stock-tracking-upgrade.test.ts`. Pure rules: `test/unit/stock-tracking-binding.test.ts`.

## Controls (`test/evidence/LOT-SERIAL-1.expected-red.json`, 16)
Each run red by `test/helpers/expected-red.mjs` (`MUTATION_RED … 1 killed`, restored), each killing exactly its own subtest with its refusal in the expected text. 16/16: at `fe69edc86` `tracked-item-without-number`, `untracked-item-with-number`, `negative-check-ignores-tracking` (projection keyed per company/item/place, tracked refusal kept), `serial-received-twice`, `tracked-movement-stamped-v1`, `unit-quantity-not-one` (restored, half unit), `tracked-negative-follows-dial`, `command-number-not-the-reviewed-line`, `partial-tracking-binding`; at `296ea4594` (same production code) `kernel-door-closed`, `item-tracked-while-door-closed`, `tracking-mode-changed-after-stock`, `history-mode-mismatch-posts`, `tracking-number-not-canonical`, `serial-transfer-in-leg-first`, `hold-on-tracked-item`. The earlier five now point at their own subtests (none weakened).

## Gates (lane)
- Typecheck clean (5120 MB). ESLint and Prettier clean on the 16 touched code files and the touched docs/JSON. `regen-shared --check` current. `check:app-release` green (the packet's one appended release recompiled in place).
- Compiler `g2-module-conformance` 83/83. Unit + integration: inventory/catalog definitions, booking-slot UI and tracked, date-time, logical and line-logical fields, entered-units, stock-dimensions, stock-tracking-binding, module-write-invariants 140/140; customization, board, calculated display, upgrade, AI-builder parity, line-stock Customize 245/245.
- PostgreSQL: `stock-tracking` 2/2 (15 subtests), `stock-tracking-upgrade` 1/1, `migrations` + `application-grants` 14/14 (schema snapshot regenerated for 0184), `inventory-posting` 19/19, `inventory-documents` 10/10, `inventory-reconciliation` 26/26, `inventory-stock-counts` 12/12, `fulfillment` 1/1, `stock-dimensions-selling-unit` 1/1, `inventory-dimension-set-replay` 1/1.
- Re-pinned (authored app changed when the new fields moved last): X9 composed release root, booking chain fixture digests v1/v2.
- Not run: full `test:unit:core`, architecture suite, `module-storage-transition`, `inventory-onhand`, `inventory-backup-restore`, browser suites, `check-records.sh`. Fresh-tenant replay snapshot: regenerate in CI (orchestrator).

## Test it yourself
1. `PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/stock-tracking.test.ts` (two tests, about 5 minutes); `test/postgres/stock-tracking-upgrade.test.ts` (2 minutes).
2. In the app before the switch: set an item's **Tracking** to *By batch*: refused ("Turn on Track lots and serial numbers…").
3. As the owner, turn on **Track lots and serial numbers** for the company (today through `enableStockTracking`; no screen yet), confirming the sentence. Set the item to *By batch*; post an adjustment adding 10 with `L-17`; take 1 of `l-17` (same lot); take 1 of `L-99`: refused. Try to set the item back to *Not tracked*: refused.

## Decisions (one line each)
- Items are shared by the companies of an environment: an item may be tracked once any company has the switch on; each company's postings need their own switch.
- The switch is one-way (no turning off), and it is a platform setting, not a release field.
- Serial uniqueness per company; a tracked balance ignores the negative-stock dial (kept).
- An adjustment that adds a serial already on hand and removes it on a later line still refuses (only the transfer leg order changed).
- The release advance re-verifies `posted_stock_balance` and moves each row's revision (2 -> 4) without changing a value: inherited, asserted as values-equal in the upgrade test.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"LOT-SERIAL-1","base":"c867a5f44e401fbd0cf1114cc4bea423df5c03dc","head":"fe69edc86d297a9c5d8010c708527212f804bf55","changedPaths":["apps/web/release/app.authored.json","apps/web/release/app.compiled.json","db/migrations/0244_stock_tracking_switch.sql","db/schema.snapshot.json","docs/architecture/posting-kernel-guarantees.md","docs/decisions/ADR-0016-stock-identity-dimension-set.md","docs/execution/packets/LOT-SERIAL-1.md","docs/execution/packets/STOCK-DIMENSIONS-1.md","package.json","packages/compiler/src/conformance.ts","packages/domain/src/catalog/definition.ts","packages/domain/src/inventory/contracts.ts","packages/domain/src/inventory/definition.ts","packages/postgres-provider/src/fulfillment-lifecycle.ts","packages/postgres-provider/src/inventory-posting-capability-executor.ts","packages/postgres-provider/src/inventory-posting-error.ts","packages/postgres-provider/src/inventory-posting-service.ts","packages/postgres-provider/src/inventory-reconciliation-service.ts","packages/postgres-provider/src/inventory-write-invariants.ts","packages/postgres-provider/src/module-runtime-interpreter.ts","packages/postgres-provider/src/module-write-invariants.ts","packages/postgres-provider/src/stock-tracking-switch.ts","test/architecture/repository-hygiene.test.ts","test/compiler/inventory-contract.cases.ts","test/compiler/inventory-contract.release.golden.json","test/evidence/LOT-SERIAL-1.expected-red.json","test/fixtures/booking-slot/v1-rental-chain.base-79fdcdac3.json","test/fixtures/booking-slot/v2-rental-chain.base-79fdcdac3.json","test/helpers/reachability-producers.ts","test/postgres/stock-tracking-upgrade.test.ts","test/postgres/stock-tracking.test.ts","test/unit/inventory-definition.test.ts","test/unit/stock-dimensions.test.ts","test/unit/stock-tracking-binding.test.ts"],"symbols":[{"path":"packages/domain/src/inventory/contracts.ts","name":"canonicalStockTrackingNumber"},{"path":"packages/domain/src/inventory/contracts.ts","name":"STOCK_TRACKING_SETTING"},{"path":"packages/postgres-provider/src/inventory-posting-service.ts","name":"enforceTrackingHistory"},{"path":"packages/postgres-provider/src/inventory-posting-service.ts","name":"compareTrackedUnitEntries"},{"path":"packages/postgres-provider/src/inventory-posting-service.ts","name":"enforceTrackedUnits"},{"path":"packages/postgres-provider/src/inventory-write-invariants.ts","name":"ITEM_TRACKING_FIXED_INVARIANT"},{"path":"packages/postgres-provider/src/module-write-invariants.ts","name":"historyWriteInvariantRefusal"},{"path":"packages/postgres-provider/src/stock-tracking-switch.ts","name":"enableStockTracking"}]}
```
