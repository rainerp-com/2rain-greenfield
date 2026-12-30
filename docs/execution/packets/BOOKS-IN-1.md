# BOOKS-IN-1: entries with lines from a file, and moving over from other books

Status: DESIGN
CI tier: pull request
Branch `packet/BOOKS-IN-1` from `packet/EXCEL-IN-1` 8af1042caf, with main b4d5630f7b merged. Critical: money. Provisional migration 0433.

**A company adds this by** adding the block "Records from a file" to a type with lines, or the ready-made page of its journals, **sees then** a link on that list and nothing else, **and without it** has the same screens as before.

**RULE ZERO: which blocks make this, and can a company build it without us?** The one block "Records from a file" (`declareFileImport`), the step catalogue, the job engine and the writer of records with lines, all widened. Every page of moving over is a saved design of that block. No page, reader, job engine or second import is made. The proof is a type the test makes up.

## For the owner: new functions and rights (none is taken as given; everything stays closed in the real sign-in)
| Function | Login | Reads or writes | What it asks inside | In plain words |
|---|---|---|---|---|
| `ledger_opening_review` | north_star_runtime | reads | the journal's own Post and the ledger's `journal_post`, in that company, on the live release | Shows what a list of old balances, or a month of the old books, would post, and what each account held by papers or stock says beside it |
| `ledger_apply_opening` | north_star_runtime | writes | the same two rights and a single-use yes to exactly that review | Posts it, or takes it back as the exact opposite |
| `ledger_document_state` | north_star_runtime | reads | the same as the journal's review | Says whether a journal is posted, turned back or neither, so that a lost answer posts nothing twice |
| `bulk_job_undo`, `record_file_import` (said anew) | as today | as today | as today | A file whose records were posted is taken back by turning each back, never by archiving |

**Changed with no caller of its own:** `ledger_write_entry` and `ledger_entry_planned` (part 2, below). **No new role, right, login or account kind.** Whoever may post a journal today may post one from a file, and nobody else.

## Part 1: entries with lines from a file
**Widened, for every type:**
1. **Lines and a step together.** A page may say "rows that agree are one record, each row is one line" AND "then do …". Today the design refuses the pair. The step runs in the transaction that makes the record and its lines: all of it or nothing.
2. **The step catalogue offers more for a new record with lines:** "Post it" for a type that posts as a journal; "Issue it" for a document whose amount is the sum of its lines. The engine says so (`rowStepsOf`), by its binding, never by a type's name.
3. **A choice by its heading.** The headings may be the choices of a list, also on a line: Debit and Credit are two columns, or one amount with a sign. A blank or 0 on one side is no line. An amount below nothing under Debit is refused by its row, not turned round.
4. **A value every row has** (`fixed`): for example Kind = Manual. It is shown on the page and is no column.
5. **A file with a step is a job** where rows are lines. Without lines the 50 rows of today stay.

**The check** is the real create with its lines and the real step, undone. It finds, each in its own words with row and column: debit and credit differ (by how much); a closed month (through which day); a day before the books start; an account that is not there, or is out of use; an account only papers or stock may write; a currency nobody knows; fewer than two lines; no right.
**An account that is missing** is no dead end: the review lists each code once with the name the file gives it, and "Make these accounts" opens the page of accounts (part 2, step 1) filled in. The kind of account is proposed from its number range and name only as a suggestion; a person chooses it. Then the same file is checked again.
**The same file twice:** what makes two rows the same is named by the design (a journal: its number and day). A journal that is in is "in already". A record that was taken back comes in anew, as today. A page whose records post must name such columns.
**One yes** covers the totals the review shows: records, lines, debit and credit for each currency and month. It is bound to each record's own posting digest, asked again as it is written; what comes out otherwise is not posted, and named.
**One press takes it back.** Each journal gets its exact opposite on its own day, through "Turn back this journal" and its rights; both stay and name each other. Issued documents go by their own Void. One whose month was closed since stays and is named: "The books are closed through 31 May; turn it back on a later day." Nothing posted is ever archived or deleted.
**Two at once, a restart, a lost answer:** a record, its lines, its entry, its origin and its mark stand in one transaction. The record's ID comes from company, type and key, and the ledger takes one entry for a journal: the second press finds it there.
**What the design of a company changes on the way:** the job stops and says so, as today. What it already posted stands and can be taken back.

## Part 2: moving over
Four saved pages of the block, each callable by itself (BOOKS-START-1 calls the same four). The day before the books start is **day C**.

**Step 1, the accounts.** Rows that make no record but press an act on the company: the block gets "each row does this" with an act of the catalogue, here Put account (code, name, kind, in use). Code there with the same name and kind: in already. Another name or kind: refused, both shown. The file's words for a kind ("Accounts receivable", "Expense") are matched once per word by the person. Totals: how many accounts of each kind.
**Step 2, the open papers.** IMPORT-BOOKS-1 as it stands: number, party, date, due, what is left; one opening entry each on day C. New: it runs as a job (no limit of 50), and the sum may be held against a total from the file, not only a typed one.
**Step 3, the balances of day C.** The old trial balance, whole, as one journal of the kind Opening. Today such a journal is refused ("openingNotYet").
- An ordinary account is posted as the file has it.
- An account that only papers or stock write (receivable, payable, supplier prepayments, stock) is NOT posted again: it must already hold on day C exactly what the file says, from step 2 and from FIRST-STOCK-1. Then its amount goes against "opening balances", which so comes back to 0.00. If it differs, nothing is posted: "1100 is 1,500.00 in the file and 1,200.00 here: 300.00 of open papers are missing."
- Equipment comes in with its account; registering it later takes that posted cost and brings none of its own.
- Tax accounts hold what the file says. Nothing is worked out, and no tax return of this program counts it.
- One Opening journal stands for each currency; a second one is refused until the first was taken back.

**Step 4, the history by month.** Rows: month, account, debit and credit, either what moved or where each account stood (asked once). Months from the start of the financial year of day C up to the month before C, then the last month is worked out as the difference and compared.
- Each month is ONE press with TWO entries of the kind opening: the month as the file has it, on its last day, and its exact opposite on day C. So from day C on, history changes no balance by a cent, whatever is in it. That is the one claim everything rests on, and the database checks it at commit.
- History may name receivable, payable and stock accounts, as sums: no paper and no goods are made by it, and on day C they are out again.
- The review shows, for every month, the trial balance the file gives and the one the books would give, account by account; then the balances of day C against step 3. Any difference stops the yes and is named by month and account.
- What lists single entries leaves history out: bank lines to be matched, costs that can be registered as equipment, open papers beside their account, tax returns. Statements and trial balances have it.

**Order and doing it again.** Steps 3 and 4 say what is missing before them, in words, and do nothing until it is there. Each is taken back in one press, last one first: papers are not taken out from under balances that were held against them ("Take back the balances first").

## Figures the tests are held to
| | |
|---|---|
| Part 1 | 1,000 journals of two to four lines; 7 wrong: one closed month, two that differ by 10.00 and 0.01, two missing accounts, one on receivable, one day that is no day. 993 in; debit = credit = the sum worked out in the test; taken back: every account as before to the cent, 1,986 entries stand |
| Part 2 | Papers 1,200.00 and 300.00 of customers, 450.00 to a supplier; balances: bank 5,000.00, receivable 1,500.00, equipment 8,000.00, payable 450.00, capital and result the rest. Twelve months: the trial balance of each month end equals the file's; day C and every day after it are the same with history and without |

## Controls (money, rights, separation, once only)
The entry of a file differs from what was read; a second press posts again; a month's opposite left out; a history line that stays after day C; an account held by papers posted twice; a closed month passed; another company's account; taking back without the right; a posted record archived.

## Cost on 10,000 records
From EXCEL-IN-1: a record of ten lines takes 0.29 s to check and 0.27 s to write. The step adds the review and one entry, guessed at 0.1 s; measured in slice 1. 1,000 journals: some seven minutes in all, while the person may close the page.

## Left out, and why
- **History before the financial year of day C.** The result of an earlier year would have to go to retained earnings inside that year, and its last month could then never equal the old list. Those years come in as the one balance.
- Several currencies in one journal; marks (jobs, shops) on history; the lines of old papers; payments not yet used, as anything but an open paper of their own type.

## Questions for the reader (I go on with part 1 meanwhile; none of them touches it)
1. Is history as a pair that is gone on day C right, or should it stand outside the ledger? Pair: every report has it at once, and four lists must leave it out. Outside: no kernel change, and every report must learn a second source.
2. Is turning back on the journal's own day right (then each month is as it was before the file), or should the person name one day for all?
