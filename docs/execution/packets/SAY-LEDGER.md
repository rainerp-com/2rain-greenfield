# SAY-LEDGER: the ledger and the bank say what they need

Status: CODE FINAL (closed: no page, right, migration or company meets it yet)
CI tier: pull request
**For the owner.** A check tells before anybody works with a set-up what in it will not fit. Of the books and the bank it could only say "not known". Now it can tell.
- **An example.** A company keeps a pledge when a lamp does not come back, and "Keep it" writes that to the books. The check now says: *"Keep it": an account has to be named for "Other income" (no page of this application names one). It is not filled in yet.* Before, it said "not known".
- **What it knows now:** an action that books by a rule of the company; a journal, its opposite, and one that repeats; the first day of the books, accounts, closing and opening a month, the bank, things that are kept, and the accounts of stock.
- **What did not move:** the headline count. Of 108 types that companies built it still says "nothing found" of 26. None of them uses a rule that books, so none waited for this.
- **The one thing to know.** Such a rule can never book anything today. It asks for an account that is *named* for its kind, and no page of the application names one. I opened the books and added both accounts on their pages, and it was refused all the same.

Branch `packet/SAY-LEDGER`, cut from b4d65b8848. SETUP-CHECK-5 was not final when I ended, so nothing is merged. Grants, migration, table: none; `package.json` only by `regen-shared`. No file of an engine or a page is changed, and none of SAY-1.
**RULE ZERO. Which blocks make this?** None is made: it states what the ledger asks, reads what a design declares and the catalogue of the buttons (`books-acts.ts`), and names no trade, record type or field. Its tests stand on made-up types (lamps that are lent out).

## What is stated, and the minutes it took (reading, stating, pressing)
| Act | Minutes | Went / refused |
|---|---|---|
| **First act:** a posting rule: books, is taken back, holds what it booked (with the orders read) | 16 | 15 / 37 |
| A journal by hand, and turned back on a day | 5 | 7 / 22 |
| First day, account, ready accounts, close, reopen | 3 | 14 / 34 |
| Bank: deposit and its void, statement, match, fee, finish, reopen, throw away | 5 | 22 / 73 |
| Things that are kept: accounts, register, wear, sold or gone | 3 | 10 / 39 |
| A journal that repeats: set up, and the draft of a month | 5 | 7 / 14 |
| A rule that books for a job; a rule that ended | 6 | 9 / 7 |
| The accounts of stock | 5 | 1 / 14 |

The middle rows were built side by side, so their share of 16 minutes is mine. Files: `config-blocks-ledger.ts` (rules), `config-blocks-books.ts` (the rest), one hook beside SAY-1's two in `config-blocks.ts`, and three lines out of `open`: `postingRules`, `monthlyBooks`, `costObjects`.

## Which of these a design reaches
- **A design declares it:** posting rules, a journal that repeats, a job. **It puts a button for it on any page:** every act of the company above; six of the twelve designs do. Without a button such an act is never called wrong.
- **No design reaches this:** the boxes of a journal. Customize refuses another field on it (`CUSTOMIZE_TARGET_IN_TIER_B_DEPENDENCY_SET`, tried).
- **Nobody reaches this:** naming an account for a kind (`ledger_map_put`).

## Pressed, on PostgreSQL (`config-ledger.proof.ts`, `config-books.proof.ts`, by hand; 11 tests, all green)
- **325 presses:** 85 went, 240 were refused, each by the code that is stated for that act; and 12 ways of the check, none refused. A script held each act of the books against its presses: no stated code is left unpressed.
- **Not at the gateway:** accounts are named, a month is closed, the calendar taken away and a job archived in the tables. That the draft of a month is really made is pressed by `repeating-journals.test.ts` (15 green).
- **What pressing corrected:** a deposit and its void need no calendar; an empty box is refused before the account is looked for; the first day has two refusals and not one; money typed in a journal can never go into a deposit.
- **Planted faults** (`config-ledger.test.ts`, 16 tests): no calendar, no account named, books not begun, nobody may, no box, another way out of the stage, jobs that nobody may read. Each is told by its right name.
- **The machine** makes no postings. I made 300 new worlds with it (60000 to 60299) and compared the report on their own types with and without my work: 762 types, 321 finds, 2,465 hints, all the same. So I did not press them.
- **Time:** the largest design 1.0 to 1.3 s, with and without.

## Gates, on the last code
- **Green:** both type checks, eslint and prettier on my files, `regen-shared --check`, `check-expected-red.sh`, the 277 tests of `config-*.test.ts`.
- **`test/architecture`:** one red was mine: a step that a rule of the company adds to an action was not seen. Cured, with a test. The other reds want Docker or the whole history, which this sandbox lacks: two in `ci-checkout`, one in `repository-hygiene`, and in `dependency-boundaries` those that start or sweep a container. `tenant-completeness` is green with the PostgreSQL of this sandbox. `test-lock-observability` and `record-claim-fidelity` were not run.
- **Not run:** the full suite, `check-records.sh` (it wants the whole history), and the other PostgreSQL files (`config-check`, `config-ways`, `config-papers`). Two of my eleven worlds were pressed again after the last statements; the other nine stand on the commit before them.

## Before and after
| | Before | After |
|---|---|---|
| 108 types a company built: nothing found / wrong / not known | 26 / 3 / 79 | 26 / 3 / 79 |
| our own 264: not known | 264 | 264 |
| operations of the ledger with nothing stated, of the 30 there are | 30 | 11 |

## What stayed "not known", each by its own name
- **The journal itself**, though its act is stated: twelve lines of `open` in SAY-1's `config-blocks-goods.ts` (`documentPosting.roles.*`, `options.*`) win over mine. Whoever may touch that file takes them out.
- **Other currencies (6 acts), between own companies (3), months of income and cost (2):** not begun. A journal in another currency, and one with a job, a shop or a tax on its lines: not pressed. So are `ledgerDimensions` and a rule that books for one.
- **A rule whose amount is worked out,** or whose action does something with an engine as well: not pressed.
- Lines from a file or a service of the bank, matches of parts, payouts, how things wear; and for ten acts the refusals that I read and did not press, with their codes.
- **What the contract could not say:** a set-up value without a page inside an act (`ActValue` asks for one, `Value` does not), so it stands as a need of the action.

## Faults of today, found and not cured
1. **No rule of a company can book.** `posting_rule_step` (0210:502) reads `ledger_account_bindings` alone and never the only account of its kind, as a paper does. Only `ledger_apply_map_put` writes it (and a tax, by `ledger_apply_account_put`), and no operation of the application runs that. Pressed: `postingRule.roleUnmapped`.
2. **"Reverse on" of a journal** is a box that stops every journal without a job on its lines: `ledger.reverseOnNeedsReview`. Pressed; one with a job I only read. It can be emptied again, so it is a hint.
3. **Codes instead of words** when a rule is taken back or books (`posting-rule-step.ts:116`): `bank.entryMatched`, `bank.entryFinishedReopen`, `ledger.originClaimRequired`; and a raw `calendar.undeclared`.
4. A deposit that names an entry which is not there is told that the *amount* is wrong (`bank.amountInvalid`). An account whose name has a comma garbles the sentence of `ledger.accountCurrency`.
