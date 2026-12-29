Verdict: ACCEPT
660db66ebc37df6201562893cb2efb00dce4a8d2

Read with git only. `P` = packages/postgres-provider/src, `C` = packages/canonical-model/src, `I` = P/module-runtime-interpreter.ts.

## Blocking
None that needs a new drawing. The shape (parts are ordinary stock lines, written in the priced line's own transaction) is right. Points 1 to 6 below each lead to wrong stock if left out: they are conditions of this ACCEPT, and the code read checks them first.

## Take along
**Must be in, or stock goes wrong**
1. **Every door writes the parts; the refusal is only the net.** The seam exists: `settleHeldLines` (I 16308), called by the ordinary save (16640), "Fill lines" (3111) and the lines a header edit works out again (12909, 13079). It is NOT called by `insertCreatedLines` (I 5271-5383): record templates and Raise. An order raised from a quote would get no parts at all. Call one function at all these places, at that one too. Import and workflow go through the ordinary save.
2. **Not only Take must ask.** A move that holds stock reads the stock lines (`applyLineStockHold`, P/line-stock-hold.ts 1655-1775). With the parts missing it holds nothing and succeeds, and another order sells the goods. Ask the same question there. The sentence must name a way out that works: saving the line again without a change has to write missing parts, and at a stage where lines are closed it must name the move back.
3. **Open the list as the made plan does.** `explodeStructure` returns a sub-list row AND its parts, opens a list that is not "built inside", and never follows an item to the list that makes it (P/structure-read.ts, `walk` 253, 454). Used as it is, a part counts twice, or a not-stocked "Wheel set" named by its item moves nothing, in silence. `partsOfList` and `listOf` (C/made-plan.ts 227, 323) already have the rule: leaves only, a shelf list is the item it makes, added up by item, exact fractions, one default. Share that; add at EVERY level "not kept in stock and a list makes it: open it", with the loop and 8-level check over items too.
4. **`each` and rounding.** A list makes 3 from 1 sheet. `each` at 2 places is 0.33, and 30 sets take 9.90, not 10. Rounded up from nine places it would be 10.01. Rule: `each` has at least 4 more places than the stock quantity (refuse the design otherwise); the quantity is `each` x sets, rounded to nearest once; a result the quantity cannot hold (2.5 in a whole number) is refused by name. One function for the write and for the check.
5. **Turning it on where orders already stand.** "Lines saved before get parts at their next save" doubles goods: an order whose parts were filled by hand (as in the PROVE-1 test) and taken gets them again at a price change. An older line gets parts only when its quantity changes or a person asks, and never beside stock lines of that record that name no priced line: then say so and let the person choose. Take must not stop such orders for good.
6. **A line added by hand joins a set by itself.** With `costFor` on the priced line, `line_cost_only` (migration 0334, called in P/line-cost-for.ts 66-105) fills the link of any new stock line when the order has ONE priced line. A loose bolt becomes a part of the set, with no `each`. Do not fill it for the link named in `of`.

**Locks and rights**
7. **"No new order of locks" does not hold.** The rule is: existing line row, company, header, new lines; no writer holds the header and waits for an existing line (I 13090-13100). Here the priced line's save holds the header and then changes existing parts, while a person editing a part holds that part and waits for the header: a deadlock. If only the parts table has totals, two saves each hold the header FOR SHARE and both ask for more: another. Cure: the priced line, then its parts in id order, then the header once in the strongest lock needed; or NOWAIT with today's "being changed by someone else" (`heldLines`, I 10208). A hand edit of a part takes its priced line first. No wrong stock, but errors.
8. **Rights by what is done**: adding, changing and removing a part each ask their own right on the stock lines, only for parts that really change. A new price alone touches no part and works while a slip waits. A refusal may not name a sub-list to somebody who may not read lists. Say on the card: whoever reads the stock lines reads what is in the set.

**What a person changes**
9. "Names another thing" on a saved line does not exist today: a link of a saved line is never set (packages/compiler/src/conformance.ts 2622-2650). Drop it (remove the line, add another), or give it its own confirmed action as `itemLater.setBy` has. "Take the new version" is then also remove and add.
10. By hand: another item keeps `each`; another quantity writes `each` (12 for 5 sets is 2.4) or is refused with "say how many for one set"; a part removed stays removed. "Fits" means: at least one part, each has `each`, quantity = `each` x sets. Not: equal to the list.
11. Quantity 0 keeps the parts at 0. Removing them loses "held as it was" and the hand changes when 5 comes back. Empty or below zero: refuse in words. Restore brings back only the parts that went with the line in that press.
12. Lowering is right as it is, by `linePartsOutRefusal` (P/line-stock-out.ts): 5 sets out, 1 wheel back, 5 to 4 is refused (9 wheels and 5 frames out, 8 and 4 asked) until 1 more wheel and 1 frame are back. The sentence must name the SET line and the part.

**Seen twice, or not at all**
13. **Buying counts twice** when "lines count as demand" stands on the priced table and on the parts table: the duplicate check is per line table (packages/customization/src/apply/item-flow.ts 248). Bolt 10 becomes 20 wanted. Refuse it on the table named in `sets.lines`.
14. **Strongest reason against the shape**: an order whose PRICED lines take stock today cannot turn `sets` on, although the order of this packet says "any type with stock on its lines". Every ordinary good would move to the parts table too, and "bill what was taken" (`takenProblem`, C/document-generation.ts 2459) and the credit for what came back work only on lines that hold both price and stock. A second stock table beside it cannot hold (`secondHold`, apply/line-stock.ts 356). Not a reason to redraw, because `lines` may later name the stock lines' own table. Keep the key open for that, say the limit in the refusal and on the card, and report it as still open.
15. `sets` needs every REQUIRED field of the stock lines to be one the platform fills (line number, item, quantity, unit = the item's own unit). Else refuse the design: also with a limit per slip, a place on the line or "enter another unit".
16. An existing "Move lines" button is then refused until the parts go along (C/line-move.ts, `left`): good, name it on the card. A move of the parts table alone must be refused too.
17. `costFor` holds one link: a job that counts by section cannot count by set as well. Say so. Its check wants a plain link (`link(part, ...)`, C/line-stock.ts 2049-2068), so the line's parent must be allowed there and in `waysToCount`; the database functions read links by id and look fit as they are.
18. Take-off is not there today: a repeated `declareLineStock` that says less is refused as a duplicate. Build and test it. The parts written are told in the history of the priced line's save.

**What the design says about today's code**: 15 readers and about 29 files: right in size (14 calls in 9 provider files, more in the model and the pages; 25 files name `hostLine`). "The slip line's item is the line's item": right. Take FOR UPDATE, line writes FOR SHARE: right for the stock lines; the priced table has no such guard today. Stock keys first in one sorted call: right, and taken again if the list changed in between. Cost after part returns: right, movements and their reversals are summed per line. Books once: right.
**Whole sets**: honest per place if the caption says "if only this set is sold": two sets sharing a wheel may each show 3. Goods held for an order are not free, also on that order's own page. For a thing that is itself on the shelf, show its own free stock and call this "can be put together". One reading for a page of 25 lists, not 25.
**Rule zero**: kept. No type, page or trade is named; it widens one block and the shared catalogue.

## Answers
1. A table of their own: yes, because every stock reader then stays true without a change and a missed reader shows an extra line instead of a wrong quantity.
2. Hand-changed parts are kept: yes, because the shop knows which wheel it packed; but `each` must say it, or the next change of quantity undoes it.
3. Refuse rather than repair: yes, because Take must not write lines nobody saw; but only with all doors writing (1), and at the hold as well (2).

## Tests that must exist in the end
1. 5 sets of 1 frame and 2 wheels at 100.00, two presses: 5 and 10 leave once, bill 500.00; 1 wheel back; cost and books agree to the cent (frame 20.00, wheel 5.00: 150.00, then 145.00).
2. The same line by Raise from a quote, record template, fill, import, workflow, and a quantity worked out from the header: each time 5 and 10.
3. A set line without parts (put there directly): the hold move and Take both refuse by name; saved again, both work.
4. Set > Wheel set (by sub-list, and by item, not stocked) > 2 wheels, 1 loose wheel: 3 wheels a set, 15 for 5. A stocked "Wheel set" stays one part.
5. Makes 3 from 1 sheet: 30 sets take 10.00; 0.5 x 5 on a whole number is refused.
6. An order with 10 wheels filled by hand and taken; `sets` turned on; price changed: still 10, nothing owed. A loose bolt on an order with one set line stays loose.
7. 5 out, 1 wheel back, 5 to 4 refused; 1 wheel and 1 frame more back: 4 saved, nothing owed. 5 to 7 owes 2 frames and 5 wheels (9 out of 14).
8. List changed from 2 to 3 wheels after the save: the line stays 10 and at 7 sets asks 14. A hand-removed part does not come back at restore.
9. At once: the set line saved and one of its parts edited; two set lines added to one order; Take against a save: no deadlock error, never a slip with half a set.
10. A person without the right on the stock lines: nothing saved. One who may not read lists: no list name in any refusal. A second company has nothing.
11. 7 wheels, 9 frames: 3, stopped by Wheel; 4 wheels in one place and 3 in another: 2 and 1, not 3.
12. Demand of 10 bolts counts 10 in Buying. Taken off again: the parts stay plain lines.

## Not read
The pages, the paper and portal code, company code, bulk change (not on this branch) and the assistant's drafts; undo of a press; the merge of two records beyond its lock. The figures of speed were not measured. Nothing was run.
