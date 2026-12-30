Verdict: REVISE
27891ef349c5e3382b89c8bc62174342703ae875

Read with git only, the difference from 238ff6f816; nothing was run. Rule zero is met: one more source in "What a field starts as", one source for lists, one button, no type or field known by name. Nobody is told what they may not see, and no company gets a choice of another: I found no hole there. Three things are wrong in what counts as a choice, and in forgetting.

## Musts
1. **Saving an old record for another reason makes its choice the newest again, and brings back what was forgotten.** A form sends all its fields when a saved record is saved, also the ones nobody touched, and the change then holds them with the same old and new value (`updateChanges`; `billing-corrected.ts` compares the two for this reason). `chosenAt` and `walkedBack` only ask whether the field stands in the change (`wrote`). So:
   - An old bill has 6010, a newer one was corrected to 6050. Somebody changes the remark on the old bill in the form: 6010 is proposed to everybody again.
   - 6010 was forgotten. The same save has a higher number than "up to which change", so 6010 is back, though nobody chose it.
   - The assistant or a timed step sends the field unchanged: the last writer is now the program, and a person's real choice stops counting.

   The record says "An edit of another field is no choice". The test edits with the remark alone, which no form does.
   Cure: a change counts only if the field, or the words beside it, has another new value than old value; in both statements. Tests: save the old record with all its fields and a new remark, after a correction and after "Forget"; the same by the assistant. A control for it.

2. **What the assistant writes in a chat stands on the record as "Chosen by a person", and nobody can say yes to it.** The chat writes in the name of the signed-in person, by the channel AGENT, without a delegation. `#startReads` looks only at the delegation and the standing authority, so it takes this for a person. The count is right, because it reads the channel. But the words on the record are false, and a yes is only taken where the words are "Filled in by the program, not checked yet". A person who opens the draft and saves it changes nothing: the choice never counts, although they checked it. That is the way most drafts of the assistant will come. The test (`byAssistant`) looks at the value and leaves out the words.
   Cure: decide the writer by the channel of the request as well, with the same list as `WRITER`, in one place for both. Test: the assistant writes a value, the words are "Filled in …", a person saves the form, the words are "Checked by a person", and it counts.

3. **What was forgotten stays in the list as an empty row.** The statement of the list knows nothing of the table of forgotten choices; `shown` then gives no answer for the row, and the list block keeps a row without an answer. After "Forget" the row still stands there with "Field" and "About", nothing else, and a button "Forget" that says it was not found. It is counted, it stays for good, and it takes from the 50,000. The same happens to a choice that is too far back, and to one that only the program wrote. The test does not see it: it filters the rows by a text that an empty row does not have.
   Cure: leave these rows out before the block counts and cuts its page. For a choice that is too far back, say so in words in place of blanks. Test: the number of rows, and all of them, before and after "Forget".

## Shoulds
1. **A correction between the proposal and the save.** The form shows 6010; a colleague corrects to 6050; the first person saves what they were shown. The server asks again, finds 6050, and calls 6010 "Chosen": the correction is undone by a yes. Let the form say which value it had proposed; the same value saved is "Checked".
2. **Rights kept by the view alone** (`asked` in `choice-read.ts`). If one page reads this list for two companies, the second answer replaces the first, and the rows of the first are described with the "own records" of the second. I found no page that does so today. Keep them by view and company.
3. **More than 2,000 lines the same, made by a button together with their record.** Such lines have no change of their own, and `walkedBack` only looks at changes of the line's type. They are never found, also when made today. Look at the changes of the record above as `chosenAt` does, or name it under Limits.
4. **A yes in the chat.** With a person's yes to the plan the change names no approver, so it is "not checked". That is the careful side; say it under Limits, where the record now says "With a person's approval on it, it is checked".
5. The untested approval (`approvingHumanId`) gets its test together with must 2.

## The three musts of the design
1. Who chose: the count, yes; the words and the yes, not yet (must 2); the day of a choice, not yet (must 1).
2. Neutral words: cured. The words tell nothing of other records; how often, when and by whom is worked out for the person who asks, the name by the rule of the History.
3. One function in place of the fact: cured. `proposeChoices` takes the rights of whoever asks, writes nothing, marks "only suggested". No right and nothing found give the same answer.

## What I checked and found right
- Own records are in the statement itself, for the type and for the record a line stands on; a field that is not shown gives no proposal; a linked record that cannot be opened is passed over; a line on somebody else's record tells nothing.
- The company is in every statement, also in the table of forgotten choices. A type all companies share has one memory, and "Forget" says so.
- A proposal is no proof: an account and a field that decides something can only be suggested, and outside a form they stay empty.
- "Forget": the rights are asked at the button, at the review and at the yes; chosen again since: refused; the same form twice: once; no record is touched; only fingerprints are kept.
- The controls break what they name. Missing are those for musts 1 to 3.
- Joining: main at b4d5630f7b has nothing this branch lacks, and there is no conflict. 0408, 0409, reader 293 and the test group 859 are free there (858 exists and is shared); look again if another branch lands first.

## The owner's list
From the migrations, the list in the record is complete:
- One new table: what was forgotten, for which company and field, up to which change, when and by whom. No value can be read in it.
- The login of the running program may read it and add to it. Nobody may change or remove a row.
- One index on the changes. Every saved change of every company writes a little more, also without this part.
- No new function, no new login, no new right for a person.
- To add, as it is a choice: whoever sees all records and may change the field can forget a choice for everybody in the company; for a type all companies share, for all companies, with the right in one of them.
