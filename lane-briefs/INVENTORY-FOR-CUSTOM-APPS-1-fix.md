FIX LANE INVENTORY-FOR-CUSTOM-APPS-1. Continue branch packet/INVENTORY-FOR-CUSTOM-APPS-1 from its current tip (git fetch origin; git switch packet/INVENTORY-FOR-CUSTOM-APPS-1; never rebase or force-push; no PR, no full CI). Read the original brief first: git show origin/claude/lane-briefs:lane-briefs/L17.md (its rules, PostgreSQL sandbox recipe, gates and record format all apply). An independent reviewer read your packet; the review follows. Fix EVERY silent defect it lists, with a test and an expected-red control for each, fix the announce-themselves issues, and replace any control it calls not genuine. Do not weaken any existing test, control or limit. When done: record line 3 must read exactly "Status: BUILT (review fixes done; gates green in lane; full CI rides the orchestrator batch)", the record-claim head must be the final head, and the record must list each review item -> what changed. FINAL MESSAGE: head SHA, each item -> change, gates with counts.
NOTE: this packet was ACCEPTED on re-review at c4b2423f2 and is being merged as-is. Do NOT change branch packet/INVENTORY-FOR-CUSTOM-APPS-1. The review text below is the SECOND review; work on a NEW branch packet/INVENTORY-FOR-CUSTOM-APPS-2 cut from that tip (own record; line 3 status as usual) and fix what an owner would hit first: a priced receipt drafted from the Builder checkbox refuses most real case prices (one case of 12 at 10.00 is refused because the form drafts the entered price at 18 places while tests use a hand-built 4-place field): make ordinary case prices work with exact, once-rounded cost per stock unit and the remainder cent handled explicitly (say where it goes), tested THROUGH THE FORM-DRAFTED field, plus end-to-end PostgreSQL tests of a slip take and a posted receipt in an entered unit, and the three low items. Keep your edits small in packages/customization/src/line-stock.ts and apply/line-stock.ts: another lane (LOT-SERIAL-1) is working in those files.

===== REVIEW =====
VERDICT: REVISE 0419e8f4a21431111f0c12a5acfd4e147a83d5bc

Reviewed: origin/packet/INVENTORY-FOR-CUSTOM-APPS-1 at 0419e8f4a21431111f0c12a5acfd4e147a83d5bc, diff from merge-base 3071170a5acda7a1bd0b53bcec4081c6be1a32cc (as expected). Read-only review by reading the code; nothing was executed. No migration, no GRANT/REVOKE/SECURITY DEFINER line in the diff.

You are the fix lane. You have not seen this review. Fix the silent defects below on the same branch, add the controls named, keep everything else as is.

## Silent defects (fix these)

### S1 (MEDIUM, wrong stock cost posted) — switching a converted line to a direct stock quantity reuses the old price per ENTERED unit as the cost per STOCK unit
File: `packages/postgres-provider/src/quantity-mutation.ts`, `prepareQuantities`, lines 327-330 (the `clear` block) and 364-376 (the `unitCost(...)` call after `resolve`).

Failing scenario. A receipt line is saved as 2 CS at 24.00 per CS, conversion 24 EA per CS. Stored: stock quantity 48 EA, stock cost 1.00, entered price 24.00. Then an update arrives with the patch `{enteredQuantity: null, enteredUnit: null, stockQuantity: "48"}` (the supported "clear the entered pair and type the stock quantity directly" path; `clear` is true) and no price field in the patch. What happens:
- line 329 sets `patch[b.price.enteredFieldId] = null` (the entered price is erased in the row),
- line 369-371 then asks `has(b.price.enteredFieldId)`, which looks at `ctx.patch` (the caller's patch, not the working `patch`), gets false, and falls back to `ctx.prior[b.price.enteredFieldId]` = 24.00,
- the factor is now identity (1/1), so the stock cost is written as 24.00 per EA; the value check passes (48 x 24 = 48 x 24).
Result: the row holds 48 EA at stock cost 24.00 with an EMPTY entered price, and the receipt posts 1,152.00 of inventory value instead of 48.00. Nothing refuses and nothing on the line shows where 24.00 came from.

Second face of the same bug: if the same update DOES carry a new entered price (a full-form save: stock quantity 48, price 1.00, entered pair empty), line 329 overwrites the clerk's supplied price with null, the cost is stored null, and the price they typed is silently discarded.

Fix expected: in the `clear` branch do not touch a price the caller supplied, and never read the prior price after the entered pair was cleared. Concretely: on `clear`, null the entered price only when `!has(b.price.enteredFieldId)`; and compute the stock cost from `has(b.price.enteredFieldId) ? patch[...] : (clear ? null : ctx.prior?.[...] ?? null)`. A cleared line with no price in the same write must store no stock cost (the receipt then cannot post until priced, which is the packet's stated rule). Add a PostgreSQL case to `test/postgres/entered-units-receipt.test.ts` for both faces and an expected-red control that restores the prior-price fallback on `clear` and is killed by the first case.

### S2 (LOW-MEDIUM, value loss up to half a unit of the entered price field's last place) — the "line keeps its value" check is only as fine as the entered price FIELD's scale, not the currency
File: `packages/postgres-provider/src/exact-unit-quantity.ts` lines 1000-1017 (`exactUnitCost`: `p = bounds.enteredScale`, `kept` vs `owed` both rounded to `p`), and the admission in `packages/canonical-model/src/quantity-entry.ts` lines 243-262 / `packages/customization/src/apply/entered-units.ts` (the `field(...)` checks), which accept any exact-decimal entered price field whatever its scale.

Failing scenario. The owner (or the AI drafter) makes "Entered unit cost" a decimal with 0 or 1 places and the stock "Unit cost" with 2 places. A three-pack at 10 converts to 3.33 each; `kept` = round(3 x 3.33, 0) = 10 = `owed`, so it is accepted and 9.99 posts. The packet's own headline case ("a three-pack at 10.00 stored at two places refuses instead of losing a cent") only refuses because the fixture's entered price has 4 places. The same hole exists for a 3-minor-unit currency with a 2-place price field.

Fix expected: refuse at declaration (both `declareEnteredUnits` and `invalidQuantityEntry`) an entered price field whose scale is below the stock cost field's scale, or compare `kept` and `owed` at `max(enteredScale, stock cost scale)` (exact: require `base x baseCost == entered x price` at that scale). Add a unit case with a 0-place entered price.

## Low (list, fix if cheap)
- L1. `quantity-mutation.ts` 364-376: on a paired re-entry in a different unit without a price in the patch, the prior price is reinterpreted per the new unit (2 CS at 24.00 edited to 2 EA keeps 24.00, now per EA). It is visible on the line (price sits beside the unit), so it announces itself, but say so in the approval sentence or require the price in the same write when the entered unit changes.
- L2. With `enteredUnits` the authoring-time rule `requireBaseQuantity` is skipped (`lifecycle-receive.ts` 159-179), so "positive quantity, unit = item base unit" is no longer a save-time validation; a zero/negative entered quantity or an item whose base unit later changes is caught only at posting (`document-stock-cost.ts` `invalidReceipt`, `INVENTORY_ITEM_UNIT_MISMATCH`). Loud, but later than before. Consider keeping the `minimum 0` rule on the entered quantity.
- L3. `document-posting.ts` `convertedOutput` relaxes "required role needs a required field" for ANY quantity entry on the line whose `baseCodeId`/`price.fieldId` matches, not only one that passes `stockConsumer`. It is safe today only because `invalidQuantityEntry` separately refuses a posting that names the group unless `stockConsumer` holds; add a comment or tie the two together so a later change cannot split them.
- L4. `stockConsumer` (quantity-entry.ts 19-71) admits `effect: 'issue'` although Customize only wires receipts and no test covers a measured issue. Either restrict to `receive` until ENTERED-UNITS-ISSUE, or add a test.
- L5. `unitCatalogue` reuses a pre-existing "Unit"/"Unit conversion" pair by ID after checking only that the fields and links exist and are not retired, not their types, the case-insensitive key or create-only code. The canonical check refuses a wrong shape later (loud); a clearer Customize refusal would be kinder.

## Announce-themselves issues (one line each)
- Reader rung 127 (`QUANTITY_PRICE_OPERATION_READER`) collides with UNIVERSAL-CALCULATIONS-1, which also claims 127; renumber at integration.
- Both packets edit `reader-rungs.ts`, `document-posting-engines.ts`, `render.ts`, `customize-screen.ts`, `package.json`, `repository-hygiene.test.ts`, `reachability-producers.ts`: expect merge conflicts; regenerate lists with `scripts/regen-shared.mjs`, do not hand-merge.
- The apply step creates two new record types (Unit, Unit conversion) and their permissions as a side effect of a `declareLifecycle` member; make sure the approval text names both lists (the new render sentence names only the conversion list).
- The receipt form/staff preview does not offer "enter in any unit" yet (listed follow-up), so slice 1 is reachable only by editing the drafted change set; the packet's "Test it yourself" step 3 overstates what a person can click today.
- Record says `check-records.sh` was not run (shallow clone) and one unit failure was a shallow-clone `git show`.

## Controls
- `entered-quantity-posts-unconverted`: genuine (removes the stored conversion; killed by the release verifier's coupled witness, i.e. before the test's own 48 EA assertion; fine).
- `case-price-posts-as-stock-cost`: genuine.
- `rounded-stock-cost-loses-value`: genuine for the mutation, but the protection it proves is weaker than claimed (see S2).
- `older-runtime-admits-price-basis`: genuine.
- BUILDER-RECEIVE-1 `builder-inflow-unit` re-point: still removes the same call; not weakened.
- Missing: no control that a posting naming the ENTERED quantity/unit/price (instead of the converted fields) is refused (`stockConsumer`); add one (replace the `[...named].every((id) => allowed.has(id))` line with `true`, killed by a unit case that binds `roles.quantity` to the entered field).
- Missing: the control for S1 above.
- "Serial issued twice" and "lot quantity going negative" were required by the brief and are absent because lot/serial was not built (see rulings).

## Generic?
Yes for what it covers: any owner-built receipt through the existing `declareLifecycle.receiveStock` member, AI-draftable through the same member, no new change kind, posting kernel untouched. Narrow: receipts only (not issues), and it assumes the namespace's `entity.item` / `field.item_base_unit`.

## Rulings the packet made for the owner
- Dropped lot/serial capture (half of the brief) and substituted "the shared line-stock drafter can pick withCost". The reason given (the engine has no lot/serial stock key; ADR-0016 defers it; needs a migration and kernel change) looks correct, but the substitute is a one-enum drafter widening, not a comparable capability. Owner should know lot/serial is still entirely unbuilt.
- "A quantity saved without a price stores no cost" (rather than refusing the save): acceptable, posting refuses an empty cost.
