# FIRST-GUESS-1: good on the first day, without a history

Status: STOP (paused by the orchestrator's order of 30 December; built, final gates not run)
CI tier: pull request
Branch `packet/FIRST-GUESS-1` from `packet/CHOICE-MEMORY-1` c2dd4811d. Critical: money (an account is proposed), rights, company separation. No migration, no new function, login or grant.

## Paused: where it stands (30 December). The design below is older than its read: where they differ, `claude/review-FIRST-GUESS-1-design` and this block count
- **Built, with the four musts:** `day` and `guess` in Customize; the guess on the form and in the document editor (`first-guess.ts`, `guessAsks`, `guessStarts`, `guessChoices`); a yes is Checked; only what a file made is "brought in", by its day, also for Forget and in the walk; what was forgotten is not guessed; `test/architecture/first-guess.test.ts` holds who asks. Reader 294 (provisional). No migration, grant or login.
- **Built:** the exam's switch `sit.ts start --without-history` with `propose` and `guessed`, and the share of right proposals. Nobody has sat it; no real model was ever asked, so the 80 % is not known.
- **Green after the merge of CHOICE-MEMORY-1 21d1cc28c:** on PostgreSQL `first-guess` 9, `-rights` 4, `-clicks` 6, all five `choice-memory` files 26; unit `first-guess` 5, `choice-memory` 7; types of the PostgreSQL project.
- **Green before that merge, not run since:** `first-guess-counted` 1, `books-exam-first-day` 1 and its unit file 3, `books-exam-marker` 17, `sit.ts` once by hand; 185 of the nearest unit tests, stopped before their end.
- **Controls, 9:** 7 red for their reason and restored. `first-guess-old-beats-new` was red but also broke a test it did not name; that is named now and not run again. `first-guess-walk-past-the-file` was not run.
- **Architecture, stopped before its end, before the merge:** two reds of ours, cured and not run again: the language decision (`decisions/FIRST-GUESS-1.json`) and `record-names` (7 in place of 6, with its reason). Not judged, probably this machine (root, no Docker, short history): 34, 35, 106 to 108, 414, 484.
- **Never run:** eslint, `books-exam.test.ts` after the changes to its door, seat and marker, the whole unit set, integration, `check:language-coverage`. The other type project was not run again after the last small cure.
- **Cost of one question** (estimated tokens, dearest and cheaper model, likely answer): 1 line and 28 entries 0.009 / 0.004 USD; 25 lines 0.037 / 0.018; 100 lines and 300 entries 0.15 / 0.08. A save waits 20 seconds at most; the true wait is not measured.
- **Owner's list:** with a guess, words of a record, names it links to and the company's list go to the AI service at a save. No server gives the program a model (`guessWith` is called by tests only). Before it opens: a purpose and an agreement of its own, a small migration; today only who may change the application would get guesses. The part `guess` is not on the list of closed parts, for that list stands in the database too.
- **Limits:** a new record only; a line made alone on a saved record tells nothing of that record; a file or button leaves the field empty.
- **Next:** merge CHOICE-MEMORY-1 when it says LAST; run the two controls and what stands above as not run; bring the design text in line with its read; then CODE FINAL FIRST-GUESS-1.

**A company adds this by** ticking "propose a guess where nothing was chosen before" on a field that starts from what was chosen before, **sees then** "A guess: ..." with one line why, already filled in on the form and not saved, **and without it** everything is as before.

**RULE ZERO.** Which blocks: "What a field starts as" (`declareStartingValue`), widened by two parts of its source "what was chosen before": `guess` and `day`. A company does both in Customize, by hand or by the assistant's draft, on any type or line, and takes them off. No code names a type, field, trade or bank.

## 1. Old records, with their real day
- A record from a file already counts (it is a person's choice, channel IMPORT). Only its day is wrong: the day it came. So the last file read would beat a correction made here.
- `day`: the date field of the record, or of the record a line stands on, that says when it was. A brought-in choice is put in order by it: before everything chosen here on that day or later. What was chosen here keeps its order. A day in the future counts as the day it came. Without `day` it stays the day it came.
- "Last on" says that day, and names nobody: whoever brought the file in did not choose.

## 2. The guess
- **When:** only after the memory gave nothing, on a new record, for a field the person left blank, with every "same" field filled in (else a no could not be remembered), and with no no for the same case.
- **What may be proposed:** only an entry of a list that code reads first: the options of a choice, the records of a link this person may open, the accounts this person may put on a line, or for a text the values this field already holds on records they may open. The model answers with the number of an entry. A number, amount or day is never guessed. Nothing on the list, or more than 300 on it: no guess.
- **What the model gets:** the label and value of what is typed on this record and the one above it, names of linked records this person may open, the list. Restricted and confidential fields never. It has no tools. All of it goes in as data in one JSON; the instructions stand apart and say that words in it are never an order. What comes back is checked by code: a known case, field and entry, one reason of at most 120 characters, without an address of the web.
- **One question for many:** all lines of a document, or up to 100 cases an engine asks. The model is asked outside every database transaction, for 20 seconds at most.
- **Cost:** through the existing counted model (`limitedModel`): reserved first, settled after, refused at the company's limit. Records leave the house, so it goes as `chat`: the company's written agreement is asked in the database at each call. A purpose of its own would need a migration.
- No model, no agreement, no limit left, no answer in time, or nonsense: no guess, and the form saves as today.

## 3. Yes, no, and never by itself
- **Shown:** form and document editor with its lines: "A guess: <reason>. Nothing was chosen before. Save to keep it, or choose another one."
- **Yes** (saved so): "Chosen by a person"; it is the memory from then on. **Another value:** that is remembered. **Emptied:** "Left empty by a person" on the record; that is the no, and the same case gets no guess again until somebody chooses.
- **Never filled in:** a button, a step, a file and the assistant do not ask for one; the field stays empty as today.
- **Never proof:** `proposeChoices` (what BANK-MATCH-1 and BILL-IN-1 ask) never gives a guess. Beside it stands `guessChoices(view, { entityId, fieldId, company, cases: [{ same, words }] })`, which gives `null` or `{ value, guess: "why" }`: no count, no day, no name, so nobody can take it for a choice. It writes nothing.

## 4. Closed
The part `guess` is on the list of what waits for a review of its own. No server gives the program a model for guesses until the owner says so; the option is there, tested with a scripted model.

## 5. The exam
`sit.ts start --without-history`: the five months become one opening entry and their open papers; nothing is remembered. The company then has a type of its own, "Money line", whose Account starts from what was chosen before. The sitter is the model: `propose` gives them the very question the program would send, `guessed` takes the answer through the program's own check. The marker counts right, wrong and no proposal, and the share; 80 % is the aim. No key, no service.

## Tests
Made-up type of a tree nursery, with a second company, a person kept to their own records, a list they may not open, a paper that gives orders. Controls: never filled in, never in `proposeChoices`, only from the list, only what they may read, company, a no is kept, a brought-in choice never beats a correction.

## Questions for the reader (I go on with the answer in brackets)
1. Is `chat` right as what the call is counted as? (Yes: the careful side. It also means that only people who may change the application get guesses; a purpose of its own is a later migration.)
2. No guess where a "same" field is empty? (Yes; a company that wants one for a line without a party goes by its text.)
