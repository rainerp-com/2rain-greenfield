# INVENTORY-FOR-CUSTOM-APPS-1 — Owner-built receipts and shipments take any unit; line stock can charge its record at cost from either drafter

Status: Merged at c4b2423f2 (LEAD packet); integrated batch-243 verified at 4754e6419
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/50340332397
Branch `packet/INVENTORY-FOR-CUSTOM-APPS-1` from `claude/batch-240` at `3071170a5`. No migration, permission, grant, reservation or stock-account change. Record-claim head `06cbae457` is the final code head; only this record's docs commit follows it.

## Today, missing, slice (≤20 lines)
- **Exists.** Exact unit conversion on any v6 record write (`quantityEntries`, `quantity-mutation.ts`, `exact-unit-quantity.ts`), refusing rather than rounding. The stock engine refuses a line not in the item's base unit (`INVENTORY_ITEM_UNIT_MISMATCH`). Owner-built receipts come from `declareLifecycle.receiveStock`; owner-built shipments/issues from `declareLineStock` (slips).
- **Missing (before).** Customize could not declare a conversion; a measured line could never feed stock; line stock was charged at cost only through apply or a linked document.
- **Slice 1, unit conversions.** `enteredUnits` on `receiveStock` {quantity, unit, unitCost?} and on `declareLineStock` {quantity, unit}. Apply creates one shared Unit and Unit conversion list once (a conversion may name one item), nine hidden evidence fields, and the entry. The server writes the item's base unit, the stock quantity and, on a priced receipt, the cost per stock unit (half-even at its scale, kept only while the line value is unchanged at the finer of the entered price's places and the stock cost's places up to 4). A slip copies the converted host line. The Builder form offers "Lines can be entered in any unit" on receipts and on taking lines; the AI drafter takes the same members. Rung 129 (127 at the lane, moved at batch-243) refuses an older runtime. Posting kernel unchanged.
- **Slice 2, costing into owner-built jobs.** The shared `declareLineStock` drafter offers `withCost` where stock cost reads exist.
- **Not lot/serial.** Built separately by STOCK-DIMENSIONS-1; not here.

## Inventory (engine / owner-built through Customize today)
| Capability | Engine | Customize before → after |
|---|---|---|
| Unit conversions | exact write-time conversion; posting needs base unit | none → receipts and shipments in any unit, form and AI |
| Lot / serial | none (ADR-0016) | none (STOCK-DIMENSIONS-1) |
| Backorders, special orders | partial reservations, open remainders; no backorder state | progress caps, `declareItemFlow` (apply only) |
| Drop shipping | none | none |
| Costing into jobs | `documentStock` v3 moving average with `costObject` | apply/linked documents → also the shared drafter |
| Manufacturing | `structure/v1`; issue/return/receive; no produce | structure, line fill, line stock |
| Replenishment | reorder point; Buying worklist suggests | `declareItemFlow` feeds the worklist (apply only) |

## Review items → what changed (review of 0419e8f)
- S1 cleared line reread the case price as cost per each / dropped a typed price → `quantity-mutation.ts`: on clear, null the entered price only when the write has none; never fall back to the prior price after a clear. PG cases (both faces); controls `cleared-line-rereads-case-price`, `typed-price-discarded-on-clear`.
- S2 value check only as fine as the entered price field → `exactUnitCost` compares at max(entered places, min(stock cost places, 4)); 4 = most ISO 4217 minor units, so a non-terminating price per case still converts. Unit cases: 0-place entered price (10 → 3.33 refused), 2-place price with 3-place cost; control `coarse-entered-price-loses-cent`. A declaration-time "entered ≥ stock scale" rule was tried and dropped: the drafted stock cost has 18 places, so it refused every normal receipt.
- L1 new unit kept the old price → refused (`UNIT_ENTRY_GROUP_INVALID`) unless a new price comes in the same write; approval sentence says so. PG case; control `new-unit-rereads-old-price`.
- L2 save-time positive/base-unit check skipped → not changed: a rule touching the stock quantity is refused by the quantity entry's own check; the conversion writes the item's base unit and posting refuses zero/negative (loud).
- L3 `convertedOutput` vs `stockConsumer` → cross-referencing comments in both.
- L4 `stockConsumer` admitted `issue` → receipts only; taking lines go by slip. Unit case.
- L5 reused catalogue checked loosely → field kinds, case-insensitive key and create-only code are checked. Unit case.
- Missing control → `posting-reads-entered-figure` (`every` → `true`), killed by a case naming each entered field in the block's options (binding `roles.quantity` is already refused by its own check, so it could not kill this mutation).
- Announce: rung 127 collided with the linked move (127) and line pricing (128) on main; batch-243 renumbered it to 129. Shared lists → regenerate with `scripts/regen-shared.mjs`. Approval names both lists. Form now offers entered units. `check-records.sh` not run (shallow clone).

## Follow-up packets (one line each)
- ENTERED-UNITS-POST-E2E: signed-in receipt in cases and a slip take of a shipment in cases, checking movement 48 EA and value 48.00.
- ENTERED-UNITS-PLANS: entered units on planned (supply/demand) lines; their flow sums need a per-unit dimension.
- BACKORDER-1: a backorder state on owner-built sale lines and a special-order link to a purchase line.
- PRODUCE-1: a `produce` stock effect with finished-goods cost rolled up from consumed issues.
- REPLENISH-1: a reviewed "Draft purchase" from Buying worklist suggestions.
- DROPSHIP-1: a supplier ships to the customer, with paired receive and issue and no stock location effect.
- ITEM-FLOW-DRAFTER: let the AI drafter offer `declareItemFlow`.

## Controls (test/evidence/INVENTORY-FOR-CUSTOM-APPS-1.expected-red.json, all run red)
- `entered-quantity-posts-unconverted`, `case-price-posts-as-stock-cost`, `rounded-stock-cost-loses-value`, `older-runtime-admits-price-basis` (first round).
- `cleared-line-rereads-case-price`, `typed-price-discarded-on-clear`, `new-unit-rereads-old-price`, `coarse-entered-price-loses-cent`, `posting-reads-entered-figure` (this round).
- `BUILDER-RECEIVE-1#builder-inflow-unit` still kills.

## Gates (lane)
Typecheck clean (`NODE_OPTIONS=--max-old-space-size=5120`). ESLint and Prettier clean on every touched file; `regen-shared --check` current. Unit: 497/497 across `entered-units` (11), `customization`, `line-stock-customize`, `customize-forms`, `item-flow-customize`, `published-posting-requirements`, `inventory-definition`, `structure`, `customization-upgrade`, `rental-customize-discovery`, `customer-credit-refund`, `progress-chain`, `line-totals` and `apps/web/test/surface-runtime-contract`. PostgreSQL: `entered-units-receipt` 2/2, `measured-entry` + `measured-template-lines` 3/3, `staff-field-preview` 5/5. Expected-red: 10/10 reproduced and restored (this packet's 9 plus `BUILDER-RECEIVE-1#builder-inflow-unit`). Not verified: a signed-in browser run of the new checkbox end to end, and a posted slip of a shipment in cases (the host line's 48 EA is checked; the slip copy is existing behaviour).

## Test it yourself
1. `PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/entered-units-receipt.test.ts`: 2 CS at 24 stores 48 EA at 1; clearing to 48 EA stores no cost; a new unit without a price is refused; a shipment line of 2 CS stores 48 EA.
2. `node --import tsx --test test/unit/entered-units.test.ts`: the approval names both lists and the price rule.
3. In Builder: preview a record with an Item link and a decimal quantity, choose "Take from stock" or a receive option, tick "Lines can be entered in any unit", preview again, save. Add Units EA and CS and a Unit conversion (CS → EA, 24 per 1, item Gloves); a line of 2 CS shows 48 EA.

## Decisions (one line each)
- Widened `receiveStock` and `declareLineStock` rather than adding a kind; the AI drafter takes both members as they are.
- Shipments use the existing slip path: the host line stores the converted figures, so no issue binding reads a measured line.
- A quantity saved without a price stores no cost (posting refuses until priced).

## Integration (batch 243)

Batch-243 integrator: the reader rung moved 127 to 129; its PostgreSQL test moved to new shard 121; a hardcoded `item_list` was removed; the language coverage decision was written by the integrator and is marked unobserved (needs a later review). Critical: owner-built records post stock quantities.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"INVENTORY-FOR-CUSTOM-APPS-1","base":"3071170a5acda7a1bd0b53bcec4081c6be1a32cc","head":"06cbae457f8c05261121181cc4799a698b2fb979","changedPaths":["apps/web/src/app-server.ts","apps/web/src/component-registry.ts","apps/web/src/customize-screen.ts","apps/web/src/surface-runtime.ts","apps/web/test/surface-runtime-contract.test.ts","package.json","packages/canonical-model/src/document-posting-engines.ts","packages/canonical-model/src/document-posting.ts","packages/canonical-model/src/quantity-entry-schema.ts","packages/canonical-model/src/quantity-entry.ts","packages/canonical-model/src/reader-rungs.ts","packages/compiler/src/document-posting-admission.ts","packages/customization/src/ai-draft-kinds.ts","packages/customization/src/apply/entered-units.ts","packages/customization/src/apply/lifecycle-receive.ts","packages/customization/src/apply/line-stock.ts","packages/customization/src/line-stock-draft.ts","packages/customization/src/line-stock.ts","packages/customization/src/linked-document-draft.ts","packages/customization/src/patch.ts","packages/customization/src/render.ts","packages/postgres-provider/src/exact-unit-quantity.ts","packages/postgres-provider/src/quantity-mutation.ts","packages/postgres-provider/src/staff-field-preview.ts","test/architecture/repository-hygiene.test.ts","test/evidence/BUILDER-RECEIVE-1.expected-red.json","test/evidence/INVENTORY-FOR-CUSTOM-APPS-1.expected-red.json","test/helpers/entered-units-fixture.ts","test/helpers/reachability-producers.ts","test/postgres/entered-units-receipt.test.ts","test/unit/entered-units.test.ts"],"symbols":[{"path":"packages/customization/src/apply/entered-units.ts","name":"declareEnteredUnits"},{"path":"packages/postgres-provider/src/exact-unit-quantity.ts","name":"exactUnitCost"},{"path":"packages/postgres-provider/src/quantity-mutation.ts","name":"prepareQuantities"},{"path":"packages/canonical-model/src/quantity-entry.ts","name":"stockConsumer"},{"path":"packages/canonical-model/src/document-posting.ts","name":"convertedOutput"}]}
```
