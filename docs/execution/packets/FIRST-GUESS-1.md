# FIRST-GUESS-1: good on the first day, without a history

Status: DESIGN
CI tier: pull request
Branch `packet/FIRST-GUESS-1` from `packet/CHOICE-MEMORY-1` c2dd4811d. Critical: money (an account is proposed), rights, company separation. No migration, no new function, login or grant.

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
