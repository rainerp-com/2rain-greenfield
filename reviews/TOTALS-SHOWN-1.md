Verdict: REVISE
77d69a1bd0af96123325a94ac99c81bc0b750484

Independent review, first round. Base packet/TOTALS-KEPT-1 at 41dcffd8d (accepted); only the twelve commits after it were judged. One blocking defect, in one function. The rest holds.

## Blocking

**B1. A total of totals loses its currency, and a percent over one is shown as money.**
`apps/web/src/field-value-format.ts`, `measuresOfTotals` (and `PinnedTotals`), used by `displayFieldValue` on the record page and by `listTotals` in the list.
The function finds the measure of a total from `aggregandFieldId`. A compiled total of totals has no such key: the compiler puts the inner total in `aggregandTotal` "in place of `aggregandFieldId`" (`line-totals.ts`, `CompiledRollup`). So every total of totals is taken for a plain number, and every formula that reads one is judged on that.
Compiled and shown here with the packet's own functions. Work order with linked Visits, each Visit with Materials in fixed CAD; "All material" = sum of the visits' material totals; "Fees" = sum of the visits' fee in CAD:

| Value | Stored | Shown now | Should be |
|---|---|---|---|
| Material cost (visit) | 12345.00 | 12,345.00 CAD | the same |
| All material (order) | 12345.00 | **12345.00** | 12,345.00 CAD |
| Fee share = Fees / All material | 0.50 | **0.50 CAD** | 0.50 |
| Fee percent (form "Divide one value by another", "Show as a percent") | 50.00 | **50.00 CAD** | 50.00 |

The division form offers "All material" as an amount in CAD and drafts exactly this formula with both boxes ticked. Before this packet the same value read "50.00". So an owner who asks for "fees as a percent of material" reads fifty dollars, on the page and in every row of the list, and nothing says it is wrong. It breaks claim 4 ("A count or a ratio has none") and the brief ("money ... in the record's currency as other money"). "Total of totals" is a documented use (project cost = sum of phase costs).
*Fix:* give `PinnedTotals.rollups` the key `aggregandTotal` and work out its measure the same way (a count, or clocked time, inside is a number; else the measure of ITS aggregand). An inner amount whose currency is a stored field of another record must keep showing no code, never one of this record's.
*Test:* on a COMPILED design, not a hand-made object (the present unit test passes only `aggregandFieldId`, which is why it is green): total of totals in CAD, its share and its percent, on the page and in the list; an outer sum over an inner count; a formula adding the two. Add an expected-red control that ignores `aggregandTotal`.

## What was asked, and what I found
1. **Old changes keep their bytes: yes.** Without `showOn` nothing is placed. `show` later gives the same design as placing at first. Unknown key, `totals` naming a plain column, an unknown column or one column twice, `total` on a page column, a total column without the key, a default sort by a total, 50 rows: all refused here. The compiler sets the rung and the release repository refuses a lower one.
2. **One placing function: no kind moved.** I replayed 5 generated histories, 239 changes, through the base and the tip: fields of eight types, date-times, addresses, links, line fields, line links, line table, stages, owner arrangements of page and forms, own and built-in types, a list past 16 and a page past 48 values, plus the "formerly query-only" field in six cases. Canonical digest equal after every step, refusals too.
3. **The figure in the list** comes from the record type's own get, after paging, with the list's company choice. Sorting (list, default, saved view), filtering, export, Today's previews, counts and the assistant's list do not carry it. Withheld gives no column and one line. Several companies give "Choose one company", no figure.
4. **Reads:** one get a row, however many totals; page size is held at 25 by the model, and the address cannot raise it. A total of totals is inside the one statement. Clocked time is not: each such total of the TYPE, shown in the list or not, costs one more call and two role switches a row (four of them: 100 calls a page). Not blocking; say it in the record.
5. **Asked once when withheld: safe.** The policy decides on person, permission and company, never on the record id, and all rows are asked with the same companies. Clocked time, the one kind decided per record, is excluded (`byRecord`). No row can hide or show another's figure.
6. **The approver's text** says where the total stands after the change, also after hiding it, a stage column pushing it out, and a full list (it then names the page only). See notes.

## Not blocking
- When a later change takes a total out of the list only, the text says "stands on the page" and does not say "no longer in the list".
- "in the list" is not true for saved views that name their own columns: they keep them.
- Arrange columns with the total first and the title hidden makes the total the title: applied, then refused by the model in a builder's sentence.
- Hiding a total from the list leaves the page at 25 rows.
- The page says "open clocks are not counted" beside clocked time and "Hidden"; the list says neither.
- The model admits two list columns with one total, and a column with both `charge` and `total` skips the check of `total` (read from the code; Customize cannot make either).
- A total cannot be taken off the record page again; no change kind does it.
- Older than this packet, seen on the base too: on an arranged page, adding a line table or stages is refused ("protected block bindings differ").

## Controls
All seven names occur once and remove what they say; the moved `link-later-places-in-arranged-layouts` keeps its mutation. Missing: the release repository's own floor check (`SHOWN_TOTAL_READER_MISMATCH`) has no test and no control, although claim 5 rests on it; and B1.

## Join notes for BATCH-261
- **Rung 175 is a trap.** It stands above BATCH-260 (highest 173), but SERVICE-DUE-1 takes 179 and STEPS-1 takes 186. If either is joined first, `SHOWN_TOTAL_SURFACE_READER` must go above the highest number then joined; equal numbers are found, one that is only too low is not. GREEN-TAG-1 and BOOKING-EDGES-1 still carry numbers in the 140s.
- **SERVICE-DUE-1 conflicts in `component-registry.ts`** at the call of `renderDeclaredList`, which it re-indented. Taking its side compiles and is wrong without a word: it passes `charged.list`, `charged.records`, `charged.refusal`. Keep `totalled.list`, `totalled.records`, `totalled.missing` and `totalled.note`, or a person without the right sees a column of dashes and no line.
- **COST-HIDDEN-1 (in 259 and 260)** merges in the code files without conflict. A total over an item cost is withheld by its own check in `authorizeRollups` and arrives in `withheldFieldIds`, which the list reads: right by reading. But `itemCostFieldIds` holds the costs, not totals over them, so the page says "Unavailable" and the list "not shown to you". Run one such total for a person without the right, on page, list and CSV.
- GREEN-TAG-1, BOOKING-EDGES-1: many conflicts from older bases, none in the placing files; both change `surface-composition.ts` of the model elsewhere. STEPS-1 and BILL-LINES-STAGE-1: lists and shards only. None adds its own `push` onto a page or list; a later one must call `placeAddedField`.
- With BATCH-260 the text conflicts are `ci.yml`, `package.json`, `run-matrix.sh`, `golden-renders.json`, `reachability-producers.ts`: regenerate, never pick a side. Shard 266 is also claimed by SERVICE-DUE-1 and BILL-LINES-STAGE-1.

## Not verified
No database, browser, typecheck or full suite was run; `test/unit/totals-shown.test.ts` 10/0 here. The clicked journey, 0.4 s for a page, and the seven reds are the lane's word. The merged tree with 260 was read, not compiled. The record says plainly that a signed-in Builder cannot yet send a total for review (needs a migration): that is an owner-visible gap, not a defect of this diff.
