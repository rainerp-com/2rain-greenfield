Verdict: REVISE
96d6c7bb27e52981522809b228d2b13457b5c768

Read with git only, against CHOICE-MEMORY-1 at 27891ef349 and its cures as ruled; nothing was run. Rule zero is met: two parts more in one source of "What a field starts as", for any type and line, set and taken off in Customize. The base is right: code reads the list, the model names an entry of it, a guess never stands in `proposeChoices`. Building goes on with the cures; the code read checks them, no second design read.

## Can a guess book by itself?
Not by anything on this branch: no button, step, file or assistant asks for one, a counted call needs a live sign-in, so a routine without a person gets none, and the four parts of "exact proof" of BANK-MATCH-1 do not ask the memory at all. One way stays open for later pieces: must 1.

## Musts
1. **A guess could become a value on a record through `guessChoices`.** "It writes nothing" binds only the function. An engine that asks it can put the answer into a draft. There it reads "Filled in by the program, not checked yet", like a remembered value; that it was a guess is gone, and a later act that books drafts cannot tell.
   Cure, as a rule in the record and in the function's own words: a guess is only shown to a person; no program writes it into a record, a draft, a rule or a proof. Only a person's save does. An architecture test holds the short list of who calls `guessChoices`; whoever adds a caller has to say there where it is shown.
2. **A yes to a guess must be "Checked", not "Chosen".** "The memory gave nothing" means: nothing on records *this person* may open. Somebody kept to their own records gets a guess of 6010, saves it, and as "Chosen by a person" it is the newest choice for everybody. It undoes a correction to 6050 they could not see. That is must 1 of CHOICE-MEMORY-1 again.
   Cure: the form says which value it had shown (the cure already ruled there); the same value saved is "Checked by a person". The memory works from then on all the same: where nobody chose, the last checked one is proposed. Test: the guess of a person kept to their own, after a correction by a colleague.
3. **Old records that come in later win where they must not.** They get the newest numbers of storing, and three things go by that number:
   - *Forget:* it holds "up to this change". A file read afterwards brings a forgotten 6010 back, though its day is years ago.
   - *More than 2,000 the same:* the newest changes are walked back until a person's choice is found. After a big file these are the old records, and the walk stops before it reaches the correction made here.
   - *A file that changes records that are there* also goes by the channel IMPORT. Somebody who corrects 40 accounts in a spreadsheet and reads it back chooses today; by the record's day the correction would count as old.

   Cure: "brought in" is only a record that a file *made*, as long as nobody changed the field here. It is compared by its day everywhere: with the day something was forgotten, and in the walk, which goes on past brought-in ones until a choice made here is found or its end is reached. A change by file is a choice of today. One test for each.
4. **A guess may propose what was just forgotten.** After "Forget" the memory gives nothing, so the guess starts, and 6010 is on its list. The page had said "Then nothing is proposed for these values".
   Cure: what was forgotten for this case is not on the list of the guess, and the page says "Then no earlier choice is proposed".

## Does old history count as a person's choice?
**Ruling: yes, it counts and is proposed, as a kind of its own: "brought in".** People did choose it, in the old program, and without it the first day is empty. But nobody here looked at it, so: it never beats a choice made here on that day or later; `proposeChoices` says how many of the times were brought in, so that an engine that wants proof can leave them out; the person reads "6 times in records that were brought in, last on ...", without a name. What a file brought in with the field empty is no choice and no "no".

## Shoulds
1. **No right is not "nothing".** The memory answers both alike, on purpose. A guess is asked only where the person may read the type, the field and every "same" field; otherwise silence, as today. Else somebody gets values proposed for a field that is hidden from them.
2. **"Nothing was chosen before"** is not true for who sees only a part. Say "A guess: ... Save to keep it, or choose another one."
3. **The no** is looked for on records this person may open, by the same way as the choices. A box ticked "leave empty" counts too: that is fine, say it.
4. **What goes out:** also the values of the record above are read by this person's right, not taken from the page. The reason is shown as plain text and not kept on the record.
5. **The list of a field** comes from where its form takes it, for accounts too, so that no code asks "is this an account". More than 300: say so in Customize when it is ticked, not by silence.
6. **The cost** is not in the design, and the brief asks for it: tokens and price for one line, 25 lines and 100 cases with 300 entries, and what a save waits.
7. **A reader number of its own** for `day` and `guess`: an older program would leave them out without a word and order old records wrongly.
8. **The day** is that of the company's calendar; for a type all companies share, UTC. Say it.
9. **The exam:** whoever plays the model gets the question alone, in a fresh session, without the house rules and the papers. Else the share says how good the sitter is, not the program. It measures right proposals; "none booked wrongly" needs the pieces that book.

## Its two questions, as rulings
1. **`chat`: yes, as long as it is closed.** It is the only purpose whose agreement is asked at each call. But it is not what it should open with: the company agreed to a chat, not to a question at each save, and only who may change the application gets a guess, so a bookkeeper gets none. Before it opens: a purpose and an agreement of its own, a small migration, on the owner's list. Until then the record says who gets none.
2. **No guess where a "same" field is empty: yes.** An empty field is no case, so neither a yes nor a no could be kept.

## The owner's list
No migration, function, login or right of a person. To name: with this part, words of a record, names it links to and the company's list go to the AI service at a save; closed until the owner says yes; then the purpose of its own.

## Too big?
No. If it gets tight: old records with their day first, the guess second, the exam last.
