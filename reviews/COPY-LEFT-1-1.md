Verdict: REVISE
9f3272be19219bac0fd4ae349e6e0c79aac51a13

Read: `git diff 955b5576ec 9f3272be1`, git only, nothing run. No migration, and none is needed.

## Musts
1. **A button made in the Customize form copies the rest again at every press.** The total of a line ("Came so far") counts only records whose line links to that line. The button fills that link only when its list has `backLink`, and the form never sets it: `listOf` in `packages/customization/src/document-generation-draft.ts` (`documentGenerationMember`, about line 1039) writes `from`, `to`, `map`, `short` and `only`. The link cannot be chosen as a copy either, and the draft for the assistant goes the same way.
   - What happens: 20 wanted, 12 came. Press: 8 in a crate whose line points at nothing. The total stays 12. Press again: 8 more, and so on. Nothing says so. The form and the approver's sentence promise the opposite ("two presses at once never both take the rest", "if nothing is left the button says so"). Step 3 of "Test it yourself" would fail as it is written.
   - Why no test saw it: `copy-left-press` and `copy-left-goes-live` use a patch written by hand with `backLink` on the lines. The form test in `copy-left.test.ts` compares `short` alone.
   - Cure: where what a line has is a figure, the form and the assistant's draft fill the link of the new line that the figure counts by (or ask, when there are several). Where none of the totals behind the figure counts by the link the button fills, refuse it in words, or say in the form and in the approver's sentence that every press copies the same again, without the promise. The same answer for a hand-made change. Tests: the change that the form drafts is what gets installed and pressed twice; a figure that does not count what the button makes.
   - `copy-left-own` uses such a figure on purpose ("In parcels"); adjust it to the choice made.
2. **Somebody who may not see the figure is told something by it.** In `docgen-capability-executor.ts`, about line 836, `if (copied?.problem) refused(copied.problem)` stands inside the first read. `seesWhatIsLeft` is asked only after that read, although its comment says "before anything is said of it".
   - Such a person reads "Line 1: what it has cannot be worked out, because something it counts is empty". The sentences on the unit and on an answer without a partner name only lines that are still short, so they tell which line is not complete. Whoever may also change what the line needs can try numbers on a line with another unit: the answer changes from one sentence to the other exactly at the hidden figure.
   - Cure: carry the problem out of the read, as the press for linked records does already, and refuse with it after `seesWhatIsLeft`. Test: the person without the right, on a line whose figure has no value, reads LEFT_UNSEEN and nothing else.

## Shoulds
1. One press for many linked records: `seesWhatIsLeft` takes any one line of all of them (`LIMIT 1`, no order). If it is a line of a linked record this person may not open, the whole press is refused, with the wrong reason, though "N more you may not see" was the answer until now. Which one it is, is chance. Ask it of the records that `planLinked` leaves, or take one line of each.
2. A figure that is too large has no value either, and the sentence then says that something is empty. Say "has no value now".

## Looked at and found right
- Rule zero: no type, trade or page is named in the program; the proof is on made-up types.
- Two presses at once: the figures are read before the lines and compared again under the key of the source and of each linked record. A change in between gives "Something changed". A linked record added by hand in that moment is not held; the record says so.
- The same press again answers from its receipt. A figure without a value is refused. Archived lines and lines of another company are not counted, as on the page.
- Own records: a total over them stays withheld in this read, and so does a figure made of it.
- Going live over records: only totals worked out at the look are let through. Any stored rule that reads one, through any number of figures, in the old or the new release, still refuses; approval and the swap ask again.
- `apply/lifecycle.ts`: the field taken out is the one made from the lifecycle, which had to be equal to it already. Nothing of the company's is lost.
- No test left the lists of CI; two unit files were added.

## For the owner
Nothing new to decide. What opens is as the record says, once must 1 is cured.
