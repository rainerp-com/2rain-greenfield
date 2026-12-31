Verdict: REVISE
75ec6ec6c4d81e9d7acb1a6c58b60aec9d0dec68

Read with git only: the difference from eb97c080cb, and what it touches. Nothing was run.

The core is right: the words, the check number, the change of the text, the ways without a person, and the locks. Three places round it are not.

## Musts

**1. After the person has ticked "I agree", the last page says that nobody agreed, and keeps back what else had to be read.**
- Where: `previewMoveRefusal` (`module-runtime-interpreter.ts:4550-4615`) asks `requireConditionsMet` with a press that has no channel and no ticked words. So `wordsAgreed` is always unmet there. `previewMoveStop` (`semantic-operation-gateway.ts:3255`) calls it as soon as the same action also refuses for one of `billsPaid`, `creditLimit`, `partsBack`, `partsBilled` or "nothing has it".
- Example: "Hand over" asks that the bills are paid and that the terms are agreed to. All is paid, the person ticks the terms, and the page with Confirm says "Hand over is not possible now. Nobody has agreed to “Terms” ... nothing can do it for them". Confirm works all the same.
- Worse: `wordsBeforeMove` (`surface-runtime.ts`, `if (stop) return [stop]`) then says nothing else: no money held, no unbilled work. Where the action also lets a record through over the credit limit, the figures are not shown either, but the yes to them goes along (`FIGURES_SEEN`, `surface-runtime.ts:12936-12950`). That is a yes to figures nobody saw.
- The approver of an action with "nothing has it" reads the same false sentence in place of the warnings (`approval-card.ts:660`).
- Cure: leave `wordsAgreed` out of what `previewMoveRefusal` asks; the page asks for the words itself. The assistant may still be told, as a sentence of its own. Tests: bills paid and words on one action, after the tick; the same with a credit limit that may be passed, whose figures must stand on the page. One control.

**2. From a board nobody can agree: the person ticks, and gets a refusal.**
- Where: Confirm on a board carries its yes (`confirmationGrant`), so `wordsBefore` comes only then. Its page drops that yes (`wordsQuestion`, the filter on `confirmationGrant`) and sends `boardAction=confirm` on. `boardTask` (`board.ts:523-532`) refuses a confirm without it: "Review this move before confirming.", 403. Actions of a lifecycle all want a yes (`lifecycle.ts:394`, `:843`), so this is every such action.
- Harm: the page says "Your name, the time and these very words are kept with the record". Nothing is kept and nothing is done, each time anew.
- Cure: either go back into the review of the board with the ticks (its grant must then hold them), or show no box on a board and say where to do it, as a record that others follow does there. By clicking: a card moved on a board to an action that asks for words.

**3. A yes in one company counts for a record of another company with the same ID.**
- Where: `agreedBefore` (`words-agreed.ts:64-82`) looks by type and record ID, and never by company, although `given.company` is there. The same ID may stand in two companies: the key of a table holds the company (`storage.ts:853`), a new record takes its ID from whoever sends it, and `test/postgres/structure-read.test.ts:161` makes such a pair by the ordinary way.
- Harm: the action goes on in company B with no page and no yes, on the word of a person in company A. The order says "of another company likewise [refused]". `wa-another-company` proves only that the words are not shown across.
- Why now: the change document does not say the company and can never be changed. A yes kept without it cannot be told apart later.
- Cure: keep the company in the entry of the yes and ask for it in `agreedBefore`; for a type without a company, that there is none. Test with one ID in two companies, and a control.

## What holds

- **The words kept are the words shown.** The tick travels as the check number of the text that stood beside it. The press compares it with the design it runs under, and writes the whole text from there only if the two agree (`agreedNow`). The number covers action, version, language, title and text, by the one function of the signature papers. The kept entry holds all five, so it can be worked out again.
- **Changed in between:** nothing kept, nothing done, new words with an empty box; also at the last press. Going back to an older text is a new version.
- **Two people, twice, a stop:** one wins by the record's revision; a second press reads the answer of the first; the yes stands in the transaction of the action and goes with it.
- **Taken back, corrected, copied, merged:** a yes stays when the action is undone or the record is changed, and the approver's sentence says it holds until the words change. A copy and the record that is left after a merge are asked anew.
- **Other ways:** workflow, clock, assistant, import, app, a step of another action and ticked rows agree to nothing and are told where a person does it. A step gets an input of its own, without the ticks. No yes is written for somebody who did not give it. Where an approval is needed, the presser agrees, not the approver. An action a customer decides by a link cannot carry the rule at all. No way for outsiders was added.
- **What somebody learns:** the words only when they may make the action, on a record of that company. The refusal names the record by the reader's own right. That a condition holds can be told from being asked, as for every kind of A1.
- **Closed:** `STAFF_PARTS_CLOSED` and `onNoForm` in the program, `staff_member_closed_part` and `staff_part_waits` in the database, alone and in a set, a control for each. The text of `staff_member_closed_part` is that of 0420 with these two lines more and nothing less; the change in place of the other stops if its text is not there once. The picture of the database differs in just these lines.
- **Old controls:** 23 entries in 22 files (21 older ones and A1's) change one thing, the file name from 0420 to 0421, as they must. All 9,041 texts in `test/evidence` are found exactly once.
- **RULE ZERO:** any type with actions, by the form or the assistant; tests on made-up types.

## The owner's list

Complete and right: no table, login, role, right, setting or new function; two functions get one line each. Nothing opens.

## Shoulds

1. The history shows title, text and check number, but not version and language. The reader cannot work the number out again, and nobody compares it for him. Show both, and say it where the kept words do not give their number.
2. A Task of several steps does the first ones and is refused at the one that asks for words. Say it in the review of the Task, as is done for "nothing has it".
3. "“Deposit” is not the text you were shown any more" is also said when Deposit was never shown, only other words were ticked (`wordsAgreedFact`: any ticked number is enough). The test takes either sentence. Say it only of words that were ticked in another version.
4. The comment above `onNoForm` names every part but this one.

## What I could not check

- That the tests pass and each control reddens for its own reason. The record says so; the texts fit. `wa-another-record` and `wa-nobody-agreed` are thin but true.
- Musts 1 and 2 are read from the code, not clicked.
- The measured times.

## For the joiner

1. `staff_member_closed_part` is restated whole here from 0420. Never carry the text over: write it from the last one at the join (296, 297 and what follows) plus the rows of A1 and A4, in one restatement; then point the 23 entries and `wa-closed-sql` to that file.
2. `staff_part_waits`: the line looked for is the one on LINK-DAYS-1. See that it stands once after 296 and 297; never loosen the check. The file name in `wa-closed-in-a-set-sql` follows the number; it stays on the list of those looked at by hand.
3. Reader number 310 is taken: 296 goes to 323. It must be above A1's new one.
4. Migration 0421 is also A2's; shards 881 to 883 meet A2's. 296 goes to migration 0442.
5. `closed-in-sets.ts` of A5 needs a shape for `kind=wordsAgreed`; it is not one of those that are open in a set.
6. `move-condition.ts`: keep `words:` in the "each thing once" key beside the branches of 294, 296 and A1.
7. A2's reader must answer `wordsAgreed` by `agreedBefore`, with the company of must 3.
8. Make anew: picture of the database, `staff-kind-fields.json`, the pins of `customerBWords`, `CLASSIFIED`.
