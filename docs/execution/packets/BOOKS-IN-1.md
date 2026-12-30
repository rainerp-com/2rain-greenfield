# BOOKS-IN-1: entries with lines from a file, and moving over from other books

Status: BUILDING (part 1 is CODE FINAL AGAIN, after its read, and waits for the second; part 2 is not begun)
CI tier: pull request
Branch `packet/BOOKS-IN-1` from `packet/EXCEL-IN-1` 8af1042caf, with main b4d5630f7b merged. Critical: money. Provisional migration 0433.

**A company adds this by** adding the block "Records from a file" to a type with lines, or the ready-made page of its journals, **sees then** a link on that list and nothing else, **and without it** has the same screens as before.

**RULE ZERO: which blocks make this, and can a company build it without us?** The one block "Records from a file" (`declareFileImport`), the step catalogue, the job engine and the writer of records with lines, all widened. Every page of moving over is a saved design of that block. No page, reader, job engine or second import is made. The proof is a type the test makes up.

## Where this stands (30 December 2026)
**Part 1 was read at 64ceaf644e (REVISE, three musts). All three are cured, and shoulds 1 to 7 are taken. The lane stopped for the second read.** The read: `claude/review-BOOKS-IN-1-code-1`.
| Point | What is so now | Test (`test/postgres/`, or named) | Control |
|---|---|---|---|
| M1 | The page says the day before the yes and while it runs. Only what stayed because its own month was closed goes on that day, by a mark of its own (`stays`); all else is tried on its own day | `books-in-back` | `books-in-later-day-for-closed-only` |
| M2 | Rows of one key that stand apart, or that are the same, are named and asked: one record, written twice, or left out; one answer for all and one for each. Without an answer the record stays out. For every type with lines | `books-in-twice`; a type the test made up in `file-jobs`; unit `file-rows` | `books-in-twice-is-asked` |
| M3 | The card says what the step does, its sums and what is missing, and the step's own words for taking back. The kinds take in the step's own operation both ways, as ONE deed with its amount counted once | `books-in-chat` (the calls of a chat are written out, no AI is asked); unit `books-in-design` | `books-in-chat-money-limit` |
| S1 | "Some of the new ones are in already with another Date: row 2, Entry number 17: ... here, ... there" | `books-in-told` | |
| S2 | The approver reads "any number of them with one yes, after reading how many there are, what they come to and a few of them as examples" | unit `books-in-design` | |
| S3 | A lost right, a changed application and a closed month each say so; all that stayed can be tried again. Tested: the right and the month. Not tested: the changed application | `books-in-told`, `books-in-back` | `books-in-back-needs-the-right` |
| S4 | A line on the account of a sales tax is named by its row | `books-in-told` | |
| S5 | An entry that ended on a day it had named itself counts as still in | `books-in-told` | |
| S6 | Second press: `books-in-second-press`; right to take back: `books-in-back-needs-the-right`. Closed month passed: `books-in-entries` (last case). Another company's account: `books-in-papers` (last case) and `ledger_entry_doubts`, which knows the accounts of one company | | |
| S7 | Comma decimals, a currency without decimals, accounts switched off (before and after the check) or written by stock only, a stopped posting taken up again | `books-in-told` | |

**Two faults that S7 found, both cured.** Where a company's journals carry a mark (a job, a trip), no list could be posted at all: the page failed. And no such entry could be turned back, **and by the code also not by its own button on main** (BOOKS-GAPS-1; the button was not pressed here): the yes was refused, because Post wants a review of its own there. The way back has one, whose digest the ledger compares; `issueTurnBackGrant` gives the yes for exactly that. **For the reader: this is a line in the door that gives yeses.**

- **Green:** types, lint, shared lists, boundaries, the database picture (412 migrations) and its replay, the shipped release; the whole unit run in two halves (three files of it red and then green by themselves: one stopped for memory, one for its time, and `link-set-later`, whose list of doors that give a yes now knows the new one); architecture but for the six below; the agent suite (115); 41 PostgreSQL files: `books-in-*` (8), `file-jobs*` (8), `file-import*` (4), `bulk-*` (5), `record-with-lines*` (5), `import-rows*` (3), `opening-bills`, `books-gaps-journals`, `-money`, `staff-file-import`, `supplier-tax-journal`, `agent-limits-amount`, `ledger-cost-objects`, `ledger-dimensions`. Two were red once beside three others and are green alone: `bulk-rest` (a job of an earlier case still ran), and `file-jobs-assistant` twice (a wait of 5 s for a file given in the chat).
- **Controls, red and restored:** all seven of this packet; of the older ones on `0412_books_in.sql` the two whose function changed again (`bulk-undo-beside-a-piece`, `file-jobs-keep-the-order-of-posting`). The other five name lines that did not change.
- **Red, by this machine only:** six cases of architecture. Four ask `docker ps`, which the stand-in for Docker does not have (`dependency-boundaries` 3, `repository-hygiene` 1); two need a file that cannot be written, and this machine works as root (`test-lock-observability`).
- **Cured in the takeover before:** see 64ceaf644e. **For the reader to confirm** was answered YES by the read (`staff-kind-fields`).
- **For whoever joins this:** main has no built-in orders any more, and three tests of BULK-1 and LINES-AT-ONCE-1 stood on them. They have the cures of AI-JOIN-1 (`bulk-agent`, `bulk-stock-days`, `barrel-orders`, `bulk-fixture`) and BATCH-290 (`record-with-lines-people`). Two cases there test cures that this branch does not have, and are left out here: two counts in two jobs, and rights that stand still during a press. **Take those branches' whole files at the join.**
- **Next:** the second read of part 1. Then part 2 in the order of the review (`claude/review-BOOKS-IN-1-design`): steps 1 to 3 with musts 3, 4 and 6, history last with musts 2, 5 and 7. The note of 23ec4ffbd (a balance typed AND in the file counts once, the file wins) is not in the design below yet.
- **Ideas for part 2, not checked:** open papers as a job through the writer of records with lines, with no lines (`checkWhole`); credits are kept out in `open-item-row-step.ts`, `apply/opening-bills.ts` and `open-item.ts`, not in the kernel (0155); the opposite of an Opening needs the link `reverses_entry_id`, whose check in 0154 allows only `reversal`.

## For the owner: new functions and rights (none is taken as given; everything stays closed in the real sign-in)
| Function | Login | Reads or writes | What it asks inside | In plain words |
|---|---|---|---|---|
| `ledger_entry_doubts` (slice 1, NEW) | north_star_runtime | reads | the journal's own Post and the ledger's `journal_post`, in that company, on the live release | Says which lines of a journal that is about to be posted cannot be, and why: no such account, switched off, written by papers or stock only, the account of a sales tax that the line does not name, no amount; and what debit and credit come to |
| `bulk_job_undo` (slice 1, one argument more) | north_star_runtime, as today | writes, as today | as today | A person may name a later day for entries whose month was closed since, and for no others. All else that stayed may be tried again on its own day |
| `bulk_job_mark`, `bulk_job_rows`, `bulk_job_kept` (slice 1, said anew) | as today | as today | as today | They keep and tell one more word about a record that stayed: that its month was closed (new column `bulk_job_records.stays`) |
| `record_file_import` (slice 1, said anew) | north_star_runtime, as today | writes, as today | as today, and that what was done with each record is what the file was checked with | An import remembers how its records are undone |
| part 2 | | | | listed here before it is built (see "Part 2") |

**No new role, right, login or table in slice 1; one new column.** Whoever may post a journal today may post one from a file, and nobody else. Migration `0412_books_in.sql`: the brief says 0433, but the program refuses a gap in the numbers, so it stands next in line; whoever joins this numbers it.

## Slice 1, BUILT: entries with lines from a file
| Done when | Test |
|---|---|
| 1,000 entries of two to four lines: 993 in, 7 wrong ones named (a closed month, 10.00 and 0.01 apart, two missing accounts, one on receivable, a day that is no day); debit equals credit, each account is what the test worked out; taken back: 0.00 everywhere, 1,986 entries stand | `test/postgres/books-in-many.test.ts` |
| the same list again brings nothing twice; in, back, in again (must 1); two presses at once; a month closed after the check, and before the way back; one turned back by hand counts as gone | `books-in-entries.test.ts` |
| a paper of a type a company made, with lines: issued, voided, issued again; what it would post changed since it was read; without the right; another company | `books-in-papers.test.ts` |
| by clicking: set up in Customize, "Dr" and "Cr" chosen by hand, posted, taken back, the page taken off and the entries kept | `books-in-clicks.test.ts` |
| what a company may say of its rows; two columns or one with a sign; no Issue from a list where a second person's yes is needed | `test/unit/books-in-design.test.ts` |

**How it works**
1. **Lines and a step together.** "Rows that agree are one record" and "then do …" may stand on one page. The step runs in the transaction that makes the record with its lines (`RecordWithLinesFollow`): the look tries both and undoes them, the yes is bound to what the step would do.
2. **Two entries of the catalogue** serve it: `postJournal` for every type that posts as a journal, and Issue for a document with lines. They go by the type's binding, never by its name.
3. **Debit and Credit** may be two columns under any words, or one amount with a sign. An amount below nothing under one of them is refused by its row. A row with nothing on either side is left out and counted.
4. **What every record has** ("Kind = Manual") is said once by the company.
5. **An entry number** of the list makes rows one entry and stands in front of its memo. A journal has no field for it, and Customize may add none to that type.
6. **Gone is what the engine says is gone** (a void paper, an entry turned back), by whatever door, so a corrected list comes in again as new entries.
7. **Taken back** each on its own day. What stays because its month was closed is named, with a button "Turn these back on this day" for a later day the person names.

**Measured** (4 cores, other suites beside it): 1,000 entries checked in 197 s, posted in 179 s, taken back in 45 s. It goes on when the page is closed.
**Limits.** 200 lines for one posted entry (the ledger's). An entry somebody turned back by hand still counts as "in" in the list of earlier imports, so that button stays there and then finds it done. A paper whose Issue waits for a second person has no page with that step. A list has no column for a mark (a job, a shop) of a line: such entries come in without one. The books know CAD, EUR and USD only; another currency is refused by name. A currency without decimals is shown with two. Refusals of the books other than those of an account or its tax name the entry, not the line. A list that calls an entry by a number is compared by the start of its memo. A list of 10,000 is not measured: worked out from 1,000 it takes 33 minutes to check, 30 to post and 8 to take back.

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
From EXCEL-IN-1: a record of ten lines takes 0.29 s to check and 0.27 s to write. The step adds the review and one entry; measured in slice 1, an entry with its step takes 0.20 s to check and 0.18 s to post. 1,000 journals: some seven minutes in all, while the person may close the page.

## Left out, and why
- **History before the financial year of day C.** The result of an earlier year would have to go to retained earnings inside that year, and its last month could then never equal the old list. Those years come in as the one balance.
- Several currencies in one journal; marks (jobs, shops) on history; the lines of old papers; payments not yet used, as anything but an open paper of their own type.

**Ruled by the review of the design:** history stays in the ledger as a pair that is gone on day C, with a reason of its own; each journal is turned back on its own day, and those of a closed month on one later day the person names.
