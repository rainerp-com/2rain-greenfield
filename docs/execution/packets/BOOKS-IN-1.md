# BOOKS-IN-1: entries with lines from a file, and moving over from other books

Status: CODE FINAL (part 1 is ACCEPTED at e6c8505bd5; part 2, moving over, was read at 94fede22f7: its one must and six shoulds are cured here)
CI tier: pull request
Branch `packet/BOOKS-IN-1B` (the whole of `packet/BOOKS-IN-1` as one commit, 94fede22f7, without the compiled files; nothing more is written on the old one) from `packet/EXCEL-IN-1` 8af1042caf, with main b4d5630f7b merged. Critical: money. Provisional migration 0433.

**A company adds this by** adding the block "Records from a file" to a type with lines, or the ready-made page of its journals, **sees then** a link on that list and nothing else, **and without it** has the same screens as before.

**RULE ZERO: which blocks make this, and can a company build it without us?** The one block "Records from a file" (`declareFileImport`), the step catalogue, the job engine and the writer of records with lines, all widened. Every page of moving over is a saved design of that block. No page, reader, job engine or second import is made. The proof is a type the test makes up.

## Where this stands (30 December 2026)
**Part 1 is accepted** (`claude/review-BOOKS-IN-1-code-1r2`, no musts). **Its seven shoulds are taken and tested** (`books-in-told`, `-twice`, `-chat`, `-back`, `-tax`; units `file-rows`, `link-set-later`):
1. Looking at a list stores no yes, and gives none; the yes to a journal with marks is made at the press alone (`issueJournalGrant`).
2. `issueTurnBackGrant` opens for the ledger's journal alone; the callers of `prepareIssueConfirmation` are on the list of doors.
3. **For the owner, in plain words: an entry whose lines carry a job or a shop can be turned back now, by its own button too. Until now that was refused.**
4. "Rows 2, 3, 12 and 13 count as one record." stands in the review and on the card of the chat.
5. An answer about rows that stand twice is for the records that were asked about; where another column makes other records of them, it is asked anew.
6. A list whose rows name their sales tax: `books-in-tax`.
7. A later day is said to be for a month that "was closed when it was last tried", and the page says that each goes on its own day where that month is open again.

**The read of part 2** (`claude/review-BOOKS-IN-1-code-2`: REVISE, one must; accounts, open papers and balances are right):
| Point | What is so now | Test |
|---|---|---|
| M1 | **Months stand on each other.** The ledger, under its lock, refuses a month while a later one of that currency stands, and refuses to take one back from under a later one. A list goes in first month first and back last month first, one after another (until now up to three went beside each other); where one stays, all before it stay and say why. The look refuses the whole list up front, and says before taking back which months of ANOTHER list stand on it | `moving-over-order`, with the figure of every month end; unit `old-books-turn` |
| S1 | The mark of the balances a list was held against goes along with each month, and the ledger compares it at the yes | `moving-over-order` |
| S2 | "Go on with the rest" keeps what the step said of the list, and makes the job as the first look does | `moving-over-order`: months, accounts, open papers |
| S3 | The list of bank lines that wait before a month is closed does not name old books | `moving-over-read` |
| S4 | An account on several rows is added up by side: 500.00 debit and 200.00 credit are "together 300.00 debit" | unit `file-rows` |
| S5 | A list of where accounts stood that begins in the middle of the year says what its first month holds | `moving-over-order`, `old-books-turn` |
| S6 | Balances and an old month on a journal type that the test makes, with words of its own | `moving-over-own-type` |

**Part 2 is built whole: accounts, open papers, balances, old books by month.** What stands where:
| Step | Tests (`test/postgres/`, or named) |
|---|---|
| 1 accounts, 2 open papers with unused credits, 3 balances of day C, all three taken back in order | `moving-over` (the figures below) |
| 3 at its edges: one account on several rows; accounts only payments write; the stock question; an account switched off; 620 rows; the row that takes the rest; typed beside a list; rights; another company; two people at once; a bank statement; a closed day | `moving-over-edges` |
| by clicking: two pages set up in Customize, used, taken back, one taken off | `moving-over-clicks` |
| 4 twelve months both ways, day C and every day after the same, back and in again, a refused month, an entry that would stand alone | `moving-over-months`; unit `old-books-turn` |
| 4 who reads old books: seventeen readers asked with the months and without | `moving-over-read` |

**Checked for part 2** (this cloud machine): types in full, lint, format, shared lists, boundaries, the shipped release (unchanged), the database picture (413 migrations), the evidence list; architecture but for three cases that ask `docker ps`, which the stand-in here does not have; the agent suite (115); **95 PostgreSQL files**, each installed anew: `moving-over*` (5), `books-in-*` (9), `ledger-*` (17), `supplier-money*`, `bill-control*`, `opening-bills`, `opening-stock`, `file-jobs*`, `file-import*`, `import-rows*`, `record-with-lines*`, `bulk-*`, `bank-reconciliation*`, `when-paid-*`, `tax-report`, `fixed-assets*`, `companies-together*` and the neighbours. Two of them were red once and rightly: `opening-bills` held that more than 50 papers are refused, which step 2 changes (it now holds that they become a job and add nothing by being looked at), and `when-paid-ways` asked when income of the six new reasons counts (answered: not sorted). The whole unit suite runs last; its result stands here with the final commit.

**Checked for the cures** (this cloud machine; PostgreSQL 16 from the package, Node 22.22.2): both type checks with --noEmit; lint and format of the touched files; shared lists; the database picture made anew; 95 unit files that name what was touched; `moving-over*` (7 files, two of them new: `-order` and `-own-type`, shards 882 and 883), `books-in-*` (9), `file-jobs*` (8; `-assistant` was red once beside others and is green alone, as before), `bulk-rest`, `-jobs`, `-agent`, `file-import`, `file-import-clicks`, `books-gaps-month`, `opening-bills`. Architecture (539): six red by this machine only (four ask `docker ps`, two need a file that root cannot be kept from writing). **Four more were red since part 2 and nobody had said so; they are cured:** the press of 0413 stands on the lists of those that move a journal to Posted, and its two refusals have a sentence.
**Controls:** the two new ones, the ten of part 2 and the three of part 1 whose files changed again, each run red and restored by the runner. **Five of the older ones named only the first case that falls and not those that fall with it, so the runner refused them; their lists are whole now.** Not run again, their files did not change: `books-in-not-as-read`, `-later-day-for-closed-only`, `-chat-money-limit`, `-second-press`.
**One limit found:** the lines of a record are numbered by the field its editor names; a journal type without an editor takes no list (every type made in Customize has one).

**Preflight:** 17 of 19 steps green. Red: the two cases that root cannot meet, and `declarations` (two inferred types, in `assistant-endpoint.ts` and `serving-gateways.ts`). That second one is as red at 94fede22f7, before these cures; main f8fca1f721 is green and has both places written otherwise. Left alone here; **look at it after the join.**

**For whoever joins this:** the old branch carries one commit (ba8c70f78f) in which a type check had written compiled files beside the sources, and the next one (791447d41f) takes them out again. The net change is clean; a join as one commit leaves nothing of them.

### What part 1 rests on (from its first read, all cured)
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

## For the owner: new functions and rights (none is taken as given; everything stays closed in the real sign-in)
| Function | Login | Reads or writes | What it asks inside | In plain words |
|---|---|---|---|---|
| `ledger_entry_doubts` (slice 1, NEW) | north_star_runtime | reads | the journal's own Post and the ledger's `journal_post`, in that company, on the live release | Says which lines of a journal that is about to be posted cannot be, and why: no such account, switched off, written by papers or stock only, the account of a sales tax that the line does not name, no amount; and what debit and credit come to |
| `bulk_job_undo` (slice 1, one argument more) | north_star_runtime, as today | writes, as today | as today | A person may name a later day for entries whose month was closed since, and for no others. All else that stayed may be tried again on its own day |
| `bulk_job_mark`, `bulk_job_rows`, `bulk_job_kept` (slice 1, said anew) | as today | as today | as today | They keep and tell one more word about a record that stayed: that its month was closed (new column `bulk_job_records.stays`) |
| `record_file_import` (slice 1, said anew) | north_star_runtime, as today | writes, as today | as today, and that what was done with each record is what the file was checked with | An import remembers how its records are undone |
| `ledger_moving_in` (part 2, NEW, migration 0413) | north_star_runtime | reads | the journal's own Post, the ledger's `journal_post` AND `journal_read`, in that company, on the live release | Says what moving over rests on: the day before the books start, whether it is still open, the first day of that year, the accounts with their kinds, whether stock is kept in the books, which balances and months of old books stand (with the ID of the journal of each), and, where a currency is named, where each account stood that day |
| `ledger_opening_review` (part 2, NEW) | north_star_runtime | reads | the same | Says what a list of balances, or a month of old books, would post, what it is only compared with, what does not agree, and what holds it when it is taken back |
| `ledger_apply_opening` (part 2, NEW) | north_star_runtime | writes entries | the single-use yes of the journal's own Post, then the same rights again under the locks, and the digest of all that was read | Posts the balances of the day before the books start, once for each currency; or one month of old books together with its exact opposite on that day; or takes either back by the exact opposite. **Two refusals since the read:** no month comes in while a later one of that currency stands, and none goes back from under a later one. A month whose list was held against other balances than those that stand is refused too |
| `ledger_account_rests` (part 2, NEW) | north_star_runtime | reads | the right to put accounts of that company | Says of accounts whether anything rests on them, so that taking a list of accounts back switches off only those that nobody used |
| `ledger_write_entry` (part 2, eight phrases) | none, inside only | as today | as today | **The ledger takes entries dated before the books start, and lines on accounts that only papers or stock may write, for old books by month alone, never without the exact opposite on the day before the books start, and only from `ledger_apply_opening`.** A journal of the kind Opening is still refused at the ordinary Post (`ledger_manual_plan` is as it was) |
| `ledger_history_paired` (part 2, NEW, a trigger on the ledger's entries) | none, inside only | checks at commit | nothing | Whatever opening entry is not dated the day before the books start has exactly one opposite there, line for line, of the same press; else nothing of the press stands |
| `opening_bills_read` (part 2, one phrase) | north_star_runtime, as today | reads | as today; the amount only with the ledger's `journal_read` | The page of open papers also says whether balances were held against them, and what is left on opening balances since |
| `fixed_asset_entry_stands` (part 2, one phrase) | none, inside only | reads | as today | A line of balances that were brought in is refused as the cost of a machine, in words, because the register cannot take what is worn already; it would be written off twice |
| `ledger_report_page`, `ledger_result_entries`, `ledger_file_lines` (part 2, one phrase each) | as today | read | as today | Entries of old months are called "Old books", and their opposites "Old books, taken out again" |
| `record_file_import` (part 2, one phrase) | north_star_runtime, as today | writes, as today | as today | An import remembers where up to 1,500 lines of one record came from; until now 1,200 |
| `bank_open_lines` (part 2, one phrase) | none, inside only | reads | as today | A bank statement is not offered old books |
| `bank_source_not_matched` (part 2, one phrase, since the read) | north_star_runtime, as today | reads | as today | The list of bank lines not matched before a month is closed leaves out old months and their opposites, which no statement could ever match |
| `ledger_cash_parts`, `ledger_cash_steps` (part 2, one phrase each) | none, inside only | read | as today | What was paid when: a month of old books, and the balances, are one line "Money that is not sorted", never income that came in; and their sum of what customers owed is not held against papers |

**Not on this list before it was built,** and so for the owner to look at first: `ledger_history_paired`, `opening_bills_read`, `record_file_import` (part 2), and the phrases in the seven readers. The others stood here before their code.

**One check is widened:** an entry of the kind opening may name the entry it undoes (`ledger_entries_reversal_shape`), for the three opposites above and no other; so the guards that look for an undone entry see them. Inside helpers that nobody can call: `ledger_may_move_in`, `ledger_opening_holder`, `ledger_holds`, `ledger_opening_stands`, `ledger_opening_left`, `ledger_history_stands`, `ledger_stood`, `ledger_stood_mark`, `ledger_year_of`, `ledger_amount_text`, `ledger_opening_plan`, `ledger_opening_back_plan`, `ledger_entry_called`.

**No new role, right, login or table in either part; one new column.** Whoever may post a journal today may post one from a file, and nobody else. Migration `0412_books_in.sql`: the brief says 0433, but the program refuses a gap in the numbers, so it stands next in line; whoever joins this numbers it, and `0413_moving_over.sql` with it. **No live function is said anew whole in 0413:** each is changed by a phrase, and the migration stops where the text is another one. So at the join with CURRENCY-1, which changes `ledger_write_entry` too, nothing of either is lost unseen: a phrase that no longer fits is named, and is then written for the new text. (The first form of 0413 restated the writer from 0326 and would have taken back what 0396 had added for money paid to a supplier before the bill. Found by comparing every function before and after, and cured before any commit called final.)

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
Four saved pages of the one block, each callable by itself (BOOKS-START-1 calls the same four). The day before the books start is **day C**. Migration `0413_moving_over.sql`.

### The words that bind (settled before building)
- **A balance that is typed AND in the file counts once: the file wins.** With a file every amount comes from the file; what was typed is only compared, and each difference, and each typed account the file does not have, is named before the yes. Nothing typed is posted beside a file.
- **Without a file** BOOKS-START-1 hands over the typed accounts, the sums of the papers and stock of the same proposal, **and the rest on "Opening balance equity" as a row the person sees**. Step 3 takes them as rows, `{account, debit, credit}`, and `{account, rest: true}` for the last one; it works the rest out, and it stands in the review under its own name. This form stands word for word in both designs. **As built:** the rows are pasted or brought like any other; the one whose Debit or Credit says `rest` takes what makes both sides the same, said in the review ("3900 takes the rest, 5600.25 credit"). Beside a file the typed ones go along as `FileImportFile.told`, `{of: account, sides: [debit, credit]}`, and are only compared.
- **What the file does not name is a row the person sees:** an account that holds something here on day C from papers or stock, and is not in the file, is named with its amount, and nothing is posted until it is answered by the file or by the papers.
- **The same account twice in a balance list is asked about by name, never added up silently:** "1500 stands on rows 4, 5 and 6." Answers, one for all or one for each: each row is a line of its own (one for each machine), or it was written twice and counts once; unanswered, the list stays out. The review says which was chosen, with the sum. In a list by month the same is asked within each month.
- **"Gone", for each new act:**

| Act | Known by | Gone means |
|---|---|---|
| an account | company and code | never: an account cannot be deleted. Switched off by taking the list back, it is there still; the same row puts it in use again, and says so |
| an open paper | its number (and supplier) | the paper is void |
| the balances | company and currency | their exact opposite stands. Then a corrected list comes in anew |
| a month of old books | company, currency and month | both its entries have their exact opposites. Then that month comes in anew |

- **More than 200 accounts:** a list of balances, or a month, is ONE journal with as many lines as the file has, up to 1,500; more is refused in words. The limit of 200 stays for a journal somebody posts by hand. So it is one entry, one yes, and one press takes it back; no half of it can stand.

### Step 1, the accounts
The block gets "each row does this": rows that make no record and press an act of the catalogue on the company, here Put account (code, name, kind, in use), under its own right. Code there with this name and kind: in already. There with another name or kind: refused, both shown; a kind is fixed for the account's life, and the page says so before it makes one. **The file's words for a kind** ("Accounts receivable") are matched once for each word by the person; that question is general, for the choices of every list a file fills. Before the yes: how many accounts of each kind. Taken back: those nothing rests on are switched off, the others stay, by name; that is said before the yes.

### Step 2, the open papers
IMPORT-BOOKS-1 as it stands, one opening entry for each paper on day C. New: any number of rows, as a job, and from a workbook; **credits of customers and suppliers too** (must 4: a customer who paid 200.00 too much), offered on payments and credits that stand by themselves; and the list's own total row is compared with what its rows add up to, beside a total that is typed. Papers are not taken back from under balances that were held against them: "Take the balances back first." One voided or added later by its own page is allowed; then steps 2 and 3 say "Opening balances is 300.00 and no longer 0.00".

### Step 3, the balances of day C
The old trial balance, whole, as one journal of the kind Opening, dated day C by the program.
- An ordinary account is posted as the file has it. Tax accounts too: nothing is worked out, and no return of this program counts it.
- An account that only papers or stock write is NOT posted again: it must hold on day C exactly what the file says. Its amount goes against "Opening balance equity", which so comes back to 0.00. If it differs, nothing is posted: "1100 is 1,500.00 in the file and 1,200.00 here: 300.00 of open papers are missing."
- **"This account here" (must 4).** For each account of the file that is not here, or that only payments write (customer deposits, credits, prepayments), the page asks once: which account here takes it? Two of the file onto one of ours are summed in the open, as rows. Unanswered, it is named and stays out.
- **Stock (must 3).** Where the list names an account of kind stock, or the one goods wait on, and the company has not chosen how it keeps stock: "Will you keep stock in the books? Then choose its accounts and count first; afterwards it is no longer possible." Only who answers "No, take it as an ordinary account" goes on.
- **Equipment (must 6).** An account may stand on several rows with a text each; each is a line of its own, and the texts stand in the memo by their line. Such a line is not offered to the register and is refused there, in words, until WEAR-1 lets it take "worn already". Bringing the machines into the register is so not possible yet; it is a limit, and it is said.
- The yes is bound to what the accounts of papers and stock hold; asked again under the lock of the company's row. One Opening stands for each currency; two people at once: the second is refused. The accounts of these books have no currency of their own, so a list says its currency, and each currency balances by itself.

### Step 4, the old books by month
Rows: month, account, debit and credit. Asked once on the page, never guessed: **where each account stood** at the end of each month, or **what moved** in it. A list of what moved (must 5) has one month more in front: where each account stood before; those balances go into the first month's entry. Months of the financial year of day C, by the company's calendar; none may be missing in between. The list goes through the month of day C, which is not posted: it has to say of every account what the balances say that are in. So a wrong answer to the question, and movements without what stood before, are always found, and named by account.
- **The engine of the step reads the whole list before any record is made** (`StepEngine.turns`, new and general: the block asks it where a step says `turned`). It works out what each month moved, also for an account that is on the list of one month and not on the next.
- Each month is one journal and ONE press with TWO entries of the kind opening: what it moved, on its last day, and the exact opposite on day C, which carries the link to the first. So from day C on history changes no balance by a cent.
- **At the yes the ledger holds each month against the list:** once it is in, every account has to stand at that month's end as the list says (`ledger_stood_mark`), or the month is refused. So one that fails keeps those after it out.
- Taken back, a month gets the mirror of its first entry on the month's last day, with ITS opposite on day C: the same rule holds for that pair.
- **Reasons of their own, by which every reader knows them:** `opening.balances`, `opening.balancesBack`, `opening.history`, `opening.historyOut`, `opening.historyBack`, `opening.historyBackOut`.
- **Otherwise than designed:** the review shows for each month how many accounts moved and by how much, and names every difference on day C by account; it does not print twelve trial balances beside each other, because at the look both sides would be the same sum twice. The real comparison is the ledger's, at the yes. And an account that only payments write is asked about here too: its balance went to another account in step 3, so it has to go there in the old months as well.

**Who reads old books by month** (`moving-over-read` asks each for the old month, the month in which the books start and the month after)
| Has it, as the old list said | One line, not told apart | Leaves it out |
|---|---|---|
| balance sheet, income statement, trial balance, general ledger, the ledger as a file, companies together, the two books sources of the report block (so the cash flow report, which is made of them) | what was paid when, both of its sources: "Money that is not sorted" | open lines of a bank reconciliation, and the list of those not matched before a month is closed; the comparison of open papers with the ledger for a day before the books ("Not compared: this day is before the books start"); the tax report's returns (the account's movement stands under "Brought over"); the register of equipment |

Not asked by itself: the result by job or shop (a month of old books has no marks, so it is all "for nobody"), and the check of goods that wait for their bill (it adds up to today, where each pair is nothing).

**Order and doing it again.** Steps 3 and 4 say what is missing before them, and do nothing until it is there. Taken back last one first: months before balances, balances before papers; each says what holds it ("Take the old books by month back first", a line of a finished bank reconciliation). The months among themselves go back last month first, and none comes in under a later one: as pairs they are apart, but each month end is the sum of all months up to it. So a list that brings earlier months waits until the later ones are taken back.

## Figures the tests are held to
| | |
|---|---|
| Part 1 | 1,000 journals of two to four lines; 7 wrong: one closed month, two that differ by 10.00 and 0.01, two missing accounts, one on receivable, one day that is no day. 993 in; debit = credit = the sum worked out in the test; taken back: every account as before to the cent, 1,986 entries stand |
| Part 2 | Papers 1,200.00 and 300.00 of customers, 450.00 to a supplier; balances: bank 5,000.00, receivable 1,500.00, equipment 8,000.00, payable 450.00, capital and result the rest. Twelve months: the trial balance of each month end equals the file's; day C and every day after it are the same with history and without |

## Controls (money, rights, separation, once only)
**Part 2, each run red and restored:** a month that comes in under a later one; a month that goes back from under a later one; papers that do not agree with the list; an account of papers posted a second time; who may not read the books; an account of another company; a machine counted as a new cost; balances under a bank match; papers under the balances; balances under the old months; a month without its opposite; a month that does not stand as the list says. (Two lists of one currency at once are held by two locks, the block's and the ledger's; taking one away breaks nothing, so there is no control of it.)

Planned in the design and held by part 1 or the above: the entry of a file differs from what was read; a second press posts again; a month's opposite left out; a history line that stays after day C; an account held by papers posted twice; a closed month passed; another company's account; taking back without the right; a posted record archived.

## Cost on 10,000 records
From EXCEL-IN-1: a record of ten lines takes 0.29 s to check and 0.27 s to write. The step adds the review and one entry; measured in slice 1, an entry with its step takes 0.20 s to check and 0.18 s to post. 1,000 journals: some seven minutes in all, while the person may close the page. **Part 2, measured on 4 cores with other suites beside it:** a list of 620 balances 20 s to check, 15 s to post, 2 s to take back; the largest allowed, 1,500, 38 s, 36 s and 3 s; eleven months of nine accounts each some 25 s to check and to post.

## Left out, and why
- **History before the financial year of day C.** The result of an earlier year would have to go to retained earnings inside that year, and its last month could then never equal the old list. Those years come in as the one balance.
- **Equipment into its register** (WEAR-1): a machine comes in with its account; the register refuses its line, in words, until it can take what is worn already.
- **Going from an old month's trial balance into its ledger lines by one press:** those links start at the first day of the books. The ledger page itself shows old months when the days are typed.
- A payment type whose own page "Issue each" was added before gets no page for unused credits beside it, and the other way round, as for invoices.
- More than 1,500 rows in one list of balances or one month: refused in words.
- Lists in two currencies at once are worked out apart, and are not tested together.
- The answer "where it stood" or "what moved" is for the whole list.
- Several currencies in one journal; marks (jobs, shops) on history; the lines of old papers; payments not yet used, as anything but an open paper of their own type.

**Ruled by the review of the design:** history stays in the ledger as a pair that is gone on day C, with a reason of its own; each journal is turned back on its own day, and those of a closed month on one later day the person names.
