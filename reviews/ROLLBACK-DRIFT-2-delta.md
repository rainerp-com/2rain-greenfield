Verdict: REVISE
48c0e17d9c42ad8b2f26765e1c795c12406c6770
Read, by git only, nothing run: the whole difference a9e264fe6..48c0e17d9 of `packages/` and `apps/`, all changed tests and controls, the lane's record. Around it: draft, approval, staff review and `#returned` in customization-service.ts; how the storage checker takes over, converges or refuses a table that is there; `addLineTable`, `declareItemFlow`, `declareLineStock` (slip and return lines), record-type-reuse.ts; every place in the tree that builds or cuts `_lines`, and every user of `stockSettlementRead`, `postedDeliveryPath` and `mainLinesOf`.

The cure is good: old values no longer show as others, in the code and not only in the test. One place that finds the owner of lines still reads it from the ID, and it is wrong for the product's own usual name for lines.

## Blocking

### 1. Lines called "Order lines" get an ID the stock code reads as another record type: goods on that order cannot be received against it, nor billed from the receipt
`packages/canonical-model/src/item-flow.ts:260-261` (`lineHostOf`). It first asks "does the ID end in `_lines`?" and, if so, cuts that off to get the record type. Only otherwise does it ask the lines' own parent link. That was right while such an ID was always `<type>_lines`. The new stored key is the lines' own name, so every name ending in "lines" ends the same way: "Order lines" gives `custom_purchase_order_order_lines`, and the cut gives `custom_purchase_order_order`, a record type that does not exist.

**Example.** A company makes "Purchase order" with the lines "Goods", finds a column wrong and takes that back. It adds the lines "Order lines" (the name our own starters and built-in orders use: `packages/domain/src/starters/distribution.ts:23,74`). They go live. Then it adds the arrivals that receive against the purchase order. Refused, with "Choose a stock action on the same lines, item and quantity...", although everything chosen is right. Nothing says that the word "lines" in the name is the cause. The company need not have taken anything back itself: the second company on the database whose "Purchase order" lines have other columns than the first one's gets the same key.

Where it stops: `packages/customization/src/apply/item-flow.ts:173` (host is not the record type); `packages/canonical-model/src/posted-delivery.ts:56` (no path from receipt to order, so no supplier bill from it and no return to the supplier); `packages/customization/src/published-stock-access.ts:221` (`binding.mismatch`).

**How bad, plainly:** every place I followed refuses or does not offer; I found no wrong amount and no wrong stock figure. I count it as blocking because it is what is left of the first review's point 2 (lines after a take back go live but cannot do their work), because the record says these readers "ask the design now", and because the lane's own advice "make the change in two steps" leads straight into it. If the orchestrator holds that a loud refusal is never blocking, this is the only thing between this packet and ACCEPT.

**Smallest cure:** ask the parent link first (definition, then operation catalog) and keep the cut only as the last answer when neither has it. For lines without a key both give the same record type, so nothing changes for them.
**Test it needs:** the two new checks in `test/unit/customization.test.ts` (`postedDeliveryPath` and `stockSettlementRead` on `renamedLines`) use only the ending `_goods`. Run them for `_order_lines` too, and add one `declareItemFlow` against such an order. The operation catalog must be one of the two cases.

## The five questions
**1. Are both points cured?**
- *Old values as new ones: yes.* The draft asks what the ID was called in this company's own live releases (`#earlierNames`), gives the new lines their own ID, and the approval and the staff review ask again (`returnedNameProblem`).
- *Other lines can never go live: yes for going live*, except point 1 for what comes after.
- Ways round that I tried: the same name a third time (returns only its own lines; with other fields it gets `labour_2`); a change saved before the others were live (refused at approval, and drafted again it has other bytes, so it is not found as the old one); a draft never live (holds no rows); a second company (rows stay under its tenant, a table of the same shape is shared, one of another shape gives a key); an upgrade in between (the stored key is read, never chosen again; tested); two people at once (the approval asks again under the lock, and a shape that changed meanwhile is refused by the storage check); record types whose names share an ID (refused in words); catalog-priced lines (refused in words); a built-in type (cannot get lines; a text field on one is tested now). I found no change that renames a record type or its lines.
- One narrow way is left for record types, filed below (`quandle_2`).

**2. Does code still build `<type>_lines`?** Yes. Checked one by one:
- *Wrong:* `item-flow.ts:260`, point 1.
- *Right, because the lines are made by the same step without a key:* the slip and return lines of stock taking (`item-flow.ts:414`, `record-fact.ts:673`, `held-in-part.ts:64`, `ordered-for-end.ts:60`, `pick-list-read.ts:519`, `pick-sheet-read.ts:306`, `apply/line-stock.ts:1107`), priced records, and the drafts that make a new type with its lines (`linked-document-draft.ts`, `finished-goods-draft.ts`, `supplier-return-draft.ts`).
- *Falls back rightly:* `surface-runtime.ts:2038` and `:3765`.
- *Only refuses or does not recognise:* `starter.ts`, `starter-parts.ts:184`, filed.
- Totals, postings, papers, imports and reports take the lines from the stored binding or link. I found none that misses keyed lines silently.

The last commit is right: all three answers of `ordered-for-read.ts` (withheld, in part, ready) carry the lines' ID when it is not the usual one, and the page falls back to the usual one.

**3. Does every existing design keep its bytes?** Yes. Without a key the ID is the same expression, and the parsed change has no new member (tested). An upgrade reads the stored change; it never chooses a key, and the question about returning names is skipped for an upgrade (`customization-service.ts`, `approve`: `upgrade ? null : ...`). I found no way for this to refuse a stored design.

**4. Was anything weakened?** No. No test was removed or loosened. Three older suites changed only in shard tag, estimate or added checks. The one older control was moved to the new text with its claim kept. Shard numbers are the same 100 to 835 before and after, and every suite tag has its shard.

**5. RULE ZERO:** kept. No shared code names a page, type or company. The new helper asks the design, and the tests use made-up types.

## Filed, not blocking
- `packages/canonical-model/src/main-lines.ts` prefers `<type>_lines` over older lines with a key. If a type has keyed lines "Goods" and later gets a second table called exactly "Lines" that is given the usual ID, that second table becomes "the main lines": bills and arrivals against "Goods" are then no longer offered or compared. Loud, rare. Cure: always take the lowest order; for a design without keys that is the same table. Best done together with point 1.
- `returnedNameProblem`, record types: a type "Quandle" that got the ID `quandle_2`, taken back, then a type called "Quandle 2" with the same fields: the old records show under it without a refusal. The same gap as `size_2` for fields, filed by the first review; the same cure (compare the letters of the ID).
- When a whole new type is drafted by one of the forms and its lines need a key, the answer is "Make the change in two steps". The form cannot do that; another name for the *type* would help and the sentence does not say so. It was refused before too, later and less clearly.
- The return's own lines (`addPartReturns`) are made inside another change and carry no key. If somebody had put lines of another name on that return and taken them back, the refusal says "Make this change again", which cannot help.
- A starter step whose lines were replaced by keyed ones is no longer found by `starter-parts.ts:184` and `starter.ts:221,232`. Loud.
- "Order for this record" with keyed lines (`orderLineEntityId`) has no test; `mayMakeOrder` could ask for the wrong right and only hide the button.

## Gates that should be on the lane's list
After the cure: `customization.test.ts`, `document-match-customize.test.ts`, `label-key.test.ts`; the three new `customize-lines-*` suites; the "order for this record" suites on PostgreSQL, because the last commit came after the recorded gates; the controls of this packet and `h1-line-table-position`.

## Not read
The generated parts of ci.yml beyond the shard comparison; the parts of ROLLBACK-DRIFT-2 before a9e264fe6 (the first review read them); browser tests; the AI drafting path beyond its kind list; the many readers of lines in totals, papers and imports beyond the search for how they find the lines. No test, control or database was run, so the lane's results are taken from its record.
