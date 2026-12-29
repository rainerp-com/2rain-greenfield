Verdict: ACCEPT
4d8e44dcb473d0c0d7452e33788e21b7e693fb65

Read from git only; nothing was run. The files of PROVE-1 were read only where this packet turned a round. No must. The first small thing is worth curing before the batch closes: it is a few lines.

## 1. Rights: nothing found that gives something away
- **Hidden fields.** A total that names a hidden field in what it adds, in its condition or in its period is withheld (`authorizeRollups`). "See your own" asks the same question again and only sets aside the own-records rule, so a hidden field still closes it.
- **See your own** uses the plans of `ownRecordsFor` and the same `ownRecordsPredicate` as lists and pages. A person held to two links is held to both. The right to list the counted records is asked as for the whole total.
- **A total of totals** stays closed when the inner records are the ones cut. A formula with one withheld total is withheld too.
- **Withheld** is decided before the list is read: no figure, no count, no name, and a 403. Names in an opened list are read one by one, as each record's own page reads them.
- **A record open only through a tick of a role** loses all its totals from the query first, so an address typed by hand opens nothing.
- **Many rows at once** (`besides`): company, own-records condition and hidden fields apply to every row, not only the first. A linked record that is not the person's own gives no id, so no total.
- **A second company:** the address must name a company the person may read, and both the figure and the list are held to it.
- **Sorting** by a total is not touched. In lists the column stays away from who sees only their own.

## 2. One truth: holds
- Figure and list take condition, period, own-records rule and "only this child" from one function (`countedChildren`). Both leave out archived records and ask for the same company.
- Pages are drawn inside one repeatable-read snapshot, so the few statements of the opened list see what the figure saw. The stored period is read from the record in that same snapshot.
- `range` stands inside the first bounded read, so the 10,000 is counted after narrowing to the one record. Reports do not pass the hook; without it their statements are the same as before.

## 3. RULE ZERO: holds
No record type is named. Columns come from the design's own totals and links, are offered by hand and to the assistant from one list, and come off like any part. The new line in the baseline is the heading of a general component, with a proof on made-up types.

## 4. Companies that do not use it
What changes for them, all of it asked for or named in the record: totals on pages and in lists become links; a formula over totals prints all its decimals; a lines table in a part shows up to 200 lines instead of 50. The rest of the large difference is added code or code that moved. The new reader number applies only to a page with such a column.
The changed pin: in the code only the link's name reaches those offers by a change of an existing word, and the pins of prompt, schema and words did not move. I could not work the pin out again without a run; the lane compared the 23 lines.

## 5. Tests and controls
The two turned rounds prove the thing by clicks: columns added, right figures, the exact records opened, the part taken off again. The three controls each remove the protection they name, and the failures they expect follow from the code.

## Small things, none blocks
1. **More than four links in one table.** `totalCells` asks for all links of the table in one read, and a read takes at most four (`MAXIMUM_RELATION_TARGETS`). With totals over five links every read is refused. Then the row's own totals say "Could not be read just now", and the linked ones show "—", as if nothing were linked. "Add to this page" takes the first sixteen columns by itself, so one press can reach this. Cure: ask in groups of four; and where the row could not be read, say so instead of "—". One test with five links.
2. **The same "—"** stands for a linked total whenever one row fails to be read for another reason. The cure of 1 covers it.
3. **"Worked out from those alone"** is not fully true for a formula over two record types of which the person is cut on one only: the other total is whole. It gives nothing away, but the sentence should say which totals are their own.
4. **"See your own" is offered too often.** The link goes by whether some role is cut on the type, not whether this person is. Who may not list those records at all gets the link, and then "Not shown to you."
5. **The message for "narrow"** also appears when the index is not ready. It then speaks of too many records or several companies, which is not the reason.
6. **Not tested:** an archived record among the counted ones (own records too), a second page of an opened list, a total over a record's own lines opened, and more than 10,000 records. The code reads right for each; one round for the first two would be cheap.
