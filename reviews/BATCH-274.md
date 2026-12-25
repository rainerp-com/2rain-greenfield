Verdict: ACCEPT
abbfa803b9db3b39d5f7117ddcb4d6fd5788c2fc

Second reading: the difference from 2d55460efb8711cd79faec5167d9df578d25989a, where the verdict was REVISE for one lock order. By reading only; no test was run, also not the new one against the old code. In the code only `billed-line-removal.ts`, `record-follows-host.ts` and `module-runtime-interpreter.ts` changed; the rest is one test file and the records. The newer tip 40abf0e7e7c6d78eaf3aa0be55fe976a03257930 changes no file, so it is the same tree. All 316 control texts that point at the three files are still found exactly once.

## Blocking points

None. The one of the first reading is repaired: with a follower, a unit's removal held the draft invoice and then waited for the company.

## The repair

1. **The order now** (`record-follows-host.ts` 542-573, `billed-line-removal.ts` 92-148): the keys and turns, the order's coverage row, its lines on drafts by ID, the bookings, the company, the draft, and only then the other rows. That is ADR-0094 point 9: existing line, company, header. Without a follower it is the same without the company (`module-runtime-interpreter.ts` 4490-4515).
2. **The other paths that take two of these:**
   - A line typed by hand and a line fill: company, then draft. A line fill reads the lines that stand there but locks none.
   - An edit of a drafted line on an invoice with a total: line, then draft. This also cures what was filed first last time.
   - Generate: coverage, then draft, then its old lines. A removal takes the coverage first too, so one waits for the other before either has a line.
   - Issue: draft, then the units and the booking cursors. It locks no line of the invoice, and the removal's booking lock is on other rows.
   - Credit for unused time: its key, then the coverage. A removal takes keys first too.
   - Lists of steps: keys, bookings, company, rows; no coverage row.
3. **Keys and turns against Generate:** no crossing. Generate takes no advisory key while it holds the coverage; the record says so rightly.
4. **The test** (`batch-274-line-leaves`) goes red with the old order, by reading. In "company, then draft" the old removal holds the draft `FOR SHARE` while it waits for the company, so the other writer's `FOR UPDATE SKIP LOCKED` finds no row and "somebody holds it" fails. In "that line, then the draft" the old one holds the draft while it waits for the line; same failure. Both also ask that PostgreSQL ended nobody, that the 270.00 is off the draft and that the collection is called off. The other writer is played by the same row locks, not by a real line fill; that is enough for the order.
5. **The record** now has the six pieces, the meeting places, readers, migrations, shards, customer B, the deleted controls with `ci9-shard-estimate-table-drift` and its reason, and the limit about the empty shop.

## What was checked at 2d55460ef (first reading, still counts)

1. Sum of both sides. The six merges were read against what git would have made; every added line of each piece was looked for in the result by script. Nothing is lost: what differs is renumbered, joined with the other side's condition, or reworded. All 25 functions of 0325 and 0326 are in the schema picture word for word, and each restated one is its last earlier text plus only the piece's lines. Readers 236 to 239 are each taken once in their family. Shards 1 to 594 are complete in `package.json`, the matrix script and CI. All 7,758 control texts are found exactly once, no name twice.
2. Meeting places. Worked out by hand and the same in the tests: 270.00 + 450.00 = 720.00; 45 days from 3 June is 18 July, 14 days is 17 June; both on one draft is refused and names both days, and a typed 1 July holds. 90.00 over 61 days is 44.26 in June and 45.74 in July, so the books read 764.26 and 45.74. A removed line takes its 270.00 off the draft and calls its collection off with one yes; if the collection has left, line and charge both stay.
3. Money. No crossing found that bills twice or bills nothing. A unit's own days to pay come before its order's, the customer's and the company's; Issue works the date out again and refuses if it moved. A share joins only drafts of shares, not a unit's draft. A shop mark comes from the line, else the paper, and is copied to the months and to the reversal once.
4. Permissions. `declareResultMark` is never opened, and `within` is closed, in TypeScript and in SQL; the other new kinds are not in what the installer may open. No new table. The only new grant is EXECUTE on `billing_used_units`, which asks company and price rights itself.
5. Other locks. No path found, new through the join, that takes a header before its existing line, or two lines unordered.
6. `still-to-come.ts` is sound. It acts only when the person chose "off", only for lines the page showed as still to come, only with the line's own Update (down to what was received) or Remove (nothing ever came). It asks the right for each line and company, binds the yes to that operation, input and revision, and runs only after the move succeeded.
7. Late work. Both points of RECORD-FOLLOWS-1 are done: the same sentence whether or not a hidden record exists, and "what is left to do" is shown on the saved page and on the withheld one. The owed test of SEVERAL-UNITS-1 is there.

## Owed by the lane

The full run, the controls the record lists, the unit counts, and the merge of batch 273 after d42f5db7b, whose changes this review has not seen.

## Filed

1. A shop chosen by hand on a line the button drafted looks like a change of what was billed (`supplied-line-words.ts`, `editsSinceClaim`: only words and tax codes are let through), so Issue should refuse that invoice; the shop on the invoice itself works. No amount is wrong. Read, not tried.
2. `still-to-come.ts` remembers the amount still to come, not ordered and received apart. If both moved by the same number since the page was shown, the same amount is still taken off. Harmless.
3. If a follower hangs on an order line, taking off what is still to come is refused in words and the line stays; the person does it on the line.

Not checked: the hashes in the pins and the pairs list; whether the re-pointed controls still go red.
