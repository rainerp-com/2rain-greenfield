# RATED-SOURCES-1 (P3): a collected record's price from an owner rate table, its quantity from any formula

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
Branch `packet/RATED-SOURCES-1` from `origin/claude/batch-241` `fc2b52794`. Critical (money): drafts invoice amounts.
No migration, no new grant or permission, no new change kind. Surface reader rung 116 (`DOCGEN_RATED_SURFACE_READER`).
Merged first (never rebased): `packet/BILLABLE-SOURCES-1` (`03f96127b`, then its tip with its record via `aeb7b895a`), UNIVERSAL-CALCULATIONS-2 (via `aeb7b895a`) and `packet/UNIVERSAL-CALCULATIONS-1` `8469616a9` (BUILT).

## Inventory (at most 20 lines)
- Exists: `collect` target of `declareDocumentGeneration` (BILLABLE-SOURCES-1): one press on a draft invoice bills every open record of up to 8 owner types, quantity (a field or measured hours) × price (a field or a linked field), half-even, consume-once (`docgen-collect.ts`, `document-generation.ts` `collectProblem`). UNIVERSAL-CALCULATIONS-1 stores if/else, min/max, round, day counts on records (`derivedDecimals`).
- Missing: a rate table (band lookup) as a price (L15, rows 1 and 30); a quantity that is a calculation was accepted by the binder but unproven (L14); a second rate sheet (L13b, refused on `bindRatePlan`); collect had no screen form and no drafter entry (§5 rule 6).
- Built (widening one kind, no closed enum): `price` gains `band` = {rate table you built, where a band starts, its price, optional record number that picks the band (default the quantity), up to 2 match keys (text, number or link) that pick the record's rows}. Looked up at the press in the invoice's company; an edge value takes the band that starts there; two bands at one start, no band, no start or no price are refused by name and nothing is drafted. A second rate sheet, a new zone or a changed rate is data (rows), never a new release. Quantity and price may be any stored calculation.
- One catalog `collectTargets` (`packages/customization/src/collect-draft.ts`) feeds the Customize form (`apps/web/src/customize-collect-form.ts`, Pages, buttons and calculations) and the AI drafter (`collect` key of the `declareDocumentGeneration` input); both call `draftCollect`. The parity matrix measures them equal. `bindRatePlan` stays readable; its drafter guidance now steers new rate billing to collect (no exception added).
- Follow-ups (not built): graduated (tiered) pricing, a flat amount per band, a stored-currency price in a rate table, a band on a measured duration in another unit than hours, rate rows with a validity date, a rate table larger than 500 rows, more than 2 match keys in the form.

## Requirement rows proved on owner-built records
- Row 30 (zone and weight-break table): `test/postgres/rated-sources.test.ts` R1 (S1 edge, S3) and R3.
- Row 1 (weekend rate, minimum 2 days, 10% discount): R1 rentals: `Billable days` and `Day price` are formulas, billed as quantity × price.
- L14 (meter delta): R1 trips: `Miles = End reading - Start reading` billed through a mileage band (`on` = Miles).
- L13b (a second rate sheet): R1 S2 (sheet B rows); R5 (a changed rate re-prices only new invoices).

## Claims and controls (`test/evidence/RATED-SOURCES-1.expected-red.json`, 4 entries, all run red in lane)
1. A value on a band edge is billed once, in the band starting there: `rated-band-edge-once`.
2. Only the invoice's company's rate rows are read: `rated-table-in-company`.
3. Only the record's own sheet and zone are read: `rated-sheet-keys`.
4. Quantity × price is rounded once, half even: `rated-half-even-once`.
5. A re-press or second invoice never bills a record again: R2. Guarded twice: the press's review counts a record live on any invoice as billed, and the consume-once index refuses a second live row. Turning off consume-once alone leaves this file green (the review still holds), so the control is BILLABLE-SOURCES-1's `billable-collect-consume-once` on the same unchanged code. No duplicate entry here.
6. A changed table never reprices an issued invoice: R5. No control of its own: the amount is drafted into the line at the press and the open-item core forbids changing an issued invoice's lines and posts exactly them (posting-kernel guarantees); nothing in this packet reads a rate after the press.
- Protected engines relied on, unchanged: open-item core (`writeSuppliedDraft`, consume-once supplied rows, issue posts exactly the lines) and the ledger kernel. Grant: the collect button keeps BILLABLE-SOURCES-1's copy of the invoice's create grant.

## Gates (lane)
Typecheck clean (5120 MB). eslint and prettier clean on touched files. `regen-shared --check` current. `test/unit/rated-sources.test.ts` 8/8; `test/postgres/rated-sources.test.ts` 6/6 (shard postgres-112, ~300 s); neighbours green: billable-sources-customize, ai-builder-parity (20/20), customization-ai-draft, customize-forms, docgen-customize, docgen-bill-customize, customize-screen, reader-rung-registry, universal-calculations. Expected-red: 4/4 red (`node test/helpers/expected-red.mjs run --manifest test/evidence/RATED-SOURCES-1.expected-red.json`). Not run here: `language-conformance-ledger` (over 15 min in this sandbox).

## Disclosed edits outside the topic (merge repairs)
- Operation rung collision: UNIVERSAL-CALCULATIONS-1 and LINKED-STEP-MOVE (on the base) both take 127, so `reader-rung-registry` fails on this branch. A lane commit renumbered it to 129; a later commit by another session on this branch (`aeb7b895a`) restored 127 for the integrator to renumber. Left as is.
- `test/unit/ai-builder-parity.test.ts`: lists `screen addFormula` (UNIVERSAL-CALCULATIONS-1's editor, member addDerivedValue) and the new collect variation (measured).

## Test it yourself
```
node --import tsx --test test/unit/rated-sources.test.ts
PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/rated-sources.test.ts
```
In plain terms: build a record type "Freight rate" with Zone, From weight and Per kg, and add rows (Z1 from 0 at 1.20, from 100 at 0.90). Build a "Shipment" with Zone, Weight, a date, a customer link and a Done state. On your invoice type open Customize, "Collect billable records onto Invoice": choose Shipment, its customer link, Done, the date, quantity Weight, price "Rate table Freight rate: band starts at From weight, price Per kg", match "Freight rate · Zone" to "Shipment · Zone". Preview, approve, publish. On a draft invoice with a period, press the button: a 100 kg shipment shows 90.00. Change the 100 row to 5.00: the issued invoice keeps 90.00; the next invoice shows 500.00. Asking the assistant for the same button drafts the same change.

## Decisions
- Widened `collect`'s price (one more shape) instead of a rate-plan kind or a new formula term: a lookup in other records needs no recalculation when the table changes, and the price is fixed when collected.
- Bands are "all units" (the whole quantity at the band's price); tiered pricing is a follow-up.
- Form and drafter share the same limits (8 record types, 2 match keys, 2 copies) so neither can draft what the other cannot.
- New surface rung 116: a runtime with collect but without bands must refuse a band release.
