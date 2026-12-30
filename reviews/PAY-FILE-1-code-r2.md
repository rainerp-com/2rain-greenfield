Verdict: ACCEPT
4a052681360c3cfcb164c071211b90a34da76f3a

Difference a77c91ce26..4a05268136, read with git only; nothing was run. Both musts are cured in code. No new must.

## The two musts
1. **Drafts and voided payments: cured.** `make` (`list-files.ts`) reads the stage of every record inside the transaction that makes the file and holds the records until it ends. A void at the same moment is waited for and seen. A record changed since it was read is refused too, so what is written is what was approved. Posted means open, partly settled or settled, or the stage a post leads to and those after it; any stage it does not know is not posted. What is refused is named with its stage. Every download asks again, before the text is written, and offers to take the file back. The right is asked first, so names go only to who may make a file.
2. **The sum of a hidden amount: cured.** Each stored sum keeps its field, and is told only to who sees that field, on the page and in the source. Who sees only their own records gets no count and no sum. A sum without a field is told to nobody.

The four new controls each match one place in the code and name the test that turns red. The tests cover a draft, a void before, after and at the same moment, a role with "Owed" hidden and a role with own records only, on Reed dues, page and source.

## The shoulds
Built: a kept view without a layout refuses a hidden column; two currencies need a column that writes the currency; the next number is the highest one; one sentence in the form about two views.
Left and written down: a single Issue with "warn" does not tell a change made between the review and the yes. Not a must: "refuse" is asked again, and ticked rows ask again.

## The owner's list
- Two tables, `list_files` and `list_file_rows`, without any login: which records stood in which file, who made it, who took it back. New in it: beside each sum, the name of the field it adds up. No account number.
- `list_file_make`: notes that a file was made. Unchanged.
- `list_file_take_back`: notes that a file no longer counts. Unchanged.
- `list_files_read`: lists the files made, never what they say. Changed only in its order: those of one view come by number. Same right, same columns.
- Two inner functions given to nobody keep a made file as it is, and tell the maker's name only to who shares a company with them. The record says so now.
- No new right, role or login. That a record is posted, and who is told a sum, is asked by the program and not by these functions.

## At the join
As before: 0408 becomes 0424; readers 293 (twice) and 294 and shards 743 and 753 are provisional.
