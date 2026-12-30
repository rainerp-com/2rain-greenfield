Verdict: REVISE
d31341bb224749bfe1ddb124b6fd130fe80e3bc4

Read with git only: the design, its brief, the notes of the sitting, and the reading code it changes (`session.ts`, `sources-answer.ts`, the ledger's report, the proof of BOOKS-ASK-1). Nothing was run. The one rule ("the mark points right behind the last row that was given") is right and cures the lost invoices. Four things are missing. With them written into the design as below, **no second read of the design is needed and the lane goes on**; the code read checks them.

**RULE ZERO:** holds. No block, page or type; every rule goes by the kind of answer, and the tests stand on made-up types.

## Musts
1. **A view of a list still gives more rows than the view shows, without a word.** `#list` takes from a view its plain values and its order only. What the view says beside them (`open`, `before` today, a band of a figure, covered or short) is dropped, and the contract does not name it either. "Overdue" then lists every record, all pages of it, each exactly once. The bulk change already guards against this (`#selected`: it takes `before` along and refuses the rest), and so does the Today figure. Also a filter on a field that the view fixes itself is thrown away in silence.
   *Cure:* the same for reading: `before` goes along, `open` and the others go along as in the Today figure or the view is refused in words, naming the conditions to ask instead. A filter that the view overrules is refused. *Test:* a made-up type with a view of each of these kinds; the rows equal those of its page.
2. **A mark that is only a number loses rows when something is written in between, and a search ends at 100 without saying so.** The design puts the check over question and rows on reports with tables alone. A search, a resolve, a contract and, "as BOOKS-ASK-1 built them", the sources and reports of the catalogue go on from a plain number: a row that came or went between two pages moves the rest, one is left out or given twice; and the number of one question is taken by another. Besides, the server gives a search at most its own maximum (100 on the types that were looked at, answer "exact"), so "25 of 100" is said where there are 300.
   *Cure:* one kind of mark for all of them: the place, the question, and a check over the rows before it. Another question or changed rows: refused, "begin again". Where the server gave its maximum, `given` says "at least 100, there may be more" and to narrow. *Tests:* a row is added and one taken away between two pages, for a source, a report over a list and a search; 150 matches.
3. **The names of linked records have to go where the assistant's other reads go.**
   - *A question or message to a colleague:* before it goes, the assistant is told which kinds of record that person may not read. That list is made from what was asked (`used`). A list of invoices now also reads customers, so each linked list whose names were given has to be in it. Else a colleague without the right hears the customer's name.
   - *The proof:* a value that the list of changes blacks out is found by the ID of its field (`blackedOut`). Under `links` the name stands by the link, so it would be kept in the open. Keep it by its field, or black it out there.
   - *What the proof tells later:* a linked name only to who may read that linked record today, as must 2 of BOOKS-ASK-1 asks of a report.
   *Tests:* a colleague without the right to the linked type; a name field that is blacked out; the proof seen by a second person.
4. **The new answers have to be readable by the proof.** The proof knows an answer by its shape: `reads` with the figures of each row, or `records`. A statement or the ledger has neither, so today it has no line in the proof, and a figure of it is tied to nothing when a colleague is told. And "Now" asks the old question again with `Number.parseInt` of the old mark: a mark that is no number any more reads as 0, and the rows of page 2 are "not there any more".
   *Cure:* the ledger and the statements answer in the shape BOOKS-ASK-1 has (`queryId`, `reads`, rows with their figures and currency); who may read that report today is asked for its old figures; the proof reads the new mark. *Test:* page 2 of a ledger with 500 lines in the proof, "Now" equal; a person without the right to the books reads "Not shown to you".

## Your two musts to BOOKS-ASK-1
They fit, and they are **not in this base**: 5a1b125bb is the note, not the cure. Both lanes write in the same files (`agent-trail-read.ts`, `sources-answer.ts`, perhaps `session.ts`). BOOKS-ASK-1 goes first; this lane merges its new end before CODE FINAL and runs the tests of the proof again.

## Can a list tell what the asker may not see?
Not by the design: the same gateways, the same person, each link by its own right. To hold it in code: a kept name comes without its ID; it is told apart from an empty link only where the page does so; the largest fields named in a refusal are ones the person may read; an example is made only from an operation or query that this person may use, after that was asked.

## The points the design leaves open, as rulings
It asks no question by name.
- **The ledger says "more than" in place of a number:** yes. It is honest and needs no migration.
- **The books changed while a long report was read: refuse:** yes, always in words with "begin again". The tool's own check goes over the rows already given, not over the whole books, so that it adds no refusals to those of the report itself.
- **Two behaviours for a word that is not known** (reports with tables refuse, the catalogue answers with `notUsed`): one rule. A word that chooses which rows or which time (a period, an account, a condition, a line, a group) is refused everywhere; `notUsed` stays for a word that only shapes the answer. This changes one place of BOOKS-ASK-1, reports over a list.
- **A row that is too big alone is refused:** yes, by name and number, and the mark goes on behind it when the assistant asks, so that one row does not close the rest.
- **A second read where a page did not fit:** yes. Only what was given counts as seen: the proof, what the assistant may use as a record it knows, and the links in the chat are made from the second read.
- **The size of the first step:** the examples stand in the contract and in the refusal, not in the prompt. As the design says, it may not grow; the record gives both numbers.
- **The bank statement and the count of all ledger lines left out:** agreed.

## Shoulds
- **Fields that are kept** (a cost, a wage) are left out of a record without a word (`withheldFieldIds` is not passed on), so the assistant takes "kept" for "empty". Name them under the same `keptBack`.
- Who is held to their own records gets only those, and "40 of 40" reads as all there are. Say "of those you may see" where that holds.
- `contracts` drops every ID after the fifth and `chats_list` every chat after the fiftieth in silence; the answer of a helper chat is cut at 20,000 letters without a word. Say it, or go on from a mark.
- Leave room for what is added after the fit (`noProof`, `notUsed`), or the last cut comes back. A source with one very wide row still does it (`fitted` ends at one row).
- `archived: true` works on a list and is reported as "changed nothing".

## The owner's list
Nothing: no table, function, login, right or button. In words for the owner: the assistant is told the names of linked records that the person sees on that list, and never more.
