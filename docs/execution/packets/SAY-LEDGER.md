# SAY-LEDGER: the ledger and the bank say what they need

Status: CODE FINAL (closed: no page, right, migration or company meets it yet)
CI tier: pull request
**For the owner.** A check tells before anybody works with a set-up what in it will not fit. Of the books and the bank it could only say "not known". Now it can tell.
- **An example.** A company keeps a pledge when a lamp does not come back, and "Keep it" writes that to the books. The check now says: *"Keep it": an account has to be named for "Other income" (no page of this application names one). It is not filled in yet.* Before, it said "not known".
- **What it knows now:** an action that books by a rule of the company; a journal, its opposite, and one that repeats; the first day of the books, accounts, closing and opening a month, the bank, things that are kept, and the accounts of stock.
- **What did not move:** the headline count. Of 108 types that companies built it still says "nothing found" of 26. None of them uses a rule that books, so none waited for this.
- **The one thing to know.** Such a rule can never book anything today. It asks for an account that is *named* for its kind, and no page of the application names one. I opened the books and added both accounts on their pages, and it was refused all the same.
- **After its read (REVISE).** A journal that is matched with the bank cannot be turned back; the check now says so. And a rule that can never book, because a check of the company asks for a minus, is told as a fault.

Branch `packet/SAY-LEDGER`, cut from b4d65b8848. For the cure I merged `packet/SAY-1` first at 776209b39, its head then, and at the end `CODE FINAL SAY-1-CURE` (8f765e95f), with SETUP-CHECK-5 and main's batch 303; gates and presses below ran after that. Grants, migration, table: none; `package.json` only by `regen-shared`. No file of an engine or a page is changed; of SAY-1's files none by me.
**RULE ZERO. Which blocks make this?** None is made: it states what the ledger asks, reads what a design declares and the catalogue of the buttons (`books-acts.ts`), and names no trade, record type or field. Its tests stand on made-up types (lamps that are lent out).

## What is stated, and the minutes it took (reading, stating, pressing)
| Act | Minutes | Went / refused, now |
|---|---|---|
| **First act:** a posting rule: books, is taken back, holds what it booked (with the orders read) | 16 | 15 / 38 |
| A journal by hand, and turned back on a day | 5 | 8 / 24 |
| First day, account, ready accounts, close, reopen | 3 | 14 / 34 |
| Bank: deposit and its void, statement, match, fee, finish, reopen, throw away | 5 | 27 / 89 |
| Things that are kept: accounts, register, wear, sold or gone | 3 | 12 / 59 |
| A journal that repeats: set up, and the draft of a month | 5 | 8 / 17 |
| A rule that books for a job; a rule that ended | 6 | 9 / 7 |
| The accounts of stock | 5 | 1 / 14 |
| The four designs of the reader (in the cure) | | 1 / 3 |

Files: `config-blocks-ledger.ts` (rules), `config-blocks-books.ts` (the rest), one hook beside SAY-1's two in `config-blocks.ts`, and three lines out of `open`: `postingRules`, `monthlyBooks`, `costObjects`.

## Which of these a design reaches
- **A design declares it:** posting rules, a journal that repeats, a job. **It puts a button for it on any page:** every act of the company above; six of the twelve designs do. Without a button such an act is never called wrong.
- **No design reaches** the boxes of a journal: Customize refuses another field on it (`CUSTOMIZE_TARGET_IN_TIER_B_DEPENDENCY_SET`, tried). **Nobody reaches** naming an account for a kind (`ledger_map_put`).

## The cure: a class, not five places
- **The list** (`config-ledger-guards.ts`, `config-ledger-guards.test.ts`) reads `db/schema.snapshot.json`: for each act its functions, the tables they write, every trigger there, every code they raise, and each account it books on. Each is stated, a hint, "not known" by name, or explained in one line. A new guard, or a new refusal in an old one, is red; planted ones are in the test. It does not see checks of a table, or refusals that stand in TypeScript alone.
- **B1, B2, B3** are stated and pressed. An account switched off since is one sentence (`switchedOff`) for all: the bank, a fee, a deposit and its void, a match undone, things that are kept, a journal, a rule.
- **S1:** `keptTo` on every limit of a rule or a journal that names a box, the amount of a line too; not on "what is booked stays as it is", which asks for no value. What may not be below nothing is held against the check itself: so W1 is a fault ("Two checks can never both pass"), and a check for above nothing is none. Its decimals beside any check are "not known": that is the price.
- **What the list found beside the read:** a journal that stands on a booked line of the bank; an entry that is not on that bank account; a month half booked stops closing; wear undone of a thing that is gone; one taken back that is sold; a repeated journal that is changed; "Reverse on" of the day itself.
- **Two that the read names are not stated,** for a journal never meets them: `taxReturn.filedEntry` and `stockCost.sourceInUse` look only at entries of a return, or of a bill (`tax_return_file`, `stock_cost_sources`). Read, not pressed; so are most of the one-line explanations.

## Pressed, on PostgreSQL (`config-ledger.proof.ts`, `config-books.proof.ts`, by hand; 15 tests, all green)
- **380 presses:** 95 went, 285 were refused, each by the code that is stated for that act; and 20 ways of the check in four designs, none refused. The reader's four designs are among them, by the people they name.
- **Not at the gateway:** accounts are named, a month is closed, the calendar taken away, a job archived, a paper put on a line, a day named for a reversal, and one draft of a month, in the tables. That the draft of a month is really made is pressed by `repeating-journals.test.ts` (15 green, before the cure).
- **The machine** makes no postings: 300 new worlds before the cure, all the same with and without my work; not run again, as ordered. The largest design takes 0.8 to 1.1 s.

## Gates, on the last code
- **Green:** both type checks, eslint, prettier, `regen-shared --check`, and 302 tests: all `config-*.test.ts` (277 before) and the four of `config-statements`.
- **Not run in the cure:** `test/architecture` but for that one file, `check-expected-red.sh`, the full suite, `check-records.sh`, the PostgreSQL files of others.

## Before and after
The 108 types a company built: 26 nothing found, 3 wrong, 79 not known, before, after and with the cure. Our own 264: all not known. Operations of the ledger with nothing stated, of the 30 there are: 30 before, 11 after.

## What stayed "not known", each by its own name
- **The journal itself**, though its act is stated: twelve lines of `open` in SAY-1's `config-blocks-goods.ts` (`documentPosting.roles.*`, `options.*`) win over mine. Whoever may touch that file takes them out.
- **Other currencies (6 acts), between own companies (3), months of income and cost (2):** not begun. A journal in another currency, and one with a job, a shop or a tax on its lines: not pressed. So are `ledgerDimensions` and a rule that books for one.
- **A rule whose amount is worked out,** whose action does something with an engine as well, or that books for a job whose goods go into stock (`stockFinish.costInStock`): not pressed.
- The daily run of journals; lines from a file or a service of the bank, matches of parts, payouts, how things wear; and for ten acts the refusals that I read and did not press, with their codes.
- **What the contract could not say:** a set-up value without a page inside an act (`ActValue` asks for one, `Value` does not), so it stands as a need of the action.

## When `RULE-ACCOUNT-1` lands (a list for the join; nothing of it is built)
- `namedAccount` becomes the account a paper asks for (`accountFor`), with its page and right; "no page of this application names one" goes.
- `postingRule.roleUnmapped`: "named, or the only one in use"; and a new need, two in use and none named, by the code that lands. `switchedOff` of a rule: only of an account that is named; the only one switched off is then "none there".
- The act that names an account gets a statement and a line in `LOOKS`; "Add or change an account" a hint: a second one of a kind stops every rule that named none.
- `bookkeeping()`, the test that looks for "no page … names one", and fault 1 below. What takes a booking back stays.

## Faults of today, found and not cured
1. **No rule of a company can book.** `posting_rule_step` (0210:502) reads `ledger_account_bindings` alone and never the only account of its kind, as a paper does. Only `ledger_apply_map_put` writes it (and a tax, by `ledger_apply_account_put`), and no operation of the application runs that. Pressed: `postingRule.roleUnmapped`.
2. **"Reverse on" of a journal** is a box that stops every journal without a job on its lines: `ledger.reverseOnNeedsReview`. Pressed; one with a job I only read. It can be emptied again, so it is a hint.
3. **Codes instead of words** when a rule is taken back or books (`posting-rule-step.ts:116`): `bank.entryMatched`, `bank.entryFinishedReopen`, `ledger.originClaimRequired`; and a raw `calendar.undeclared`.
4. A deposit that names an entry which is not there is told that the *amount* is wrong (`bank.amountInvalid`). An account whose name has a comma garbles the sentence of `ledger.accountCurrency`.
