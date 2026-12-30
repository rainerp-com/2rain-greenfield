Verdict: ACCEPT
7319b5eefe83ede7e342a8e10f58d1b06cdd8309

Read: the difference from dc5236b172 (17 files), and in 0412 what the cures touch. Not read: the schema snapshot. Nothing was run; what follows comes from the text of the code and the tests.

## My three musts

1. **A line standing twice after a file is taken back: cured.** `bank_take_back` (0412:557) asks under the lock of the account whether a later statement that stands brought such a line again, and refuses with its name; the review says the same before the yes. Both my examples are tests, and `bl1-never-twice-on-take-back` takes the refusal away. It can refuse once too often (two payments of 40.00 on one day): that costs an order of steps, and nothing is lost.
   Discarding a reconciliation has no such question and needs none: lines typed at a start never change or withdraw another line (`"changed": "other", "missing": "stays"`), so nothing stands up again there.
2. **OFX and amounts that read two ways: cured.** A line in another currency, a correction or deletion by the bank, a cut off list, a second balance and "1.200" are refused by their line; a typed or printed balance that reads two ways is asked.
3. **A small file that holds the server: cured.** Plain searches in OFX, a limit on the length of a day before its pattern, a limit on rows before the columns are proposed; hostile files of 4 MB are in a test with a time.

The rest that was named is in too: more than 200 questions of one kind take no answer, the discard names the later files before the yes, and the owner's list has its two missing sentences.

## Small, no new round

- A line that a later file shows on another day, without a number of the bank, is not compared at a take-back. The note says so.

## Can BANK-MATCH-1 merge it as it is?

**Not as it is: one function has to be joined by hand.** Read against 7f8ef8ed69, where the wall of its must 1 is not yet built.

- **`bank_apply_discard`.** 0413 (line 732) writes this function whole again from the older 0412. Git reports no conflict, and the new part is silently lost: the act no longer records or answers which later statements have to come in again. Carry over three things from 0412: `again jsonb` in DECLARE; the SELECT with `bank_counted_since`, before the lines are let go; `bringInAgain` in the event and in the answer. `bank-lines-reconciled.test.ts:328` goes red if this is forgotten.
- **The wall fits.** Keep the order of 0413: undo the matches, let the lines go, withdraw. Then no withdrawn line has a live match. Taking back a file with a matched line stops earlier, at `bank.linesBound`, through 0413's `bank_line_bound`. A line that stands up again goes to `live = true`, which the wall does not touch; it has no live match, for it could not go while it had one.
- **The finder.** `bank_lines_plan` did not change here, and 0413 does not write it yet, so the cure of must 1 starts from the text of 0412 as it is.
- **Mechanical.** `CLASSIFIED` meets in one line (2689 here, 2694 there: 2695 together, plus what the cures add). The schema snapshot is made anew, not merged.
- 0413 does not write `bank_take_back`, `bank_withdraw` or `bank_lines_review`, so those cures stay. The new control points at `bank_take_back` in 0412 and stays live.
