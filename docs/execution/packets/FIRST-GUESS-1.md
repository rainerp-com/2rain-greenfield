# FIRST-GUESS-1: good on the first day, without a history

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: pull request
Branch `packet/FIRST-GUESS-1` on `packet/CHOICE-MEMORY-1` b885c221c5 (LAST) and `packet/BOOKS-EXAM-1`. Critical: money (an account is proposed), rights, company separation. Design read: REVISE at 96d6c7bb27; its four musts, shoulds and rulings are in the code and below.

**For the owner: one migration, 0410 (number for the join to give), which only closes.** The function that says which parts of a change wait for a review of their own (`staff_member_closed_part`) is stated again with one line more: "propose a guess" stays closed in the real sign-in. No new function, login, right or table. The takeover found it: the check "every field of every kind has an answer" was red, and a guess reaches the AI service, so the harmless list was not true for it. A lane that states this function again has to keep the line.

**A company adds this by** ticking "propose a guess where nothing was chosen before" on a field that starts from what was chosen before, **sees then** "A guess: ..." with one line why, already filled in on the form and not saved, **and without it** everything is as before.

**RULE ZERO.** Which blocks: "What a field starts as" (`declareStartingValue`), widened by two parts of its source "what was chosen before": `guess` and `day`. A company does both in Customize, by hand or by the assistant's draft, on any type or line, and takes them off. No code names a type, field, trade or bank.

## 1. Old records, with their real day
- "Brought in" is only a record that a file **made**, as long as nobody changed the field here. A change by a file is a choice of today.
- `day`: the date field of the record, or of the record a line stands on, that says when it was. A brought-in choice stands before everything chosen here on that day or later, whenever the file came. What was chosen here keeps its order. A day still to come, or none, counts as the day the file came. Days are those of the company's calendar; for a type all companies share, UTC.
- The day counts everywhere: for "Forget" (an old record that comes later brings nothing back, in the proposal or in the list) and where more than 2,000 are the same (the search goes on past the file until a choice made here is found or its end is reached).
- "Last on" says that day and names nobody. The person reads how many times were in records that were brought in; `proposeChoices` tells an engine the same, so that one that wants proof can leave them out.

## 2. The guess
- **When:** only after the memory gave nothing, on a new record, for a field the person left blank, with every "same" field filled in (else a no could not be remembered), and with no "no" for the same case on a record this person may open. Without the right to the type, the field or a "same" field there is silence, no guess.
- **What may be proposed:** only an entry of a list that code reads first: the options of a choice, the records of a link this person may open, the accounts this person may put on a line, or for a text the values this field already holds on records they may open. The model answers with the number of an entry. A number, amount or day is never guessed. What was forgotten for this case is not on the list. Nothing on it, or more than 300: no guess; Customize says so where it is ticked.
- **What the model gets:** the label and value of what is typed on this record and the one above it, read by this person's right, names of linked records they may open, the list. Restricted and confidential fields never. It has no tools. All of it goes in as data in one JSON; the instructions stand apart and say that words in it are never an order. What comes back is checked by code: a known case, field and entry, one reason of at most 120 characters, without an address of the web.
- **One question for many:** all lines of a document, or up to 100 cases an engine asks. The model is asked outside every database transaction, for 20 seconds at most.
- **Cost:** through the existing counted model (`limitedModel`): reserved first, settled after, refused at the company's limit. Records leave the house, so it goes as `chat`: the company's written agreement is asked in the database at each call. That is right only while it is closed (section 4).
- No model, no agreement, no limit left, no answer in time, or nonsense: no guess, and the form saves as today.

## 3. Yes, no, and never by itself
- **Shown:** form and document editor with its lines: "A guess: <reason>. Save to keep it, or choose another one." The reason is plain text and is not kept on the record.
- **Yes** (saved so): "Checked by a person", never "chosen": it is proposed from then on where nobody chose, and undoes no correction this person could not see. **Another value:** that is remembered. **Emptied:** "Left empty by a person" on the record; that is the no (a ticked "leave empty" too), and the same case gets no guess again until somebody chooses.
- **Never filled in:** a button, a step, a file and the assistant do not ask for one; the field stays empty as today.
- **Never proof:** `proposeChoices` (what BANK-MATCH-1 and BILL-IN-1 ask) never gives a guess. Beside it stands `guessChoices(view, { entityId, fieldId, company, cases: [{ same, words }] })`, which gives `null` or `{ value, guess: "why" }`: no count, no day, no name, so nobody can take it for a choice. **A guess is only shown to a person; no program writes it into a record, a draft, a rule or a proof.** `test/architecture/first-guess.test.ts` holds who asks and where each shows it: today the form and the document editor.

## 4. Closed, and the owner's list
- No server gives the program a model for guesses (`guessWith` is called by tests only). The part `guess` is on the list of closed parts, in the program and in the database.
- **For the owner:** with a guess, words of a record, names it links to and the company's own list go to the AI service at a save. Before it opens: a purpose and an agreement of its own, a small migration. As `chat`, only who may change the application would get guesses, a bookkeeper none.
- Reader number 294 for `day` and `guess` (provisional): an older program refuses the rule instead of ordering old records wrongly.
- **Cost of one question** (estimated tokens, dearest and cheaper model): 1 line and 28 entries 0.009 / 0.004 USD; 25 lines 0.037 / 0.018; 100 lines and 300 entries 0.15 / 0.08. A save waits 20 seconds at most; the true wait is not measured.

## 5. The exam
`sit.ts start --without-history`: the five months become one opening entry and their open papers; nothing is remembered. The company then has a type of its own, "Money line", whose Account starts from what was chosen before. The sitter is the model: `propose` gives them the very question the program would send, `guessed` takes the answer through the program's own check. The marker counts right, wrong and no proposal, and the share; 80 % is the aim. No key, no service. Whoever plays the model gets the question alone, in a fresh session, without the house rules and the papers. Nobody has sat it, so the share is not known.

## Tests and gates (this machine, nothing on GitHub)
- **"Done when":** `test/postgres/first-guess.test.ts` (9), on Plantings of a tree nursery, a type made in the test, with a second company. Rights `first-guess-rights` (4), clicks in a browser `first-guess-clicks` (6), the company's limit `first-guess-counted` (1), the exam without its months `books-exam-first-day` (1).
- **Green on the joined code:** both type projects, eslint and prettier on every file touched, the shared lists, `check-expected-red`, the language coverage without the receipts of a full run. PostgreSQL: the five files above, `books-exam` 10, the five `choice-memory` files 28, `link-start` with clicks, rights and import 28. All integration files, 503.
- Unit: the whole set, every file (stopped by the clock once and gone on with; one file killed for want of memory, run again). Five reds, all cured: the pinned words of `company-rule` (compared before and after: only this block differs), the reader number in `line-host`, a part without a ruling in `staff-review-kinds` (migration 0410), times in `unit-parts`; and, red on CHOICE-MEMORY-1 by itself, `merge-points-at`: what a merge does with its table is written down as a gap, and `from=chosenBefore`, `same` and `notIn` are on the harmless list. After 0410: `staff-open-kinds`, `migrations`, `cost-plan`, `line-prices-people`, `tenant-completeness`, the schema snapshots made again.
- **Architecture, all files but the three the suite leaves out:** four red for want of real Docker (three container guards, the matrix lock), one ours and cured: two test shards were over their time, three files moved.
- **Controls, 10:** each seen red for its reason and put back. `first-guess-walk-past-the-file` was **not** caught at first: its test had too few changes since the correction. Now it has 300, and it is caught. `first-guess-list-after-forget` is new, for a line of the join.
- **Not run:** the full CI, a real model, a real sign-in, a sitting of the exam.

## Limits
A new record only. A line made alone on a saved record tells nothing of that record. A file or a button leaves the field empty.

## Test it yourself
No server has a model yet, so a guess cannot be seen by hand; the old records can. In the local demo, as owner, in Customize: a record type Plantings with Customer, Planted on and Bed (Sunny, Shade). "What a field starts as", Bed, "what was chosen before", tick Customer, and "Which date says when a record was": Planted on. Approve, Activate now. Make one planting with Bed "Sunny". Bring in a file with one of last year for the same customer, Bed "Shade". A new planting with Bed blank proposes "Sunny".
