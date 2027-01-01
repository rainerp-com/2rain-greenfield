# RULE-ACCOUNT-1: a company's own booking rule finds its account

Status: OPEN (the musts of both reads have their cure in the code; its gates are still open, see "Not run". Not for a full run or a landing yet)
CI tier: pull request
**For the owner.** A company could make a rule that books ("when a canal toll is paid, cost against what we owe"), and it could never book: it asked for an account that was *named* for its kind, and no page let anybody name one. Now it finds its account as a bill does.
- **An example.** One account for costs, 6000: a toll of 40 books there, as the bill for rope does. A second one, 6010, comes: both stop and book nothing. The rule says *"The company has 2 active accounts for “Costs”: 6000 Rent, 6010 Moorings. Say which one is used ..."*. Somebody presses the new button, picks 6010, and the toll that waited goes there.
- **Never a guess between two,** and never the account of another company. What is booked stays; taken back, it goes to the account it was booked on.
- **Closed in the real sign-in until your yes: the button "Say which account is used".** What would open: whoever may add accounts today could also say which of several is used, for bills and rules from then on. No new right. Making such a rule is closed there as well, as before.
- **For your yes, one new function the application may call:** `ledger_account_name_read`. It only reads what stands before that press, for whoever may set up the books of that company.

Branch `duet/RULE-ACCOUNT-1`, with batch 307 (955b5576e8) merged. Critical: money. Migration 0512 (provisional). One table that no login reads or writes, `posting_rule_switches`. No right, login or reader. One release more, appended (one operation more).
**RULE ZERO. Which blocks make this, and can a company build the same?** The button block and the register of parts: a company puts the button on any page, words it, takes it off. Tested on made-up types (canal toll, bridge fee, harbour logs). No page by hand.

## What it does
- **One way of finding an account.** `north_star_internal.ledger_account_for` is the paper's own way, taken out of `open_item_post_account_plan`: named for the currency, then for all; else the only active one that takes the currency; else refused. The paper and the rule both ask it. Lines, months, old papers and first stock have the same way in their own text and are left.
- **Why an only account is no "default account":** ADR-0093 section 2 and the kernel note want no amount to land where nobody chose. An only account leaves nothing to choose, two are refused, and papers have worked so since 0093. A refusal leaves the record in its stage; the same press goes once the account is there.
- **A rule of before stays still** until somebody who may change it says yes, and then books nothing of an earlier day (`switchedOn`, `posting_rule_awake`, `posting_rule_switches`).
- **Before the yes** a step says day, accounts, sides and amounts: "This step books on 10 June 2026: CAD 40.00 to 6000 No 6000 (debit), CAD 40.00 to 2300 No 2300 (credit)." The press is held against the entry that was written. Who may not see amounts reads none.

## Saying which account is used
- Operation `bookkeeping_account_name` on the act `ledger_map_put`, under the right of "Put account"; the act asks "set up the books" itself. The yes is bound to the version of the names, so of two people the second is told.
- **A part of its own, not in "Books"** (`PARTS_AFTER_OWN_REVIEW`): put into "Books", signed-in owners would have lost all of it. To open it, move it to `REVIEWED_PARTS`. The assistant cannot plan it.
- **Refused, in the review and in the act** (`ledger_account_name_problem`): an account that misses a currency it would be said for (`ledger.nameCurrency`), and one that is empty while another of its kind still holds papers or an amount (`ledger.nameSplits`): payments would go here and the debt stay there, and no journal may move it.
- **The way that does not split (second read, half a).** The refusal knows whether the other account is switched off and whether it is the one that is named now:
  - off: "Do this before its papers are paid: switch 2000 on again and say that it is used. Then settle its papers; once nothing is open on it, 2010 can be said."
  - on, not named: both ways begin by saying that 2000 is used. On and named: leave it so until its papers are settled.
- **Both hold something (half b).** No account is right for both, so it is not refused. The review names each other account with its amount, says that payments of its papers would go to the picked one and that amount stays there for good, and when its papers can be paid (`beside`, `accountLeaves`). Where no paper of it is open it says only that the amount stays.
- One query answers both halves, `ledger_account_name_others`. How entries are booked did not change.

## Tests and controls
- `rule-account`, `rule-account-named`, `rule-account-still`, `rule-account-takes` (PostgreSQL, by the operations people press), and `posting-rule` (unit).
- New in `rule-account-takes`, each the review and then the payment: "the old account is switched off ..." (40.00 on 2000, the way told is followed, both end at nothing) and "both accounts hold something ..." (55.00 on 2000 and 30.00 on 2010: 15.00 paid after the yes goes to 2010 and the 55.00 stay, as the page said; then the way it tells).
- Eleven controls in `RULE-ACCOUNT-1.expected-red.json`; new: `rule-account-old-account-off` and `rule-account-leaves-a-debt`; `rule-account-splits-a-debt` follows its line and names the new case. Three older ones point into 0512 (POSTING-RULES-1, G12-S2-TAXED-POST, G12-S3-PAYABLES), and `b301-row-worth-unsaid` follows its line.
- One line of `currency-said` is taken from dd55b570ef: that company's accounts are named by their number, so "2300 2300 (debit)".

## Run, by whom and on which commit
- **The first session, before the first read** (its own word; commits up to 4e5ebd81bf, none written beside a run): 47 PostgreSQL files and 131 unit, compiler and integration files green in their last run; both type checks, eslint, `regen-shared --check`; the controls `-guess-between-two`, `-of-another-company`, `-name-of-another-company` and the three older ones red. The plan of a paper before and now was the same in 387 states of the books. `test/architecture`: 538 green, 8 red, none on a line of this packet. **All of it is from before the cures.**
- **The cure session, at 67e3fbcfeb** (its own word): `pnpm typecheck`, eslint and prettier on touched files, `regen-shared --check`, the four `rule-account*` files (27 passes). At 6a42aec40e: `open-item-issue-apply`, `customer-statements`, `posting-rule-customize-form`, `linked-step-return`, `docgen-bill`, `workflow-engine-transition`, `count-speed`, `step-posting-books`, `staff-receipt-payable`, `books-parts-older`, and 21 of 205 chosen other files.
- **This session, at 77241b70fb, without the project's libraries:** `check-expected-red.sh` (10,417 name live text; none was run), prettier on the touched files, and the TypeScript compiler on `account-name-words.ts` alone.
- **This session, on a PostgreSQL 16 of its own, by hand:** all 512 migrations go in. The picture of the database: `db/schema.snapshot.json` was changed by hand for three functions (one is new, with its right); the queries of `captureSchemaSnapshot` were then asked through psql and every section is equal, but for `types`, which psql writes in another form and which differs in the same way before this change. The functions were asked on rows put in by hand (off, on, named, both hold, one currency), a payment was placed where `ledger_account_for` finds it, and the sentences were matched with the patterns of the tests. With each of the two new mutations the sentences were gone. This is no run of a test.

## Not run (the gates that are open)
- On this commit: **no test file at all**, no `pnpm build`, `pnpm typecheck` or eslint, no `regen-shared --check`, no `check-records.sh`, no CI.
- On any commit since the cures: `test/architecture`, `migrations`, `posting-rule-step`, `currency-said`, `batch-301-rules-abroad`, `row-make*`, `open-item-*-posting`, most other files that name what is touched, and **every control red** (the eleven, the three older ones, `b301-row-worth-unsaid`).
- No browser by hand, and no live database was looked at.

## Found, and left
- **The split without this button, as it is on main:** bill 40.00, add 2010, switch 2000 off, pay: booked 1000 C, 2010 D. 2000 keeps 40.00 for good. The form of "Put account" has no word about it when one account that still holds papers is switched off (read, not pressed).
- The review tells what stood when it was read. A bill booked on the other account between reading and yes is not told, unless the act refuses; the yes is bound to the names, not to amounts.
- An account that keeps an amount with no open paper (after such a split) makes naming a third, empty account refused, and nothing can settle it. Closed, not wrong; it needs a way out.
- A till said for all currencies before the company has a second one: a payment in the second is refused (nothing booked wrongly) until an account is named for it. The page that sets up a currency does not say so.
- "This rule has never booked" is not checked against a design that held the operation for the map itself: ask each live release before landing.
- A name cannot be taken away, only given to another account. SAY-LEDGER still says that a rule needs a *named* account.
- When the number moves from 0512, these follow: `plansOfBefore` in `rule-account.test.ts`, the four evidence files, the kernel note and the comment in `posting_rule_step` (so the picture of the database too).
