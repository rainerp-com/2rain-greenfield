# STOCK-DIMENSIONS-1 (P5) — Sell in any unit on lines that take stock (selling unit only)

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/51266147224
Re-titled by LOT-SERIAL-1 (merge lane, 2026-12-18): this packet is the selling unit only; lot and serial (row 22) moved to LOT-SERIAL-1. Its earlier STOP stands as the reason they moved.
Branch `packet/STOCK-DIMENSIONS-1` from `origin/claude/batch-241` at `fc2b52794`. No migration, no permission or grant change, no Critical file touched.
Charter: `docs/design-notes/SMALLEST-CAPABILITY-SET.md` §4.2 P5 (rows 21 and 22, M06-M11).
Merged `origin/packet/INVENTORY-FOR-CUSTOM-APPS-1` at `0419e8f4a` (BUILT) first, by merge, not rebase.

## Today, missing, slice (≤20 lines)
- **Exists.** Exact unit conversion on any v6 line (`quantityEntries`, `quantity-mutation.ts`), reached from Customize only by `declareLifecycle.receiveStock.enteredUnits` (`apply/entered-units.ts`, INVENTORY-FOR-CUSTOM-APPS-1). Line stock (`declareLineStock`) issues the host line's quantity in the item's base unit; the kernel refuses any other unit (`INVENTORY_ITEM_UNIT_MISMATCH`).
- **Missing (row 21).** No issue side: lines that take stock could not be entered by the case. Nothing stopped a `lineStock` binding from reading an entered quantity, because `invalidQuantityEntry` checked `documentPosting` consumers only.
- **Missing (row 22).** Stock identity is `(legalEntityId, itemId, locationId)`, version `v1`, hard-coded in `inventory-posting-service.ts` (`stockDimensionSetVersion must be v1`). There is no lot or serial anywhere.
- **Slice built.** `declareLineStock.enteredUnits {quantity, unit}` widens the existing member (no new kind). Apply reuses `declareEnteredUnits` on the host line, so the shared Unit and Unit conversion lists and the runtime conversion are the same as on receipts. The slip copies only the converted quantity and unit. A new compile rule (`lineStockConsumer`, `quantity-entry.ts`) admits a `lineStock` binding over a measured line only when it reads the converted quantity, the item-owned base code and the item link.
- **Parity.** One catalog (`lineStockTargets`) lists `enteredQuantities` and `enteredUnits`. The Customize form shows them, and the AI drafter takes the same `enteredUnits` through `draftLineStock`. The approval text is the existing quantity-entry sentence.
- **Stopped (row 22).** ADR-0016 says adding lot or serial needs four things together: a `v2` dimension set with an `unspecified` member, read models that reproduce every prior balance, a named re-baseline operation, and an activation blocker. Plan §12.6 puts it at N3. Each is a canonical, lineage-surviving decision (AGENTS.md STOP a). The design questions are also unsettled (STOP d): whether a serial is a key member or a register, and how reservations and moving-average cost split per lot. Design note owed: LOT-SERIAL-1 below.

## Requirement rows
| Row | Claim | Proof |
|---|---|---|
| 21 Sell by the case, stock by the each | 2 CS on an owner-built record's line store 8 EA; Take makes one slip of 8 EA; the confirmed issue lowers stock by 8 | `test/postgres/stock-dimensions-selling-unit.test.ts` |
| 21 | Half a case and an unknown unit are refused before storage | same file |
| 21 | Form and drafter list the same choices and draft the identical member | `test/unit/stock-dimensions.test.ts` |
| 22 Lot numbers | Moved to LOT-SERIAL-1 | `docs/execution/packets/LOT-SERIAL-1.md` |

## Controls (test/evidence/STOCK-DIMENSIONS-1.expected-red.json, run red)
- `entered-quantity-taken-as-stock`: without the `lineStock` consumer rule, a binding that reads the entered quantity (two cases leaving stock as two each) or the entered unit is admitted. Run: `MUTATION_RED … 1 killed`, restored.
- Wrong lot, serial issued twice: not applicable, because no lot or serial exists (STOP).
- Unit conversion exact and never rounded twice: this reuses INVENTORY-FOR-CUSTOM-APPS-1's converter and its controls. Line stock carries no price, so no cost is converted.

## Defect found (not mine, not fixed: release activation is another lane's topic)
A release that adds a quantity entry has coupled verification scenarios, so `#candidatePolicy` (`release-verification-service.ts`, Critical) verifies it under **live** grants. Customize grants a release's new permissions only **after** verification (`customization-service.ts` `provisionLocalDemoReleaseAuthorization`). So the first activation that creates the Unit conversion list fails with `SEMANTIC_QUERY_POLICY_DENIED` on `custom_unit_conversion_get`. That affects receipts too. The PostgreSQL test grants exactly the new permissions first, as the demo does right after verification, and says so in a comment. An owner cannot do this today. Owed: ENTERED-UNITS-ACTIVATION-1.

## Gates (lane)
- Typecheck clean (`NODE_OPTIONS=--max-old-space-size=5120`). ESLint and Prettier clean on touched files. `regen-shared --check` current.
- Unit: `stock-dimensions` 5/5. Focused set 193/193: entered-units, line-stock-customize, customize-forms, customize-screen, customization-ai-draft, ai-builder-parity, customization.
- PostgreSQL: `stock-dimensions-selling-unit` 1/1 (230 s, shard postgres-112), `entered-units-receipt` 1/1, re-run after the `companyAccessIndex` line (see Decisions). `check-records.sh` not run: it needs full history, and this lane clone is shallow.
- Expected-red 1/1.

## Test it yourself
1. `PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/stock-dimensions-selling-unit.test.ts`. A work order line entered as 2 CS (case of 4) stores 8 EA. Take makes one slip of 8 EA, nothing moves until the slip is confirmed, then stock drops by 8. 0.5 CS and 2 BOX are refused.
2. `node --import tsx --test test/unit/stock-dimensions.test.ts`. The approval reads: "Each Lines line is entered as “Entered qty” in “Entered unit”. On save the matching Unit conversion writes “Qty” in “Stock unit”, the item's own stock unit."
3. In plain words, in Customize: give a record's lines a required Qty, an optional Stock unit, and optional Entered qty and Entered unit. In "Lines take stock", pick Stock unit as the unit and the two Entered fields under "Entered in another unit". Activation is blocked today by the defect above.

## Follow-ups (one line each)
- ENTERED-UNITS-ACTIVATION-1 (Critical, release activation lane): verify coupled scenarios with the candidate's own new permissions, or provision before admission, without widening any live grant.
- LOT-SERIAL-1 (design first, owner ruling): the ADR-0016 `v2` set, `unspecified`, the re-baseline operation, the activation blocker, serial key vs register, and reservations and cost per lot.
- ENTERED-UNITS-STAFF-ISSUE: the same entry on built-in sales lines (`CUSTOMIZE_TARGET_IN_TIER_B_DEPENDENCY_SET` extension point), after LOT-SERIAL-1 settles that set.

## Decisions (one line each)
- Widened `declareLineStock` rather than adding a kind. Line stock carries no entered price, because the issue is costed at moving average.
- Entered units require `unit`: the conversion must write the item's base code, and the kernel already refuses any other.
- Added `companyAccessIndex` to the Unit conversion type that `apply/entered-units.ts` mints, matching every other company-owned type Customize makes. This is a one-line edit in the dependency's file.
- Reused shard postgres-112 (120 s → 360 s) rather than opening shard 113.
