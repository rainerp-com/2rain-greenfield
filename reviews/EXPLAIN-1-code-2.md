Verdict: ACCEPT
ce6441d6efe854e229fde427e1bc750edb2b0ae0

Second read of the code of EXPLAIN-1: the difference 94d52f4da4..ce6441d6ef, and what the merge of main at 94d52f4da4 put together by hand. Read with git only; nothing was run. The three musts are cured, each at its cause, with a test and a control.

## Musts
None.

## The three musts of the first read
**1. Every currency and unit of a joined line is asked.** `linesOfLists` goes over all of `difference.amounts` and finds ours and theirs by the same `per`. By hand, limit 100 each: Slate CAD 500.00 against 490.00 is 10.00, not over. USD 700.00 + 200.00 = 900.00 against 100.00 is 800.00, over, 800 percent. Causes: Weir 700.00 - 100.00 = 600.00, Moss 200.00, rest 0.00; together 800.00. The drawn test now works out from the rows which lines are over, asks for exactly those, and asks that some lines have two currencies over.

**2. Every finding is there.**
- `twice`: one row for each different set of alike entries. Entry 41 (rent 1,500.00, phone 80.00, bank 1,580.00), 42 (rent 1,500.00), 43 (phone 80.00): the sets {41, 42} and {41, 43} are two rows. A journal copied whole (1,501.00, 81.00, bank 1,582.00) is one set: one row, by the bank line, "and 2 more lines of this entry".
- The others: one row for each entry, its compared answers and its day. Weir's two bills of 14 March, 120.00 and 9,800.00, are two rows.
- Row, entry, "compared with" and the other entry are taken in one order from one line; figure and mark come from the lines of that finding. No two `min` apart are left.
- All odd lines are in the mark, and the review names each with its figure.
- **Can "It is right" on one still hide another? No.** Two findings of one rule always differ in the mark: by the set of entries, or by the entry, the answers or the day of the lines.

**3. `month`:** both days are in the mark. Filled 28 January, sealed 3 February, said right, then filled changed to 28 September: another mark, so it is worth a look again. The other kinds, except `twice`, have the day of their lines in the mark too.

## The closed line of `explain`
| Place | Names it? |
|---|---|
| `STAFF_PARTS_CLOSED` in the program (`addReportRevision`, `explain`) | **yes** |
| `staff_member_closed_part` in the database (0425: the text of 0415 and this one line, compared) | **yes** |
| `staff_part_waits` in the database, `onNoForm` in the program | no, and rightly: they hold parts of kinds that a ready form may write, and a report is not among those kinds |

So "Say what changed" does not open with reports over sources, alone or in a set. Three tests hold it: one for `explain` itself, one that both lists are equal, one that no later text of the function loses the line.

## The fifteen shoulds
Cured: 1, 3, 4, 5, 6, 7, 8, 9, 10, 12, 13, 14, 15. **2** is half cured (should 1 below). **11** is cured, with words that do not fit one case (should 2 below).

## Did the faster statement change what is found?
No, for any data, beside what the ruling asked for. The conditions inside `CASE WHEN … THEN true ELSE false` keep and drop the same rows, also with empty answers. `MATERIALIZED`, the memory setting and the lines fetched apart change the way, not the answer. What did change, and is meant: more rows (musts 1 to 3), two entries further apart than the months, which rows a taking back is matched with, capitals of units, and of an endless chain of alike entries only those near the last one count. That chain is right: which count depends on the last entry, not on the days chosen.

## Does anybody learn more than before?
No. The lines name the columns of the rule and the one a taking back goes by; the rule already rests on the rights to all of these. A row with a hidden name stays out of the lines and their number. A source that refuses is named by its rules, only to who may read those rules. A kept column is no longer named where too many lines are over. "Several with this name" is said of words the person sees already.

## Tests and controls
The new tests use the figures of the first read, on the books, on casks and on an engine the test makes up, each with its own yes. The three new controls take away what they name, and the declared reasons fit. The changed older controls point at the text that counts now, and their replacements still take away the same thing.

## Shoulds
1. **Taking back, with "only", in the other order.** The cure asks all rows, and the **last** one before it is closed. Marsh 4 on day 1, Pond 4 on day 2, Marsh taken back on day 3, "only" Pond: the Pond row is closed and left out without a word. The test has the good order only. In the books it needs an "only" by something else than the account. Cure: first close a row that answers "only" as the taking back does, then any other; or say it in the form.
2. **A company whose books have not started** now always reads "Not everything is shown: Booked twice, … could not be read just now. Try again." `books-source-read.ts` answers `refused` for that as for a missing right, and trying again never helps. Say "There is nothing to ask here yet" for it.
3. **Many rules over large books show nothing at all.** The record says it: twelve rules over 58,000 entries do not fit the 2 s of a statement. Seven rules go in one statement. Asking fewer at once where there are many rows would show the rules that do fit, and name the others.
4. **`twice` on a source whose entries have lines on several days:** which of them are in the mark still goes by the days chosen, so a longer view can ask again for what was said to be right. Nothing is hidden. The books cannot have it, their entries have one day.
5. **All lines of a finding in one text:** a copied journal of 1,000 lines makes a review of 1,000 pieces in one sentence. Show the first 50 and say how many more; keep all in the mark.
6. **The record** says nothing of the two database snapshots (first note below).

## Notes for the joiner that changed
- **`db/schema.snapshot.json` was not made again after 0425:** it still holds `staff_member_closed_part` without `explain`. `scripts/preflight.mjs` refuses that. Make it and the snapshot of the full replay again when joining.
- Migrations are now 0420 to **0425**. If 0425 gets another number, the older controls that name the file must follow (some 20 evidence files).
- 0425 states the whole function again. If another lane does so too, the later one must hold the lines of both; `closed-parts-kept.test.ts` watches this one.
- Main is still f8fca1f721 and is merged. The one conflict is solved rightly: both imports of the assistant's panel test stay, the second from main's new file. The rest of that merge is what git makes by itself.
- `odd-entries-exam.test.ts` can be red by chance: `ledger_source_lines` (0417, on main) sometimes takes a poor plan, 2.1 s for 928 lines, and the 2 s of a statement run out. The same can meet a person reading any report on the books. It needs a cure of its own; do not loosen the test.
- The parts of `test:unit:core` were not run whole again after the cures; the full run of the batch must.
- As before: readers 309 and 310, `link-set-later` (1), `refusal-words` (2) and TS2742 at `namedRecords` wait for their lanes, and each lane underneath needs its own accepted read.

## Could not check
Nothing was run: speeds, the controls and the browser are read, not seen.
