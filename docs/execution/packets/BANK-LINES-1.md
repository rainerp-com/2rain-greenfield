# BANK-LINES-1: bank lines as a list, and any statement file

Status: DESIGN
CI tier: pull request
Branch `packet/BANK-LINES-1` from 8533dff33 (BATCH-288). Critical: money, migration. Read from the code; nothing below is built yet. Migration 0420 is provisional.

**A company adds this by** putting the bank part on a page and naming an account, **sees then** the lines of that account and a way to bring in a statement, **and without it** there is no trace of it.
**RULE ZERO.** Blocks: the button block (three entries of `STEP_CATALOG`), lists over a source (two entries of `engine-sources.ts`), the part Bank of BOOKS-PARTS-1. One block is widened for all: a button may ask for a **file**. No bank, card, kind of account or page has a name in code. A company can place, word and take off each itself, on its own record types.

## For the owner's list
**No new login, right, role or table grant.** Bringing in, taking back and naming are the operation "Start bank reconciliation" that is there, with a word that says which: the same right `bank_reconcile`, the same single-use yes, the same function `platform.bank_apply_statement`.
| New function | Login | Reads or writes | Asks inside | In plain words |
|---|---|---|---|---|
| `platform.bank_lines_review` | `north_star_runtime` | reads | `bank_reconcile` in the company, or the tick of who prepares the month; the live release | says which lines of a file are new before a person says yes |
| `north_star_internal.bank_source_lines` | `north_star_module_runtime` | reads | the same | the list "Bank lines" |
| `north_star_internal.bank_source_statements` | `north_star_module_runtime` | reads | the same | the list "Statements and balances" |

The tick may bring in a statement, as it may start one today. Naming an account and taking back what somebody else brought need the right itself.

## 1. The tables (BANK-MATCH-1, CARD-1 and BANK-LINK-1 stand on these)
| Table | Key | Holds |
|---|---|---|
| `bank_statement_accounts` | company, account, currency | that this account has statement lines; whether it still takes any; how its files are read; `holder_type`, `holder_record` (section 5). Its row is the lock of everything below |
| `bank_imports` | `import_id` | one coming-in: account, currency, way (`file`, `read`, `statement`), file name and SHA-256, first and last day, whether it shows them whole, opening and closing where it says them, how many lines came, were here already and were left out; who, when; taken back by whom and why |
| `bank_lines` | **`line_id`** | company, account, currency, `import_id`, place in the file, day, **signed cents**, words, the bank's own number or none, `replaces`; withdrawn when, why and by whom |
| `bank_statement_lines` (there) | reconciliation, line number | becomes the **pointer**: gains `line_id` and `held` |

- **`line_id` lives as long as the line, and day, amount, words and number of a line never change.** A changed line is a new one that `replaces` the old, which is withdrawn. Nothing is deleted.
- The pointer keeps its copy of day, amount and words. A foreign key over all four columns makes a copy that differs impossible, so every reader, figure and test of the reconciliation stays as it is.
- One line is held by one reconciliation at most (unique while `held`); a discarded one lets go.
- **Answers to BANK-MATCH-1:** your parts point at `line_id`; a match then needs no reconciliation, and a reconciliation counts the parts of the lines it holds. One place decides whether a line may be withdrawn, `bank_line_bound(line_id)`: it says yes while a reconciliation holds it. Add your live parts there. Lock order: company, the account's row, the reconciliation, then the writer's.

## 2. What "the same line" is
Within one account and currency. **A number the bank gives decides alone**: same number, same line; two numbers, two lines, however alike. A number that stands twice in one file is no number.
Without a number, lines are alike when day, amount and words agree (capitals and spaces do not count), and they are **counted**: the file has 3, 2 are here, so 1 is new. So two equal lines on one day are both real, and a file that overlaps brings only the new ones.
Counting is right only for a day that is shown whole. A file shows every day between its first and its last whole; those two perhaps in part. So two things cannot be told, and **are asked once for the file, with the lines in a table**:
| Question | When | Answers |
|---|---|---|
| "4 May ends what is here and begins this file. Are these 2 lines the same, or more of them?" | the only shared day is an edge of both | the same · more of them |
| "These 3 have the day and amount of lines that are here, in other words. The same?" | another export of the same account | the same · others |

Nothing is chosen beforehand, and without an answer nothing comes in. The very same file again is known by its SHA-256: "This file came in on 3 May. Nothing is new."
**A line that changed** has its number and another day, amount or words: the review shows both, and the yes replaces it. **One that went** is withdrawn with a reason. BANK-LINK-1 uses these same two ways; nothing else is owed to it.
**A line that is held** by a reconciliation, open or finished, is neither replaced nor withdrawn: "This line stands in the reconciliation up to 31 May. Reopen and discard that one first."

## 3. What a reconciliation does now
- **Start** takes the period and both balances, as today. It holds every line of the account in that period, and lines typed or pasted there come in first, counted as above. Opening plus lines must equal closing, or it is refused with the difference, as today. A stated period shows its days whole, so nothing is asked. With no line pasted, it stands on what came in.
- **Finished, it freezes** its lines and its days: a line dated in the days of an open or finished reconciliation that it does not hold does not come in. The review names each under "Not brought in" and says why; the import keeps their number. They are never left out in silence.
- **Discard** lets its lines go. Those that came with it are withdrawn, those that came by a file stay.
- **Reopen** changes nothing about lines.
- **Today's reconciliations**, in the same migration: each becomes one import with its lines, in the same order, numbers and cents; the lines of a discarded one are withdrawn. No figure is worked out anew.

## 4. Files
| File | How it is read |
|---|---|
| CSV, Excel | by the reader of EXCEL-IN-1 (its three files as they are, so its landing is no conflict), in its closed worker. The person says once: day, words (up to three columns), one amount or money out and in, the bank's number if there is one, how days are written, which sign money out has. It is kept for the account and used while the file has those columns; other columns ask again |
| OFX, QFX | by code; tags of the standard, nothing asked but the account. A file cut off, with two accounts or another currency is refused |
| PDF, picture | by the reader of "Fill from file". Its lines go into an open field of the form, where the person sees and corrects them. Both balances are required. **It is never called certain:** opening plus lines must equal closing, else "The lines come to 1,240.00, the balances to 1,250.00: 10.00 is missing", and nothing comes in |

"03/04/2026" is asked where the file does not prove it. An amount with too many decimals, no day, or both out and in refuses with its row. At most 20,000 lines and 4 MB a file; more is refused in words. **The file is not kept**: only its name and SHA-256. A PDF needs the reader; where the app has none, the form says so.
**The file ask** (`StepAskType` gains `file`): a button of any engine may ask for one. The page sends it with the form and carries it packed from step to step, so nothing is stored before the yes. It is part of what the yes is given to.

## 5. An account that owes (CARD-1)
- **"Has statement lines"** is said of an account by a company. It may be any asset or liability account that a journal may post to, and none set aside for another own company. Cash accounts have it from the start, as today; no card stands in code. `bank_account()` asks this one question for every bank step.
- **One sign for all, inside:** plus is a debit of the account. Money in is plus, money out is minus; a purchase by card is minus, paying the card is plus, owing 500.00 is -500.00. So `bank_figures`, matching and posting need no change.
- **On the screen** an account that owes speaks as its paper does: "Owed at the start", "Owed at the end", purchases without a sign. Whether it owes is the normal side of the account, never a name.
- **Fee and interest** of a card are money out and go through "Post bank fee or interest" as they are.
- **Paying it** is `moveMoney`, which takes any two accounts that have lines: card debit, bank credit. No cost is touched, so none counts twice. Each statement finds its own side.
- **Whose it is:** `holder_type` and `holder_record`, a record of the company's own type. The columns stand empty; CARD-1 brings the press that fills them and asks for papers.
- Report "when paid" goes on taking a card as a debt: a cost by card counts when it is written.

## 6. What a person reads and presses
| Entry | On | What it does |
|---|---|---|
| `nameStatementAccount` "Statement lines for an account" | any record; company asked | the account, and yes or no. No: it takes no more lines, and what came stays |
| `bringInStatement` "Bring in a statement" | the same | account, currency, file; then columns, balances and the questions of section 2; the review: how many are new, here already, asked, changed, not brought in, their sums, the first 50 of each; one yes |
| `takeStatementBack` "Take this back" | a row of "Statements and balances" | withdraws what that file brought, all or none; the reason is kept |

| Source | One row | Columns |
|---|---|---|
| `northstar.bank:source.lines` "Bank lines" | a line that stands | account, day, words, amount, currency, the bank's number, which statement, where it stands (not on a reconciliation, on an open one, on a finished one), matched or not, company |
| `northstar.bank:source.statements` "Statements and balances" | one coming-in | account, file, first and last day, lines, opening, closing, in the books that day, difference, currency, who, when, company |

"Bank lines that are not matched" stays, and now also shows lines that are on no reconciliation yet.
**Other refusals:** "Somebody brought lines into this account since you read this. Read it again. Nothing came in." · "This account has no statement lines. Say first that it has." · "3 lines of this statement stand in a reconciliation. Discard that one first." · "The file is in USD, you chose CAD."

## 7. Once only, undo, design, companies
- **Two people, one file:** the yes carries the digest of what was found. The account's row is locked, everything is found again by the same function, and another digest refuses. A unique index on account and SHA-256 of what stands is the last wall. The same form twice counts once by its key.
- **Undo:** take back; the same file may come again after it.
- **The design of a company changes:** nothing of this is stored in the design but its buttons and lists. The part taken off: they go; lines, statements and an open reconciliation stay, and added again all is there.
- **Companies:** every row carries its company; each function asks the right in that company; another company sees nothing and cannot name an account of this one.
- **Money:** no entry is written by any of this. A line is what a bank says, never a posting.

## 8. Cost
5,000 lines in one press: aimed at under 10 s; one statement of SQL each for finding and writing. The list reads by an index on company, account and day. Both are measured against today's list on 10,000 lines and stand here when built.

## 9. Tests and controls
**Done when** (`test/postgres/bank-lines*.test.ts`): the same file twice; an overlap; two equal lines; both questions; a PDF that does not add up; 5,000 lines; two people at once; a finished reconciliation; a card statement and its payment; today's rows through the migration; a second company; buttons on a type the test makes, by hand and as the assistant's draft. Every reconciliation test of today, unchanged.
**Controls** (money, once-only, companies): counting without the count; the digest not asked after the lock; a held line withdrawn; the sum of a read file not asked; an account of another company.

## 10. Left out
The live connection (BANK-LINK-1); parts of a match (BANK-MATCH-1); booking from a line (BANK-RULES-1); asking a holder for a paper (CARD-1); several cards on one statement; the statement as a stored paper; a change of the opening balance between two files is shown by the list, not refused.

## Questions for the reader (the build goes on with the answer in brackets)
1. Three acts through the one operation that is there, so no new right or operation: is that better than three operations? [yes]
2. Are both questions right as one answer for the whole file, not line by line? [yes: the cause is the file's]
3. A new line in the days of an **open** reconciliation is not brought in either: right? [yes: that one adds up already; discard it and start again]
