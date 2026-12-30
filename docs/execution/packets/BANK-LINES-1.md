# BANK-LINES-1: bank lines as a list, and any statement file

Status: BUILDING SLICE 1 (built; the last gates run)
CI tier: pull request
Branch `packet/BANK-LINES-1` from 8533dff33 (BATCH-288), with EXCEL-IN-1 at 8af1042caf merged as ordered. Critical: money, migration. Design read at 07742d6866: REVISE, six musts, all built (below). Migration **0412** (0420 was named; the stream refuses a gap; EXCEL-IN-1's are 0408 to 0411 here).

**A company adds this by** putting the bank part on a page and naming an account, **sees then** the lines of that account and a way to bring in a statement, **and without it** there is no trace of it.
**RULE ZERO.** Blocks: the button block (four entries of `STEP_CATALOG`), lists over a source (two of `engine-sources.ts`). One block is widened for all: a button may ask for a **file** and for **ticks on several rows**. No bank, card, kind of account or page has a name in code. The proof stands on "Harbour logs", a type the test makes.

## For the owner's list
**No new login, right, role or table grant.** Bringing in, taking back and naming are the operation "Start bank reconciliation" that is there, with a word that says which: the same right `bank_reconcile`, the same single-use yes.
| New function | Login | In plain words (all read, and ask `bank_reconcile` in the company, or the tick of who prepares the month) |
|---|---|---|
| `platform.bank_lines_review` | `north_star_runtime` | says which lines of a file are new before a person says yes; which accounts can have statements |
| `north_star_internal.bank_source_lines` | `north_star_module_runtime` | the list "Bank lines" |
| `north_star_internal.bank_source_statements` | `north_star_module_runtime` | the list "Statements and balances" |

- **Inside, no login may call them:** `bank_lines_plan` (the finder; the review and the write use the same one), `bank_said`, `bank_came`, `bank_plan_token`, `bank_keep`, `bank_withdraw`, `bank_bring_in`, `bank_take_back`, `bank_name_account`, `bank_late_lines`, `bank_line_bound`, `bank_has_lines`, `bank_may_have_lines`, `bank_takes_lines`, `bank_account_lock`, `bank_lines_may`, `bank_line_rows_guard`.
- **Said anew, same name, arguments and callers:** `bank_apply_statement`, `bank_apply_discard`, `bank_account`, `bank_completion_review`, `bank_source_not_matched`, `ledger_own_money` (`moveMoney` offers every account that has statements; the right stays that of the journal).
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
Each question has one answer for all and a tick for each line that is the other way round. Without an answer nothing comes in.

## The musts, and where they are proven
| | Test (`test/postgres/`) |
|---|---|
| M1 the digest decides nothing; a later file can bring what went with an earlier one | `bank-lines` "after a file is taken back …" |
| M2 numbers | `bank-lines` "a number proves …", "another number …" |
| M3 a reconciliation freezes its lines, not its days: a late line comes in held by none, and the next start asks which belong to it | `bank-lines-reconciled`, first case |
| M4 what a file no longer shows | `bank-lines` "… moved, gone, or it stays" |
| M5 asked per day, exceptions per line | `bank-lines` "where one file ends …" |
| M6 taking back puts back what it replaced; if a later file stands on it, that one goes first, by name | `bank-lines` "a line that changed …" |

**Done when:** the same file twice; two people at once: once; every reconciliation test of today unchanged (`bank-reconciliation` 30, `-product` 6). 5,000 lines on the real page. A PDF is slice 3; the wall it needs (both balances, else refused with the difference) is here. Today's reconciliations through the migration, with a discarded, a reopened and two empty ones: `bank-lines-carried`.

## An account that owes
One sign inside: plus is a debit. A purchase is minus, paying is plus, 500.00 owed is -500.00, so no figure of a reconciliation changed. On the forms a balance is what is owed, and an amount without a sign is proposed as money out. Paying a card is `moveMoney`: the cost counts once (`bank-lines-reconciled`).

## Speed (sandbox, 4 cores, 5,000 lines)
Found 0.1 s, written 0.2 s, the same file found again 0.6 s, listed 0.1 s, a reconciliation started on them 1.7 s. On the page: file read, held and reviewed 3.0 s, the yes 1.2 s. Two slow plans were found by measuring and cured (7.6 s and 5.2 s before).

## Left out, and for later
- Slice 2: OFX and QFX (the reader and its tests are in `packages/runtime/src/statement-file/ofx.ts`; no button reads it yet), the words of an account that owes. Slice 3: PDF. Whose card: CARD-1.
- The buttons and lists are not yet named in the part Bank: BOOKS-PARTS-1 has not said CODE DONE SLICE 1. They are offered to every design in Customize, as every entry is; nobody has them.
- The review of matches returns every line with its proposals: with 5,000 lines it is not measured. BANK-MATCH-1 replaces it.

## Checked, and not
RESULTS
