# INVENTORY-FOR-CUSTOM-APPS-1 — Owner-built receipts take any unit; line stock can charge its record at cost from either drafter

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
Branch `packet/INVENTORY-FOR-CUSTOM-APPS-1` from `claude/batch-240` at `3071170a5`. No migration, permission, grant, reservation or stock-account change.

## Today, missing, slice (≤20 lines)
- **Exists.** Exact unit conversion on any v6 record write (`quantityEntries`, `quantity-mutation.ts`, `exact-unit-quantity.ts`): it refuses rather than rounds. The stock engine refuses a line whose unit is not the item's base unit (`inventory-posting-service.ts` `INVENTORY_ITEM_UNIT_MISMATCH`). Owner-built receipts come from `declareLifecycle.receiveStock` (`apply/lifecycle-receive.ts`), and line stock from `declareLineStock`.
- **Missing.** Customize had no way to declare a conversion, and nothing in `packages/customization` named `quantityEntries`. The declaration check refused any `documentPosting` that named a measured field ("until an entered-price basis is declared"), so a measured line could never feed stock. Line stock could be charged at cost only through apply or a linked document; the shared `declareLineStock` drafter always emitted `quantityOnly`.
- **Slice 1, unit conversions.** `receiveStock.enteredUnits {quantity, unit, unitCost?}` on the existing member. Apply creates one shared Unit list and Unit conversion list once (a conversion can name an item: "case of 24 gloves"), adds nine hidden evidence fields and declares the entry. The item owns it, so the server writes the item's base unit. A new optional `price` on the entry converts the price per entered unit to the cost per stock unit, half-even at the stored scale. The result is kept only while stock quantity × cost, rounded to the entered price's scale, still equals entered quantity × price. The stock engine may read only the converted quantity, unit and cost (`stockConsumer` in `quantity-entry.ts`). Reader rung 127 refuses the release on an older runtime. The posting kernel is unchanged.
- **Slice 2, costing into owner-built jobs.** `declareLineStock` drafter targets list `costings`, adding `withCost` only when stock cost reads exist. The Customize form shows a Cost choice, and the AI guidance names it. Apply already maps `withCost` to moving average charged to the record.
- **Why not lot/serial.** The engine has no lot or serial tracking to feed. Stock identity is (company, item, location) (`domain/inventory/contracts.ts:6`; ADR-0016 defers lots, serials and bins). The `lot_id` in `0108_custody_events.sql` is custody of a quantity, not inventory. Building it means a new stock key, a migration and kernel changes. That is a one-way design door, so it is listed as a follow-up and not built here.

## Inventory (engine / owner-built through Customize today)
| Capability | Engine | Customize before → after |
|---|---|---|
| Unit conversions | exact write-time conversion; posting needs the base unit | none → receipts in any unit (this packet) |
| Lot / serial | none (ADR-0016) | none |
| Backorders, special orders | partial reservations, open remainders (`fulfillment-lifecycle.ts`), no backorder state or sale→purchase link | progress caps, `declareItemFlow` (apply only) |
| Drop shipping | none | none |
| Costing into jobs | `documentStock` v3 moving average with `costObject`, P&L by cost object | apply and linked documents → also the shared drafter (this packet) |
| Manufacturing | `structure/v1` explosion; issue, return and receive only; no produce effect or roll-up | structure, line fill, line stock; finished goods only at a typed cost |
| Replenishment | reorder point and up-to on items; Buying worklist suggests; nothing generates orders | `declareItemFlow` feeds the worklist (apply only) |

## Follow-up packets (one line each)
- ENTERED-UNITS-ISSUE: the same `enteredUnits` on `declareLineStock` and staff issue documents (sell by the case, stock in each).
- ENTERED-UNITS-FORM: the Builder receipt form and staff field preview offer "Enter in any unit", using `receiveAgainstSupplyWithCost`.
- ENTERED-UNITS-POST-E2E: a signed-in receipt in cases posted through review, checking movement 48 EA and value 48.00.
- LOT-SERIAL-1 (design first): add a stock identity key for lot and serial, with negative-lot and serial-once guards in the serializer.
- BACKORDER-1: a backorder state on owner-built sale lines and a special-order link to a purchase line.
- PRODUCE-1: a `produce` stock effect with finished-goods cost rolled up from consumed issues.
- REPLENISH-1: a reviewed "Draft purchase" from Buying worklist suggestions.
- DROPSHIP-1: a supplier ships to the customer, with paired receive and issue and no stock location effect.
- ITEM-FLOW-DRAFTER: let the AI drafter offer `declareItemFlow`.

## Controls (test/evidence/INVENTORY-FOR-CUSTOM-APPS-1.expected-red.json, all run red)
- `entered-quantity-posts-unconverted`: storing the entered quantity as stock is refused at release verification (coupled witness).
- `case-price-posts-as-stock-cost`: a cost not divided by the conversion fails the 24-per-case oracle.
- `rounded-stock-cost-loses-value`: without the value check, a three-pack at 10.00 stored at two places is accepted as 9.99.
- `older-runtime-admits-price-basis`: without rung 127 the floor list omits the price reader.
- "Serial issued twice" and "lot quantity going negative" are not applicable. No lot or serial tracking exists or was built; see follow-up.
- Re-pointed, not weakened: `BUILDER-RECEIVE-1#builder-inflow-unit` now names the reshaped `requireBaseQuantity` call, and it still kills.

## Gates (lane)
Typecheck clean. ESLint and Prettier are clean on touched files, and `regen-shared --check` is current. Unit tests: `entered-units` 6/6, `customization` 78/78, and the focused set (line stock, forms, rungs, line fill/totals, screen, AI drafts, item flow, posting requirements) 197/198. The one failure is a shallow-clone `git show`, which passes after fetching history (`line-totals` 37/37). PostgreSQL: `entered-units-receipt` 1/1; `measured-entry` + `measured-template-lines` 3/3. `check-records.sh` needs full history (not run in the shallow lane clone).

## Test it yourself
1. `PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/entered-units-receipt.test.ts`. A receipt line entered as 2 CS at 24 stores 48 EA at 1 each. Half a case, an unknown unit and a typed stock cost are refused. Repricing to 36 gives 1.5 each.
2. `node --import tsx --test test/unit/entered-units.test.ts`. The approval reads: "Each Entries line is entered as “Entered quantity” in “Entered unit” at “Entered unit cost” per that unit…"
3. In plain words: in Customize, make a priced receipt and choose entered units. Add Units EA and CS and a Unit conversion (CS → EA, 24 stock per 1 entered, item Gloves). Enter 2 CS at 24.00, and the line shows 48 EA at 1.00.

## Decisions (one line each)
- Widened `receiveStock` rather than adding a kind. The AI drafter takes `declareLifecycle` members as they are, so parity is automatic.
- Stock unit and stock cost become optional fields only the conversion writes. Compiler role and column checks accept exactly those outputs (`convertedOutput`, `document-posting-admission.ts`), and the stock read already refuses an empty one.
- A quantity saved without a price stores no cost (the receipt cannot post until priced). The release verifier's own measured scenario writes no price, so refusing it would block every release.
- Unit codes are capped at 32 characters, the item base-unit length.
- `document-posting-admission.ts` and `document-posting.ts` are touched minimally (posting admission). No stock-account designation or reservation file was touched.
