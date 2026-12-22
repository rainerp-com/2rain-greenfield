Verdict: REVISE
26e97e289ca3c1bc81753d7de928190b9a6c73e2

Independent review, first round, by reading only. Range: the packet's own commits (e090a0808, 7503faae0, a8789ba46, ff9f34206, cd5bb3c71, 838f4daa1, 3d2c429d6, 8d0eec183, 88ce224ab, 26e97e289) and what its merges changed by hand. Design read: designs/BILL-SHIPPED-1.md.

The database core is sound: I found no way for one slip line to be billed twice, or for more than is out to be issued. What is wrong is what the press leaves out and does not tell the person: three defects, all in the code around the database rules.

## Blocking defects

**1. What the press "says" never reaches the person when it succeeds. The design promises that it does.**
`packages/postgres-provider/src/docgen-bill.ts:955` puts notes and refusals in `outcome.notes`. The Task page reads only `result.trust` and `result.readBack` (`apps/web/src/surface-composition.ts:5037`) and then prints "Bill what was taken: done" (`:5082`). No page in `apps/web` reads this answer's `notes`. Yet the owner approves these words: "It says when Charge is not the ordered quantity times Quote" (`component-registry.ts:2553`) and "The press says when a line's ... is not ..." (`packages/customization/src/render.ts:3311`). Record and design say the same.
- Wrong amount, nobody told: 10 at CAD 5, line total typed 45.00 (an agreed discount). Take 7, press: 35.00. Take 3, press: 15.00. The customer is billed 50.00, not 45.00, and both pages say "done".
- "Done" when nothing was drafted: line X was billed on CB-1 (issued), put back and taken again. Line Y (2 at 1.50) is on an open draft, and its price is then changed to 2.00. The press takes Y off the draft, refuses because of X, drafts nothing (`:815`) and commits. The page says "done", the draft has lost Y, and the reason is only in `notes`.
- The same happens to "... took 3 EA for a line that was since removed ...; it was not billed" (`:652`) whenever another line was drafted.
The page's gap is older than this packet (Bill lines loses its notes too), but this packet is the first to rest a money warning on it and to promise it in the approved text.
Fix: show the committed answer's notes on the Task result, and do not head a press that drafted nothing with a plain "done".
Test: a page test (surface-data-binding, or the clicked journey) with a typed total of 45 that finds the sentence in the page's HTML; one where withdrawals commit and the draft part refuses. `bill-taken.test.ts` reads `capabilityResult.notes` directly, so it cannot see this. Add a control that removes the notes from the page.

**2. An order line that never takes stock is never billed, and the press says there is nothing to bill.**
Only slip lines become candidates (`docgen-bill.ts:645`). A line whose item is Non-stocked (a real choice on the item: `packages/domain/src/catalog/definition.ts:436`) never gets a slip line (`lineStockPosition`: `notFromStock`). With a price per unit the order gets this button INSTEAD of "Bill lines", and the binder refuses to have both (`packages/canonical-model/src/document-generation.ts:1112`), so no button can bill that line.
Scenario: Order 1 has 10 Seal kit at 5 (stocked) and 1 Installation at 120 (non-stocked). Take 10, press: a bill of 50.00. Press again: "Nothing new to bill on Order 1." The 120.00 is never billed and never mentioned. The record's "Left" does not list it either.
Fix, smallest: the press names every live line with an amount that does not come from stock and was not billed ("Installation on Order 1 does not come from stock and is not billed by this button"), in the refusal and on the result page. Say it in the form, the preview and the design sentence, and in "Left". Billing such lines whole by the same press is the better end state, but that is a design choice for the orchestrator.
Test: an order with one stocked and one non-stocked line; the second press must name the second line.

**3. A false instruction that leads to billing twice.**
`docgen-bill.ts:571-574` is the whole-line rule's sentence, now also used for slips. When an order line changed after a part of it was billed, it says: "Seal kit on Order 1 is already on an issued invoice. Void that invoice or add a line by hand." Since `:824` it is also added to "Nothing new to bill".
This is ordinary use: in this slice, editing the line's per-slip limit is the only way to ship a chosen quantity, and it changes the line. Scenario: order 10 at 5, take 7, bill and issue 35.00. The person edits the line (the limit, or 10 to 12). The bill is right and the rest will be billed when it is taken. Press before the next slip: the person is told to void a correct bill or to type a line by hand. If they type the remaining 5 (25.00) and later take 5 and press, the button drafts 25.00 again. A typed line names no slip, so no database rule can stop it; the record itself says so.
Fix: for `taken` rows, say nothing when only the quantity, limit or text of the line changed. If the price changed, say that what was billed stays at the old price and what is taken from now on uses the new one. Never advise a hand-typed line.
Test: bill 7, edit the ordered quantity, press: exactly "Nothing new to bill on Order 1."

## Checked, no defect found
- Twice or never, in the database: the unique index is on the slip line itself, over every button and bill type; a claim may not exceed what is out, at draft and again at issue; whole and by-slip exclude each other in both directions, old rows included through `sources`.
- Two bills at once: each check is its own statement after the lock in a VOLATILE function, so under read committed it sees what the other press committed. Locks are taken in one sorted order after the FOR SHARE reads; I found no opposite order in Issue, Void or Put back. A return takes no lock and either outcome is correct.
- Returns: whole-slip only today, same slip line with the opposite sign, so the sum is right; the slip stays "Taken" and reads 0 out. Goods taken again on the same order line wait for the void.
- Rounding: exact integers, once per bill line, half to even; part bills can differ from the total by half a cent a line, as the design accepts.
- Tax: no new treatment; the existing tax code path and document date. No owner ruling was taken.
- Migration 0224 line by line: `open_item_supplied_forward`, `open_item_supply_lines` and `open_item_mark_supplied` keep every line of their last definitions (0159, 0159 and 0082; a search of every migration finds no later one) and only add. No later migration granted the dropped reader to another role. SECURITY DEFINER and search_path are kept, CREATE OR REPLACE keeps their grants, and the dropped reader gets its one EXECUTE back. New: EXECUTE on `stock_line_out` to `north_star_runtime`, as the design names; the lock helper is granted to nobody.
- Slip read is asked before anything is read, and the answer is the same with and without slips. The drafter picks from the same listed choices as a person. No industry word in runtime code.

## Non-blocking notes
- Goods put back after issue: the press knows it (`cameBack`, `:520`) but says only "Nothing new to bill" until something is taken again. Name the bill that charges for returned goods on every press; the customer otherwise keeps owing with nobody told.
- The "came back" rule is per order line. Remove the line after the return, add a new one for the same item, take 7 again: 35.00 is billed with the first 35.00 still standing and no warning. Not blocking because the design chose the order line as the scope and accepts that a bill of returned goods stands until voided; the sentence above would cover it, so please add it now.
- A draft on another bill type keeps its claim (`:558`) and the press says "Nothing new to bill" without naming that draft.
- `openItem.supplyDuplicate` (two bill types pressed at once) has no plain sentence; it refuses, loudly.
- `collect` refuses a billed record type but not its slip type; an owner who adds a customer link, quantity and price to the slip type could collect it too. Refuse it in `collectProblem`.
- "Void that bill" is also said when the bill is a draft, which cannot be voided.

## Controls
All eight remove the protection they name; each `original` occurs once in its file. I also counted all 352 entries, old and new, that mutate a file this packet changed: each still occurs once. `order-bill-rebind` keeps its mutation (the variable was only renamed); `order-bill-amount` and `docgen2-amount-unchecked` still hit the whole-line path. The two older tests that changed only gained a type check. Nothing guards defects 1 to 3.

## Join notes (against BATCH-252 0cf8313d3; its newer tip 5e085eb5f was checked for migration numbers and the 0225 text only)
- **Stock cost function: BATCH-252's text must win.** `0223_inventory_value_costs.sql` here is byte for byte OWNER-DISTRIBUTION-1's old 0219. `0225_inventory_value_costs.sql` on BATCH-252 is the same function plus the custody branch (`transferOut`/`transferIn` with `reviewed ? 'custody'`). Git reports a rename/rename conflict: keep 0225, delete this branch's 0223. With the old text, one booked unit transfer counts as damaged evidence and the whole Inventory value page is withheld. If both files stay, the second CREATE FUNCTION fails at install.
- `0224_supplied_quantity_claims.sql` clashes with `0224_unit_stock_books.sql`, and BATCH-252 also uses 0226: next free is 0227. Repoint the six controls that name the file, the record, and regenerate the schema snapshot. No BATCH-252 migration redefines this packet's functions.
- `test/evidence/OWNER-DISTRIBUTION-1.expected-red.json` must point at 0225, not 0223.
- Shards 189, 190 and 191 are all taken on BATCH-252 (up to 195); TAKE-QUANTITY-1 also uses 190.
- Surface reader rung 120 looks free on BATCH-252 (searched by constant name; its highest is 119).
- Text conflicts from an in-memory merge: ci.yml, package.json, run-matrix.sh, app-server.ts, component-registry.ts, linked-document-draft.ts, expected-red-live-target.test.ts, reachability-producers.ts, the OWNER-DISTRIBUTION-1 record and evidence. `linked-document-draft.ts` needs a hand read: the price per unit must survive in the draft and in `matchesLinkedDocument`.

## Not verified
Nothing was run: no test, control, migration or page. Defect 1 is read from the Task handler and a search of `apps/web`; defects 2 and 3 from the executor. That an Open order's line can be edited is read from the line-stock guard, which refuses only while a slip waits. The lane's gate counts are its own. OWNER-DISTRIBUTION-1, BATCH-251L and TAKE-QUANTITY-1 were not reviewed here.
