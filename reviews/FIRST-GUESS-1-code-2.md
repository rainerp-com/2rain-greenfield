Verdict: ACCEPT
0f91cb195e6889ceef1d399b7dfd86b09f5ab8d5

Second read of the cures: `git diff 0f5ee41488 0f91cb195e`, with git only. Nothing was run, so "tested" below means: the test is there and proves the sentence as it is written.
The merge 0f5ee41488 is exactly what git makes of its two parents by itself: nothing was slipped in by hand.

## Musts
None.

## The must of the first read: cured
- `mayGoBy` (module-runtime-interpreter.ts:10583) is the one question about the record above. The memory asks it (`rememberedFor`, 10629) and the guess asks it (`guessAsks`, 3103). In the guess it stands before `sameValues`, before the memory is read and before the list is read. So whoever may not open the record above gets nothing, the same nothing for every record, and no model is asked. There is no different word, and no read that depends on what stands on that record.
- By each way a line can name its record:
  - **New form and pop-up:** the link is in `relations`, nothing is typed above, so the question is asked.
  - **The editor of a paper with lines:** what is typed above goes by what is typed; a field above that this person is not shown is left out, so it counts as empty and no guess is made.
  - **A saved line, a button, a step, a file, the assistant's draft:** they come by the save and the memory, with the same question; none of them asks for a guess.
  - **A line on a line:** the rule goes one step up, and that step is judged by the rights of the type it is on.
  - **The link left out:** answers no.
  - **An engine with values and no record** (`given`): there is no record to tell of.
- Test: "a new line on a record that is not theirs is told nothing, chosen before or not". It asks for a machine with an earlier choice and for one without, and asserts for both that nothing came and that no model was asked. For the person's own job a guess does come, so the test cannot pass by silence alone.

## The shoulds that were ordered
1. **Words that stay in the house:** done. Restricted and confidential fields (unit test and control), a field some role is not shown, typed or above (PostgreSQL test and control), and what is hidden above in the editor (browser test). The record says openly that the editor's own filter has no control, because the program leaves the field out as well. That is right: two locks, one of them proven.
2. **Class of the guessed field, and of the names of linked records:** done (`open`, `openNames`, line-totals.ts:4100). A guess for such a field is refused when it is set up. The refusal is tested for a field, not for a link whose records are called by a restricted field (should 2 below).
3. **Names through a names-only right:** done, `readRecordLabel(..., acceptNamesOnly = false)`, with a test and a control.
4. **One clock:** done. One signal for all questions, and none is sent after one without an answer. Tested with a model that never answers.
5. **Asked once, only for what the form shows:** done, with one gap (should 1 below).
6. **No transaction waits for the model:** done and tested in a page with an open snapshot, by looking in the database while the model is asked.
7. **The architecture test** now holds `guessWith` and `countedGuesses` (no caller at all) and the program that writes records.
8. **A bare address** ("pay.example") is dropped from the reason; tested.
10. **Reads:** they stop at 301 and sort nothing whole. Tested at exactly 300 and 301, for a text and for a link, and for many records with few values.
11. **Screen reader:** the line is tied to its box on forms, for links and in the editor; tested in three places. The search box for a link in the editor has the same tie without a test of its own.

## What a form without a guess now does otherwise
- A link that starts from something names its explaining line to a screen reader (`aria-describedby`). Nothing else on the page changes.
- `errorFor` gives the same attributes and words as before when nothing was proposed.
- `suggestionsFor` no longer asks for guesses when no field has the tick; before, it asked and got nothing. What is suggested from links and earlier choices, and when the form comes back, is the same.
- The hidden mark `guessed:` is written only for fields a guess was asked for. It holds a fingerprint of what the person typed, not the words. Somebody who changes it only causes one question more or less.

## The two shared files
- `semantic-operation-gateway.ts`: one optional part more in a question (`shows`). Only the form and the editor fill it in; nobody else builds such a question.
- `record-labels.ts`: `readRecordLabel` has one more argument, and its default is the old behaviour. It is called in two places: by `readRecordLabels`, unchanged, and by the guess. All other screens go through the first.

## The controls: four, not five
The order speaks of five new ones; the commit, the record and the list of controls have four. Each is red for its own reason:
- `first-guess-record-above`: the question is taken away; the machine without an earlier choice then gets a guess ("it told which machine ...").
- `first-guess-restricted-words`: the class is no longer asked; the restricted "Name" is told.
- `first-guess-hidden-words`: "Quay 7" reaches the model.
- `first-guess-name-only`: the name he may only read reaches the model.

I counted all 668 older and new controls that point into the changed files: each text to be replaced still stands there exactly once. That includes `choice-memory-record-of-the-line`, whose code moved into the shared function.

## Speed on 200,000 records (the record's own figures)
A text with more than 300 values went from 0.23 s to 0.06, a link from 0.14 to 0.08. A text with 20 values went from 0.10 to 0.13, because it must be read to its end. That is acceptable, and it happens only where a guess is ticked. The 0.6 s right after moving over is the memory's own walk, the same with or without a guess, and the record says so.

## Shoulds (none holds up the join)
1. **A guess that goes by a field which was itself proposed never comes.** This is new with these cures. Example: Bed is guessed by Kind, and Kind is proposed from an earlier choice.
   - At the first press Kind is still blank for the guess, so none can be made, yet Bed is marked as asked (surface-runtime.ts, `guessed`).
   - At the second press Kind is filled in, but the fingerprint leaves proposals out, so it is the same and Bed is not asked.
   - The same happens in the editor, from the paper to its lines: `above` is worked out before the paper's own proposals are put in.
   - It does no harm: the field stays empty, as without a guess.
   - Cure: give the question the values the memory has just proposed, and work out `above` after the paper's own row. Then it also needs no extra press. One test.
2. **One test more:** a guess for a link whose records are called by a restricted field is refused. Today only the refusal for a field is tested.

## For the joiner
- No change to the database in these cures; still one migration, 0410 by a provisional number. It must come after the last one on the join (main stands at 0415, BATCH-291 at 0419). The function `staff_member_closed_part` must be taken from the last migration there that states it, with the row for `declareStartingValue`, `$.**.guess`, added. Taking this packet's text as it stands would open again what the later ones closed (the formulas).
- Conflicts with BATCH-291, by a trial merge: `.github/workflows/ci.yml`, `component-registry.ts`, `schema.snapshot.json`, `package.json`, `declare-starting-value.ts`, `module-runtime-interpreter.ts`, `run-matrix.sh`, `record-names.test.ts`, `repository-hygiene.test.ts`, the tenant manifest, `company-rule-pins.json`, `reachability-producers.ts`, `unit-part-seconds.json`, `g16-linked-reads-s2.test.ts`, `line-host.test.ts`.
- In `module-runtime-interpreter.ts` keep `mayGoBy` in both places. After the join, run `first-guess-record-above` and `choice-memory-record-of-the-line` again.
- Reader number 294 is still provisional; compare it with the highest one on the join.
- Eight of the older controls were not run again after the cures; their texts still match.

## For the owner
Nothing opens with this, and nothing leaves the house: no server is given a model for guesses, and a test now holds that.
