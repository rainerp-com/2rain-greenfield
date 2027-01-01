Verdict: REVISE
6ca6839d0880d96f92617e1f382246357119a017

Read: `git diff 955b5576ec 9f3272be1`, and then what is new, `git diff 9f3272be1 6ca6839d08`. Git only, nothing run. No migration, and none is needed.

## Must
1. **Somebody who may not see the figure is told something by it.** In `docgen-capability-executor.ts`, line 839, `if (copied?.problem) refused(copied.problem)` stands inside the first read. `seesWhatIsLeft` is asked only after that read, although its comment says "before anything is said of it".
   - Such a person reads "Line 1: what it has cannot be worked out, because something it counts is empty". The sentences on the unit and on an answer without a partner name only lines that are still short, so they tell which line is not complete. Whoever may also change what the line needs can try numbers on a line with another unit: the answer changes from one sentence to the other exactly at the hidden figure.
   - Cure: carry the problem out of the read, as the press for linked records does already, and refuse with it after `seesWhatIsLeft`. Test: the person without the right, on a line whose figure has no value, reads LEFT_UNSEEN and nothing else.

## Cured since the first commit
At 9f3272be1 a button made in the form did not write the link by which its lines count, so every press copied the same rest again. The author found it too. At 6ca6839d08 the form writes the link (`shortfallLink`), and a button that may be pressed again is refused where its figure does not add up what it makes (`shortfallCountsProblem`, in the change and in the compiler). The unit test compares the whole list that the form drafts, and a click test makes the button and presses it twice.

## Shoulds
1. One press for many linked records: `seesWhatIsLeft` takes any one line of all of them (`LIMIT 1`, no order). If it is a line of a linked record this person may not open, the whole press is refused, with the wrong reason, though "N more you may not see" was the answer until now. Which one it is, is chance. Ask it of the records that `planLinked` leaves, or take one line of each.
2. A figure that is too large has no value either, and the sentence then says that something is empty. Say "has no value now".
3. A total with a condition ("only checked lines") passes the new check, though a fresh line may not meet the condition; then every press copies the rest again. The form has a hint, but the approver's sentence still promises that two presses never both take the rest. Leave that promise out where a total behind the figure has a condition, and say what happens.
4. A figure made of totals over two different links of the new line cannot be made in the form: no link is chosen and the refusal gives no way out. A change written by hand passes with either link, also with the one through which the field is not added up. Ask for the link of the total that adds up the field.

## Looked at and found right
- Rule zero: no type, trade or page is named in the program; the proof is on made-up types.
- Two presses at once: the figures are read before the lines and compared again under the key of the source and of each linked record. A change in between gives "Something changed". A linked record added by hand in that moment is not held; the record says so.
- The same press again answers from its receipt. A figure without a value is refused. Archived lines and lines of another company are not counted, as on the page.
- Own records: a total over them stays withheld in this read, and so does a figure made of it.
- Going live over records: only totals worked out at the look are let through. Any stored rule that reads one, through any number of figures, in the old or the new release, still refuses; approval and the swap ask again.
- `apply/lifecycle.ts`: the field taken out is the one made from the lifecycle, which had to be equal to it already. Nothing of the company's is lost.
- No test left the lists of CI; two unit files were added.

## For the owner
Nothing new to decide. What opens is as the record says, once the must is cured.
