Verdict: ACCEPT
f97f08017afe6d08caeaf310cf3ec5289a86c198

Read with git only: what the merge 5362121a9d settled by hand, and what changed after it. Main itself was not read again.

## Musts
None.

## What was looked at, and holds
- **The four migrations** are the same bytes as at 24ca2bebca, under 0408 to 0411. Main has not written the two workflow functions again since 0394, so the lines that `person_asks` replaces are still there. No function is written whole a second time.
- **The owner's part, counted again** from the two pictures of the database (main against this head): 55 new functions (36 + 19), 2 changed (`workflow_proposal_rows`, `workflow_unanswerable`). The list is complete.
- **A list read behind a record.** It goes in the order of the ids alone; any other order, a count or a sum is refused at the door, so no record can be skipped. The page is cut at one row more than asked, so "there are more" stays right. Rights, company and filters stand in the first step, before the cut.
- **Currency (e9552dd16f).** The platform's own table decides what a currency is. The second question is untouched: the company's default, a record that was read, or the person's word. A made-up code stays refused, and one that nobody named too.
- **`composition-root.ts`**: the kept chats, their worker and the jobs are there once; the switch of the built-in orders is out.
- **A refusal in a job** loses only a code that the error itself carries, never a part of the sentence.
- **Bills by the AI on a company's own type** (`bulk-agent`): two bills, two entries, 300.00 owed; the second job books nothing. The sum is counted in the books, not in the answer. The bill without a line is "not done".
- **The control `bulk-shipped-stock-in-its-order`** names the reason that is true now.

## Shoulds
None that change something. When batch 289 is merged, look once more that it does not write one of the four functions again that `person_asks` changes; the record says so already.

## Not read
Main; the recorded pages and the pins line by line; the time of the speed measure (`own-pages-speed`) beyond its new rule. Nothing was run.
