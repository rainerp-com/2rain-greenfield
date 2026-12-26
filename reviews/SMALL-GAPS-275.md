Verdict: REVISE
e0a5cf328aedda333da5d874c251423e69d7ca11

Base 2d55460ef. Read only; nothing was run. One blocking point. "REVISE" is the publish script's word for REJECT.

## Blocking

1. **"Ready to bill" hides new work behind old work that is already billed.** (behaviour)
   `packages/postgres-provider/src/unbilled-lines-read.ts:898-901` cuts a page of 25 out of ALL live records in the ticked stages (`recordsInStages`, :409), oldest first. Only afterwards does it leave out what is billed (`left.status === 'none'`, in the loop below). A record normally stays in "Done" or "Closed" after its bill, so the billed ones collect at the front for good.
   Example: 1,000 jobs done and billed, 3 finished this week and not billed. Pages 1 to 40 say "Nothing this page looked at is known to be left to bill." (`apps/web/src/surface-runtime.ts:7005`); the 3 jobs stand on page 41. It begins at the 26th billed job. The brief asks for "what is done and not billed or billed in part, the oldest first".
   Every view of a page also reads all 1,003 records and their change history again.
   No test has more than one page (`test/postgres/ready-lines.test.ts`). The record says "looks at 25 records a page", but not that the page stays empty.
   Smallest cure: go on through the ordered list until 25 open records are found, with a stated bound per view, and let "next" start where the look ended (the last instant and record), not at page x 25. Or leave out in SQL what the bills already cover in full, before the page is cut. Whole lines, shares and taken stock must keep the answer of `lines()`. One test: 26 or more billed records before one unbilled record, and that one is on the first page.

## Filed (no round of their own)

- A number can be given twice after the letters go back. The next number is the highest that stands in the column now (`module-runtime-interpreter.ts:12989`), and an action writes over the old one. A has C-1, B has C-2; letters become D, B is agreed again and gets D-1; letters C again, or the former release back: the next contract gets C-2, which B's paper carries. `startProblem` does not see it either (`numbersThere`, :13050, reads the column too). The approver reads "is not given again" (`own-numbering.ts:338`), and the brief says "never given twice". Rare: it needs both steps. Take it along in this round: count the field's change history as well, or say it in the sentence.
- `linkedActive` with a line: the linked record is held FOR SHARE, the role line is not (`linked-record-facts.ts:124`, :173). A role set to Inactive at that same moment can miss the check.
- On a later empty page "Nothing that is done is left to bill." is said although page 1 lists open ones (`surface-runtime.ts:7006`). Goes with point 1.
- No control stands on "two links agree at a save"; its PostgreSQL test does cover it.
- Named by the lane and accepted: a machine sold later keeps its old jobs; bringing an archived record back is not refused; an opened record's first action takes its series after the row.

## Read and found right

- Second number: the series lock is held to the commit, so two people get two numbers. A refusal or rollback gives the number back; a repeated press answers from its receipt. A linked step gives the other record its number. Archived records count, each company for itself. Not writable by hand, file or assistant. Moves by a customer's link or by the system are refused at compile. A press and a list take the series before the rows, sorted.
- Ready to bill, amount: the same `lines()` as the page beside the button (shares less what is billed, live drafts and issued bills left out, before tax and said so).
- Ready to bill, rights: record, lines and invoice type are asked per company before anything is read; without them no name, amount or count. The customer's name is read under the person's own rights.
- Two links agree: page, button, linked step, line fill and restore pass `requireStays`; an edit cannot change a link; a merge is refused while something open names the duplicate, and the old name counts as the one that stays. The machine is held FOR SHARE.
- Still active: archived and merged away are both asked; the refusal names the record only to who may read it. A customer's link cannot make such a move (`documents.ts`, `transition.conditions`).
- 0327: both functions are the text of 0325 (0326 states neither) plus only the closed kinds of this lane.
- Company B: the changed pins are the words offered to the assistant. By the diff, not by a run, release bytes stay. Undo of each part leaves stored records alone.
- Controls: rights to the bills, and both parts closed in SQL. The older tests that changed were not weakened.
