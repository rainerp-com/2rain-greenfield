# BANK-LINES-1: bank lines as a list, and any statement file

Status: CODE FINAL (slices 1, 2 and 3, and the cures of the code read)
CI tier: pull request
Branch `packet/BANK-LINES-1` from 8533dff33 (BATCH-288), with EXCEL-IN-1 at 8af1042caf merged as ordered. Critical: money, migration. Design read at 07742d6866: REVISE, six musts, all built (below). Code read at dc5236b172: REVISE, three musts, cured (below). Migration **0412** (0420 was named; the stream refuses a gap; EXCEL-IN-1's are 0408 to 0411 here).

**A company adds this by** putting the bank part on a page and naming an account, **sees then** the lines of that account and a way to bring in a statement, **and without it** there is no trace of it.
**RULE ZERO.** Blocks: the button block (four entries of `STEP_CATALOG`), lists over a source (two of `engine-sources.ts`). One block is widened for all: a button may ask for a **file** and for **ticks on several rows**. No bank, card, kind of account or page has a name in code. The proof stands on "Harbour logs", a type the test makes.

## For the owner's list
**No new login, right, role or table grant.** Bringing in, taking back and naming are the operation "Start bank reconciliation" that is there, with a word that says which: the same right `bank_reconcile`, the same single-use yes.
| New function | Login | In plain words (all read, and ask `bank_reconcile` in the company, or the tick of who prepares the month) |
|---|---|---|
| `platform.bank_lines_review` | `north_star_runtime` | says which lines of a file are new before a person says yes; which accounts can have statements; before a take-back or a discard, which later files are touched |
| `north_star_internal.bank_source_lines` | `north_star_module_runtime` | the list "Bank lines" |
| `north_star_internal.bank_source_statements` | `north_star_module_runtime` | the list "Statements and balances" |

- **Inside, no login may call them:** `bank_lines_plan` (the finder; the review and the write use the same one), `bank_said`, `bank_came`, `bank_plan_token`, `bank_keep`, `bank_withdraw`, `bank_bring_in`, `bank_take_back`, `bank_name_account`, `bank_late_lines`, `bank_line_bound`, `bank_has_lines`, `bank_may_have_lines`, `bank_takes_lines`, `bank_account_lock`, `bank_lines_may`, `bank_line_rows_guard`, `bank_came_again`, `bank_counted_since`, `bank_import_name`.
- **Said anew, same name, arguments and callers:** `bank_apply_statement`, `bank_apply_discard`, `bank_account`, `bank_completion_review`, `bank_source_not_matched`, `ledger_own_money` (`moveMoney` offers every account that has statements; the right stays that of the journal).
- **A new place that gives the ledger a person's yes** (`statement-steps.ts`, listed with its reason in `link-set-later.test.ts`): at the press of the person who read it, for these four acts alone; none posts. Slice 1 went out without that line in the list, so that test was red and not told; it is cured with slice 2.
- **Four acts go through "Start bank reconciliation".** One of them says of any account of what the company has or owes that money may be moved to and from it with "Move money". **A PDF or a picture goes whole, with the name and the account number on it, to the AI service,** once a reader is switched on. Until then nothing leaves.
- **Upload** becomes possible at every button that asks for a file, up to 4 MB, for who may press it. In the demo only: where files have no jobs (the real sign-in) none is taken, and nobody can draft such a button there.
- The tick may bring in a statement, as it may start one today. Naming an account needs the right itself; what somebody else brought, the tick does not take back.

## The tables (BANK-MATCH-1, CARD-1 and BANK-LINK-1 stand on these)
| Table | Holds |
|---|---|
| `bank_lines`, key **`line_id`** | one line: account, currency, day, **signed cents**, words, the bank's number, what brought it, `replaces`. None of these ever changes. `live`, and why, when and by what it went |
| `bank_imports` | one coming-in: file name, its days, balances, how many came and were here, who; taken back by whom and why |
| `bank_statement_accounts` | that an account has statements, whether it takes more, how its files are read |
| `bank_statement_lines` (there) | the **pointer** of a reconciliation: `line_id` (never empty) and `held`. Its copy of day, cents and words is tied by a key over all four, so it cannot differ |

- **Lock order:** company; the account (`bank_account_lock(company, account, shared)`: alone for bringing in, taking back, starting and discarding, **shared for a match**); the reconciliation; the writer's. It is a key, not a row, so an account made this morning has it.
- **For BANK-MATCH-1. Discard, in this order:** refused while a fee is posted from a line; what is matched is freed; the lines are let go; those that came with the reconciliation are withdrawn, those of a file stay. Put the freeing of your parts where the matches are freed now. Add "has live parts" to `bank_line_bound`. `bank_line_posts.line_id` is yours: a post needs a reconciliation until you lift that.

## What "the same line" is
Compared within one account and currency, never by the digest of a file (it is only told).
1. **The bank's number proves the same line only with the same day and amount.** The same number with another day or amount is asked: changed, or another? A number that several lines here have says nothing.
2. **Without a number, counted** by day, amount and words: three in the file and two here is one new.
3. **Another number, a number on one side only, or other words** with the same day and amount: asked.
4. **A day that one file ends with and the next begins with,** and that none shows whole: a line alike is asked. Two files that begin, or end, on the same day are counted, for the later shows all that the earlier did; so the very same file asks nothing. (The reader's cure said "asked when none shows it whole"; that would ask at the ends of every file brought twice. A file of a single day brought twice is asked.)
5. **A line here that the file no longer shows,** on a day it shows whole: moved to another day, gone, or it stays. Asked.
Each question has one answer for all and a tick for each line that is the other way round. Without an answer nothing comes in. **More than 200 of one kind: no answer is taken,** for the form cannot show them; a file of a shorter time is asked for.

## The musts, and where they are proven
| | Test (`test/postgres/`) |
|---|---|
| M1 the digest decides nothing; a later file can bring what went with an earlier one | `bank-lines` "after a file is taken back …" |
| M2 numbers | `bank-lines` "a number proves …", "another number …" |
| M3 a reconciliation freezes its lines, not its days: a late line comes in held by none, and the next start asks which belong to it | `bank-lines-reconciled`, first case |
| M4 what a file no longer shows | `bank-lines` "… moved, gone, or it stays" |
| M5 asked per day, exceptions per line | `bank-lines` "where one file ends …" |
| M6 taking back puts back what it replaced; if a later file stands on it, that one goes first, by name | `bank-lines` "a line that changed …" |
| **Code read 1:** and never twice. If a later file brought a line of the same day and amount, or of the same bank's number, it is refused by that file's name; also where that line was changed since | `bank-lines` "taking a file back never …"; control `bl1-never-twice-on-take-back` |
| **2:** OFX: a line in a currency of its own, a correction or deletion, and 1,200 or 1.200 are refused by the line; a balance typed so is asked, one on a paper left empty. **3:** each tag of the balance is searched once, a second balance or a missing end is refused, a day longer than 40 characters is none, more than 20,000 rows are refused before any is tried | `statement-file` "what a line says of itself …", "a thousand …", "a hostile file of 4 MB …" |
| **Shoulds:** above 200; a discard names the later files that counted its typed lines, before the yes and in its answer | `bank-lines-pages` "more questions …", "before a discard …" |

**Done when:** the same file twice; two people at once: once; every reconciliation test of today unchanged (`bank-reconciliation` 30, `-product` 6). 5,000 lines on the real page. A PDF that does not add up is refused with the difference. Today's reconciliations through the migration, with a discarded, a reopened and two empty ones: `bank-lines-carried`.

## An account that owes
One sign inside: plus is a debit. A purchase is minus, paying is plus, 500.00 owed is -500.00, so no figure of a reconciliation changed. On the forms a balance is what is owed, and an amount without a sign is proposed as money out. Paying a card is `moveMoney` between any two accounts that have statements: the cost counts once (`bank-lines-reconciled`), and it says before the yes that the one account then owes less, or more. The reviews say "Owed at the end" where they said "At the end".

## OFX and QFX (slice 2)
No column is asked. The form shows once how much is money out and in, and the balance as the file writes it. Makers differ in signs, so an amount without a minus can be turned, and the balance is a field to correct. On an account that owes, a balance below nothing is filled in as what is owed; one above nothing is asked. A balance of a later day than the list is told, not filled in: lines between the two would be missing. Another currency, two accounts in one file, or a file that is cut off is refused whole. The text is held beside the job as a file's rows are. Tests: `statement-file` (unit), `bank-lines-pages` "OFX …" (two) and "money between any two …". A turned sign is not remembered for the account: the next file asks again.

## PDF or picture (slice 3)
It uses the reader and the scanner of "Fill from file", given together, so nothing is read without a scan. **Nothing deployed passes them yet, and no provider reads files: until then a button says a PDF cannot be read here.** The AI has no tool and sees only the paper; what is held is its answer, not the paper, and it is read once. Both balances have to be on the form; the ledger refuses what does not add up, with the difference. A line that cannot be read refuses the paper by its place. The review says that adding up proves the amounts together, not each day and word. At most 20 pages and 4 MB. General half: `asked-paper.ts` (knows no act); the question: `statement-file/seen.ts`. Tests: `bank-lines-pages` "a PDF is read …" and "where nothing reads a paper", with a scripted reader: **no real PDF was read by a real model.**

## Left out, and for later
- Not compared at a take-back: a line that a later file shows on another day without a number of the bank. The shoulds of the read that the note did not name are open: late lines at a start that agrees, a last start on an account that takes no more, lines that come while one finishes, a held line that a file does not show, "1 lines".
- Speed (sandbox, 4 cores, 5,000 lines): found 0.1 s, written 0.2 s, the same file found again 0.6 s, listed 0.1 s, a reconciliation started on them 1.7 s. On the page: file read, held and reviewed 3.0 s, the yes 1.2 s.
- Whose card: CARD-1. The AI's reading of a paper counts against no spending limit, as that of "Fill from file" does not.
- The buttons and lists are not yet named in the part Bank: slice 1 of BOOKS-PARTS-1 was read REVISE, and its cures are not in yet. They are offered to every design in Customize, as every entry is; nobody has them. The review of matches returns every line with its proposals: with 5,000 lines it is not measured. BANK-MATCH-1 replaces it.

## Checked, and not
**Green after the cures:** types; lint of the changed files; `bank-lines` 14, `-reconciled` 7, `-carried` 1, `-pages` 17; `bank-reconciliation` 30 and `-product`, unchanged; `statement-file` 19; the tests of refusal words, tenant tables, hygiene and the reviews. The schema snapshot is made anew. The full-replay snapshot does not change; `regen-shared --check` is green. 14 older controls were red as declared at slice 1; the new one was run now, red and put back. `check-records.sh` wants the full history, which this clone does not have, and `preflight.test.ts` did not end here in three minutes: neither is checked. **Green before, not run again:** `books-gaps-month`, `books-gaps-money`, `application-grants`, `role-shared-month`, `engine-grants-explicit`, `file-jobs`, `bulk-list`, `form-fill`, and the unit, architecture, agent, integration and compiler tests but the reds named below.
**Red, and not of this branch, for whoever joins:** `test-reachability` and `pack-postgres-shards` (shards 745 and 850 to 855 over their time: numbers of BATCH-288 and EXCEL-IN-1 meet; `node scripts/pack-postgres-shards.mjs`, then `regen-shared`, moves 9 files of others) and `unit-parts` (17 unit files of theirs have no time); four lists do not name parts of EXCEL-IN-1: `record-names` (`record-with-lines.ts`), `g16-linked-reads-s2` (`file-row-records.ts`), `staff-review-kinds` (four fields of the import), `role-shared-tables` (`bulk_job_records`). They guard who may read what, whether another company uses a record, and what opens in the real sign-in, so the maker of those parts gives the reason, not this lane.
**Red here for want of a real Docker, the full history or a login other than root:** `dependency-boundaries` (3), `repository-hygiene` (1), `ci-checkout` (1), `test-lock-observability` (1). **Changed on purpose:** the pinned texts of `company-rule`: three acts, two sources and longer lists are offered; no design changed. **Not run:** the other database shards, the browser suites, GitHub's own run.

**Test it yourself (demo):** in Customize put the lists "Bank lines" and "Statements and balances" and the buttons for a bank account on a page, approve, activate. Name an account, bring in a CSV, Excel or OFX statement, read what is new, say yes; the same file again brings nothing. Start a reconciliation from those lines, then take the statement back: it says what holds it.
