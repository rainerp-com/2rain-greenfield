Verdict: REVISE
4e5ebd81bf205bb5c814d5d8174556cc5cbc20b3
For the owner: a company's own rule now books, to the cent, on the account a bill would use, and never guesses between two. That part is right.
The new button "Say which account is used" is not ready. Its page promises things about money that do not happen, in two cases.
Name a US-dollar bank for all currencies, and payments in Canadian dollars, which worked until then, are refused. The page said they would go there.
Name a second account for what you owe suppliers, and paying an old bill lowers the new account. The old one keeps the debt, and no journal can move it.
Both cures are in the page of the button. How entries are booked does not have to change. The button is closed in the real sign-in, so nobody can meet this there today.

**Example (RAN).** Books in CAD. 6000 costs, 2300 other debts, 2000 owed to suppliers. Rule: a toll is cost against other debts. Toll 40.00, bill 40.00.
| Pressed | Before this piece | After it |
|---|---|---|
| Toll, one account of each | refused, stays open | 6000 D 40.00, 2300 C 40.00 |
| Bill | 6000 D 40.00, 2000 C 40.00 | the same |
| 6010 costs comes; toll | refused | refused, names 6000 and 6010, stays open |
| 6010 comes; bill | refused | refused |
| 6010 is named; the toll that waited | no button for it | 6010 D 40.00, 2300 C 40.00 (the lane's test, run again) |
| The toll taken back after 6000 is named | - | 6010 C 40.00, 2300 D 40.00 (the lane's test, run again) |

## Musts
1. **The review of the button says what is not so about currencies (RAN).** Till 1000 (CAD) and bank 1020 (USD alone), none named: a CAD record booked on 1000 and a USD one on 1020. The review still says "2 accounts are in use for it, so what named none was refused". Named 1020 for all currencies, it says "whatever books on Cash and bank goes to 1020"; the next CAD record is refused. Named 1000 for USD, it says USD goes to 1000; the next USD record is refused, though it booked before. For an only account that is set aside for another own company it says "the only one in use", though it was refused. A name cannot be taken away again.
   Cure: `ledger_account_name_read` also tells what `ledger_account_for` finds now for each currency of the company, and `currency_fits` for the picked account. The review refuses a currency the account does not take; for an account of one currency in a company with several it asks for that currency; "Used until now" says what is found, or why it was refused. Test: these three cases, the review and then the press.
2. **Naming an account of what is owed splits it, and nobody is told (RAN).** Bill 40.00 on 2000. 2010 named; the review says "What is booked stays where it is" and nothing of payments. The bill is paid: 2010 D 40.00, 1000 C 40.00. 2000 keeps 40.00 owed and 2010 stands at 40.00 the other way, with the bill settled. The payer reads only "Total CAD 40.00. Account map 1." A journal to put it right is refused (`ledger.controlRoleRefused`). Receivables follow the same code (READ).
   Cure: for a kind that papers settle (`control_subledger_id`), when another account of the kind holds a balance, the review names it with its amount and says that payments of those papers go to the new account, that the old one keeps its amount, and that no journal can move it. Whether it should be refused instead is for the desk. Test: this case. By reading, switching 2000 off leads to the same split today; not pressed.

## The parts
1. **To the cent: RAN.** Expected entries were pushed before the first press. Four rules (fixed, by line, balance, for a job) booked exactly those, by operations only: one account; two and none named; one named, then the other; switched off before the press; USD at 1.4 (102.35 = 143.29 at home); taken back after another name, after switching off and after a second came, always on the account first booked. The job's mark stays on both.
2. **No paper finds another account: RAN.** 4,000 random states in the last run, the plan of before beside the plan of now, with and without the check for accounts set aside: 0 differences. They hold what the lane's 387 could not: a name for one currency beside one for all, three accounts, set aside, tax by component, home money USD or none, books that begin later or never, a line that says its account, names in another company. Line by line it is the same text; only the order of the candidates changed, and no refusal prints it (READ). Kinds stock posts to and a chosen bank account: READ only.
3. **The four older ways: READ.** None books elsewhere than the paper. Only cash, undeposited money and loans can take one currency; there the older ways refuse in other words, or leave the choice to the plan. `posting_rule_step`: only the named place changed. 304 and 305 do not state or change it. 305 has its own 0498, so this number moves at the join.
4. **From the landing on: the most important line.** No design in the repository outside tests holds such a rule (searched). `addPostingRule` is on the list that is never opened in the real sign-in (READ), and the database refuses it while nothing is opened (RAN). **What stands in live databases I cannot see: NOT CHECKED. Ask each live release for `postingRules` before landing.** Where there is one, it books from then on for whoever has the right to that step; no right to the books is asked (READ). It goes to the only account of the kind, which its maker never saw named.
   A record that waited books on its own day, not today: dated 10 June, pressed 31 December, entry 10 June (RAN). In a closed month or before the first day of the books it is refused and stays open (RAN). The day is not said before the yes.
5. **The button.** Another company, or no right: the reading answers nothing and the act is refused (RAN). Two at once: the second is told (the lane's test, RAN). The assistant cannot plan it (its table refuses the act, RAN); a workflow cannot prepare it and a set cannot hold it, for the act has no such mark (READ). An app and own code: NOT CHECKED.
   Real sign-in: the worker refuses the part and the database refuses the button (RAN). The database does not know the part by name: once `declareEnginePart` is opened, the worker alone holds it. PART-OPEN-1 chose that for all parts. In "Books" it would close all of "Books" (`isReviewedPart`, READ), so a part of its own is right.
6. **Accounts before the yes.** The page asks "Confirm Book. Check the details, then confirm." No account, no amount, no day (RAN). **A must before such a step is opened, not before this lands.** Smallest cure: `posting_rule_worth_read` is already asked on the record page, on boards and in buttons, but answers only for another currency. Let it answer always, with day, accounts and amounts, and bind the yes to them. The acts of the books already have such a review.
7. **Controls: RAN, all six.** Each red for its own reason and green again. No name of another company was used in any run. Another customer in the same database: READ, tenant and environment are in every condition.

## Shoulds
- A named account that is switched off: "An account designated for this posting is inactive" (RAN). Say which account, and the button that names another.
- The page where a rule is approved should say that it books on the only account of the kind, and is refused when there are two.

Not run: the full suite, the type checks, a browser by hand. My tests are in `reviews/RULE-ACCOUNT-1-tests/`.
