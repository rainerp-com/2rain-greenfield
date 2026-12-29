# PAY-FILE-1: a file for another program in any layout, a field that was changed lately, an amount in words

Status: DESIGN
CI tier: pull request
Branch `packet/PAY-FILE-1` from 8533dff33061 (`packet/BATCH-288`). Critical: money, rights, one migration. Read from the code; nothing of this is built or run yet. Invented names and layouts only.

**RULE ZERO.** Which blocks make this? The saved view of a list (`saveListView`, its `file`), an action that waits or warns (`guardMove`, `record-fact.ts`), a field on a company's own paper (document template). Each is widened; no change kind, page or button block is added. Can a company build the same without us? Yes, in Customize, on its own record types and on a list over an engine's rows. No bank, country or trade is named in code.

## New for the owner to say yes to (none is taken as given)
| What | Login | Does | Asks inside | In plain words |
|---|---|---|---|---|
| tables `platform.list_files`, `platform.list_file_rows` | none may touch them directly | - | - | Which records stood in which file, who made it, who took it back |
| `platform.list_file_make` | `north_star_runtime` | writes | the person holds, now, in this company, a right to act on records of this type | Notes that a file was made, and refuses a record that stands in another one |
| `platform.list_file_take_back` | `north_star_runtime` | writes | the same right; a reason | Notes that a file no longer counts |
| `platform.list_files_read` | `north_star_runtime` | reads | the right to read this record type in this company | Lists files made; no content |

No new right, role or login. The other two pieces need no grant: the runtime login reads change documents today, and names come from `record_change_people` (0298).

## What is there and stays
One press pays many bills, and the page links to the file of exactly that press (`bank-file.test.ts`). A view with `file: {dates}` and nothing else keeps its bytes.

## 1. A layout beyond CSV
`file` gains `layout` and `once`.
- **Layout:** `first`, `each`, `last`: three rows of parts. A part is one of: a column of the view, a fixed text, the count, the sum of a column, the running number of the file, the day it was made, the number of the row. A part has a width, what fills it (blank or 0) and on which side.
- Without a separator the widths are the file; with one (comma, semicolon, tab, bar) parts stand between separators and a width is optional.
- Days in the forms there are today. Amounts as `1234.50`, `1234,50` or `123450` (the smallest unit, no point).
- **Never cut or guessed.** The whole file is refused in words, naming row and column, for: an amount or number longer than its place; a text longer than its place, unless the part says "cut it"; an empty value, unless the part says "may be empty"; a negative amount; a sum over two currencies; a character outside plain letters in a fixed-width file (accents are taken off, anything else is refused); a value kept from this person.
- Count and sum are worked out exactly from the very rows written, never read from elsewhere.
- A person sets it up in the form of the saved view, and sees the made-up first lines before the yes. The assistant drafts the same `saveListView`; its contract is told in the second step, not in the first call.

## `once`: a record stands in one file
The answer to "may it stand in a second one": **no, in none of the views of that record type that say `once`,** so a copied view is no way round. A file for the bookkeeper does not say `once` and stays free. The running number needs `once`.
- **What a person reads and presses.** The view's page shows count, sum and what would refuse. "Make the file (12)" makes and downloads it: no second review, because the payments had their yes. 12 bills, one yes to pay, one press for the file.
- **Again:** a record that stands in a file refuses the whole new file: "Payment 14 stands in file 7, made by Ann Example on 3 March. Download that one again, or take it back." Who may not read the record is told how many, not which.
- **Download again** gives the same bytes. They are made anew from the records and compared with the digest that was kept. If a record or the view changed since, it is refused and says so: take it back, make a new one. So two different files never bear one number.
- **Take back:** needs a reason. File, number, person, day and reason stay in the list for ever; its records are free again. The page says first: "This does not stop the bank. Take it back only if the bank did not get it, or refused it."
- **Stored:** company, record type, view, number, count, sum, currency, digest, who and when; for each row its ID and revision. **Never the content:** no account number is written down (the test of BILL-CONTROL-1 stays and is widened).
- **The files made** are a source in `engine-sources.ts`, so a company can put them in a list, card or report.
- **Once-only and two people:** a unique index over the live rows is the wall, whatever the program does. The form carries a key: the same press twice gives the same file. Of two people at once, one makes it and the other is told whose it is.
- **Rows of an engine's source** are known by their row ID; there the right is the right to read the source, because no act of the design belongs to it. A source without a lasting row ID cannot say `once`.
- **The design changes:** a view taken off keeps its files in the list. A column taken off a layout refuses the draft and names the place.

## 2. "Changed in the last ... days"
A new fact `unchangedFor` in `record-fact.ts`: `{link?, field, days, otherwise}`. The field stands on the record itself or on the record one link away; 1 to 365 days.
- **Answer:** "Bank account of Supplier A was changed on 27 December by Ben Example, 2 days ago." The value is never said, old or new. Who may not read the field is told the same: who and when.
- The name follows the rule of today (`record_change_people`): who may not open that record type at all, or shares no company with the one who changed it, reads "by somebody whose name you may not see". To tell more would be a wider right: not built.
- Read from the change documents, by the index by record there is. It counts a value that became another, a first value on a record that was there, and an emptied one. A record made with the value is no change. A change by a file, the assistant or another company's staff counts like any other.
- **Where:** refuse or warn, on every action a rule can stand on today. **New: on the Issue of a document that posts,** which no rule could reach ("moved by the system"). A fact says itself whether it may stand there; at first only this one, as it takes no lock.
- Shown in the review of Issue, of ticked rows (`settle`: a line under that supplier's payment) and to the assistant. A refusal is asked again inside the issuing transaction.
- **For all:** the answer is one function `changedLately(record, field, days)`; BILL-IN-1 uses the fact or the function. Lists have the changes already (`northstar.history:source.changes`).

## 3. An amount in words
A field on a company's paper may say `words: 'en'`: 1234.50 CAD prints "One thousand two hundred thirty-four and 50/100 CAD".
- For any amount or decimal field of any type, also one reached by a link. The currency is the code that stands with the amount; none is made up.
- Exact, from the decimal text, never through a floating number. An empty amount prints nothing; a negative one begins with "Minus".
- **Another language** is one more entry in one table (`amount-words.ts`): a code, its name for the form, and a function from whole number and fraction to words. The form, the check and the assistant read the table.
- A cheque is then a paper of the company on its payment type: party, day, amount, words, number.

## Rights and companies
Everything is asked in the company of the page. Another company has its own numbers, sees no file and may have the same row in none. A role that may only read downloads files that are not `once`, as today; it makes none and takes none back. A person who may not read a column of the layout cannot make the file at all, for its places would be empty.

## What it costs on 10,000 records
A file has at most 5,000 rows (today's limit); more is refused. One insert of 5,000 rows and one lookup by the unique index. The fact reads one record's documents by index. To be measured, not promised.

## Closed
`staff-review-kinds.ts` gets the new parts `layout` and `once` of `saveListView`, `unchangedFor` of `guardMove` and `words` of the paper: closed in the real sign-in until their own review.

## Tests
- **Done when** (`test/postgres/pay-file.test.ts`): 12 bills, one yes, one file in two made-up layouts (fixed widths; semicolons); count and sum of the last row equal the payments to the cent; a second file is refused; taken back with a reason, then made again with the next number; the changed account is named in the review, to somebody who may not read it.
- The same on a made-up record type "Reed dues" that no code names, and on a list over an engine's source; a second company gets nothing; a company without it has the same screens, byte for byte; taken off again its files stay in the list.
- Unit: the writer of layouts, amounts in words, the fact.
- **Controls** (money, rights, once-only): a row in two live files; two at once; sum of the last row; a cut amount; a role that only reads makes a file; another company's files; an account number written down; the refusal at Issue left out; the name told past the right.

## Migration
0424 is meant. The loader refuses a gap after 0407, so it stands at 0408 here and is renumbered at the join by the script.

## Left out
Blocks of rows filled up to ten, check digits, several kinds of row for one record, XML; sending the file; reading the bank's answer. A payment that stands in a file can still be voided: the page of the files does not know it (first follow-up: "stands in a file" as a fact of its own).

## Questions for the reader (the build goes on with the answer in brackets)
1. Making and taking back are presses of the view itself, beside "Download the file" of today, not entries of the step catalogue: they act on a view, not on a record. [yes]
2. Is the right to act on the record type (create, change or move, whichever the person holds) enough to take a file back? [yes; the reason, the name and the day stay in the open]
3. May the fact stand on Issue without the others following? [yes, each other one is a word in the catalogue and its own test]
