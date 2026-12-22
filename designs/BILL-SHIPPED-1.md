# BILL-SHIPPED-1 — Bill what a slip took, take a chosen quantity, see what is owed, put back a part, credit a part

Design only. Read on 2026-12-21: `origin/main` `817c849c7`, `packet/BATCH-251L` `cacd284d7`, `packet/OWNER-DISTRIBUTION-1` `6eb7d0592`, and the changed files of the other seven packets. Line numbers are on BATCH-251L. `P/` = `packages/postgres-provider/src/`, `C/` = `packages/canonical-model/src/`, `Z/` = `packages/customization/src/`, `M/` = `db/migrations/`. Nothing was run.
Words: *order* = any owner-built record whose lines take stock; *slip* = its stock issue; *bill* = any receivable with lines. No code may use these as business words.

## 1. What exists today (each gap re-checked: all five are still there)

| Gap | Evidence |
| --- | --- |
| 1. Bill what was shipped | "Bill lines" reads one stored amount per order line (`P/docgen-bill.ts:537`); the only line source is `kind: 'relation'` (`Z/document-generation-draft.ts:781`). The order form always adds that button (`Z/linked-document-draft.ts:834`). Slips are never read. |
| 2. Quantity on Take | The input is `{recordId}` and nothing else (`P/line-stock-draft.ts:774`). The slip takes the whole remainder, or the limit typed on the order line (`:468`). |
| 3. Owed per line | `lineStockPosition` (`C/line-stock.ts:1548`) already works it out, but only the Take step and the stock hold call it. No page does. |
| 4. Return part of a slip | Put back names a slip and has no lines (`P/line-stock-draft.ts:643`). The database allows one return per original posting (`M/0100:3`), one per movement (`M/0104:63`), and requires the exact opposite quantity (`M/0101:147-159`). |
| 5. Credit part of a bill | A generated bill must be the debit side (`C/document-generation.ts:1053`). A credit with lines is allowed by the open-item core, but no button drafts one and nothing caps it. |

**Already there, and reused:**
- `platform.open_item_supplied_lines` (`M/0082`, `M/0159`): one row per bill line that a button drafted. A unique index allows one live row (draft or issued) per source key (`M/0159:27`). Void releases it (`M/0082:131`). Rows cannot be changed or deleted.
- The issue check (`P/open-item-capability-executor.ts:2167`): a drafted line edited by hand, or whose source changed, cannot be issued.
- `platform.inventory_movement_facts` (`M/0099:22`): unchangeable, one row per posted movement, with the slip line and signed quantity. A return carries the *same slip line* with the opposite sign, so their sum is what is still out.
- `billableCents` (`C/document-generation.ts:1658`): quantity times price, rounded once, half to even.

**A second way to bill twice, not in the gap list.** Ship 7, bill 7, take 7 back, ship 7 again on a new slip, bill again. "Once per slip" allows it, and the customer owes for 14 after keeping 7. The rule must therefore also look at the order line.

## 2. Options

**A. A unique key per slip line only.** The button writes today's once-only row with a key built from the slip line. Cost: small, no migration.
Goes wrong: the ship-again case above; a slip put back while its bill is a draft can still be issued; an order already billed in full by "Bill lines" can be billed again by slip, because the two keys differ.

**B. The progress engine** (`M/0149`: billable = delivered less returned, per order line). It has the right arithmetic and locks. Cost: large.
It counts only a record that moves draft → counted and *back* by an ordinary move (`C/progress.ts`, `bindProgress`). A slip ends in a final state only stock posting may write, and a bill is moved only by the open-item core. Both rules would have to be loosened in money and stock code.
Goes wrong: slips posted before the change have no progress rows, so older orders look unshipped.

**C. The supplied-lines table learns quantities (chosen).** Each row also names the slip line, the order line, the quantity and the cents. The database compares that with the stock movements when the row is written, and the slip line's own quantity again when the bill is issued. Cost: one Critical migration that replaces three functions, plus a second kind of line source for the existing button.
Goes wrong: a bill typed by hand names no slip, so no database rule can recognise it (true of every option). The page has to show what buttons billed, and the journey stops typing bills.

## 3. Decision

**C, in this order: (1) bill what was taken, (2) quantity on Take, (3) owed per line, (4) credit part of a bill, (5) put back part of a slip.** Slice 1 stops wrong bills. Slice 2 removes the need to guess a limit, and gives a clicked detour for gap 4: put the whole slip back, then take again only what the customer keeps. Slice 5 is last because it changes the posting kernel and stock value, and the detour covers it meanwhile.

**The shared block: a quantity claim on a supplied line.** Four numbers per order line, each with one source:
- *out* = the sum of stock movements of its slip lines (taken less put back);
- *billed* = live claims (draft and issued); *credited* = live credit claims (slice 4);
- *owed* = ordered less out, from `lineStockPosition`.

**How double billing is refused in the database** (all inside the functions that write the rows, for every caller):
1. **Once per slip line.** A unique index on the slip line itself, not on a key text that code builds, over all live rows and all bill types.
2. **Never more than is out.** At draft and at issue: claim quantity ≤ what that slip line still has out. A slip put back while its bill is a draft makes the issue refuse; the next press removes the line.
3. **Never on top of goods that came back.** At draft: refused while another live claim on the *same order line* exceeds what its own slip line has out, less credits. This closes the ship-again case. The way on is to void or credit the first bill. It is not repeated at issue: a line drafted before the other goods came back is for different goods and is rightly owed.
4. **Never both ways.** An order line with a live whole-line row refuses a slip claim, and the reverse. Old rows already name the order line in `sources`, so orders billed before the change are covered without touching them.
5. **One at a time.** Rules 1-4 run under a transaction lock per order line, taken in sorted order. A return needs no lock: whichever commits first, the result is either a refused issue or a bill that is owed a credit, and both are correct.

**"Released by a return" means:** nothing billed yet → that quantity is never billed; on a draft → the draft cannot be issued until pressed again; on an issued bill → the claim stays and a credit or void is due. A return never changes an issued bill, and is never blocked by one.

Smaller decisions:
- **The button sits on the order**, not the slip: customer, currency, price and steps are there. One bill line per slip line. It joins the order's open draft if there is one, so pressing after each shipment gives one bill per shipment.
- **It widens the existing change** (`declareDocumentGeneration`, `bill`) with a second line source, `taken`. The AI drafter gets it through the same choice list as a person.
- **The price is the order line's at the press.** If the line changes before issue, the bill refuses (existing check). Each bill line is rounded on its own, so many part bills can differ from the order total by up to half a cent per line. If the order's typed total differs from quantity times price, the press says so by line and does not block: the bill is still a draft.
- **Lines entered in another unit** (`enteredUnits`): slice 1 refuses, unless the price is known to be per stock unit. Multiplying a price per box by pieces would be a silent wrong amount.
- **A credit posts to the income account of the line it credits.** No new ledger role.

**OWNER**
- **O1, tax on a credit.** (a) Same tax code and tax date as the bill line it credits; (b) the credit's own date. *Recommend (a)*: the engine already demands a tax date on a taxed credit for this reason (`C/document-tax.ts:228`). Until answered, slice 4 credits untaxed bills only.
- **O2, who may credit.** (a) A new permission given to nobody until the business owner chooses; (b) copied from those who may create bills, as "Bill lines" does. *Recommend (a)*: a credit gives money away.
- Tax on part bills needs no ruling: each uses the tax code and document date rules of today's bills. Currency: always the order's or the bill's own, never converted.

## 4. BUILD BRIEF

**Base:** the batch that joins BATCH-251L with OWNER-DISTRIBUTION-1 (its journey is extended here). `linked-document-draft.ts` is also changed by OWNER-REPAIR-1, UNIT-STOCK-2 and RENTAL-FORMS-1: wait for that join, or keep slice 1's edit there to the one call named below. Migration and reader-rung numbers are provisional (two branches already use 0222) and renumbered at merge.

### Slice 1 — BILL-TAKEN-1 (first; Critical: migration, money)
*Migration `NNNN_supplied_quantity_claims.sql`:*
- `open_item_supplied_lines` gains `quantity_line_id uuid`, `origin_line_id uuid`, `quantity numeric(38,18)`, `amount_minor bigint`. CHECK: all four or none; quantity > 0; `consume_once` true. `amount_minor` is for slice 4's cap.
- Unique index on (tenant, environment, company, `quantity_line_id`) where not released. Index on (…, `origin_line_id`). Index on `inventory_movement_facts` (tenant, environment, company, `source_line_id`); none leads with it today.
- `north_star_internal.stock_line_out(company, lines uuid[])`: minus the sum of `quantity_delta` per slip line, for the trusted tenant and environment and the given company. SECURITY DEFINER, because the facts table is closed to the runtime.
- Replace `open_item_supplied_forward` (freeze the new columns), `platform.open_item_supply_lines` (rules 1-5) and `platform.open_item_mark_supplied` (rules 2 and 5 at issue; void unchanged). Start from the bodies in 0159, 0159 and 0082. New refusals: `openItem.supplyOverTaken`, `openItem.supplyReturnedUnsettled`, `openItem.supplyBilledOtherWay`.
- Grants: EXECUTE on `stock_line_out` to `north_star_runtime` only. No table grant; nothing to any person.

*Code:*
- `C/document-generation-schema.ts`: `lines` becomes a union; add `{kind:'taken', takeOperationId, relationId, priceFieldId, totalFieldId?, describeFieldId?, role?, taxCode?, copy?}`. `describeFieldId` is a text field of the bill line that receives quantity, unit and slip name.
- `C/document-generation.ts`: `billProblem` resolves the pinned Take operation's `lineStock` binding, whose record and line table must be this source. Price: a stored number of the line in the bill's currency. Refuse a second billing way on the same line table. New surface reader rung. `billDeclarationDigest` covers the new source.
- `P/docgen-taken.ts` (new): read the order's Taken slips and lines, call `stock_line_out`, build drafts with `billableCents`. `P/docgen-bill.ts` `executeBill` calls it for `taken` and keeps one review, withdraw, write and receipt path. The review also withdraws a draft whose quantity is no longer what is out. `sources` = order line and slip line at the revisions read; earned day = the business day the slip was taken.
- `P/open-item-capability-executor.ts`: `recordSuppliedLines` passes the four values.
- `Z/document-generation.ts`, `Z/apply/document-generation.ts`, `Z/document-generation-draft.ts` (`lineBillingTargets`, `lineBillingMember`), `Z/render.ts`, `Z/ai-draft-kinds.ts`: the choice "what was taken × price". `Z/linked-document-draft.ts:834`: an order that takes stock gets "Bill what was taken" instead of "Bill lines".
- `packages/runtime/src/refusal-sentences.ts`: plain sentences for the three refusals.

*Permission:* none new in kind. The button's own permission copies the bill type's create grant (today's rule, `Z/apply/document-generation.ts`). The press also requires the person's read on the slip type; without it, it refuses and does not say whether slips exist.

*What a person reads:* "Nothing new to bill on Order 1." · "7 of Seal kit on CB-000001 came back. Void or credit that bill before billing more of this line." · "Order 1 is already billed in full on CB-000001."

### Slice 2 — TAKE-QUANTITY-1 (no migration)
- `P/line-stock-draft.ts`: `sourceIdOf` and `draftTake` accept an optional `quantities: [{lineId, quantity}]`. Lines not named are left out; none given = today's behaviour. Under the existing record lock, refuse a quantity ≤ 0, one above what is owed, one above the per-slip limit if the line has one, an unknown or repeated line, or more decimals than the slip holds. Never shorten silently. Put back refuses the new key. The input digest already covers it on a retry.
- The Take page in the staff ERP: one box per line, prefilled with today's quantity. New file `apps/web/src/take-quantities.ts`, mounted from `surface-runtime.ts` and `component-registry.ts`.
- `Z/linked-document-draft.ts`: the per-slip limit becomes optional in the order form. No rung, no republish: existing designs get the boxes too. An older server refuses the unknown key, loudly.

### Slice 3 — LINE-OWED-1 (no migration)
- `P/line-stock-position-read.ts` (new): `lineStockPosition` for one record, read through the signed-in person's own queries as `P/staff-charge-sources.ts` does. If any needed read is refused, or a page of slips is incomplete, show "Not shown to you" and never 0.
- Record page table: Ordered, Taken, Put back, Still owed, and Billed (only for a person who may read that bill type; from `open_item_supplied_by_key_prefix`). New file `apps/web/src/line-position.ts`; mount in `surface-runtime.ts`, `component-registry.ts`, `apps/api/src/pilot-composition-root.ts`.
- "Billed" is labelled "Billed by button": a bill typed by hand is not in it.

### Slice 4 — CREDIT-PART-1 (after slice 1; after O1 and O2; Critical: migration, money)
- A `credit` target beside `bill` in the same declaration: pressed on an issued bill, it drafts a receivable credit with lines. Prefilled with billed less still out, at the billed price; the person may lower it, or credit an amount with no quantity.
- Migration: `credits_line_id` on the same table. Under the same locks, live credits of a bill line never exceed its quantity or its `amount_minor`. A credit frees rule 3, never rule 1: that slip line stays billed once. Voiding a bill with a live credit refuses (as `recognition.creditStands` does, `M/0198`). Voiding a credit refuses once a later bill of the same order line relied on it.
- Only lines drafted by slice 1's button; a hand-typed bill is still corrected by Void. Using the credit is unchanged: apply it to a bill, or refund it.
- Files: slice 1's `document-generation*` files, `P/docgen-credit.ts` (new), a "Customer credit" choice in `Z/linked-document-draft.ts` (`side === 'credit'` with lines). It shares files with slice 1, so it follows it.

### Slice 5 — RETURN-PART-1 (after slice 2; Critical: posting kernel and stock value; its own design read first)
- A new return version with lines, so new designs mint a return line table; published designs keep whole returns. The next free `documentStock/vN` (v4-v6 are taken).
- Database: replace "one return per posting" and "one per movement" with: under a lock on the original movement, the sum of returns ≤ the original quantity. Keep both old rules for old versions.
- Cost: this return's cents = round(original cents × returned so far ÷ original quantity) less cents already returned. The last part therefore takes the exact rest.
- Files: `C/document-posting-schema.ts`, `C/document-posting.ts`, `P/document-stock.ts`, `P/document-stock-cost.ts` (`mirror`), `P/inventory-posting-service.ts`, `P/line-stock-draft.ts` (`draftPutBack`), `P/line-stock-hold.ts`, `C/line-stock.ts` (slip lines carry a returned quantity, not a yes/no), the bodies last set in 0165-0169 and 0221, and the kernel note. Slice 1 needs no change: it already sums movements.

### Rules every slice keeps
Movements and supplied rows are never edited or deleted. No bill is issued without a person. Nothing is posted by a page read. The one-slip-waiting rule, the stock hold and approvals on moves stay as they are. No existing test or limit is loosened.

### Expected-red controls (each removes one thing; the named result must go red)
| Control | Removes | Must go red |
| --- | --- | --- |
| `taken-once-per-slip-line` | the unique index | two concurrent presses, or two bill types, give two live rows for one slip line |
| `taken-not-more-than-out` | rule 2 at issue | draft 7, put 7 back, issue succeeds |
| `taken-returned-then-shipped-again` | rule 3 | the second bill of 35.00 is drafted with the first still standing |
| `taken-billed-other-way` | rule 4 | an order billed 50.00 whole is billed 35.00 again by slip |
| `taken-claims-serialized` | rule 5's lock | a whole-line press and a slip press at once both commit |
| `taken-quantity-not-ordered` | taken quantity (uses ordered) | the bill reads 50.00 instead of 35.00 |
| `taken-other-company` | the company filter in `stock_line_out` | another company's movement changes the result |
| `take-over-owed` (slice 2) | the owed check | 8 taken of 7 owed |
| `owed-hidden-not-zero` (slice 3) | the withheld branch | a person without slip access reads "0 taken" |
| `credit-over-billed` (slice 4) | the credit cap | two credits of 4 on a line of 7 |
| `return-part-last-cent` (slice 5) | the cumulative cost | 3 parts of 10.00 come back as 9.99 |
The first five need a PostgreSQL test that calls the functions directly, so the page's own checks cannot hide a missing database rule. Add one test that races two issues sharing two order lines in opposite order and ends without a deadlock.

### The clicked journey (extend `test/helpers/owner-clicks-distribution.ts` and its test)
Blank company, order of 10 at CAD 5.
1. Slices 1-3: Take, type 7, confirm. The page reads ordered 10, taken 7, owed 3. Press "Bill what was taken": draft 35.00, issue. Press again: "Nothing new to bill". Take 3, bill 15.00.
2. Put the first slip back: the page reads owed 7, billed 10. Take 7 again and press Bill: refused, naming the first bill. Void that bill, press again: 35.00. The trial balance shows receivable and revenue of 50.00, never 85.00.
3. Slice 4: put back 7, credit 35.00, apply or refund it. Slice 5: put back 2 of 7; the credit is prefilled with 10.00.
Remove `clickShipmentBill` (the typed bill) from the journey. Slice 1 alone runs step 1 with the existing per-slip limit.

### What can run at the same time
- **Lane A:** slice 1, then slice 4. **Lane B:** slice 2, then slice 3 (they share the two web files). **Slice 5** starts after lane B, because it shares `line-stock-draft.ts`.
- A and B meet only in `linked-document-draft.ts`: lane A owns it, so slice 2's optional limit there is handed to lane A. The journey files belong to whichever lane lands second.

## 5. Not settled by reading
1. **An existing design with "Bill lines".** Rule 4 protects its orders, but I found no Customize change that swaps or retires that button. Slice 1 must find or add the smallest one; otherwise only new designs get the new button.
2. **Adding the button on its own.** It changes no storage, and staff review admits a change without storage only for a staff role (`P/customization-service.ts:4606`). Inside a new order design it goes through. On an existing design it depends on APPROVAL-ADMIT-1's ruling.
3. **Lock order.** Reading suggests the per-order-line lock, taken after the bill's own row, cannot deadlock with Issue, Void or a press. Only the race test can prove it.
4. **Stock accounting on a part return.** I did not trace how `M/0165` and `M/0169` would retire part of a posted cost. That is the main risk in slice 5.
5. **Per-unit price with entered units.** `QUANTITY_PRICE` (`C/quantity-entry-schema.ts`) records a price basis for costs. Whether it can state the basis of a selling price was not checked; slice 1 refuses until it is.
