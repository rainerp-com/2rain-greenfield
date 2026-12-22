Verdict: ACCEPT
0a53ade7c32628fe97eb8b9e425b3d39a840efd9

Range read: 81709a027..0a53ade7c (ten commits of the packet), against the design BILL-SHIPPED-1 slices 2 and 3 and against `packet/BILL-TAKEN-1` 26e97e289. By reading only: no test, compiler or database was run. No migration, grant, permission, role or Critical-list file is in the diff.

## Blocking defects

None found.

## What was asked, and what the code does

- **More than ordered.** `draftTake` works out what is owed from the stored rows under the record's row lock, then `chosenSlipQuantity` refuses anything above it. The page's own check is only a courtesy. The per-slip limit is checked the same way. One wrong line throws before any slip is written.
- **More than on hand.** Take never looked at stock on hand and still does not; the slip can be prepared, and the stock kernel decides when the slip is confirmed. That path is not touched. A hold is relieved by what the slip took, the same path a slip cut by the per-slip limit already used.
- **Zero, empty, odd input.** 0, -1, 1e3, .5, 1,5 and too many decimals are refused on the server. An empty list is refused, never read as "everything". All boxes empty is refused on the page. An unknown, repeated or non-stock line is refused.
- **Two people, last ones.** Same record: the row lock, then "one slip waiting at a time", then the owed check on fresh rows. Two different records: both may hold a slip; the kernel decides at the second confirmation, as before.
- **Retry.** The quantities are part of the input digest. The same key repeats the first answer; another quantity under it is refused. After a refusal the page takes a new key.
- **Still owed after a part take.** Same function as Take (`lineStockPosition`). Taken includes what came back later, Put back is separate, a waiting slip is named and not counted.
- **Confirm page against what is stored.** The step sends the values frozen at Review (`boundInputs` = `prepared.inputs`), not the form's. "7.00" shown is stored as 7. A line left empty shows its label with no value.
- **Reading rights.** Every figure goes through the person's own list and get queries. A refused, withheld or incomplete read gives "Not shown to you", never 0.
- **Put back** refuses the new key at the gateway, because only Take carries the binding, and again in its executor.

## Non-blocking notes

1. **The unit is never named.** On lines entered in another unit, 2 boxes of 12 read "Ordered 24" and the box reads "24 left to take". A person thinking in boxes who types 1 gets a slip of 1 piece. The slip shows its unit before anyone confirms it, so this is not silent, but the box and the table should say "24 EA left to take".
2. **Three sentences are now slightly untrue.** `render.ts` tells the owner who approves the design that Take "prepares a slip from every line with a stocked item"; a person may now leave lines out or take less. The order form says "Leave blank to take the full remaining quantity". A person who may not see the figures reads "this prepares everything still to take", although a per-slip limit still cuts it (8 of 10).
3. After a refusal at Confirm the labels are not read again: "10 left to take" can stand beside "only 3 is left to take, not 5". The sentence is right, the label is old. Refresh the labels.
4. The quantity is tied to the line, not to its item. If someone changes line 1 from item A to item B between Review and Confirm, the 7 typed for A goes on a slip of B. The slip names B before it is confirmed, and Take without quantities did the same. Sending the item with the line would close it.
5. If nothing was owed when the page opened there are no boxes; if a return then lands before Confirm, Take prepares everything. It is the old behaviour and only a draft slip.
6. A person who may take but may not read slips can learn what is left from the refusal ("only 3 is left"), through a direct call. One number about a record they can read.
7. Cost of a record page view: one get per distinct item and one list per confirmed slip, four at a time, and again at Review. An order with 200 items and 50 slips makes about 250 reads. It fails safe but may be slow.
8. "Whole line" reads every live billing row that names the line, also one that bills by period and is not once-only (`billing-generate.ts` writes such rows). A line billed by period and by slip would read "Whole line" instead of its number. It shows only after the join. Restrict it to once-only rows.

## Controls

A script counted the 184 controls of the repository that aim at a file this packet changed: every `original` occurs exactly once.
The four new ones are genuine: each removes the check it names, and the declared text is the one the assertion would fail with.
Weak spot: the first three run the shared arithmetic alone. None removes the call in `draftTake`, the empty-list refusal, or the web step that sends the quantities. If any of these went, a typed 7 would become the whole order. `take-quantity.test.ts` does assert each one, so the protection is tested, but no control proves the tests bite. Add one for the web step at the join (next section says why).

## Join notes

**With BATCH-253 (dangerous).** `surface-composition.ts` conflicts inside `bindRunInput`. The two lines `const quantities = takeQuantities(...)` and `if (quantities) object[LINE_STOCK_QUANTITIES] = quantities;` stand against the stock and time arguments of UNIT-STOCK-2 and BOOKING-TIMES-1. KEEP BOTH SIDES. If only the batch's side is kept, everything compiles, the page still asks, shows and confirms 7, and the slip silently takes all 10. `take-quantity.test.ts` ("the slip is not what the person typed") catches it: run that file on the joined tree.
Also in conflict there: `surface-runtime.ts` (imports), `composition-root.ts`, `pilot-composition-root.ts` (one import, one gateway entry; keep both), `ci.yml`, `package.json`, `run-matrix.sh`, `reachability-producers.ts`. BATCH-252 conflicts in a subset of these.

**With BILL-TAKEN-1.** The code merges by itself; six test and shard files conflict.
- The claim key (`$taken`, record type, line relation, record ID), the declaration fields and the columns of `open_item_supplied_by_key_prefix` are the same at its tip 26e97e289 as in the scratch check of this record (a8789ba46). Billed counts live claims only; a voided bill drops out.
- `owedOnOrder` in the journey asserts exactly five columns. The joined order has "Bill what was taken", so a sixth, "Billed by button", appears and the journey fails loudly. Expected billed values: 0 before any bill, 7 after the first, 10 after the second, still 10 after the return.
- Shards 189 and 190 are used by both packets.
- Both edit the refusal handler of the Task page. BILL-TAKEN-1's `engineRefusalSentence` ignores Take's own refusal, and `takeRefused` comes first, so the boxes still return.
- "Billed by button" stays wrong for nobody but is missing in `composition-root.ts`, which passes no pool. Only the staff server (`pilot-composition-root.ts`) shows it.

## Generic, AI, rulings

No industry word in runtime code. No new Customize setting, so a person and the AI drafter draft the same thing; designs already published get the boxes. No tax, currency or variance ruling was taken. The departures from the design (the binding check at run time, a blank limit means no limit once a quantity is typed) are written in the record.

## Not verified

- Nothing was run: every gate count in the record is the packet's own claim, including the clicked journey (691 s) and the 163 MB database.
- The kernel's rule for stock below zero was not read again; the diff does not touch it.
- The scratch merge the record cites for the billed column was not committed, so I compared the two sources only.
- How fast a record page is with many lines and slips.
