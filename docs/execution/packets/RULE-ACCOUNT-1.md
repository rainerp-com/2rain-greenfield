# RULE-ACCOUNT-1: a company's own booking rule finds its account

Status: STOP (handed over on the owner's word, 1 January 2027; the cure is written, its gates are not finished)
CI tier: pull request
**For the owner.** A company could make a rule that books ("when a canal toll is paid, cost against what we owe"), and it could never book: it asked for an account that was *named* for its kind, and no page let anybody name one. Now it finds its account as a bill does.
- **An example.** One account for costs, 6000: a toll of 40 books there, as the bill for rope does. A second one, 6010, comes: both stop and book nothing. The rule now says *"The company has 2 active accounts for “Costs”: 6000 Rent, 6010 Moorings. Say which one is used ..."*. Somebody presses the new button, picks 6010, and the toll that waited goes there.
- **Never a guess between two,** and never the account of another company. What is booked stays; taken back, it goes to the account it was booked on.
- **Closed in the real sign-in until your yes: the button "Say which account is used".** What would open: whoever may add accounts today could also say which of several is used, for bills and rules from then on. No new right. Making such a rule is closed there as well, as before.
- **For your yes, one new function the application may call:** `ledger_account_name_read`. It only reads what stands before that press, for whoever may set up the books of that company.

Branch `packet/RULE-ACCOUNT-1` from b058cad449. Critical: money. Migration 0512 (provisional). One table that no login reads or writes, `posting_rule_switches` (since the cure). No right, login or reader. One release more, appended (one operation more).
**RULE ZERO. Which blocks make this, and can a company build the same?** The button block and the register of parts: a company puts the button on any page, words it, takes it off. Tested on made-up types (canal toll, bridge fee, harbour logs). No page by hand.

## Seen first, by the pages alone (part 1)
First day, accounts 6000, 2300 and 2000, a toll and a bill of 40: the bill booked `6000 D, 2000 C`; the rule: "no account designated for expense", its record left open. With 6010 beside it the bill was refused too: `ledger.ambiguousRole`.

| Who reads the names | How it finds the account | Could it be served? |
|---|---|---|
| A paper: `open_item_post_account_plan` (0455:685) | named for the currency, then for all; else the only active one that takes the currency; else refused | with one account, or where a line or payment says its own; two and nothing said: only by a name, so **never** |
| Its lines `open_item_line_accounts`, months `ledger_recognition_account`, old papers `open_item_carry_in`, first stock `stock_opening_account` | the same (the last three do not look at the currency of an account) | as above |
| An account set aside for another company: `open_item_post_role_plan` (0226) | only where it is named | **never** |
| A posting rule: `posting_rule_step` (0210:502) | named alone | **never** |
| A tax: the plan, by its rate | named alone, written by "Put account" and the page of taxes | yes |
| Reports, choices, "is it in use": `ledger_cash_parts`, `open_item_cash_choices`, `ledger_account_taxes`, `ledger_tax_accounts`, `tax_rows_of` | they only tell | - |

## One way (part 2)
- `north_star_internal.ledger_account_for` (0512) is the paper's own way, taken out of it; the paper and the rule both ask it. The other four rows of the same way are left as they stand.
- **The decision behind "never a default account":** ADR-0093 section 2 (an account map, written only by its own act) and the kernel note on POSTING-RULES-1. They want no amount to land where nobody chose. An only account leaves nothing to choose, two are refused, and papers have worked so since 0093. The kernel note says it now.
- **No paper finds another account than before:** the plan of before (its text put back) and the plan of now were asked the same in 387 states of the books: 175 plans and 212 refusals, equal to the letter.
- A refusal leaves the record in its stage (part 4); the same press goes once the account is there.

## Naming one of two (part 3)
- Operation `bookkeeping_account_name` on the act `ledger_map_put`, under the right of "Put account"; the act asks "set up the books" itself. The review shows the kind, what was used until now and what follows; the yes is bound to that state, so of two people the second is told.
- **A part of its own, not in "Books".** A part with an act more than its review knew is closed whole in the real sign-in (`isReviewedPart`): put into "Books", signed-in owners would have lost all of it. It stands in `PARTS_AFTER_OWN_REVIEW`; to open it, move it to `REVIEWED_PARTS`.
- The assistant cannot plan it, as with the acts of other currencies: a person says where money is booked (read in the planner, not tried in a chat).

## What ran (this sandbox: Node 22.22.2, PostgreSQL 16 without Docker)
- **Proof, by the operations people press, no row put in by hand:** `rule-account` 9 cases (one account; two and none named; none; seven; switched off between reading and press; another company; another currency; taken back; the 387 states), `rule-account-named` 5 (two and one named, for one currency, named and switched off, two people at once, no right).
- **PostgreSQL, 47 files, green in their last run:** those above, `posting-rule-*`, `open-item-taxed-`, `-payable-posting`, `-issue-confirmation`, `money-to-bank`, `step-posting-books`, `line-accounts`, `ticked-moves`, `prepaid-costs`, `docgen-bill`, `supplier-credit`, both `ledger-intercompany`, tax, card, bank, currency, staff and `books-*` files that name the accounts, `migrations`. Two were red by this packet and are cured: `open-item-taxed-posting` (its design made the operation we now ship; it presses ours) and a list of acts in `books-parts-older`.
- **Controls, each its exact red and put back:** `rule-account-guess-between-two`, `rule-account-of-another-company`, `rule-account-name-of-another-company`; and three older ones that follow their line into 0512: `posting-rule-kernel-foreign-designation`, `g12-s2-exact-component`, `g12-s3-recoverable-component`.
- **Green:** both type checks, eslint and prettier on touched files, `regen-shared --check`, `check-expected-red.sh` (10,295), the picture of the database, the release check and its lineage, 131 unit, compiler and integration files that name the books, the acts, the parts or a digest. The pins of `rows-pages-replay` moved with our own application; over the one of before the bytes are the same.
- **`test/architecture`:** 538 green, 8 red, none on a line of this packet: three want Docker and one its lock, three want the whole history, one is `postgres-976` below. Not run: `test-lock-observability`, `record-claim-fidelity`, `preflight`, `check-records.sh`, the full suite, a browser by hand.

## Found, and left
- **A step of a rule does not show its accounts before the yes;** a bill does.
- An account that was named and is switched off refuses until another is named; a name cannot be taken away again, only given to another account (the act of 0093 has no such way).
- Read, not pressed: a post of the same content again, after a second account came, says "two accounts" and not "already booked". Nothing is written either way.
- **SAY-LEDGER** states that a rule needs a *named* account. At the join: an active one is enough; new codes `postingRule.roleAmbiguous`, `postingRule.roleSetAside`; its words "no account designated for" are gone.
- **Names put in by hand:** taken out of `posting-rule-step` and `posting-rule-customize-form`, which hid this. Still in other test files where an only account would do (such as `ticked-moves`, `currency-said`, `card-posting-types`): they pass, and hide nothing now.
- `postgres-976` is 30 s over its budget at the base already (`pack-postgres-shards --check`); not touched.

## The cure, as it stood at the stop (1 January 2027; the text above is of before it)
- **Written:** must 1, must 2 (refused, `ledger.nameSplits`), both shoulds, a rule of before stays still (`switchedOn`, `posting_rule_awake`, `posting_rule_switches`), and the sentence before the yes. Batch 307 at b8caa12979 is merged.
- **The sentence for the toll of 40.00:** "This step books on 10 June 2026: CAD 40.00 to 6000 No 6000 (debit), CAD 40.00 to 2300 No 2300 (credit)." Who may not see amounts reads: "This step books on 10 June 2026 to 6000 No 6000 (debit), 2300 No 2300 (credit). You may not see the amount."
- **The number stays 0512 here:** the runner refuses a gap and this tree ends at 0511. The join makes it 0515.
- **0498 to 0511:** no file there names `open_item_post_account_plan`, `posting_rule_step`, `ledger_apply_map_put` or `posting_rule_worth_read` (searched). The words of the first day by BOOKS-WORDS-1 in `posting-rule-step.ts` are still there.
- **Filed, pressed on the base b8caa12979:** first day, 6000, 1000, 2000; bill 40.00; add 2010 (payable); switch 2000 off; pay 40.00. Booked 1000 C and 2010 D: 2000 keeps 40.00 owed, 2010 stands 40.00 the other way. So it is today; not cured here. With 2010 only added and 2000 still on, the payment is refused (`ledger.ambiguousRole`) and nothing splits.
- **Ran green at 67e3fbcfeb:** `pnpm typecheck`, eslint and prettier on touched files, `regen-shared --check`, the four `rule-account*` files (27 passes). `check-expected-red.sh` was red there on `b301-row-worth-unsaid`; it follows its line now and the check is green (10,415).
- **Ran green with that control cured:** 10 PostgreSQL files: `open-item-issue-apply`, `customer-statements`, `posting-rule-customize-form`, `linked-step-return`, `docgen-bill`, `workflow-engine-transition`, `count-speed`, `step-posting-books`, `staff-receipt-payable`, `books-parts-older`; and 21 of 205 chosen unit, compiler and integration files.
- **Not run on the cure by this session:** `pnpm build`, `test/architecture`, `migrations` and the other PostgreSQL files that name what is touched (among them `posting-rule-step`, `currency-said`, `batch-301-rules-abroad`, `row-make*`, `open-item-*-posting`), the other unit files, and every control red: the nine in `RULE-ACCOUNT-1.expected-red.json`, the three older ones that point into 0512, and `b301-row-worth-unsaid`. This record is not yet rewritten as the order asks.
