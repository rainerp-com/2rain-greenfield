# BOOKS-READ-1: what the assistant reads is whole

Status: DESIGN
CI tier: pending

Base: `packet/BOOKS-HANDS-1` 7ad5e5501, with `packet/BOOKS-ASK-1` 5a1b125bb merged in, because it built the period, account and mark of reports. No migration, no grant, no block, no page. A company adds nothing for this and sees nothing new.

**RULE ZERO.** Which blocks make this? None is new: the assistant's five tools read the same lists and reports as a person. Every rule below goes by the kind of answer, never by a type, a page or the books. Proof: types a test makes up.

## What is wrong, from the log of the sitting
- A list page is read (25 rows), then cut to 16,000 letters; the next mark was made before the cut, so it points behind rows nobody was given.
- The ledger's answer was 56,685 letters and went out whole, each figure twice. Its own next mark sits deep inside; the tool's `cursor` never reached it. `from` or `account` beside `recordId` were dropped, and the answer was to another question.
- The names of linked records are read with every list and thrown away on the way out.
- `{"ids": [...]}` gave an empty answer; a wrong mark on a search starts again at the first row.

## What is built
1. **One rule for every paged read** (`whole-answers.ts`). The answer is made with as many rows as fit. `given` says which of how many, `nextCursor` points right behind the last of them. Lists ask the server again for exactly that many, so the mark is the server's own. A search, a resolve and a contract count on from a number. A row too big alone is refused, with its largest fields and "name them in selection". A read never ends in a cut text any more.
2. **Reports with tables.** All rows of all tables are one row of rows; the mark holds the report's own mark, the place in it and a check over question and rows. Another question, or books that changed, refuses it. A table that has no pages of its own is given once. Each figure is given once. Where only the report knows whether more follows, `given` says "more than".
3. **What a report was asked.** Its own form (`describe`) says which words it knows, by name or label, beside `recordId` or in `inquiry`. An unknown word, a value it cannot take, a day without a report, too much at once: refused in words with its form. Reports and sources over the catalogue stay as BOOKS-ASK-1 built them.
4. **Whose paper it is.** Every row carries `links`: name and ID of each linked record the list shows. The right is asked as the page asks it; a name that is kept is under `keptBack`, never a refusal of the list.
5. **The right shape where it is needed.** A contract carries an `example` made from the operation or query itself. A refusal of a wrong shape shows it. A word a tool does not know is refused, not dropped, where the answer would be to something else.

## Rights, companies, cost
The same gateways, person and company as before; a second read only where a page did not fit. The proof of an answer names only what was given. The first step of the assistant must not grow: measured before and after.

## Tests
300 wide records of a made-up type, each page size, each exactly once; a report and a record with 500 lines the same; a person who may not read the customers; every refusal with its example, which then passes. Controls: a mark behind lost rows; a mark for another question; a kept name shown.

## Left out
A bank statement as the bank gives it (BANK-LINES-1). The count of all lines of the ledger (it needs a migration).
