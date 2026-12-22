# BILL-TAKEN-1 — An order is billed for what its slips took, once

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: pending full
Base `packet/BATCH-251L` `cacd284d7` joined with `packet/OWNER-DISTRIBUTION-1` `478edb937`. Critical: migration, money. No workflow dispatched, no dependency added.

**Exists (read first).** "Bill lines" bills one stored amount per order line, whatever left stock (`docgen-bill.ts`); once-only rows per bill line (`open_item_supplied_lines`, 0082/0159); one unchangeable movement per slip line, a return with the opposite sign (0099/0100); `lineStock` names the Take, the slip and its lines; quantity times price rounded once, half to even (`billableCents`).
**Missing.** Nothing tied a bill to a slip: an order that shipped 7 of 10 was billed 50.00 or typed by hand, and could be billed again.
**Slice.** Slice 1 of design BILL-SHIPPED-1 only: a second line source, `taken`, for the existing billing button; the database refuses a second claim. Any owner-built record whose lines take stock can use it.

## Claims

1. "Bill what was taken" drafts one line per confirmed slip line: the quantity still out by the stock movements, times the line's price per unit. 7 of 10 at CAD 5 is 35.00, the other 3 are 15.00; the line reads "7 EA · Order 1/1".
2. The database refuses, for every caller: a second live bill line for one slip line; more than is out, at draft and again at issue; more of a line while goods billed on it came back; a line billed both whole and by slip. One lock per order line, in one order, serializes them.
3. Goods put back before issue: the draft cannot be issued, and the next press takes them off. Goods put back after issue and taken again: refused, naming the bill, until it is voided. Never 85.00 for 10 at 5.
4. A line whose quantity can be entered in another unit is refused at design time (a price per box times pieces would be a silent wrong amount).
5. Customize and the AI drafter offer it from one list; the Builder's order form gets one more choice, "Price per unit (bills what was taken)".
6. The clicked journey (`owner-clicks-distribution`) no longer types a bill: the owner presses the button after each shipment (35.00, then 15.00), and pressing again, before and after the return, reads "Nothing new to bill on Order 1."
7. The press asks for the person's read right on the slips and says nothing about them without it.

## Migration and grants

`0224_supplied_quantity_claims` (provisional: the stream must be contiguous, so 0226 cannot load on this base; OWNER-DISTRIBUTION-1's `0219` became `0223` for the same reason). Four claim columns, three indexes, `stock_line_out`, a lock helper; replaces `open_item_supplied_forward`, `open_item_supply_lines`, `open_item_mark_supplied`.
Grants: EXECUTE on `stock_line_out` to `north_star_runtime`, as the design names. `open_item_supplied_by_key_prefix` returns the claim too, which PostgreSQL allows only by dropping and creating it, so its existing EXECUTE to the same role is stated again. No table grant, no permission, no role.
Surface reader rung 120 and shards 189 to 191 are provisional.

## Controls (`test/evidence/BILL-TAKEN-1.expected-red.json`; each run red and restored in the sandbox)

`taken-once-per-slip-line`, `taken-not-more-than-out`, `taken-returned-then-shipped-again`, `taken-billed-other-way`, `taken-claims-serialized`, `taken-other-company`, `taken-quantity-not-ordered`, `taken-slip-read`.
Older controls re-run red because their text moved: `order-bill-amount`, `docgen2-amount-unchecked`, and `order-bill-rebind` (re-pointed to the renamed variable).

## Gates (sandbox PostgreSQL 16, Chromium of the machine, Node 22.22.2)

- PostgreSQL, all on this branch: `taken-claims` 10/10 (3 s), `bill-taken` 9/9 (63 s, 159 MB of database and log, large volume anyway), `owner-clicks-distribution` 1/1 (766 s), `docgen-bill` 20/20, `builder-line-billing` 4/4, `billable-sources` 10/10, `billing-drafts` 8/8, `staff-stock-planning-part-1` and `-part-2` 1/1 each, `from-blank-sale` 1/1, `tasks-refused` 10/10, `tasks-survive-staff` 9/9, `owner-clicks-sale` 1/1.
- Unit: `taken-billing` 7/7, `task-refusal-certainty` 6/6, `customization` 78/78. Whole suite 3431 of 3435: the four reds are `compile-perf-combined`, whose 90 s wall-clock limit passed while it ran at low priority beside three other suites; alone on this code it is 5/5. The suite started before the Task page fix; the 26 files that import that code were run again after it, 442/442.
- Integration `surface-data-binding` 169/169; contract `surface-runtime-contract` 87/87.
- Architecture, 37 files: six tests red, the same six on untouched `packet/BATCH-251L` (real docker, or a lease unwritable for root).
- `tsc --noEmit` (5120 MB), eslint and prettier on touched files, `check:app-release`, `expected-red validate` and `regen-shared --check`: green.
- Not run: full CI, hosted runners, other PostgreSQL files, `apps/web` Playwright specs, tax on a taken bill (the binder and the shared path only).

## Test it yourself

1. `PATH=/tmp/fakebin:$PATH ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu node --import tsx --test test/postgres/taken-claims.test.ts test/postgres/bill-taken.test.ts` (about a minute).
2. By hand: Customize, New record with lines, "Plan outgoing stock · Take", Customer invoice: name, amount per line, **Price per unit**, prefix. Publish. Order 10 at 5, take 7, press "Bill what was taken": a draft of 35.00. Press again: "Nothing new to bill".
3. Put that slip back before issuing the draft, then press Issue: refused, saying some of it came back to stock.

## Decisions

- The order form asks for the price per unit instead of guessing which money column it is. Named, the order gets "Bill what was taken" **instead of** "Bill lines"; left blank, "Bill lines" as before, so earlier saved proposals still replay. The design said "instead" without a choice.
- The refusal says "Void that bill", not "Void or credit": no credit frees a line until slice 4.
- A taken line is earned on the day it was taken (its own `earned` kind), so the bill's date must be that day or later.
- Reviewed only by this lane; the Critical read is owed.

- The clicked journey found that a Task page dropped its engine's sentence and said "Save unavailable". It now shows the sentence, and such a refusal is a certain "no" (`surface-composition.ts`, `typedRefusal`; TAKE-QUANTITY-1 edits the same handler).

## Owner may change

O1 and O2 (tax and permission of a credit) belong to slice 4 and are not touched. Tax on these bills: today's rules, no new treatment.

## Left

- **An existing design with "Bill lines"** cannot swap to the new button: the two are refused side by side and no Customize change retires a billing button. Its orders are protected by claim 2.
- Adding the button alone to a published design depends on staff review admitting a change without storage (design section 5.2).
- Slices 2 to 5: quantity on Take, owed per line, credit part of a bill, return part of a slip.
- A bill typed by hand names no slip; no rule can recognise it.

```record-claim
{"schemaVersion": "northstar.record-claim/v1", "packet": "BILL-TAKEN-1", "base": "cacd284d75e0714d6a2b90c84a9d6dff62f288b3", "head": "8d0eec18381612aa81128f64de26a5755867719d", "changedPaths": [".github/workflows/ci.yml", "apps/web/src/app-server.ts", "apps/web/src/component-registry.ts", "apps/web/src/plain-refusals.ts", "apps/web/src/surface-composition.ts", "apps/web/src/surface-runtime.ts", "db/migrations/0223_inventory_value_costs.sql", "db/migrations/0224_supplied_quantity_claims.sql", "db/schema.snapshot.json", "docs/execution/packets/BILL-TAKEN-1.md", "docs/execution/packets/OWNER-DISTRIBUTION-1.md", "package.json", "packages/canonical-model/src/document-generation-schema.ts", "packages/canonical-model/src/document-generation.ts", "packages/canonical-model/src/reader-rungs.ts", "packages/compiler/src/projections.ts", "packages/customization/src/ai-draft-kinds.ts", "packages/customization/src/apply/document-generation.ts", "packages/customization/src/document-generation-draft.ts", "packages/customization/src/document-generation.ts", "packages/customization/src/linked-document-draft.ts", "packages/customization/src/render.ts", "packages/customization/src/targets.ts", "packages/postgres-provider/src/docgen-bill.ts", "packages/postgres-provider/src/docgen-invoiced-guard.ts", "packages/postgres-provider/src/docgen-taken.ts", "packages/postgres-provider/src/document-stock-cost.ts", "packages/postgres-provider/src/frozen-cost-book.ts", "packages/postgres-provider/src/inventory-valuation-read-model.ts", "packages/postgres-provider/src/inventory-valuation.ts", "packages/postgres-provider/src/open-item-capability-executor.ts", "packages/postgres-provider/src/serving-gateways.ts", "packages/runtime/src/refusal-sentences.ts", "scripts/run-matrix.sh", "test/architecture/expected-red-live-target.test.ts", "test/architecture/repository-hygiene.test.ts", "test/evidence/BILL-TAKEN-1.expected-red.json", "test/evidence/BUILDER-INVOICE-FIELD-REUSE-1.expected-red.json", "test/evidence/OWNER-DISTRIBUTION-1.expected-red.json", "test/fixtures/g2/language-conformance/decisions/BILL-TAKEN-1.json", "test/helpers/inventory-value-reader.ts", "test/helpers/owner-clicks-designs.ts", "test/helpers/owner-clicks-distribution.ts", "test/helpers/owner-clicks-journey.ts", "test/helpers/reachability-producers.ts", "test/helpers/staff-fresh-inflow.ts", "test/helpers/staff-fulfilled-sale.ts", "test/helpers/taken-billing-fixture.ts", "test/integration/surface-data-binding.test.ts", "test/postgres/bill-taken.test.ts", "test/postgres/document-stock-issue.test.ts", "test/postgres/owner-clicks-distribution.test.ts", "test/postgres/owner-clicks-purchase.test.ts", "test/postgres/owner-clicks-sale.test.ts", "test/postgres/taken-claims.test.ts", "test/unit/customization.test.ts", "test/unit/inventory-valuation.test.ts", "test/unit/taken-billing.test.ts", "test/unit/task-refusal-certainty.test.ts"], "symbols": [{"path": "packages/postgres-provider/src/docgen-taken.ts", "name": "takenSource"}, {"path": "packages/customization/src/document-generation-draft.ts", "name": "takenBillingTargets"}, {"path": "packages/canonical-model/src/document-generation.ts", "name": "DOCGEN_TAKEN_SURFACE_READER"}]}
```
