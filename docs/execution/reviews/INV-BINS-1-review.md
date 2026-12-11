VERDICT: FIX

Read of origin/packet/INV-BINS-1 @ 7f088ae09 against origin/packet/TRAIN-3 @ 5ea65f0fd (merge-base = base). Read-only: nothing was run, no suite, no control. Control verdicts below are by reading each mutation against the test's assertion order.

FINDINGS

1. [must fix] "In warehouse" silently understates when one of the item's balances sits at a location the read cannot resolve.
   packages/postgres-provider/src/stock-bin-read-model.ts:80 (locations read with includeArchived:false), :186-189 (`if (at === null || unit === null) continue;`), :244-249.
   A balance whose location is not in the index is skipped, and the other rows of that warehouse still print a figure. Claim 2 says a withheld read states null, never a guess; this states a smaller number.
   Example: CAL-WH 6.75, bin CAL-A1 3.25. Archive CAL-A1 (a leaf location; `location_archive` is a plain archiveRecordEffect and I found no stock guard in packages/ -- only a parent with children is restricted, definition.ts:289; posting to it is then refused, the balance stays). Item page: CAL-WH row shows In warehouse 6.75, not 10; the CAL-A1 row shows no warehouse. Stock by location still shows both. Not run; the archive-with-stock step is inferred from code.
   Fix: read locations with includeArchived:true for containment (an archived bin is still inside its warehouse), and in any case mark the item's totals unknown (null for every row of that item) when any of its balances has an unresolved location, instead of `continue`. Add the archived-bin case to test/postgres/inv-bins.test.ts with an expected-red control on that line.

2. [must fix] "in the page's company" has no test and no control, and the read model no longer refuses an unscoped stock dependency.
   packages/postgres-provider/src/stock-bin-read-model.ts:56-64 and :91-93; test/postgres/inv-bins.test.ts (one company throughout); test/evidence/INV-BINS-1.expected-red.json (5 entries, none on scope).
   The count read model this was copied from refuses any dependency without `legalEntityScope` (inventory-count-read-model.ts, `!query.legalEntityScope`). Here that check was dropped (locations and default bins are tenant-shared) and the company is passed only `if query.legalEntityScope`. Today `posted_stock_balance_list` is scoped in the authored release, so the figure is right; but nothing reds if that pass-through is lost.
   Example: company B holds 5 of the same item at CAL-A1. Delete lines 91-93's scope argument (or let a later packet point `stock` at an unscoped list): company A's page would read In warehouse 15, and no test in this packet notices.
   Fix: require `legalEntityScope` on the `stock` dependency (throw otherwise); add a second company's balance of the same item in the same warehouse to the PostgreSQL test and assert A still reads 10; add a control that reds on that assertion.

3. [should fix] Claim 2/claim 5 statements with no test: withheld reads, and the movement actor.
   packages/postgres-provider/src/stock-bin-read-model.ts:126-133 (`withheld`), :142-165, :196, :205; record "Decisions" line 2.
   No test denies the location, stock or default-bin read, so "withheld states null" is unproven: rethrow at :130 instead of returning null, or drop the `|*` markers at :196/:205, and no test in the packet changes colour. "Movements carry the real actor" is asserted in the record but the test checks only location and delta of the put-away movements.
   Fix: one unit test driving `stockBinReadModel` with a gateway stub that throws SemanticQueryPolicyDeniedError for each dependency in turn (all five outputs null, put-away not offered) plus a control; assert `inventory_movement_actor_id` != 'put-away' in the PostgreSQL test.

4. [should fix or file with a number] Every item-page view reads every live location in the tenant, and the dataset dies past 5,000.
   packages/postgres-provider/src/stock-bin-read-model.ts:142-160 (all locations, 100 per page, sequential), :115-121 (`records.length > 5000` -> throw).
   Bins are locations, so this is the entity the packet makes large. Example: a distributor with 6,000 bin locations: Stock by warehouse and bin throws "Incomplete stock bin read model" on every item (the dataset fails; put-away is unreachable), after ~50 sequential list calls. At 2,000 bins it is 20 round trips per page view. The record files nothing about it; P12 reuses this read (amendment 31 asks for 50 rows under 3 s).
   Fix: resolve only the chains needed -- the locations of the item's balances and its default bins, walking parents by id -- or file it explicitly for P12 with the cap stated in the record.

5. [note] A refused put-away leaves more than the record says.
   packages/domain/src/inventory/item-stock-workspace.ts:520-618 (four steps, not one transaction).
   The test covers a refused Post (draft with a line stays). A refused line create (quantity 0, negative, or 19 decimals) leaves a header draft with no line; each retry leaves another. Each lined draft is a postable transfer in Transfers that nobody decided to keep. Example: three attempts at 100 with 4.25 on hand -> three drafts; stock later received -> anyone posting them moves 300. Decision is recorded; say this consequence in the record, or archive the draft when a later step is refused.

6. [note] The PostgreSQL test cannot tell "warehouse type" from "outermost location".
   test/postgres/inv-bins.test.ts:205-218. CAL-WH and NOR-WH are both outermost, so every stored-data assertion passes if `warehouseTypeId` named the wrong option (the unit test uses the same helper on both sides). I checked the id by hand against the authored release (`option.warehouse` exists); add one warehouse inside a yard with a bin to the PostgreSQL fixture so the real option id is what the test proves.

CHECKED, NO FINDING
- Exactness: quantities are summed as BigInt at 10^-18 (stock-bin-read-model.ts:271-285); no float anywhere; non-decimals are refused. No money in this packet.
- Claim 3: structural diff of app.authored.json against base is additions only (one entity, two fields, four operations, five permissions, five queries, one relation, one storage mapping, three generic surfaces, and on item_detail two datasets and three actions appended); nothing removed, changed or reordered.
- Claim 4: a default bin is used only when it is the single live one for that warehouse and its nearest warehouse is that warehouse; a put-away therefore never leaves the warehouse.
- Controls: all five `original` strings occur exactly once in their files; each mutation reaches its bound assertion message before any other assertion fails (by reading, not run). Names do not collide with other manifests.
- Location parent is locked after create (location workspace), so the loop refusal is defence only; warehouse option id is correct.
- Scope: no migration, no kernel change, no new posting path; put-away uses the four existing operations. Nothing beyond P8/B7 and amendment 25.
- Gates not verifiable here: the 21 unit and 3 architecture failures "identical to base", the reverted floor rises (70 / 106), compile timing.

FOR THE OWNER
The bin screen adds up stock correctly in the normal case, but it can show a warehouse total that is too low without saying so (for example after a bin that still holds stock is archived), and nothing tests that one company never sees another company's stock in that total. Both are small fixes with a test each; it also needs a plan for warehouses with thousands of bins, where this screen would stop loading.
Next step: send findings 1-3 back to the INV-BINS-1 lane, rule finding 4 as fix-now or filed for P12, then re-read only the changed lines.

## Orchestrator ruling (2026-12-11)
FIX: findings 1-6. (1) Blocking: stock at a location missing from the live index (an archived bin still holding stock) is counted under its warehouse or shown as "Unplaced", never dropped; archiving a location that holds stock refuses. (2) Test and control for the company scope; restore the refusal of an unscoped stock dependency. (3) Tests for withheld reads and the real actor. (4) The read is bounded to the item's locations, not every location in the tenant; no throw past 5,000. (5) A refused put-away leaves no draft transfer and no lineless header (one transaction), with a test. (6) Add a warehouse-inside-a-yard case. Reviewer: Fable 5.2.

## Orchestrator ruling on the fix-round STOP (2026-12-11)
Finding 5 was a note. One transaction is not required in this packet. Instead:
(a) A retry reuses the same draft, keyed by the put-away request, so drafts never pile up.
(b) When Post or the line is refused, the task's final step cancels the draft it created, so no lineless header and no postable draft is left behind. This uses the existing transfer cancel path, never a delete.
(c) Tests and controls cover both.
The real fix, an atomic multi-step Task in the composition runtime, is a generic building block that PARTS-FROM-STOCK-S2 also needs; it is filed for the owner's morning list. Status returns to BUILT-pending-fix; a short lane applies (a)-(c).

## Fix-lane result on the ruling (2026-12-11)
STOP, nothing applied. (b) names an existing transfer cancel path; none exists (transaction states are draft, posted, reversed; only `inventory_transaction_archive` hides a draft, and an archived draft still reads `draft`). The Task runner also runs no step after a refused one, so a final cleanup step is not expressible: it needs a new optional step key (schema, compiler, runner, lineage), the generic atomic-Task block already filed. (a) holds in-session today (Retry replays the same keys and ids); a new session mints a new draft. Owner/orchestrator: rule whether to build the cleanup-on-refusal step now, or accept the drafts (with archive as the manual cleanup) and ship.
