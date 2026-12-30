# PAY-FILE-1: a file for another program in any layout, a field that was changed lately, an amount in words

Status: CODE FINAL
CI tier: pull request
Branch `packet/PAY-FILE-1` from 8533dff33061 (`packet/BATCH-288`). Critical: money, rights, one migration. Design accepted at 61d7950f9 with two changes and two shoulds; all four are built. No pull request, no run on GitHub. Invented names and layouts only.

**RULE ZERO.** Which blocks make this? The saved view of a list (`saveListView`), an action that waits or warns (`guardMove`, `record-fact.ts`), a field on a company's own paper, a list over an engine's rows. Each was widened; no change kind was added. Can a company build the same without us? Yes, in Customize, on its own types: the proofs stand on "Reed dues", which no code names. No bank, country or trade is named in code.

## New for the owner to say yes to (none is taken as given)
| What | Login | Does | Asks inside | In plain words |
|---|---|---|---|---|
| tables `platform.list_files`, `platform.list_file_rows` | none | - | - | Which records stood in which file, who made it, who took it back |
| `platform.list_file_make` | `north_star_runtime` | writes | the person holds, now, in this company, the right that is named: Issue for a type that posts, else the change of a record | Notes that a file was made; refuses a record that stands in another one |
| `platform.list_file_take_back` | `north_star_runtime` | writes | the same right; a reason | Notes that a file no longer counts |
| `platform.list_files_read` | `north_star_runtime` | reads | the right to read this record type in this company | Lists the files made, never what they say |

Two inner functions, given to nobody (`list_file_kept`, `list_file_person`), keep a made file from being changed and tell the maker's name only to who shares a company with them.
No new right, role or login. `staff_member_closed_part` is stated again (0407's text and four closed parts). The other two pieces need no grant.

## What it does
1. **A layout.** A saved view that is a file may say how its rows are written: places of a fixed width or with a sign between them, filled with blanks or zeros; a first and a last row with count, sum, number and day of the file; several records in one row with the empty places filled; rows filled up to a multiple; the digits of a column added up with the last n kept. A person writes it in the view's form, one place on a line (`[Amount], 12 wide, zeros`); the assistant drafts the same. It works on lists of records and on lists over an engine's rows.
2. **Nothing is cut or guessed.** Too long, empty, below zero, finer than a cent, a letter that has no plain form, a currency that is not known, two currencies in one sum (both rows are named), a value kept from the person: the whole file is refused and says which row and column. Count and sums are those of the very rows written.
3. **One file at a time (`fileOnce`).** "Make the file (12)" gives it a number. A record in it can stand in no second file of that record type, from whichever view; the refusal names the file, who made it and when, and offers to download it again or take it back. Taking back needs a reason and stays on the list for good. **Of a type that posts, only posted records that are not voided stand in such a file:** asked while the records are held, in the transaction that makes the file, and again at every download; the others are named with their stage. **A stored sum is told only to who sees the field it adds up**, and who sees only a part of the records is told no count and no sum, on the page and in the source. A file for the bookkeeper does not say `fileOnce` and stays free.
4. **"Changed in the last ... days" (`unchangedFor`).** For any typed field or link of a record, or of the one a link leads to, 1 to 365 days, to refuse or to warn. It says who and when, never the value, so also to who may not read the field. New: it may stand on the Issue of a document the books post, and is shown in the review of ticked rows. BILL-IN-1 can use the condition or `changedLately`.
5. **An amount in words** on a paper of the company: "One thousand two hundred thirty-four and 50/100 CAD". Another language is one more entry of the table in `amount-words.ts`.
6. **The files made are a source** ("Files made for other programs"), so a list, card or report can show them. Voiding a payment that stands in a file says so in its review.

## Settled
- *May a payment stand in a second file?* No, unless the first is taken back. *How is it taken back?* By who may post it, with a reason, in the open. *What is stored?* IDs, revisions, number, count, sums, a digest. No account number and no content. The program moves no money and sends nothing.
- The same file again is written anew from the records and compared with its digest. If it is not the same any more it is refused, so two files never bear one number.
- Two people at once: a unique index is the wall. The same press sent twice makes one file. A robot can make none and take none back.
- Posted is what the engine says: open, partly settled or settled, or the stage a post leads to and those after it; any other stage is not. A record changed between the reading and the file is refused ("Press it again").
- A view without `fileOnce` is no kept file, so it is not asked for posted records: a bookkeeper may want the voided ones too.
- The sum of a figure that an engine works out is told on no list; it belongs to no field.
- A kept view without a layout refuses a column that is hidden from the person, as a layout does. Amounts of two currencies stand in one file only where a column writes the currency. The next number is the highest and one more, whatever the clock says.
- `fileOnce` is for records only. The rows of an engine are worked out anew each time and have no right to act of their own; their files have a layout and are not kept. (Narrower than the design, which offered them by the right to read.)
- Making and taking back are presses of the view. Making has no second review: the page after it says number, count and sum, and the download follows.
- With a sign between the places a text that begins like a formula keeps no quote: another program reads the file, and a layout is asked for by the company. A view without a layout keeps the quote, as before.
- A record made with the value has not been changed. A first value on one that was there, and an emptied one, count.
- The role check refuses a condition on a field hidden from a role. `unchangedFor` alone is let through, because it tells no value.
- Card payments issue their receipt in the database, so nothing can stand on that Issue; it is refused in words.
- A view taken off takes its files off the pages; they stay stored, their records stay taken, and the view added again under its name shows them and goes on counting.

## Test it yourself
1. Customize, a saved view of your payments: columns, "Write days as", tick "Each record stands in one file at a time", and under "Written in places of its own" for each record `[Pay to account], 18 wide` and `[Amount], 12 wide, zeros`, last row `count of records, 6 wide, zeros` and `sum [Amount], 12 wide, zeros`. Filter it on the stages of an issued payment: a draft or a voided one in the view refuses the file.
2. Pay some ticked bills, open the file named on the page, press "Make the file", download it. Press it again: refused, with the file named. Take it back with a reason. Void a payment of a file and download that file: refused, and the payment is named.
3. Customize, a rule on Issue of the payment: a field of its supplier was changed lately, 14 days, warn. Change a supplier's account and pay a bill: the review says who changed it and when.
4. Customize, a paper of the payment: choose "Amount, in words (English)".

## What was run (sandbox, PostgreSQL 16, Node 22.22.2)
- **Done when:** `test/postgres/pay-file.test.ts`, 9 of 9 through the pages: twelve bills, one yes, four payments, one file whose last row equals them to the cent; a second file refused, also from a copied view and by two people at once; taken back in the open; a drafter and another company; the files without one list, each in turn. `test/postgres/field-changed.test.ts`, 5 of 5: a warning on the Issue that names who and when, also to who may not read the field; a refusal; a type of its own.
- Unit: `file-layout` 7, `amount-words` 6, `pay-file-customize` 8.
- Neighbours on PostgreSQL: 78 files, green (bills, bank file, payments, open items, credit, history, record facts, role reads, imports, steps, supplier money, staff review, grants, migrations, company separation).
- Wide: every unit, compiler, integration, architecture and agent file once (9,794 tests), and each red cured and run again, alone where the load had stopped it. Types, eslint and prettier on the touched files, `regen-shared --check`, `check-expected-red.sh`: green.
- **Red here because of this machine only, not proven:** seven tests that need real Docker (`matrix pre-lock guard`, two, and two of the matrix lock), a login that is not root (two of the leases) or an older commit the clone does not hold (`ci-checkout`).
- **After the code read (f122630dc):** both types, eslint on the touched files, `pay-file` 9 of 9, `field-changed` 5 of 5, seven unit files (76) and fifteen architecture files (163, and the four that need real Docker red), `regen-shared --check`, the schema snapshot written anew: one function changed.
- **Not done:** no run on GitHub, no real browser. The controls ran before one trigger was added to 0408 (only a person makes a file); their targets did not change.

## Controls (`test/evidence/PAY-FILE-1.expected-red.json`), thirteen, all run red and restored here
From the code read: pf-only-posted, pf-voided-since, pf-void-at-the-same-moment, pf-sum-tells-the-field. Before it: pf-index-is-the-wall, pf-sum-of-the-rows, pf-nothing-cut, pf-right-of-the-press, pf-taking-back-asks, pf-own-company, pf-same-file, fc-asked-under-the-lock, fc-only-this-fact-beside-a-hidden-field. Followed to 0408, not changed: 22 older ones of `staff_member_closed_part`.

## For the integrator
- **Migration 0408** here; 0424 is meant. The loader refuses a gap after 0407; the script renumbers, also in the evidence files. Readers 293 (twice, two families) and 294, and shards 743 and 753, are provisional.
- Customer B's pins: four digests moved by additions only, compared line by line with the base (offers, prompt, schema, words). The compiled release of a company without the parts is the same bytes.
- BOOKS-PARTS-1: nothing here stands in `workspace.ts`. The source and the fact can say `part` once it is on the base.

## Filed
- Not built, too large for this cure: a single Issue with "warn" does not tell a change made between the review and the yes; the yes would have to be bound to what was read. "Refuse" is asked again.
- A journal turned back by an entry of its own stays "Posted" and may stand in a file; no stage says so.
- Undoing a whole press does not ask whether a record it made stands in a file (`press-undo-tables.test.ts` says so). Nor does a merge of two records: the row stays with the one that was merged away, and the one that is kept can stand in another file. "Stands in a file" as a fact of its own would serve these, the void and a rule.
- Rows of several kinds for one record, check digits and XML are not built. A name that is not shown to a role stays "the Supplier of this record" in the warning.
- `check-records.sh` fails here because the clone lacks commit 7444d0c4, as BOOKS-CHECK-0 found.
