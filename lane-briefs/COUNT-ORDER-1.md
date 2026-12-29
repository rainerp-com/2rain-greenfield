# COUNT-ORDER-1: two counts of one shelf never take the same piece off twice

BLOCKS-ROUND.md holds for you whole. Branch packet/COUNT-ORDER-1 from packet/BATCH-287 (its newest head). Stock is one of the five critical areas: one independent read at the end, controls for the new refusal. RULE ZERO: the stock engine, no page, no document type named; it holds for a count of a company's own type too.

## The fault (found while bulk changes were read; older than that packet; on main)
In a company that does not keep its stock in the books: 20 expected, one piece missing. Counted on Monday (19) and on Tuesday (19), both read when 20 were expected. Tuesday's count is posted first: 1 off. Then Monday's: at Monday's moment the engine adds up only what is dated up to Monday, finds 20, takes 1 off again. Now 18 stand for 19, and nobody is told.

## Build
1. FIRST write the fault as a failing test, by hand and with two jobs, and look whether the same happens: with lots, serial numbers and named units, boxes (another unit), in two places, with a count of several items, in a company that DOES keep stock in the books, and with a count taken back.
2. A count of an item at a place is refused when a later count of the same item, place (and lot) is posted and stands. The words name that later count, only to who may read it, and say what to do: put this one away; if something is still wrong, count again or write an adjustment. Asked in the database under the lock of that stock, so that two at once do not pass; told already at Review. A count that finds no difference is refused as well? Decide: it does no harm, so it may pass.
3. The neighbour: a receipt, issue or adjustment dated BEFORE a posted count and entered after it. The count has already seen those goods. Do not refuse it (it happens every day, and is often right): Review says in one sentence that this place was counted later, on which day, and that the stock will differ from what was counted. Only where Review can know it from one index look-up; say what it costs per posting, measured with 10,000 movements.
4. What stands already is not changed. A list a company can make: "counts posted after a later one" from the general source of counts, if the source has what is needed; else one line in the record. Do not build a page.
5. The job of BULK-1 (packet/BULK-1) orders counts inside one job; after this, two jobs in the wrong order are refused and named. Do not take its code; one line in the record for the join.
By hand, to the piece: the example above; three counts in every order; a Take between Monday and Tuesday; each with the stock and, in the books, with balanced entries.
End with CODE FINAL COUNT-ORDER-1. Migration number provisional, renumbered at the join.
