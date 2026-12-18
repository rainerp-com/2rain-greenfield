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
VERDICT: ACCEPT c4b2423f2d4b3df803098665085d88b8cf2ac09f

Re-review (round 2) of origin/packet/INVENTORY-FOR-CUSTOM-APPS-1 at c4b2423f2d4b3df803098665085d88b8cf2ac09f; merge-base with origin/claude/batch-240 is 3071170a5acda7a1bd0b53bcec4081c6be1a32cc (as expected). Round 1 reviewed 0419e8f4a; this round read the fix range 0419e8f4a..c4b2423f2 plus the full current `quantity-mutation.ts`, `exact-unit-quantity.ts`, `quantity-entry.ts`, `apply/entered-units.ts` and the slip read in `line-stock-draft.ts`. Read-only, by reading the code; nothing was executed, so the record's gate counts are not confirmed here. No migration and no GRANT/REVOKE/SECURITY DEFINER line in the diff. The last commit (c4b2423f2) changes only the record; record-claim head 06cbae457 is the last code commit, as the record says.

You are the fix lane (or the integrator). You have not seen this review. There is no silent defect of medium or higher left. Item 1 under "Announce-themselves" is loud but makes the new Builder checkbox fail for most real prices; fix it before the owner tries the feature.

## Round-1 items: verified

- S1 (case price reused as the each cost, 1,152.00 posted instead of 48.00): FIXED. `packages/postgres-provider/src/quantity-mutation.ts` 327-333 nulls the entered price on a clear only when the write carries none, and 382-398 never falls back to the prior price after a clear. Face 1 (clear, no price) now stores quantity 48 EA, price null, cost null, and posting refuses the empty cost: checked this round, `document-stock-cost-inputs.ts` 259-271 builds the receipt prices with `required(line.unitCost)`, where `required` (line 42) refuses a null instead of coalescing it, and `freezeReceiptCosts` refuses a non-string cost (`document-stock-cost.ts` 176-183). That is the priced, enrolled-books path; it is now the only guard, since the release check accepts a nullable cost column for converted lines. Face 2 (clear with a typed price) keeps the price and converts at 1/1. `quantityOutputs` includes the stock cost, so a clear that also nulls the stock quantity leaves no stale cost. Both faces are tested against PostgreSQL (`test/postgres/entered-units-receipt.test.ts`).
- S2 (value check only as fine as the price field): FIXED for the stated scenario. `exact-unit-quantity.ts` 132 compares at `max(enteredScale, min(stockCostScale, 4))`: a 0-place price of 10 over a three-pack at a 2-place cost now refuses (9.99 vs 10.00). See announce item 1 for the side this did not address.
- L1 (new unit kept the old price): FIXED, `quantity-mutation.ts` 337-349 refuses `UNIT_ENTRY_GROUP_INVALID` when the entered unit differs from the prior entered unit (or, for a direct line, the prior stock unit) and no price comes in the same write. Traced: direct EA line re-entered as CS refuses; cleared-then-repriced line re-entered in EA is allowed, correctly.
- L2: not changed, reason given (a rule on the stock quantity is refused by the entry's own check; posting refuses zero/negative). Accepted; it is loud.
- L3: comments added on both sides. L4: `stockConsumer` is `receive` only, with a unit case. L5: reuse now checks field kinds, the case-insensitive key and the create-only code, with a unit case.
- "Form, not JSON-only, and issue/shipment lines too": done for quantities (priced receipts drafted by the form refuse most real prices, see announce item 1), through `declareLineStock.enteredUnits` (the host line stores the converted quantity and the item's base unit; the existing slip copies it and still refuses a unit that is not the item's, `line-stock-draft.ts` 460) and a "Lines can be entered in any unit" checkbox that drafts through the normal preview/approval path. No Customize bypass found.

## Silent defects

None of medium or higher. Low ones:

- LOW-1. `quantity-mutation.ts` 308-333: a "clear" write (`enteredQuantity: null, enteredUnit: null, stockQuantity: X`) on a line that was ALREADY direct (never converted, price typed per stock unit) and that carries no price erases the price and the stock cost. Scenario: line is 48 EA at 1.00 typed directly; an API or import client sends `{enteredQuantity: null, enteredUnit: null, stockQuantity: "50"}`; the row becomes 50 EA, price null, cost null. Nothing wrong posts (posting refuses an empty cost), but the typed price is gone without a message. Fix: erase the price on clear only when the prior line was converted (`ctx.prior?.[b.enteredCodeId] != null`); otherwise keep and reuse it at 1/1. Add a PostgreSQL case.
- LOW-2. `quantity-mutation.ts` 382-398: changing the ITEM on a priced line while keeping the same unit code (direct line: `{item: B, stockQuantity: 5}`; paired line: same "CS") keeps the old price, now per the new item's unit. It is visible on the line beside the item, and ordinary ERPs do the same, but it is the L1 pattern with the item moving instead of the unit. Cheap fix: require the price in the same write when the owner link is supplied and differs. Otherwise state it in the approval sentence.
- LOW-3. `exact-unit-quantity.ts` 132-141 vs posting: `kept` and `owed` are both rounded half-even at 4 or more places, while posting rounds quantity x cost to the currency's minor unit on its own. On an exact half-cent line value (1.5 x 6.67 = 10.005) the two could land on different cents. Not verified: the posting side's rounding was not traced (`docs/architecture/posting-kernel-guarantees.md` says only "one rounding per document and currency"). At most one minor unit, only on exact ties; note it, no change required.

## Announce-themselves issues

1. THE FORM-DRAFTED RECEIPT REFUSES MOST REAL CASE PRICES. `packages/customization/src/linked-document-draft.ts` 494-503 drafts "Entered unit cost" with `lineFormats.exactDecimal`, which is precision 38 scale 18 (line 97), the same as "Unit cost". `exactUnitCost` then compares at p = max(18, min(18, 4)) = 18 places, where a non-terminating cost can never keep the value: one case of 12 at 10.00 gives 0.833333333333333333, 12 x that is 9.999999999999999996, not 10, so `UNIT_COST_NOT_EXACT`. The same happens for a three-pack at 10.00, a case of 24 at 10.00, and so on; only prices that divide evenly (24.00 per 24) save. The record's sentence "so a non-terminating price per case still converts" is true only for the hand-built test fixture, whose entered price has 4 places (`test/helpers/entered-units-fixture.ts` 114-115); the form path is compiled in a unit test but never run with a price. Fix: draft "Entered unit cost" at a currency scale (4 places, e.g. precision 24 scale 4) in `draftLinkedDocument` and match it in `matchesLinkedDocument`; keep the 18-place stock cost. Add a PostgreSQL case built from `pricedReceiptFixture(undefined, { enteredUnits: true })` (the form's own draft, not `enteredUnitsReceipt`) proving 1 CS of 12 at 10.00 stores 12 EA at 0.833333333333333333 and that a 2-place stock cost still refuses. Also correct the comment block above `exactUnitCost` and the record.
2. With a stock cost of 2, 3 or 4 places, every non-terminating price is refused whatever the entered scale (p equals the cost scale, so the product is compared exactly). Correct, loud, and worth one sentence in the approval text so an owner who shortens "Unit cost" knows why receipts refuse.
3. Reader rung 127 (`QUANTITY_PRICE_OPERATION_READER`) still collides with UNIVERSAL-CALCULATIONS-1; renumber at integration. Only priced entries raise the floor; unpriced entered units on taking lines ride the existing quantity-entry rung, which is right.
4. Shared lists (`package.json` test list, `repository-hygiene.test.ts`, `reachability-producers.ts`, `reader-rungs.ts`, `document-posting-engines.ts`) will conflict; regenerate with `scripts/regen-shared.mjs`, and keep the `package.json` list in producer order.
5. The shipment PostgreSQL case stops at the host line (2 CS stored as 48 EA); no slip is drafted or posted, so "which is what its slip takes" in the test title is not proven end to end. The record admits this and lists ENTERED-UNITS-POST-E2E. The priced receipt is likewise not posted; no test shows a movement of 48 EA valued 48.00.
6. `line-stock-draft.ts` 460 (existing) lets a host line with a NULL unit through. With entered units the server always writes the unit beside the quantity, so it is not reachable through create/update today; if a later packet adds another writer of the stock quantity (import, line fill), make the check refuse NULL when the lines declare entered units.
7. `matchesLinkedDocument` strips a fixed 3 or 5 trailing fields when entered units are on; the form does not offer entered units together with "Limit per slip" or progress, so it holds today, but a hand-edited change set combining them will not replay on the form (loud).
8. `check-records.sh` still not run (shallow clone); the browser run of the checkbox is not verified.

## Controls

All nine in `test/evidence/INVENTORY-FOR-CUSTOM-APPS-1.expected-red.json` were read against the source text; every `original` string matches the file exactly.
- `cleared-line-rereads-case-price`: genuine (restores the prior-price fallback; the cleared row then holds cost 24).
- `typed-price-discarded-on-clear`: genuine.
- `new-unit-rereads-old-price`: genuine mutation, but it removes a refusal and its kill is an `assert.rejects`. Node reports "Missing expected rejection: a price per case was reread as a price per each", and the runner matches `expected` as a regular expression anywhere in the failure text (`test/helpers/expected-red.mjs` 429, 707), so the declared text matches. Fine.
- `coarse-entered-price-loses-cent`: genuine (restores p = entered scale; the 0-place case then returns 3.33).
- `posting-reads-entered-figure`: genuine (the unit case names each entered field under `options.extra`, which only the `every` line catches).
- Round-1 controls (`entered-quantity-posts-unconverted`, `case-price-posts-as-stock-cost`, `rounded-stock-cost-loses-value`, `older-runtime-admits-price-basis`) and BUILDER-RECEIVE-1 `builder-inflow-unit`: unchanged in effect, still genuine.
- Missing: no control for L4 (`b.effect === 'receive'`), only a unit case; no control or test for announce item 1 (the form's own scales); none for LOW-1.
- No existing test, control or limit was weakened in the fix range (test changes are additions; the postgres suite estimate went 150 s to 300 s).

## Generic?

Yes. Any owner-built receipt (`declareLifecycle.receiveStock.enteredUnits`) and any owner-built record whose lines take stock (`declareLineStock.enteredUnits`), from the Builder form and from the AI drafter through the same members; no new change kind, posting kernel untouched. Still assumes the namespace's `entity.item` / `field.item_base_unit`.

## Rulings the packet made for the owner

- Dropped the declaration-time "entered price scale >= stock cost scale" rule in favour of comparing at up to 4 places: reasonable, but the reason given (18-place stock cost) is the same fact that causes announce item 1 on the entered side.
- L2 left as is (zero/negative caught at posting, not at save): acceptable.
- Lot/serial not built here (STOCK-DIMENSIONS-1), per the fix brief.

## Framing

The template's question did not steer the verdict. It did set the bar: item 1 is not "silent", so the verdict is ACCEPT by the template's rule, although it is the finding most likely to matter to the owner.
